// pdfprint.js
// Printing on iPad and iPhone. Their browsers stamp the page address on
// anything printed from a web page and offer no way to turn it off, so
// there openHtml() (js/menu.js) comes here instead: the server renders
// the page to a PDF (api/render-pdf.js) and the share sheet prints it.
// Sharing has to start from a tap, hence the panel with its button.
// Depends on: window.supabase

// iPadOS reports itself as a Mac; the touch points give it away.
function isAppleTouch() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

let pdfPrintRun = 0, pdfPrintFile = null, pdfPrintUrl = '';

// opts.toggles: [{ cls, label }] — checkboxes that add a class to the
// page's <body> and rebuild the PDF.
function openPdfPrint(html, opts) {
  closePdfPrint();
  const toggles = (opts && opts.toggles) || [];
  const title = ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'LVBC Print').split(' — ')[0];
  const el = document.createElement('div');
  el.id = 'pdfprint';
  el.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:16px;';
  el.innerHTML = '<div style="background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:12px;padding:20px;width:100%;max-width:360px;display:flex;flex-direction:column;gap:12px;">'
    + '<strong>Print</strong>'
    + toggles.map((t) => '<label style="display:flex;gap:8px;align-items:center;font-size:14px;"><input type="checkbox" data-cls="' + t.cls + '"> ' + t.label + '</label>').join('')
    + '<div id="pdfprint-status" style="font-size:13px;color:var(--sub);"></div>'
    + '<button id="pdfprint-share" class="btn btn-primary">Print / Share PDF</button>'
    + '<a id="pdfprint-open" class="btn btn-secondary" target="_blank" style="text-align:center;text-decoration:none;">Preview PDF</a>'
    + '<button id="pdfprint-close" class="btn btn-secondary">Close</button>'
    + '</div>';
  document.body.appendChild(el);
  const boxes = Array.from(el.querySelectorAll('input[data-cls]'));
  const build = () => {
    const cls = boxes.filter((b) => b.checked).map((b) => b.dataset.cls).join(' ');
    buildPdfPrint(cls ? html.replace('<body>', '<body class="' + cls + '">') : html, title);
  };
  boxes.forEach((b) => b.addEventListener('change', build));
  document.getElementById('pdfprint-close').addEventListener('click', closePdfPrint);
  document.getElementById('pdfprint-share').addEventListener('click', sharePdfPrint);
  build();
}

async function buildPdfPrint(html, title) {
  const run = ++pdfPrintRun;
  const status = document.getElementById('pdfprint-status');
  const share = document.getElementById('pdfprint-share');
  const open = document.getElementById('pdfprint-open');
  pdfPrintFile = null;
  status.textContent = 'Building the PDF… this can take a few seconds.';
  share.disabled = true;
  open.style.display = 'none';
  try {
    const { data: { session } } = await window.supabase.auth.getSession();
    const res = await fetch('/api/render-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session ? session.access_token : '') },
      body: JSON.stringify({ html }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json.error || 'Request failed (' + res.status + ')');
    }
    const blob = await res.blob();
    if (run !== pdfPrintRun) return; // closed, or rebuilt with other options
    pdfPrintFile = new File([blob], title.replace(/[\\/:*?"<>|]/g, '-') + '.pdf', { type: 'application/pdf' });
    if (pdfPrintUrl) URL.revokeObjectURL(pdfPrintUrl);
    pdfPrintUrl = URL.createObjectURL(pdfPrintFile);
    open.href = pdfPrintUrl;
    open.style.display = '';
    share.disabled = false;
    status.textContent = 'Ready. Tap Print / Share PDF, then choose Print.';
  } catch (e) {
    if (run !== pdfPrintRun) return;
    status.textContent = 'Could not build the PDF: ' + e.message;
  }
}

async function sharePdfPrint() {
  if (!pdfPrintFile) return;
  if (!navigator.canShare || !navigator.canShare({ files: [pdfPrintFile] })) { window.open(pdfPrintUrl, '_blank'); return; }
  try {
    await navigator.share({ files: [pdfPrintFile] });
  } catch (e) {
    const status = document.getElementById('pdfprint-status');
    if (e.name !== 'AbortError' && status) status.textContent = 'Sharing failed — tap Preview PDF and print from there.';
  }
}

function closePdfPrint() {
  pdfPrintRun++;
  pdfPrintFile = null;
  if (pdfPrintUrl) { URL.revokeObjectURL(pdfPrintUrl); pdfPrintUrl = ''; }
  const el = document.getElementById('pdfprint');
  if (el) el.remove();
}
