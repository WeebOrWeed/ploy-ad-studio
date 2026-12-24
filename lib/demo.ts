import type { Asset, Brand, Campaign, Concept, Product } from "./types";

export const demoDomain = "loopycases.com";
export const demoUrl = "https://www.loopycases.com/";
export const demoId = "00000000-0000-4000-8000-000000000001";

const catalog = [
  ["raspberry-rose", "Raspberry Rose", "rose-5.jpg?v=1796749667"],
  ["cobalt", "Cobalt", "cobalt-2.jpg?v=1796676226"],
  ["gold-polka-dot", "Gold Polka Dot", "polka-2.jpg?v=1796741129"],
  ["midnight-stripes", "Midnight Stripes", "mid-stripe-1.jpg?v=1796740932"],
] as const;

export const demoAssets: Asset[] = [
  ...catalog.map(([id, label, file]): Asset => ({
    id,
    kind: "photo",
    label,
    url: "https://cdn.shopify.com/s/files/1/0199/7596/files/" + file,
    path: "/demo/" + id + ".jpg",
  })),
  {
    id: "loopy-logo", kind: "logo", label: "Loopy Cases store logo",
    url: "https://www.loopycases.com/cdn/shop/files/placeholder-logo.png?height=430&v=1725037200",
    path: "/demo/loopy-logo.png",
  },
];

export const demoProducts: Product[] = catalog.map(([id, name]) => ({
  id, name, url: demoUrl + "products/" + id,
  description: "Loopy phone case with a built-in grip loop.",
  assetIds: [id],
}));

export const demoBrand: Brand = {
  name: "Loopy Cases",
  domain: demoDomain,
  productLine: "Phone cases with a built-in grip loop",
  tone: "Playful, confident, relatable",
  audience: "Style-conscious shoppers who use their phone one-handed.",
  value: "A simple finger loop for a more secure, one-handed hold.",
  colors: ["#ee54a1", "#793189", "#24202b", "#fff0f7"],
  facts: [
    { text: "Cases feature a built-in finger loop for a more secure grip.", url: demoProducts[0].url },
    { text: "The Raspberry Rose design has a matching pink grip loop.", url: demoProducts[0].url },
  ],
  logoId: "loopy-logo",
};

export const demoConcept: Concept = {
  angle: "A better grip that still feels like you",
  headline: "Get a grip.\nMake it Loopy.",
  cta: "Shop Loopy Cases",
  caption: "A little loop changes everything.",
  photoId: "raspberry-rose",
  theme: "berry",
  scene: "A saturated fuchsia and deep plum editorial backdrop with soft directional lighting.",
};

export function seedCampaign(): Campaign {
  const now = new Date().toISOString();
  return {
    id: demoId, url: demoUrl, domain: demoDomain, mode: "demo",
    createdAt: now, updatedAt: now, revision: 0, stage: "review", status: "ready",
    brand: demoBrand, notes: [], products: demoProducts, assets: demoAssets,
    concept: demoConcept,
    variants: [{
      ...demoConcept, createdAt: now, id: demoId, image: "/demo/loopy-portrait.jpg",
    }],
  };
}

export function demoDirection(feedback: string, previous?: Concept): Concept {
  const source = previous ?? demoConcept;
  if (!feedback) return source;
  const lower = feedback.toLowerCase();
  const theme = /dark|moody|midnight/.test(lower) ? "midnight"
    : /bright|warm|light|cream|minimal/.test(lower) ? "daylight"
    : /pink|berry|fuchsia/.test(lower) ? "berry"
    : source.theme === "berry" ? "violet" : "berry";
  const photoId = /blue|cobalt/.test(lower) ? "cobalt"
    : /stripe/.test(lower) ? "midnight-stripes"
    : /polka|gold/.test(lower) ? "gold-polka-dot"
    : /pink|berry|rose/.test(lower) ? "raspberry-rose" : source.photoId;
  const headline = feedback.match(/headline\s*(?:to|:)?\s*["“]([^"”]+)["”]/i)?.[1]?.slice(0, 72)
    ?? (/short|minimal/.test(lower) ? "Hold on." : /grip|drop|benefit/.test(lower)
      ? "Less slip.\nMore style." : source.headline === demoConcept.headline ? "Your phone.\nIn good hands." : demoConcept.headline);
  const cta = feedback.match(/(?:cta|button)\s*(?:to|:)?\s*["“]([^"”]+)["”]/i)?.[1]?.slice(0, 26)
    ?? source.cta;
  return { ...source, theme, photoId, headline, cta, angle: "Refined around your feedback" };
}
