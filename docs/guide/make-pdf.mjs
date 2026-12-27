// Makes docs/driftline-guide.pdf from guide.html: node docs/guide/make-pdf.mjs
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(new URL('./guide.html', import.meta.url).href);
await page.pdf({ path: new URL('../driftline-guide.pdf', import.meta.url).pathname, format: 'A4', printBackground: true });
await page.screenshot({ path: '/tmp/claude-0/s/864626036678/scratchpad/guide-check.png', fullPage: true });
await browser.close();
