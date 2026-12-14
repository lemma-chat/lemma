// Generate the Play Store assets from the same mascot paths and font as the app.
// Run from the root after pnpm install and playwright install chromium.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { assets, render } from "../brand/generate.mjs";
const require = createRequire(
  new URL("../../apps/web/package.json", import.meta.url),
);
const { chromium } = require("@playwright/test");
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
await writeFile(
  path("play/icon.png"),
  render({ ...assets["icon.png"], size: 512 }),
);
const font = await readFile(
  path(
    "../../apps/web/node_modules/@fontsource-variable/onest/files/onest-latin-wght-normal.woff2",
  ),
);
const brand = await readFile(
  path("../../packages/tokens/src/mascot.ts"),
  "utf8",
);
const lem = JSON.parse(
  brand.split("export const mascot = ")[1].split(" as const;")[0],
);
const rects = (items) =>
  items
    .map(
      ([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`,
    )
    .join("");
const spark = '<path d="M9 0h4v6h3v3h6v4h-6v3h-3v6H9v-6H6v-3H0V9h6V6h3z"/>';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 500 },
  });
  await page.setContent(`<!doctype html><meta charset=utf-8><style>
 @font-face{font-family:Onest;src:url(data:font/woff2;base64,${font.toString("base64")});font-weight:100 900}
 body{margin:0;background:#164bef;color:white;overflow:hidden}
 main{display:flex;align-items:center;justify-content:center;gap:28px;width:1024px;height:500px}
 span{font:660 150px/1 Onest;letter-spacing:-.08em;margin-right:12px}
 .sky{position:absolute;inset:0;z-index:-1}
 </style><main>
 <svg class=sky width=1024 height=500 shape-rendering=crispEdges fill="#9abcff">
 ${[
   [114, 119, 0.65],
   [815, 73, 1],
   [901, 326, 0.55],
   [345, 370, 0.75],
   [76, 309, 0.4],
   [692, 385, 0.44],
 ]
   .map(
     ([x, y, s]) =>
       `<g transform="translate(${x} ${y}) scale(${s})">${spark}</g>`,
   )
   .join("")}
 <path fill="#3969f7" d="M0 424h72v-24h70v24h39v17h39v20h67v16h86v23H0zM1024 377h-61v28h-52v30h-55v14h-39v25H695v26h329z"/>
 <path fill="#648eff" d="M0 450h26v-17h62v18h60v20h33v15h45v14H0zM1024 429h-70v17h-27v18h-77v22h-26v14h200z"/>
 </svg>
 <svg width="153" height="149" viewBox="0 12 408 396" fill="white" shape-rendering="crispEdges"><path d="${lem.body}"/>${rects(lem.feet.regular)}<g fill="#164bef">${rects(lem.eyes)}</g></svg>
 <span>Lemma</span></main>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path("play/feature.png") });
} finally {
  await browser.close();
}
