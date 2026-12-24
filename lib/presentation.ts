import type { Brand, Concept } from "./types";

export const stageNames = {
  collect: "Finding store assets",
  research: "Building the brand kit",
  idea: "Developing a creative direction",
  generate: "Rendering your portrait ad",
  review: "Ready for your review",
  approved: "Creative approved",
};

export const themes: Record<Concept["theme"], [string, string, string, string]> = {
  berry: ["#370c2c", "#72234f", "#ffebf6", "#ffd7ed"],
  violet: ["#241741", "#4e3675", "#f9edff", "#e7d5ff"],
  daylight: ["#e9d6bb", "#f9ede0", "#251915", "#401d32"],
  midnight: ["#101729", "#293651", "#f3f5ff", "#dce6ff"],
  brand: ["#241741", "#4e3675", "#f9edff", "#e7d5ff"],
};

export function makePalette(theme: Concept["theme"], brand: Brand) {
  if (theme !== "brand") return themes[theme];
  const color = brand.colors.find((hex) => /^#[a-f0-9]{6}$/i.test(hex));
  return color ? ["#201629", color, "#ffffff", "#f5edfa"] : themes.brand;
}
