import { Resvg } from "@resvg/resvg-js";
import { join } from "node:path";
import sharp from "sharp";
import { makePalette } from "./presentation";
import { readAsset, writeAsset } from "./storage";
import { isCreativeAsset, type Brand, type Campaign, type Concept, type Variant } from "./types";

export const width = 1080;
export const height = 1920;
const font = join(process.cwd(), "render-assets", "BarlowCondensed-ExtraBold.ttf");
const family = "Barlow Condensed";
const xml = (input: string) => input.replace(/[&<>"']/g, (value) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[value] ?? value);

function raster(svg: string) {
  return Buffer.from(new Resvg(svg, { font: { fontFiles: [font], defaultFontFamily: family, loadSystemFonts: false } })
    .render().asPng());
}

function text(copy: string, size: number, x: number, y: number, color: string, tracking = 0) {
  return '<text x="' + x + '" y="' + y + '" font-family="' + family + '" font-weight="800" font-size="' +
    size + '" letter-spacing="' + tracking + '" fill="' + color + '">' + xml(copy) + "</text>";
}

function headlineLines(copy: string) {
  return copy.trim().split(/\r?\n/).flatMap((line) => {
    const chunks: string[] = [];
    let current = "";
    for (const word of line.trim().split(/\s+/)) {
      if (current && current.length + word.length > 21) {
        chunks.push(current);
        current = word;
      } else current += current ? " " + word : word;
    }
    if (current) chunks.push(current);
    return chunks;
  });
}

export async function composeAd(photo: Buffer, brand: Brand, concept: Concept, generated?: Buffer) {
  const [dark, light, ink, accent] = makePalette(concept.theme, brand);
  const lines = headlineLines(concept.headline.toUpperCase());
  const maxLength = Math.max(1, ...lines.map((line) => Array.from(line).length));
  const fontSize = Math.min(155, 1700 / maxLength, 330 / Math.max(lines.length, 1));
  const lineHeight = fontSize * 0.91;
  const textEnd = 536;
  const photoTop = 600;
  const photoW = 960;
  const photoH = 1000;
  const box = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">';
  const atmosphere = raster(box +
    '<defs><linearGradient id="base" x2="1" y2="1"><stop stop-color="' + dark +
    '"/><stop offset="1" stop-color="' + light + '"/></linearGradient>' +
    '<radialGradient id="glow"><stop stop-color="' + light + '" stop-opacity=".82"/>' +
    '<stop offset="1" stop-color="' + light + '" stop-opacity="0"/></radialGradient></defs>' +
    '<path d="M0 0h1080v1920H0z" fill="url(#base)"/><ellipse cx="960" cy="529" rx="910" ry="540" fill="url(#glow)"/>' +
    '<g fill="none" stroke="' + accent + '" stroke-opacity=".16" stroke-width="2">' +
    '<circle cx="1050" cy="265" r="298"/><circle cx="1050" cy="265" r="322"/>' +
    '<circle cx="1050" cy="265" r="346"/><circle cx="1050" cy="265" r="370"/></g></svg>');

  const fade = raster(box +
    '<defs><linearGradient id="fade" x2="0" y2="1">' +
    '<stop stop-color="' + dark + '" stop-opacity=".88"/><stop offset=".42" stop-color="' + dark +
    '" stop-opacity=".35"/><stop offset=".73" stop-color="' + dark + '" stop-opacity=".38"/>' +
    '<stop offset="1" stop-color="' + dark + '" stop-opacity=".92"/></linearGradient></defs>' +
    '<path d="M0 0h1080v1920H0z" fill="url(#fade)"/></svg>');

  const frame = Buffer.from('<svg width="' + photoW + '" height="' + photoH +
    '"><rect width="100%" height="100%" rx="36" fill="#fff"/></svg>');
  const photograph = await sharp(photo).rotate().resize(photoW, photoH, { fit: "cover", position: "attention" }).toBuffer();
  const rounded = await sharp(photograph).ensureAlpha().composite([{ input: frame, blend: "dest-in" }]).png().toBuffer();
  const ctaWidth = Math.min(860, Math.max(360, 110 + concept.cta.length * 23));
  const captionSize = Math.min(45, 1550 / Math.max(concept.caption.length, 1));
  const overlay = raster(box +
    '<path d="M75 118 87 130 75 142 63 130Z" fill="' + accent + '"/>' +
    text(brand.name.toUpperCase().slice(0, 38), Math.min(39, 1350 / Math.max(brand.name.length, 1)), 104, 143, ink, 4) +
    '<path d="M64 193h952" stroke="' + accent + '" stroke-opacity=".45" stroke-width="2"/>' +
    lines.map((line, index) => text(line, fontSize, 59, textEnd - lineHeight * (lines.length - 1 - index), ink, -0.7)).join("") +
    text(concept.caption, captionSize, 62, 1692, ink, 0.1) +
    '<rect x="60" y="1751" rx="47" width="' + ctaWidth + '" height="108" fill="' + accent + '"/>' +
    text(concept.cta, Math.min(45, (ctaWidth - 105) / Math.max(concept.cta.length * 0.54, 1)), 103, 1819,
      concept.theme === "daylight" ? "#ffffff" : dark) +
    '<path d="M' + (ctaWidth + 6) + ' 1805h20m-8-8 8 8-8 8" fill="none" stroke="' +
    (concept.theme === "daylight" ? "#ffffff" : dark) + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>');

  const background = generated ? await sharp(generated, { limitInputPixels: 30_000_000 }).rotate()
    .resize(width, height, { fit: "cover" }).blur(20).toBuffer() : atmosphere;
  return sharp(background).composite([
    ...(generated ? [{ input: fade }] : []),
    { input: rounded, left: 60, top: photoTop },
    { input: overlay },
  ]).jpeg({ quality: 94, mozjpeg: true }).toBuffer();
}

export async function makeVariant(owner: string, campaign: Campaign, concept: Concept, id: string, background?: string): Promise<Variant> {
  const key = campaign.assets.find((asset) => asset.id === concept.photoId && isCreativeAsset(asset))?.path;
  if (!key || !campaign.brand) throw new Error("The reference image or brand kit is missing.");
  const [photo, scene] = await Promise.all([readAsset(key), background ? readAsset(background) : undefined]);
  const bytes = await composeAd(photo, campaign.brand, concept, scene);
  const image = await writeAsset(owner, campaign.id, bytes, "jpg");
  return {
    ...concept, id, image, background, createdAt: new Date().toISOString(),
    parentId: campaign.parentId, feedback: campaign.pendingFeedback,
  };
}
