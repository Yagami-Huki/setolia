// Builds the SETOLIA user manual PDF from manual.md.
//
//   node build.mjs [output.pdf]
//
// - The version comes from buildspec.json ({{version}} in manual.md).
// - Uses an installed Chrome/Chromium through puppeteer-core (nothing is downloaded). Set CHROME_PATH to use
//   another browser.
// - Images are referenced relative to this folder (images/...).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { marked } from "marked";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const buildspec = JSON.parse(readFileSync(path.join(here, "..", "buildspec.json"), "utf8"));
const version = buildspec.version;
const output = path.resolve(process.argv[2] ?? path.join(here, "dist", `SETOLIA-manual-${version}.pdf`));

function findChrome() {
	const candidates = [
		process.env.CHROME_PATH,
		"/usr/bin/google-chrome",
		"/usr/bin/google-chrome-stable",
		"/usr/bin/chromium",
		"/usr/bin/chromium-browser",
		"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
		"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
		"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	];
	const found = candidates.find((p) => p && existsSync(p));
	if (!found) {
		throw new Error("Chrome/Chromium not found; set CHROME_PATH.");
	}
	return found;
}

const markdown = readFileSync(path.join(here, "manual.md"), "utf8").replaceAll("{{version}}", version);
const body = marked.parse(markdown);
const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>SETOLIA ユーザーマニュアル ${version}</title>
<base href="${pathToFileURL(here + path.sep).href}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap">
<link rel="stylesheet" href="style.css">
</head>
<body>
${body}
</body>
</html>`;

// Keep the intermediate HTML next to the PDF for previewing in a browser.
mkdirSync(path.dirname(output), { recursive: true });
const htmlPath = output.replace(/\.pdf$/i, ".html");
writeFileSync(htmlPath, html);

const browser = await puppeteer.launch({ executablePath: findChrome(), args: ["--allow-file-access-from-files"] });
try {
	const page = await browser.newPage();
	await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "networkidle0", timeout: 60000 });
	await page.evaluate(() => document.fonts.ready);
	const missing = await page.evaluate(() =>
		[...document.images].filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.getAttribute("src")),
	);
	if (missing.length > 0) {
		throw new Error(`Images not found: ${missing.join(", ")}`);
	}
	await page.pdf({
		path: output,
		format: "A4",
		printBackground: true,
		preferCSSPageSize: true,
		displayHeaderFooter: true,
		headerTemplate: "<span></span>",
		footerTemplate: `<div style="width:100%;font-size:8pt;color:#3d5a8a;padding:0 18mm;display:flex;justify-content:space-between;font-family:sans-serif;">
<span>SETOLIA ユーザーマニュアル ${version}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
	});
} finally {
	await browser.close();
}
console.log(`Wrote ${output}`);
