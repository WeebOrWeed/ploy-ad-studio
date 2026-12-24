import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { collectStore } from "./collector";
import { demoAssets, demoBrand, demoDirection, demoDomain, demoProducts, demoUrl } from "./demo";
import { generateBackground, planConcept, researchBrand } from "./gateway";
import { domainOf, publicAddress, storeUrl } from "./network";
import { makeVariant } from "./render";
import { listCampaigns, liveEnabled, readCampaign, saveCampaign, writeAsset } from "./storage";
import { isCreativeAsset, type Asset, type Campaign, type Concept, type Stage } from "./types";

const leaseMs = 300_000;
export const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";
const updated = (campaign: Campaign, patch: Partial<Campaign>): Campaign =>
  ({ ...campaign, ...patch, revision: campaign.revision + 1, updatedAt: new Date().toISOString() });

export async function createCampaign(owner: string, input: string, forceDemo: boolean) {
  let url: URL;
  try { url = storeUrl(forceDemo ? demoUrl : input); }
  catch { throw new Error("Enter a public HTTPS store or product URL."); }
  const domain = domainOf(url);
  const demo = forceDemo || (!liveEnabled && domain === demoDomain);
  if (!demo && !liveEnabled) throw new Error("Live store research needs Firecrawl, Supabase, and AI Gateway. Try the Loopy Cases demo.");
  if (!demo) await publicAddress(url);
  const previous = !demo ? (await listCampaigns(owner)).find((item) =>
    item.mode === "live" && item.domain === domain && item.brand && item.stage !== "research" &&
    item.assets.some(isCreativeAsset) &&
    (item.url === url.href || url.pathname === "/" || item.products.some((product) => new URL(product.url).pathname === url.pathname))) : undefined;
  const now = new Date().toISOString();
  const campaign: Campaign = {
    id: randomUUID(), url: url.href, domain, mode: demo ? "demo" : "live",
    createdAt: now, updatedAt: now, stage: previous ? "idea" : "collect", revision: 0, status: "ready",
    brand: previous?.brand, notes: previous?.notes ?? [], products: previous?.products ?? [],
    assets: previous?.assets.filter((asset) => asset.kind !== "ad" && asset.kind !== "background") ?? [], variants: [],
  };
  if (!await saveCampaign(owner, campaign, -1)) throw new Error("Could not start the campaign. Please try again.");
  return campaign;
}

export async function deleteCampaign(owner: string, id: string) {
  const campaign = await readCampaign(owner, id);
  if (!campaign) return;
  if (campaign.status === "running" && (campaign.lockUntil ?? 0) > Date.now()) {
    throw new Error("Wait for this campaign to finish updating before deleting it.");
  }
  if (await saveCampaign(owner, updated(campaign, { deletedAt: new Date().toISOString() }), campaign.revision)) return;
  if (await readCampaign(owner, id)) throw new Error("The campaign changed. Try deleting it again.");
}

export async function changeStage(
  owner: string, initial: Campaign, action: "step" | "fallback" | "edit",
  progress: (message: string) => void, copy?: Pick<Concept, "headline" | "cta">,
  requestedVariant?: string, expectedStage?: Stage,
) {
  if (expectedStage && initial.stage !== expectedStage) return initial;
  if (initial.status === "running" && (initial.lockUntil ?? 0) > Date.now()) return initial;
  if (action === "step" && (initial.stage === "review" || initial.stage === "approved")) return initial;
  if (action === "fallback" && (initial.stage !== "generate" || initial.status !== "failed")) return initial;
  if (action === "edit" && initial.stage !== "review") throw new Error("Open a draft in review to edit it.");
  const claim = updated(initial, { status: "running", lockUntil: Date.now() + leaseMs, error: undefined });
  if (!await saveCampaign(owner, claim, initial.revision)) return await readCampaign(owner, claim.id) ?? initial;

  try {
    let patch: Partial<Campaign>;
    if (action === "edit") {
      const selected = claim.variants.find((item) => item.id === requestedVariant) ?? claim.variants.at(-1);
      if (!selected || !copy) throw new Error("Select a draft to edit.");
      progress("Updating the headline and call to action");
      const concept: Concept = {
        angle: selected.angle, scene: selected.scene, photoId: selected.photoId, theme: selected.theme,
        caption: selected.caption, headline: copy.headline, cta: copy.cta,
      };
      const variant = await makeVariant(owner, { ...claim, parentId: selected.id, pendingFeedback: undefined },
        concept, randomUUID(), selected.background);
      patch = { variants: [...claim.variants, variant], concept, parentId: undefined, pendingFeedback: undefined,
        assets: [...claim.assets, { id: variant.id, kind: "ad", label: variant.headline, url: "", path: variant.image }] };
    } else {
      patch = await execute(owner, claim, progress, action === "fallback");
    }
    const result = updated(claim, { ...patch, status: "ready", lockUntil: undefined });
    if (await saveCampaign(owner, result, claim.revision)) return result;
  } catch (error) {
    console.error("Studio stage %s failed: %s", claim.stage, errorText(error));
    if (action === "edit") {
      await saveCampaign(owner, updated(claim, { status: "ready", lockUntil: undefined }), claim.revision);
      throw new Error("The text edit could not be rendered. Your previous creative is saved.");
    }
    const failed = updated(claim, { status: "failed", lockUntil: undefined, error: errorText(error) });
    if (await saveCampaign(owner, failed, claim.revision)) return failed;
  }
  return await readCampaign(owner, claim.id) ?? initial;
}

async function execute(owner: string, campaign: Campaign, progress: (message: string) => void, fallback: boolean): Promise<Partial<Campaign>> {
  const demo = campaign.mode === "demo";
  switch (campaign.stage) {
    case "collect":
      progress("Reading the website and looking for campaign imagery");
      return { ...(demo ? { assets: demoAssets, products: demoProducts, brand: demoBrand } :
        await collectStore(owner, campaign, progress)), stage: "research" };
    case "research":
      progress("Separating product facts from audience and voice signals");
      return { brand: demo ? demoBrand : await researchBrand(campaign), stage: "idea" };
    case "idea": {
      progress(campaign.pendingFeedback ? "Reworking the creative with your feedback" : "Choosing a selling point and reference image");
      const parent = campaign.variants.find((variant) => variant.id === campaign.parentId);
      const concept = demo ? demoDirection(campaign.pendingFeedback ?? "", parent) : await planConcept(campaign);
      return { concept, stage: "generate" };
    }
    case "generate": {
      if (!campaign.concept) throw new Error("The creative direction is missing.");
      const assets: Asset[] = [...campaign.assets];
      let background: string | undefined;
      if (!demo && !fallback) {
        const photo = campaign.assets.find((asset) => asset.id === campaign.concept?.photoId)?.path;
        if (!photo) throw new Error("The chosen reference image is unavailable.");
        progress("Generating a background from the reference image");
        let generated: Buffer;
        try {
          generated = await generateBackground(campaign, photo);
        } catch (error) {
          if (error && typeof error === "object" && "statusCode" in error &&
            [401, 402, 403].includes(Number(error.statusCode))) {
            throw new Error("AI Gateway denied image generation. Check your team's image model access or continue with the studio background.");
          }
          throw error;
        }
        const normalized = await sharp(generated, { limitInputPixels: 30_000_000 }).rotate().jpeg({ quality: 91 }).toBuffer();
        background = await writeAsset(owner, campaign.id, normalized, "jpg");
        assets.push({ id: randomUUID(), kind: "background", path: background, label: "Generated backdrop", url: "" });
      }
      progress("Compositing the store photo and typesetting your ad");
      const variant = await makeVariant(owner, campaign, campaign.concept, randomUUID(), background);
      assets.push({ id: variant.id, kind: "ad", label: variant.headline, url: "", path: variant.image });
      return { variants: [...campaign.variants, variant], assets, stage: "review", pendingFeedback: undefined, parentId: undefined };
    }
    default:
      return {};
  }
}

export async function reviewCampaign(owner: string, campaign: Campaign, action: "approve" | "feedback" | "reopen",
  variantId?: string, feedback?: string) {
  if (campaign.status === "running") throw new Error("Wait for the current update to finish.");
  let patch: Partial<Campaign>;
  if (action === "reopen") {
    if (campaign.stage !== "approved") return campaign;
    patch = { stage: "review", approvedId: undefined, approvedAt: undefined };
  } else {
    if (campaign.stage !== "review") throw new Error("This campaign is not in review.");
    const variant = campaign.variants.find((item) => item.id === variantId) ?? campaign.variants.at(-1);
    if (!variant) throw new Error("There is no draft to review.");
    patch = action === "approve"
      ? { stage: "approved", approvedId: variant.id, approvedAt: new Date().toISOString() }
      : { stage: "idea", parentId: variant.id, pendingFeedback: feedback };
  }
  const result = updated(campaign, { ...patch, status: "ready", error: undefined });
  if (await saveCampaign(owner, result, campaign.revision)) return result;
  return await readCampaign(owner, campaign.id) ?? campaign;
}
