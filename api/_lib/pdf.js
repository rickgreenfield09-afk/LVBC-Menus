// api/_lib/pdf.js
// Renders the app's print pages to PDF in headless Chromium, each at its
// own CSS page size. Shared by api/render-pdf.js (iPad/iPhone printing)
// and api/email-bingo-game.js. Any function importing this needs the
// chromium includeFiles entry in vercel.json.

import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

export const MAX_HTML_BYTES = 4 * 1024 * 1024;

// files: [{ filename, html }] -> [{ filename, pdf: Buffer }]
// While rendering, a page may only load fonts and our own Supabase
// files (logo, flier images, photos), and runs no scripts of its own.
export async function renderPdfs(files) {
  const allowedHosts = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', new URL(process.env.SUPABASE_URL).host]);
  const browser = await puppeteer.launch({
    args: await puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' }),
    defaultViewport: { width: 1280, height: 1600, deviceScaleFactor: 1 },
    executablePath: await chromium.executablePath(),
    headless: 'shell',
  });
  try {
    const out = [];
    for (const f of files) {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        const url = r.url();
        if (url.startsWith('data:') || url === 'about:blank') return r.continue();
        try { return allowedHosts.has(new URL(url).host) ? r.continue() : r.abort(); } catch (e) { return r.abort(); }
      });
      await page.setContent(f.html, { waitUntil: 'networkidle0', timeout: 45000 });
      await page.evaluate(() => document.fonts.ready);
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      out.push({ filename: f.filename, pdf: Buffer.from(pdf) });
      await page.close();
    }
    return out;
  } finally {
    await browser.close();
  }
}
