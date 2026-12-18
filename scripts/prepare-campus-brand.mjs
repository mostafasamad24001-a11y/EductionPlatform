/**
 * Derive small web assets from the supplied Campus sheets.
 * Run after background removal has produced the two transparent source PNGs.
 * Originals remain unchanged. No generated replacement logo is used.
 */
import { execFileSync } from "node:child_process";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";

const brand = "apps/web/public/brand";
const fonts = "apps/web/public/fonts";
await mkdir(brand, { recursive: true });
await mkdir(fonts, { recursive: true });
const image = (...args) => execFileSync("magick", args);
const source = "assets/branding-source/campus-logo-transparent.png";
const arabic = "assets/branding-source/campus-logo-ar-transparent.png";
const inverse = ["-channel", "RGB", "-fx", "r < 0.45 && g > r*1.12 && b < g*1.2 ? 0.98 : u", "+channel"];
image(source, "-trim", "+repage", "-strip", `${brand}/campus-logo.png`);
image(arabic, "-trim", "+repage", "-strip", `${brand}/campus-logo-ar.png`);
image(source, ...inverse, "-trim", "+repage", "-strip", `${brand}/campus-logo-light.png`);
image(arabic, ...inverse, "-trim", "+repage", "-strip", `${brand}/campus-logo-ar-light.png`);
image(source, "-crop", "205x138+26+0", "+repage", "-trim", "+repage", "-strip", `${brand}/campus-mark.png`);
image(`${brand}/campus-mark.png`, ...inverse, "-strip", `${brand}/campus-mark-light.png`);
image("-size", "192x192", "gradient:#0E7A6A-#073b34",
  "(", `${brand}/campus-mark-light.png`, "-resize", "154x130>", ")",
  "-gravity", "center", "-composite", "-strip", `${brand}/campus-app-icon.png`);
image(`${brand}/campus-app-icon.png`, "-resize", "180x180", `${brand}/apple-touch-icon.png`);
image(`${brand}/campus-app-icon.png`, "-resize", "64x64", `${brand}/favicon.png`);

// Keep only the required language subsets. We host all files ourselves so
// visiting the app does not contact Google Fonts or another font provider.
const css = await readFile("assets/branding-source/campus-fonts-modern.css", "utf8");
const blocks = [...css.matchAll(/\/\* ([\w-]+) \*\/\s*(@font-face\s*\{[\s\S]*?\})/g)];
const downloads = [];
for (const [, subset, block] of blocks) {
  const family = block.match(/font-family: '([^']+)'/)?.[1];
  if (!family || !["arabic", "latin", "latin-ext"].includes(subset)) continue;
  const remote = block.match(/url\((https:[^)]+)\)/)?.[1];
  const filename = `${family.toLowerCase()}-${subset}.woff2`;
  const response = await fetch(remote);
  if (!response.ok) throw new Error(`Failed to download ${filename}: ${response.status}`);
  await writeFile(`${fonts}/${filename}`, Buffer.from(await response.arrayBuffer()));
  downloads.push(filename);
}
await copyFile("assets/branding-source/Cairo-OFL.txt", `${fonts}/Cairo-OFL.txt`);
await copyFile("assets/branding-source/Inter-OFL.txt", `${fonts}/Inter-OFL.txt`);
console.log("Prepared supplied logos and licensed font subsets:", downloads);
