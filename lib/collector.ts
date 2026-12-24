import { createHash } from "node:crypto";
import { load } from "cheerio";
import sharp from "sharp";
import { domainOf, getImage, publicAddress, storeUrl } from "./network";
import { writeAsset } from "./storage";
import type { Asset, Brand, Campaign, Product } from "./types";

type FirePage = {
  rawHtml?: string; markdown?: string; links?: string[]; screenshot?: string;
  metadata?: { title?: string; description?: string; sourceURL?: string; url?: string; statusCode?: number };
  branding?: { brandName?: string; logo?: string; colors?: Record<string, string>; logos?: { url: string }[] };
};
type Candidate = Pick<Asset, "url" | "label" | "kind">;

const PAGE_LIMIT = 12;
const IMAGE_LIMIT = 200;
const PRODUCT_ROUTE = /\/(products?|p|shop)\/[^/]+/i;
const CATALOG_ROUTE = /\/(collections?|catalog|shop)(?:\/|$)/i;
const ABOUT_ROUTE = /\/(pages\/)?(about[^/]*|our-story)(?:\/|$)/i;
const SCREENSHOT_FORMAT = { type: "screenshot", viewport: { width: 1200, height: 1250 }, format: "jpeg", quality: 89 };

function hostedUrl(value: string, base: URL): URL | undefined {
  try { return storeUrl(new URL(value, base).href); }
  catch { return undefined; }
}

function imageKey(href: string) {
  const url = new URL(href);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(width|height|w|h|crop|format|quality|q|fm|fit|v)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

function plain(html: string) {
  return load(html).text().replace(/\s+/g, " ").trim();
}

async function scrape(url: URL, options: { branding?: boolean; screenshot?: boolean }, retry = true): Promise<FirePage> {
  await publicAddress(url);
  const formats = options.screenshot ? [SCREENSHOT_FORMAT] : ["markdown", "rawHtml", "links", ...(options.branding ? ["branding"] : [])];
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.FIRECRAWL_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ url: url.href, formats, onlyMainContent: !options.branding && !options.screenshot, timeout: 16000 }),
    signal: AbortSignal.timeout(19000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 402) {
      throw new Error("Firecrawl could not authenticate or has no credits. Check its API key and usage.");
    }
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after") || 2);
      if (retry && wait > 0 && wait <= 8) {
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        return scrape(url, options, false);
      }
      throw new Error("Firecrawl is rate limiting requests. Wait a minute, then retry the research stage.");
    }
    throw new Error("Firecrawl could not read this page. Try a direct product URL or retry shortly.");
  }
  const payload = await response.json() as { success: boolean; data?: FirePage };
  if (!payload.success || !payload.data || (payload.data.metadata?.statusCode ?? 200) >= 400) {
    throw new Error("This store did not return a usable page. Try a direct product URL.");
  }
  return payload.data;
}

async function captureSite(owner: string, campaignId: string, url: URL): Promise<Asset> {
  const page = await scrape(url, { screenshot: true });
  const finalUrl = hostedUrl(page.metadata?.url ?? page.metadata?.sourceURL ?? url.href, url);
  if (!finalUrl || domainOf(finalUrl) !== domainOf(url) || !page.screenshot) {
    throw new Error("Firecrawl did not return a screenshot of this page.");
  }
  const raw = await getImage(page.screenshot);
  const image = sharp(raw, { limitInputPixels: 8_000_000 });
  const { width = 0, height = 0 } = await image.metadata();
  if (width < 480 || height < 480) throw new Error("The website screenshot is too small for a portrait ad.");
  const bytes = await image.rotate().jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  const path = await writeAsset(owner, campaignId, bytes, "jpg");
  return { id: "site-screenshot", kind: "screenshot", url: finalUrl.href, label: "Public website screenshot", path };
}

function extract(page: FirePage, url: URL, photos: Map<string, Candidate>, productPages: Product[]) {
  const $ = load(page.rawHtml ?? "");
  const rootIsProduct = PRODUCT_ROUTE.test(url.pathname) || $('meta[property="og:type"]').attr("content") === "product";
  const jsonProducts: Record<string, unknown>[] = [];
  function inspect(entry: unknown, depth = 0) {
    if (!entry || typeof entry !== "object" || depth > 12 || jsonProducts.length >= 24) return;
    if (Array.isArray(entry)) { entry.slice(0, 100).forEach((item) => inspect(item, depth + 1)); return; }
    const obj = entry as Record<string, unknown>;
    if ([obj["@type"]].flat().includes("Product")) jsonProducts.push(obj);
    if (obj["@graph"]) inspect(obj["@graph"], depth + 1);
    if (obj.itemListElement) inspect(obj.itemListElement, depth + 1);
    if (obj.item) inspect(obj.item, depth + 1);
  }
  $('script[type="application/ld+json"]').each((_i, el) => {
    try { inspect(JSON.parse($(el).text().slice(0, 600_000))); } catch { /* Ignore malformed metadata. */ }
  });

  function addImage(raw: string, label: string, kind: Asset["kind"] = "photo") {
    const image = hostedUrl(raw, url);
    if (!image || /\.(ico|svg)(?:$|\?)/i.test(image.href)) return undefined;
    const key = imageKey(image.href);
    const id = createHash("sha256").update(key).digest("hex").slice(0, 20);
    if (!photos.has(id) && photos.size < IMAGE_LIMIT) photos.set(id, { url: image.href, label, kind });
    return photos.has(id) ? id : undefined;
  }

  for (const candidate of [...(page.branding?.logos ?? []).map((item) => item.url), page.branding?.logo]) {
    if (candidate && addImage(candidate, "Store logo", "logo")) break;
  }
  function product(name: string, description: string, link: URL, images: string[]) {
    const assetIds = [...new Set(images.map((raw) => addImage(raw, name)).filter((id): id is string => Boolean(id)))];
    if (!assetIds.length || productPages.some((item) => item.url === link.href)) return;
    productPages.push({
      id: createHash("sha256").update(link.href).digest("hex").slice(0, 20),
      name: plain(name).slice(0, 130), url: link.href, description: plain(description).slice(0, 900), assetIds,
    });
  }

  for (const item of jsonProducts) {
    if (typeof item.name !== "string") continue;
    const link = typeof item.url === "string" ? hostedUrl(item.url, url) : url;
    if (!link || domainOf(link) !== domainOf(url)) continue;
    const images = [item.image].flat().map((entry) => {
      if (typeof entry === "string") return entry;
      return (entry as { url?: string; contentUrl?: string } | undefined)?.url
        ?? (entry as { contentUrl?: string } | undefined)?.contentUrl;
    }).filter((entry): entry is string => typeof entry === "string").slice(0, 15);
    product(item.name, typeof item.description === "string" ? item.description : "", link, images);
  }

  const ogImages = $('meta[property^="og:image"]').map((_i, el) => $(el).attr("content")).get().filter(Boolean);
  const title = $('meta[property="og:title"]').attr("content") ?? $("h1").first().text() ?? page.metadata?.title;
  if (rootIsProduct && title) {
    product(title, page.metadata?.description ?? "", url, ogImages);
  }
  if (rootIsProduct && !productPages.some((item) => item.url === url.href)) {
    const gallery = $("main img, [data-product-media] img, .product__media img").slice(0, 16)
      .map((_i, el) => $(el).attr("data-src") || $(el).attr("src")).get();
    product(title || url.pathname.split("/").at(-1)?.replace(/-/g, " ") || "Store product",
      page.metadata?.description ?? "", url, gallery);
  }
  if (!rootIsProduct) {
    $('a[href]').slice(0, 300).each((_i, el) => {
      const href = $(el).attr("href");
      const link = href ? hostedUrl(href, url) : undefined;
      const image = $(el).find("img").first();
      const raw = image.attr("data-src") || image.attr("src");
      const label = image.attr("alt") || $(el).text().trim();
      if (raw && label && link && domainOf(link) === domainOf(url) && PRODUCT_ROUTE.test(link.pathname)) {
        addImage(raw, label.slice(0, 100));
      }
    });
    for (const raw of ogImages) addImage(raw, "Store imagery");
  }
  const rawLinks = [...(page.links ?? []), ...$('a[href]').map((_i, el) => $(el).attr("href")).get()];
  return rawLinks.flatMap((raw) => {
    const link = hostedUrl(raw, url);
    if (!link || domainOf(link) !== domainOf(url)) return [];
    link.search = "";
    const path = link.pathname;
    if (PRODUCT_ROUTE.test(path) || CATALOG_ROUTE.test(path) || ABOUT_ROUTE.test(path)) return [link];
    return [];
  }).sort((a, b) => Number(PRODUCT_ROUTE.test(b.pathname)) - Number(PRODUCT_ROUTE.test(a.pathname)));
}

export async function collectStore(owner: string, campaign: Campaign, progress: (message: string) => void) {
  const start = storeUrl(campaign.url);
  const assets: Asset[] = [];
  const products: Product[] = [];
  const notes: Campaign["notes"] = [];
  const photos = new Map<string, Candidate>();
  const visited = new Set<string>();
  const queue = [{ url: start, depth: 0 }];
  if (start.pathname !== "/") queue.push({ url: new URL("/", start), depth: 0 });
  const deadline = Date.now() + 92_000;
  let branding: FirePage["branding"];
  let attempted = 0;
  while (queue.length && attempted < PAGE_LIMIT && photos.size < IMAGE_LIMIT && Date.now() < deadline) {
    const batch = queue.splice(0, Math.min(attempted === 0 ? 1 : 3, PAGE_LIMIT - attempted))
      .filter(({ url }) => {
        const key = domainOf(url) + url.pathname.replace(/\/$/, "");
        if (visited.has(key)) return false;
        visited.add(key);
        return true;
      });
    const initial = attempted === 0;
    attempted += batch.length;
    const result = await Promise.allSettled(batch.map(async ({ url, depth }) => {
      const page = await scrape(url, { branding: depth === 0 });
      const finalUrl = hostedUrl(page.metadata?.url ?? page.metadata?.sourceURL ?? url.href, url);
      if (!finalUrl || domainOf(finalUrl) !== domainOf(start)) {
        throw new Error("The URL redirected to another domain. Enter the store’s final URL.");
      }
      return { url: finalUrl, depth, page };
    }));
    if (initial && result[0]?.status === "rejected" && queue.length === 0) throw result[0].reason;

    for (const item of result) {
      if (item.status !== "fulfilled") continue;
      const { page, url, depth } = item.value;
      if (page.branding && (!branding || url.pathname === "/")) branding = page.branding;
      const links = extract(page, url, photos, products);
      if (depth < 3) queue.push(...links.slice(0, 45).map((link) => ({ url: link, depth: depth + 1 })));
      notes.push({ url: url.href, text: [page.metadata?.title, page.metadata?.description, page.markdown?.slice(0, 5300)]
        .filter(Boolean).join("\n").slice(0, 5700) });
      if (page.rawHtml) {
        const path = await writeAsset(owner, campaign.id, Buffer.from(page.rawHtml).subarray(0, 2_000_000), "html");
        assets.push({ id: "page-" + notes.length, kind: "page", url: url.href, label: page.metadata?.title ?? url.pathname, path });
      }
      progress("Read " + notes.length + (notes.length === 1 ? " store page" : " store pages") + " · " + photos.size + " image candidates");
    }
  }

  const preferred = new Set(products.flatMap((item) => item.assetIds));
  const ranked = [...photos].sort(([a, first], [b, second]) =>
    Number(second.kind === "logo") - Number(first.kind === "logo") || Number(preferred.has(b)) - Number(preferred.has(a)));
  const downloaded = new Map<string, string>();
  for (let offset = 0; offset < ranked.length && Date.now() < deadline + 45_000; offset += 10) {
    const batch = await Promise.all(ranked.slice(offset, offset + 10).map(async ([id, item]) => {
      try {
        const raw = await getImage(item.url);
        const image = sharp(raw, { limitInputPixels: 36_000_000 });
        const { width = 0, height = 0 } = await image.metadata();
        if (item.kind === "photo" && (width < 240 || height < 240)) return;
        const resize = image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true });
        const bytes = await (item.kind === "logo" ? resize.png() : resize.jpeg({ quality: 92, mozjpeg: true })).toBuffer();
        const path = await writeAsset(owner, campaign.id, bytes, item.kind === "logo" ? "png" : "jpg");
        return { id, ...item, path };
      } catch { return undefined; }
    }));
    for (const asset of batch) {
      if (!asset) continue;
      const existing = downloaded.get(asset.path);
      if (!existing) {
        downloaded.set(asset.path, asset.id);
        assets.push(asset);
      } else {
        for (const item of products) item.assetIds = [...new Set(item.assetIds.map((id) => id === asset.id ? existing : id))];
      }
    }
  }

  if (!notes.length) throw new Error("No public page could be read. Try entering a public page URL.");
  if (!assets.some((item) => item.kind === "photo")) {
    progress("No product photos found. Capturing the public website for the creative.");
    try {
      assets.push(await captureSite(owner, campaign.id, storeUrl(notes[0].url)));
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Try another public page URL.";
      throw new Error("No product photos were found and the webpage capture failed. " + detail);
    }
  }
  const ids = new Set(assets.filter((item) => item.kind === "photo").map((item) => item.id));
  const available = products.map((item) => ({ ...item, assetIds: item.assetIds.filter((id) => ids.has(id)) }))
    .filter((item) => item.assetIds.length);
  const swatches = ["primary", "secondary", "accent", "background", "textPrimary"]
    .map((key) => branding?.colors?.[key]).filter((hex): hex is string => Boolean(hex && /^#[a-f0-9]{6}$/i.test(hex)));
  const brand: Brand = {
    name: branding?.brandName?.slice(0, 80) || campaign.domain,
    domain: campaign.domain, colors: [...new Set(swatches)],
    productLine: "", tone: "", audience: "", value: "", facts: [],
    logoId: assets.find((item) => item.kind === "logo")?.id,
  };
  return { assets, products: available, notes, brand };
}
