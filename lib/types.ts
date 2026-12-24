export type Asset = {
  id: string;
  kind: "page" | "photo" | "screenshot" | "logo" | "background" | "ad";
  url: string;
  path?: string;
  label: string;
};

export function isCreativeAsset(asset: Asset) {
  return asset.kind === "photo" || asset.kind === "screenshot";
}
export type Product = {
  id: string;
  name: string;
  url: string;
  description: string;
  assetIds: string[];
};
export type Brand = {
  name: string;
  domain: string;
  productLine: string;
  tone: string;
  audience: string;
  value: string;
  colors: string[];
  facts: { text: string; url: string }[];
  logoId?: string;
};
export type Concept = {
  angle: string;
  headline: string;
  cta: string;
  caption: string;
  photoId: string;
  theme: "berry" | "violet" | "daylight" | "midnight" | "brand";
  scene: string;
};
export type Variant = Concept & {
  id: string;
  parentId?: string;
  feedback?: string;
  image: string;
  background?: string;
  createdAt: string;
};
export type Stage = "collect" | "research" | "idea" | "generate" | "review" | "approved";
export type Campaign = {
  id: string;
  url: string;
  domain: string;
  mode: "demo" | "live";
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  stage: Stage;
  status: "ready" | "running" | "failed";
  revision: number;
  lockUntil?: number;
  error?: string;
  brand?: Brand;
  notes: { url: string; text: string }[];
  products: Product[];
  assets: Asset[];
  variants: Variant[];
  concept?: Concept;
  pendingFeedback?: string;
  parentId?: string;
  approvedId?: string;
  approvedAt?: string;
};
export type CampaignSummary = Pick<Campaign, "id" | "domain" | "url" | "mode" | "stage" | "status" | "updatedAt"> & {
  name: string;
  variantCount: number;
  image?: string;
  approvedId?: string;
};
export type ClientCampaign = Omit<Campaign, "notes" | "revision" | "lockUntil" | "deletedAt">;
export type StudioEvent =
  | { type: "progress"; message: string }
  | { type: "campaign"; campaign: ClientCampaign }
  | { type: "error"; message: string };
