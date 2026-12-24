import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, readdir, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { seedCampaign, demoId } from "./demo";
import { isCreativeAsset, type Campaign, type CampaignSummary, type ClientCampaign } from "./types";

const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const db = process.env.SUPABASE_URL && secret
  ? createClient(process.env.SUPABASE_URL, secret, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
const bucket = "studio-assets";
const localRoot = process.env.VERCEL ? join(tmpdir(), "ploy-studio") : resolve(".data");
export const liveEnabled = Boolean(db && process.env.FIRECRAWL_API_KEY &&
  (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1"));

const statePath = (owner: string, id: string) => join(localRoot, "campaigns", owner, id + ".json");
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 20);

async function localRead(owner: string, id: string): Promise<Campaign | null> {
  try { return JSON.parse(await readFile(statePath(owner, id), "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listCampaigns(owner: string): Promise<Campaign[]> {
  if (db) {
    const campaigns: Campaign[] = [];
    const batch = 250;
    let cursor: string | undefined;
    for (;;) {
      let query = db.from("campaigns").select("id,snapshot").eq("workspace", owner)
        .is("snapshot->>deletedAt", null).order("id").limit(batch);
      if (cursor) query = query.gt("id", cursor);
      const result = await query;
      if (result.error) throw new Error("Could not load campaigns from Supabase.", { cause: result.error });
      campaigns.push(...result.data.map(({ snapshot }) => snapshot as Campaign));
      if (result.data.length < batch) break;
      cursor = result.data.at(-1)?.id;
    }
    return campaigns.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const entries = await readdir(dirname(statePath(owner, demoId))).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const campaigns = await Promise.all(entries.filter((name) => name.endsWith(".json"))
    .map((name) => localRead(owner, name.slice(0, -5))));
  return campaigns.filter((item): item is Campaign => Boolean(item && !item.deletedAt))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function loadCampaign(owner: string, id: string): Promise<Campaign | null> {
  if (db) {
    const result = await db.from("campaigns").select("snapshot").eq("workspace", owner).eq("id", id).maybeSingle();
    if (result.error) throw new Error("Could not read this campaign.", { cause: result.error });
    return result.data?.snapshot as Campaign ?? null;
  }
  return localRead(owner, id);
}

export async function readCampaign(owner: string, id: string): Promise<Campaign | null> {
  const campaign = await loadCampaign(owner, id);
  return campaign?.deletedAt ? null : campaign;
}

// Local operations are serialized inside the dev process. Supabase uses a database compare-and-swap.
const locks = new Map<string, Promise<boolean>>();

export async function saveCampaign(owner: string, campaign: Campaign, expected: number): Promise<boolean> {
  if (db) {
    const result = await db.rpc("save_studio_campaign", {
      p_workspace: owner, p_expected: expected, p_snapshot: campaign,
    });
    if (result.error) throw new Error("Could not save campaign changes.", { cause: result.error });
    return Boolean(result.data);
  }

  const path = statePath(owner, campaign.id);
  const previous = locks.get(path);
  const update = (async () => {
    await previous?.catch(() => false);
    const current = await localRead(owner, campaign.id);
    if ((current?.revision ?? -1) !== expected) return false;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path + ".pending", JSON.stringify(campaign), "utf8");
    await rename(path + ".pending", path);
    return true;
  })();

  locks.set(path, update);
  try { return await update; }
  finally { if (locks.get(path) === update) locks.delete(path); }
}

export async function ensureDemo(owner: string) {
  // A deleted sample still marks this workspace as initialized.
  if (!await loadCampaign(owner, demoId)) await saveCampaign(owner, seedCampaign(), -1);
}

export async function writeAsset(
  owner: string, campaignId: string, bytes: Buffer, extension: "jpg" | "png" | "html",
) {
  const key = [owner, campaignId, sha(bytes) + "." + extension].join("/");
  if (db) {
    const contentType = { jpg: "image/jpeg", png: "image/png", html: "text/html" }[extension];
    const result = await db.storage.from(bucket).upload(key, bytes, { contentType, upsert: true });
    if (result.error) throw new Error("Could not save a file in Supabase Storage.", { cause: result.error });
  } else {
    const path = join(localRoot, "files", ...key.split("/"));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  return key;
}

export async function readAsset(key: string): Promise<Buffer> {
  if (key.startsWith("/demo/")) return readFile(join(process.cwd(), "public", key));
  if (db) {
    const result = await db.storage.from(bucket).download(key);
    if (result.error) throw new Error("The file could not be read.");
    return Buffer.from(await result.data.arrayBuffer());
  }
  return readFile(join(localRoot, "files", ...key.split("/")));
}

export function assetUrl(key: string) {
  return key.startsWith("/demo/") ? key : "/api/assets/" + key;
}

export function toClient(campaign: Campaign): ClientCampaign {
  const { notes, revision, lockUntil, deletedAt, ...fields } = campaign;
  void notes; void revision; void lockUntil; void deletedAt;
  return {
    ...fields,
    assets: fields.assets.filter((item) => item.kind === "logo" || isCreativeAsset(item))
      .map((item) => ({ ...item, path: item.path ? assetUrl(item.path) : undefined })),
    variants: fields.variants.map((variant) => ({
      ...variant, image: assetUrl(variant.image), background: undefined,
    })),
  };
}

export function summarize(campaign: Campaign): CampaignSummary {
  const latest = campaign.variants.find((variant) => variant.id === campaign.approvedId) ?? campaign.variants.at(-1);
  return {
    id: campaign.id, url: campaign.url, domain: campaign.domain, mode: campaign.mode,
    stage: campaign.stage, status: campaign.status, updatedAt: campaign.updatedAt,
    name: campaign.brand?.name ?? campaign.domain, variantCount: campaign.variants.length,
    image: latest ? assetUrl(latest.image) : undefined, approvedId: campaign.approvedId,
  };
}
