// api/render-pdf.js
// Vercel serverless function (Node runtime). Any staff.
// Turns one of the app's print pages into a PDF. iPad and iPhone Safari
// stamp the page address on anything they print from a web page, with no
// setting to turn it off; printing a PDF adds nothing (js/pdfprint.js).
//
// Requires SUPABASE_URL, SUPABASE_ANON_KEY. Needs the npm deps in
// package.json and the includeFiles entry in vercel.json.

import { requireStaff } from './_lib/spotify.js';
import { renderPdfs, MAX_HTML_BYTES } from './_lib/pdf.js';

const CHUNK = 256 * 1024;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return res.status(500).json({ error: 'Missing Supabase env vars.' });
  if (!(await requireStaff(req, res))) return;

  const html = (req.body || {}).html;
  if (typeof html !== 'string' || !html.startsWith('<!DOCTYPE html>')) return res.status(400).json({ error: 'Missing page' });
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) return res.status(413).json({ error: 'This print is too large to turn into a PDF. Print fewer at a time.' });

  try {
    const [{ pdf }] = await renderPdfs([{ filename: 'print.pdf', html }]);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    // Sent in pieces: a streamed response isn't held to the 4.5 MB body limit.
    for (let i = 0; i < pdf.length; i += CHUNK) res.write(pdf.subarray(i, i + CHUNK));
    return res.end();
  } catch (e) {
    return res.status(500).json({ error: e.message || String(e) });
  }
}
