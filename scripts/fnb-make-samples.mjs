#!/usr/bin/env node
/**
 * Génère des bons de livraison FICTIFS pour tester l'application (fournisseurs et articles inventés).
 * Usage : npm run fnb:samples
 *  - samples/fnb/bl-boissons-leman.pdf     bon de livraison numérique (PDF)
 *  - samples/fnb/bl-alimentaire-photo.jpg  « photo » d'un bon (légèrement tournée)
 *  - samples/fnb/recap-livraisons.xlsx     récapitulatif Excel de 2 livraisons
 * Le PDF et la photo nécessitent Playwright (non inclus dans les dépendances du projet).
 */
import ExcelJS from "exceljs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

const OUT = new URL("../samples/fnb/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

const bl = ({ supplier, address, number, date, lines, footer }) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
body{font-family:Helvetica,Arial,sans-serif;font-size:12px;margin:36px;color:#111}
h1{font-size:20px;margin:0 0 4px}.row{display:flex;justify-content:space-between;margin-bottom:24px}
table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #999;padding:6px}th{background:#eee;text-align:left}
td.n{text-align:right}.small{color:#555;font-size:10px;margin-top:24px}</style></head><body>
<div class="row"><div><h1>${supplier}</h1>${address}</div>
<div><strong>BON DE LIVRAISON</strong><br>N° ${number}<br>Date : ${date}<br>Client : Magic Parc — F&amp;B<br>Rennaz (VD)</div></div>
<table><tr><th>Réf.</th><th>EAN</th><th>Désignation</th><th>Unité</th><th>Qté cmd</th><th>Qté livrée</th><th>Prix unit. CHF</th></tr>
${lines.map((l) => `<tr><td>${l.ref}</td><td>${l.ean ?? ""}</td><td>${l.desc}</td><td>${l.uom}</td><td class="n">${l.ordered}</td><td class="n">${l.qty}</td><td class="n">${l.price}</td></tr>`).join("")}
</table><p class="small">${footer}</p></body></html>`;

const boissons = bl({
  supplier: "Boissons du Léman SA (fictif)",
  address: "Route de l'Exemple 12<br>1800 Vevey",
  number: "BL-24518",
  date: "09.12.2026",
  footer: "Consigne harasses : 4 × 10.00 — Total HT 1'284.60 — TVA 8.1 % — Marchandise reçue en bon état.",
  lines: [
    { ref: "BL-COC33", ean: "5449000000996", desc: "Coca-Cola canette 33cl", uom: "pce", ordered: 240, qty: 240, price: "0.85" },
    { ref: "BL-FAN33", ean: "", desc: "Fanta Orange canette 33cl", uom: "pce", ordered: 120, qty: 96, price: "0.85" },
    { ref: "BL-HEN50", ean: "", desc: "Henniez bleue 50cl PET", uom: "pce", ordered: 144, qty: 144, price: "0.62" },
    { ref: "BL-RIV150", ean: "", desc: "Rivella rouge 1.5L", uom: "pce", ordered: 36, qty: 36, price: "2.10" },
    { ref: "BL-BIE33", ean: "", desc: "Bière blonde pression fût 20L", uom: "fût", ordered: 2, qty: 2, price: "118.00" },
    { ref: "BL-JUS20", ean: "", desc: "Jus de pomme 20cl verre", uom: "carton", ordered: 4, qty: 4, price: "14.40" },
  ],
});

const alimentaire = bl({
  supplier: "Alimentation Exemple Sàrl (fictif)",
  address: "Z.I. du Modèle 4<br>1844 Villeneuve",
  number: "A-7731",
  date: "10.12.2026",
  footer: "Chaîne du froid respectée — Température à la livraison : -19 °C.",
  lines: [
    { ref: "SUP-777", desc: "Frites surgelées 9mm 2.5kg", uom: "sachet", ordered: 10, qty: 10, price: "6.20" },
    { ref: "AE-1201", desc: "Pain hot-dog 60g", uom: "pce", ordered: 200, qty: 180, price: "0.32" },
    { ref: "AE-3305", desc: "Saucisse de veau 130g", uom: "kg", ordered: 8, qty: 8.4, price: "17.50" },
    { ref: "AE-9001", desc: "Ketchup seau 5kg", uom: "pce", ordered: 2, qty: 2, price: "11.90" },
  ],
});

try {
  // require() : trouve aussi une installation globale de Playwright (NODE_PATH).
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(boissons);
  await page.pdf({ path: `${OUT}bl-boissons-leman.pdf`, format: "A4" });
  // « Photo » : le bon sur un fond, légèrement tourné, comme pris à la tablette.
  await page.setViewportSize({ width: 1000, height: 700 });
  const style = alimentaire.match(/<style>.*?<\/style>/s)[0];
  const body = alimentaire.replace(/^.*?<body>/s, "").replace("</body></html>", "");
  await page.setContent(`<html><head><meta charset="utf-8">${style}</head><body style="margin:0;background:#8a7f72"><div id="ph" style="padding:40px;display:inline-block"><div style="background:#fbfaf6;padding:24px;width:820px;transform:rotate(-2deg);box-shadow:0 6px 20px #0006">${body}</div></div></body></html>`);
  await page.locator("#ph").screenshot({ path: `${OUT}bl-alimentaire-photo.jpg`, type: "jpeg", quality: 80 });
  await browser.close();
  console.log("✓ PDF et photo générés");
} catch (e) {
  console.warn("⚠ Playwright indisponible : PDF et photo non générés", e.message);
}

const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet("Livraisons décembre");
ws.addRow(["Fournisseur", "N° BL", "Date", "Référence", "Article", "Quantité", "Unité", "Prix unitaire"]);
const rows = [
  ["Boissons du Léman SA", "BL-24533", new Date("2026-12-11"), "BL-COC33", "Coca-Cola canette 33cl", 120, "pce", 0.85],
  ["Boissons du Léman SA", "BL-24533", new Date("2026-12-11"), "BL-HEN50", "Henniez bleue 50cl PET", 72, "pce", 0.62],
  ["Boissons du Léman SA", "BL-24533", new Date("2026-12-11"), "BL-SPR33", "Sprite canette 33cl", 48, "pce", 0.85],
  ["Glaces Exemple AG", "G-0091", new Date("2026-12-12"), "GL-VAN5", "Glace vanille bac 5L", 6, "bac", 21.5],
  ["Glaces Exemple AG", "G-0091", new Date("2026-12-12"), "GL-CHO5", "Glace chocolat bac 5L", 4, "bac", 21.5],
  ["Glaces Exemple AG", "G-0091", new Date("2026-12-12"), "GL-CON", "Cornets gaufrés (carton de 240)", 2, "carton", 38],
];
rows.forEach((r) => ws.addRow(r));
ws.getRow(1).font = { bold: true };
ws.columns.forEach((c) => (c.width = 22));
await wb.xlsx.writeFile(`${OUT}recap-livraisons.xlsx`);
console.log("✓ Excel généré");
