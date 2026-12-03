// Screenshots each local, self-authored <svg> in diagrams.html at 3x scale (no network access needed).
// Usage: python scripts/diagrams.py <tmp>/diagrams.html && node scripts/render-diagrams.mjs <tmp>/diagrams.html docs/diagrams
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
const [HTML, OUT] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  const ctx = await browser.newContext({ deviceScaleFactor: 3, viewport: { width: 1200, height: 1000 } });
  await ctx.route(/^https?:/, (r) => r.abort()); // offline: block any network request
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(HTML).href);
  for (const id of await page.$$eval("svg[id]", (els) => els.map((e) => e.id))) {
    await page.locator(`#${id}`).screenshot({ path: `${OUT}/${id}.png` });
    console.log("rendered", id);
  }
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
