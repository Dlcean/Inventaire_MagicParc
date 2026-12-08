// Génère les icônes PWA aux couleurs Magic Parc : npm run icons
import sharp from "sharp";
import { mkdirSync } from "node:fs";

mkdirSync("public/icons", { recursive: true });

const svg = (size, pad) => {
  const r = size * 0.22;
  const inner = size - pad * 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${pad ? 0 : r}" fill="#002f29"/>
  <g transform="translate(${pad} ${pad}) scale(${inner / 100})">
    <rect x="18" y="30" width="64" height="50" rx="8" fill="#2a7e74"/>
    <rect x="18" y="30" width="64" height="14" rx="6" fill="#7db8b4"/>
    <rect x="40" y="50" width="20" height="8" rx="4" fill="#bddad5"/>
    <text x="50" y="25" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="17" fill="#bddad5">MP</text>
  </g>
</svg>`);
};

const out = [
  ["icon-192.png", 192, 0],
  ["icon-512.png", 512, 0],
  ["icon-maskable-512.png", 512, 80],
  ["apple-touch-icon.png", 180, 14],
];
for (const [name, size, pad] of out) {
  await sharp(svg(size, pad)).png().toFile(`public/icons/${name}`);
}
await sharp(svg(48, 0)).png().toFile("app/icon.png");
console.log("✓ Icônes générées");
