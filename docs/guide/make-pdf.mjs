// Makes docs/driftline-guide.pdf from guide.html: node docs/guide/make-pdf.mjs
import { URL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(new URL('./guide.html', import.meta.url).href);
const path = fileURLToPath(new URL('../driftline-guide.pdf', import.meta.url));
await page.pdf({ path, format: 'A4', printBackground: true });
await browser.close();
