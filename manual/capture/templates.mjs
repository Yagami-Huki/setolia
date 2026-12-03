// Screenshots of the bundled templates for the manual, rendered by Chrome from the running SETOLIA server
// (OBS with the plugin must be running, with sample data in the dock). Called by capture.py.
//
//   node templates.mjs <port> <output dir> <template>...
//
// Adds the template's template.json CSS the way the browser source added by SETOLIA does, on a background
// that shows the (translucent) template.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const templatesDir = path.resolve(here, "..", "..", "data", "templates");
const [port, outDir, ...names] = process.argv.slice(2);

const backgrounds = { light: "#d9dfe8", dark: "#2b3240", simple: "#2b3240" };
const chrome = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

const browser = await puppeteer.launch({ executablePath: chrome });
try {
	for (const name of names) {
		const spec = JSON.parse(readFileSync(path.join(templatesDir, name, "template.json"), "utf8"));
		const page = await browser.newPage();
		await page.setViewport({ width: spec.width, height: spec.height, deviceScaleFactor: 1 });
		await page.goto(`http://127.0.0.1:${port}/templates/${name}/index.html`, { waitUntil: "networkidle0" });
		await page.addStyleTag({ content: `${spec.css ?? ""}\nhtml { background: ${backgrounds[name] ?? "#2b3240"}; }` });
		await page.evaluate(() => document.fonts.ready);
		await new Promise((r) => setTimeout(r, 1500)); // data arrives over /ws
		const file = path.join(outDir, `template-${name}.png`);
		await page.screenshot({ path: file });
		console.log(`  wrote ${file}`);
		await page.close();
	}
} finally {
	await browser.close();
}
