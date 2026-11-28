// menu.js
// Screen: #screen-menu (sub-tabs: Tap List, Wine & N/A, Menu Generator)
// Ported from the standalone "LVBC — Beers & Menus" MVP onto the staff
// panel's Supabase client + auth. Browsing is available to any signed-in
// staff; add/edit/retire/upload controls only render for
// window.currentStaff.role === 'admin' (also enforced by RLS on beers
// and wine_menu — see supabase/schema.sql).
// Depends on: window.supabase, toast()

function isMenuAdmin() {
  return !!(window.currentStaff && window.currentStaff.role === 'admin');
}

function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function parseCurrency(id) {
  const v = document.getElementById(id).value.replace(/[^0-9.]/g, '');
  return v ? parseFloat(v) : null;
}

let beers = [], selBeer = null, beerEditMode = false, beerFilter = 'active';
let wines = [], selWine = null, wineEditMode = false, wineFilter = 'active';
let beerImgFile = null, beerImgUrl = null;
let labelBeerList = [], labelSelected = {};

// ── ENTRY / TABS ───────────────────────────────────────────
function loadMenu() {
  const admin = isMenuAdmin();
  document.getElementById('beer-form-col').style.display = admin ? '' : 'none';
  document.getElementById('wine-form-col').style.display = admin ? '' : 'none';
  document.getElementById('coffee-form-col').style.display = admin ? '' : 'none';
  document.getElementById('coffee-recipe-form-col').style.display = admin ? '' : 'none';
  loadBeers();
}

function setMenuTab(tab, btn) {
  document.querySelectorAll('#screen-menu > .sub-tabs .sub-tab').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('#screen-menu > .sub-sec').forEach((s) => s.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('menutab-' + tab).classList.add('active');
  if (tab === 'taplist') { cancelWineEdit(); cancelCoffeeEdit(); cancelRecipeEdit(); loadBeers(); }
  if (tab === 'wine') { cancelBeerEdit(); cancelCoffeeEdit(); cancelRecipeEdit(); loadWines(); }
  if (tab === 'coffee') { cancelBeerEdit(); cancelWineEdit(); loadCoffeeMenu(); loadRecipes(); loadCoffeeGuide(); }
  if (tab === 'gen') { cancelBeerEdit(); cancelWineEdit(); cancelCoffeeEdit(); cancelRecipeEdit(); }
}

function setCoffeeSubTab(tab, btn) {
  document.querySelectorAll('#menutab-coffee > .sub-tabs .sub-tab').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('#menutab-coffee > .sub-sec').forEach((s) => s.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('coffeetab-' + tab).classList.add('active');
}

// ── BEERS: TAP LIST ────────────────────────────────────────
async function loadBeers() {
  const el = document.getElementById('beer-list');
  el.innerHTML = '<div class="loading">Loading...</div>';
  const { data, error } = await window.supabase.from('beers').select('*').order('category', { ascending: true }).order('name', { ascending: true });
  if (error) { el.innerHTML = '<div class="loading">Error: ' + escHtml(error.message) + '</div>'; return; }
  beers = data || [];
  renderBeers();
}

function setBeerFilter(status) {
  beerFilter = status;
  document.getElementById('bf-current').classList.toggle('active', status === 'active');
  document.getElementById('bf-retired').classList.toggle('active', status === 'archived');
  selBeer = null;
  renderBeers();
}

// "Off" = temporarily out of stock: hidden from every generated menu
// (they all filter status = 'active') but not retired, so it stays in
// the Current list and can be flipped back on with one click.
function offBadge(item) {
  return item.status === 'off' ? ' <span class="badge badge-amber">Off</span>' : '';
}

function setMenuOffButton(prefix, saveBtnId, item, name, table, reload) {
  const old = document.getElementById(prefix + '-off-btn');
  if (old) old.remove();
  if (item.status === 'archived') return;
  const isOff = item.status === 'off';
  const btn = document.createElement('button');
  btn.id = prefix + '-off-btn';
  btn.className = 'btn btn-sm ' + (isOff ? 'btn-success' : 'btn-secondary');
  btn.textContent = isOff ? 'Turn On' : 'Turn Off';
  btn.addEventListener('click', async () => {
    const { error } = await window.supabase.from(table).update({ status: isOff ? 'active' : 'off' }).eq('id', item.id);
    if (error) { toast('Error: ' + error.message, true); return; }
    toast(name + (isOff ? ' is back on the menu' : ' turned off'));
    reload();
  });
  const save = document.getElementById(saveBtnId);
  save.parentNode.insertBefore(btn, save);
}

function makeBeerStatusBadge(b) {
  if (b.status === 'archived') return '<span class="badge badge-red">Retired</span>';
  if (b.status === 'off') return '<span class="badge badge-amber">Off</span>';
  return '<span style="font-size:11px;color:var(--muted)">Active</span>';
}

function renderBeers() {
  const el = document.getElementById('beer-list');
  const admin = isMenuAdmin();
  const list = beers.filter((b) => (beerFilter === 'archived' ? b.status === 'archived' : b.status !== 'archived'));
  if (!list.length) {
    el.innerHTML = '<div class="loading">' + (beerFilter === 'archived' ? 'No archived beers' : 'No active beers') + '</div>';
    return;
  }
  const order = ['Light & Lager', 'Ales & IPAs', 'Strong & Specialty', 'Dark', 'Guest Tap', 'Non-Alcoholic', 'Uncategorized'];
  const cats = {};
  list.forEach((b) => {
    const c = b.category || 'Uncategorized';
    (cats[c] = cats[c] || []).push(b);
  });
  let rows = '';
  order.forEach((cat) => {
    if (!cats[cat]) return;
    rows += '<tr><td colspan="5" style="background:var(--raised);font-size:10px;font-family:\'DM Mono\',monospace;color:var(--muted);letter-spacing:2px;text-transform:uppercase;padding:6px 16px">' + escHtml(cat) + '</td></tr>';
    cats[cat].forEach((b) => {
      const sel = b.id === selBeer;
      rows += '<tr style="cursor:' + (admin ? 'pointer' : 'default') + (sel ? ';background:rgba(42,184,166,0.06)' : '') + '"' + (admin ? ' onclick="pickBeer(\'' + b.id + '\')"' : '') + '>'
        + '<td style="font-family:\'DM Mono\',monospace;font-size:11px;color:var(--muted)">' + escHtml(b.ref_id || '') + '</td>'
        + '<td style="font-weight:500' + (sel ? ';color:var(--teal)' : '') + '">' + escHtml(b.name) + '</td>'
        + '<td style="font-size:12px;color:var(--sub)">' + escHtml(b.style || '') + '</td>'
        + '<td style="font-family:\'DM Mono\',monospace;font-size:12px">' + (b.abv ? b.abv + '%' : '') + '</td>'
        + '<td>' + makeBeerStatusBadge(b) + '</td></tr>';
    });
  });
  el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>#</th><th>Name</th><th>Style</th><th>ABV</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function pickBeer(id) {
  if (!isMenuAdmin()) return;
  selBeer = id;
  renderBeers();
  const b = beers.find((x) => x.id === id);
  if (b) loadBeerIntoForm(b);
}

function loadBeerIntoForm(b) {
  beerEditMode = true;
  selBeer = b.id;
  document.getElementById('bn-form-label').textContent = 'Edit Beer';
  document.getElementById('btn-save-beer').textContent = 'Save Changes';
  document.getElementById('bn-cancel-edit').style.visibility = 'visible';
  document.getElementById('bn-name').value = b.name || '';
  document.getElementById('bn-style').value = b.style || '';
  document.getElementById('bn-abv').value = b.abv != null ? b.abv : '';
  document.getElementById('bn-price').value = b.price != null ? Number(b.price).toFixed(2) : '';
  const catSel = document.getElementById('bn-cat');
  catSel.value = b.category || '';
  document.getElementById('bn-desc').value = b.description || '';
  document.getElementById('bn-longdesc').value = b.long_description || '';
  setBeerImagePreview(b.image_url || null);
  beerPills = Array.isArray(b.badges) ? b.badges.slice() : [];
  document.getElementById('bn-collab').value = b.collab_partner || '';
  renderBeerPills();

  const old = document.getElementById('bn-archive-btn');
  if (old) old.remove();
  const abtn = document.createElement('button');
  abtn.id = 'bn-archive-btn';
  if (b.status !== 'archived') {
    abtn.className = 'btn btn-sm btn-danger';
    abtn.textContent = 'Retire Beer';
    abtn.addEventListener('click', () => retireBeer(b.id, b.name));
  } else {
    abtn.className = 'btn btn-sm btn-success';
    abtn.textContent = 'Restore to Tap';
    abtn.addEventListener('click', () => restoreBeer(b.id, b.name));
  }
  document.getElementById('btn-save-beer').parentNode.insertBefore(abtn, document.getElementById('btn-save-beer'));
  setMenuOffButton('bn', 'btn-save-beer', b, b.name, 'beers', () => { cancelBeerEdit(); loadBeers(); });
  document.getElementById('bn-name').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function cancelBeerEdit() {
  beerEditMode = false;
  selBeer = null;
  const label = document.getElementById('bn-form-label');
  if (!label) return;
  label.textContent = 'Add New Beer';
  document.getElementById('btn-save-beer').textContent = 'Add Beer to Tap List';
  document.getElementById('bn-cancel-edit').style.visibility = 'hidden';
  ['bn-name', 'bn-style', 'bn-abv', 'bn-price'].forEach((id) => { document.getElementById(id).value = ''; });
  document.getElementById('bn-desc').value = '';
  document.getElementById('bn-longdesc').value = '';
  document.getElementById('bn-cat').value = '';
  beerPills = [];
  document.getElementById('bn-collab').value = '';
  renderBeerPills();
  clearBeerImage();
  const old = document.getElementById('bn-archive-btn');
  if (old) old.remove();
  const offBtn = document.getElementById('bn-off-btn');
  if (offBtn) offBtn.remove();
  if (beers.length) renderBeers();
}

async function saveBeer() {
  const name = document.getElementById('bn-name').value.trim();
  if (!name) { beerAlert('Name required', true); return; }
  const cat = document.getElementById('bn-cat').value;
  if (!cat) { beerAlert('Category required', true); return; }

  const payload = {
    name,
    style: document.getElementById('bn-style').value.trim() || null,
    abv: parseFloat(document.getElementById('bn-abv').value) || null,
    price: parseCurrency('bn-price'),
    description: document.getElementById('bn-desc').value.trim() || null,
    long_description: document.getElementById('bn-longdesc').value.trim() || null,
    category: cat,
    badges: beerPills.slice(),
    collab_partner: beerPills.includes('collab') ? (document.getElementById('bn-collab').value.trim() || null) : null,
  };

  try {
    let savedId = selBeer;
    if (beerEditMode && selBeer) {
      const { error } = await window.supabase.from('beers').update(payload).eq('id', selBeer);
      if (error) throw error;
    } else {
      payload.status = 'active';
      const { data, error } = await window.supabase.from('beers').insert(payload).select().single();
      if (error) throw error;
      savedId = data.id;
    }
    if (beerImgFile && savedId) {
      const imgUrl = await uploadBeerImage(savedId);
      await window.supabase.from('beers').update({ image_url: imgUrl }).eq('id', savedId);
    } else if (beerImgUrl === null && beerEditMode && selBeer) {
      await window.supabase.from('beers').update({ image_url: null }).eq('id', selBeer);
    }
    toast(name + (beerEditMode ? ' updated' : ' added'));
    cancelBeerEdit();
    await loadBeers();
  } catch (e) {
    beerAlert('Error: ' + e.message, true);
  }
}

async function retireBeer(id, name) {
  if (!confirm('Retire ' + name + '? Can be restored later.')) return;
  const { error } = await window.supabase.from('beers').update({ status: 'archived' }).eq('id', id);
  if (error) { toast('Error retiring beer', true); return; }
  toast(name + ' retired');
  cancelBeerEdit();
  setBeerFilter('active');
  await loadBeers();
}

async function restoreBeer(id, name) {
  if (!confirm('Restore ' + name + ' to tap list?')) return;
  const { error } = await window.supabase.from('beers').update({ status: 'active' }).eq('id', id);
  if (error) { toast('Error restoring beer', true); return; }
  toast(name + ' restored');
  cancelBeerEdit();
  setBeerFilter('active');
  await loadBeers();
}

function beerAlert(msg, isError) {
  const el = document.getElementById('beer-alert');
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(224,82,82,0.15)' : 'rgba(42,184,166,0.15)';
  el.style.border = '1px solid ' + (isError ? 'var(--red)' : 'var(--teal)');
  el.style.color = isError ? 'var(--red)' : 'var(--teal)';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

// ── BEER PHOTO (Supabase Storage, bucket "assets") ──────────
function setBeerImagePreview(url) {
  beerImgUrl = url;
  beerImgFile = null;
  const prev = document.getElementById('bn-img-preview');
  const clr = document.getElementById('bn-img-clear');
  const nm = document.getElementById('bn-img-name');
  if (url) {
    prev.innerHTML = '<img src="' + escHtml(url) + '" style="width:100%;height:100%;object-fit:cover;">';
    clr.style.display = '';
    nm.textContent = 'Current image';
  } else {
    prev.innerHTML = '<span style="font-size:10px;color:var(--muted);font-family:\'DM Mono\',monospace;">NO IMG</span>';
    clr.style.display = 'none';
    nm.textContent = '';
  }
}
function clearBeerImage() {
  beerImgFile = null;
  beerImgUrl = null;
  document.getElementById('bn-img-preview').innerHTML = '<span style="font-size:10px;color:var(--muted);font-family:\'DM Mono\',monospace;">NO IMG</span>';
  document.getElementById('bn-img-clear').style.display = 'none';
  document.getElementById('bn-img-name').textContent = '';
  document.getElementById('bn-img-file').value = '';
}
document.getElementById('bn-img-file').addEventListener('change', function () {
  const f = this.files[0];
  if (!f) return;
  beerImgFile = f;
  const r = new FileReader();
  r.onload = (e) => {
    beerImgUrl = e.target.result;
    document.getElementById('bn-img-preview').innerHTML = '<img src="' + e.target.result + '" style="width:100%;height:100%;object-fit:cover;">';
    document.getElementById('bn-img-clear').style.display = '';
    document.getElementById('bn-img-name').textContent = f.name;
  };
  r.readAsDataURL(f);
});
async function uploadBeerImage(beerId) {
  if (!beerImgFile) return beerImgUrl;
  const ext = beerImgFile.name.split('.').pop();
  const path = 'beers/' + beerId + '.' + ext;
  const { error } = await window.supabase.storage.from('assets').upload(path, beerImgFile, { upsert: true });
  if (error) throw new Error('Image upload failed: ' + error.message);
  return window.supabase.storage.from('assets').getPublicUrl(path).data.publicUrl;
}

// ── WINE & N/A ───────────────────────────────────────────────
async function loadWines() {
  const el = document.getElementById('wine-list');
  el.innerHTML = '<div class="loading">Loading...</div>';
  const { data, error } = await window.supabase.from('wine_menu').select('*');
  if (error) { el.innerHTML = '<div class="loading">Error: ' + escHtml(error.message) + '</div>'; return; }
  const groupOrder = { 'Wine by the Bottle': 0, 'Wine by the Glass': 1, 'N/A Beer': 2, 'N/A Options': 3 };
  wines = (data || []).sort((a, b) => {
    const ga = groupOrder[a.display_group] != null ? groupOrder[a.display_group] : 99;
    const gb = groupOrder[b.display_group] != null ? groupOrder[b.display_group] : 99;
    if (ga !== gb) return ga - gb;
    return (a.sort_order || 99) - (b.sort_order || 99);
  });
  renderWines();
}

function setWineFilterBtn(status) {
  wineFilter = status;
  document.getElementById('wf-active').classList.toggle('active', status === 'active');
  document.getElementById('wf-archived').classList.toggle('active', status === 'archived');
  selWine = null;
  renderWines();
}

function renderWines() {
  const el = document.getElementById('wine-list');
  const admin = isMenuAdmin();
  const list = wines.filter((w) => (wineFilter === 'archived' ? w.status === 'archived' : w.status !== 'archived'));
  if (!list.length) {
    el.innerHTML = '<div class="loading">' + (wineFilter === 'archived' ? 'No archived items' : 'No active items') + '</div>';
    return;
  }
  const groupOrder = ['Wine by the Bottle', 'Wine by the Glass', 'N/A Beer', 'N/A Options'];
  const groups = {};
  list.forEach((w) => { const g = w.display_group || 'Other'; (groups[g] = groups[g] || []).push(w); });
  let rows = '';
  groupOrder.forEach((grp) => {
    if (!groups[grp]) return;
    rows += '<tr><td colspan="5" style="background:var(--raised);font-size:10px;font-family:\'DM Mono\',monospace;color:var(--muted);letter-spacing:2px;text-transform:uppercase;padding:6px 16px">' + escHtml(grp) + '</td></tr>';
    groups[grp].forEach((w) => {
      const sel = w.id === selWine;
      rows += '<tr style="cursor:' + (admin ? 'pointer' : 'default') + (sel ? ';background:rgba(42,184,166,0.06)' : '') + '"' + (admin ? ' onclick="pickWine(\'' + w.id + '\')"' : '') + '>'
        + '<td style="font-weight:500' + (sel ? ';color:var(--teal)' : '') + '">' + escHtml(w.name) + offBadge(w) + '</td>'
        + '<td style="font-size:12px;color:var(--sub)">' + escHtml(w.winery || '') + '</td>'
        + '<td style="font-size:12px;color:var(--sub)">' + escHtml(w.type || '') + '</td>'
        + '<td style="font-family:\'DM Mono\',monospace;font-size:12px">' + (w.price_glass ? '$' + Number(w.price_glass).toFixed(2) : '') + '</td>'
        + '<td style="font-family:\'DM Mono\',monospace;font-size:12px">' + (w.price_bottle ? '$' + Number(w.price_bottle).toFixed(2) : '') + '</td></tr>';
    });
  });
  el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Name</th><th>Winery</th><th>Type</th><th>Glass/Unit</th><th>Bottle</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function getWineTypeValue() {
  const sel = document.getElementById('wn-type-sel');
  if (sel.value === '__other__') return document.getElementById('wn-type-other').value.trim();
  return sel.value || '';
}
function setWineTypeValue(val) {
  const sel = document.getElementById('wn-type-sel');
  const other = document.getElementById('wn-type-other');
  let found = false;
  for (let i = 0; i < sel.options.length; i++) {
    if (sel.options[i].text === val || sel.options[i].value === val) { found = true; sel.value = sel.options[i].value; break; }
  }
  if (found && sel.value !== '__other__') {
    other.style.display = 'none';
  } else if (val) {
    sel.value = '__other__';
    other.style.display = 'block';
    other.value = val;
  } else {
    sel.value = '';
    other.style.display = 'none';
  }
}
document.getElementById('wn-type-sel').addEventListener('change', function () {
  document.getElementById('wn-type-other').style.display = this.value === '__other__' ? 'block' : 'none';
  if (this.value !== '__other__') document.getElementById('wn-type-other').value = '';
});

function pickWine(id) {
  if (!isMenuAdmin()) return;
  selWine = id;
  renderWines();
  const w = wines.find((x) => x.id === id);
  if (w) loadWineIntoForm(w);
}

function loadWineIntoForm(w) {
  wineEditMode = true;
  selWine = w.id;
  document.getElementById('wn-form-label').textContent = 'Edit Item';
  document.getElementById('btn-save-wine').textContent = 'Save Changes';
  document.getElementById('wn-cancel-edit').style.visibility = 'visible';
  document.getElementById('wn-name').value = w.name || '';
  document.getElementById('wn-winery').value = w.winery || '';
  document.getElementById('wn-region').value = w.region || '';
  setWineTypeValue(w.type || '');
  document.getElementById('wn-cat').value = w.category || '';
  document.getElementById('wn-group').value = w.display_group || '';
  document.getElementById('wn-desc').value = w.description || '';
  document.getElementById('wn-pglass').value = w.price_glass != null ? Number(w.price_glass).toFixed(2) : '';
  document.getElementById('wn-pbottle').value = w.price_bottle != null ? Number(w.price_bottle).toFixed(2) : '';

  const old = document.getElementById('wn-archive-btn');
  if (old) old.remove();
  const abtn = document.createElement('button');
  abtn.id = 'wn-archive-btn';
  if (w.status !== 'archived') {
    abtn.className = 'btn btn-sm btn-danger';
    abtn.textContent = 'Archive Item';
    abtn.addEventListener('click', () => archiveWine(w.id, w.name));
  } else {
    abtn.className = 'btn btn-sm btn-success';
    abtn.textContent = 'Restore Item';
    abtn.addEventListener('click', () => restoreWine(w.id, w.name));
  }
  document.getElementById('btn-save-wine').parentNode.insertBefore(abtn, document.getElementById('btn-save-wine'));
  setMenuOffButton('wn', 'btn-save-wine', w, w.name, 'wine_menu', () => { cancelWineEdit(); loadWines(); });
  document.getElementById('wn-name').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function cancelWineEdit() {
  wineEditMode = false;
  selWine = null;
  const label = document.getElementById('wn-form-label');
  if (!label) return;
  label.textContent = 'Add Item';
  document.getElementById('btn-save-wine').textContent = 'Add to Menu';
  document.getElementById('wn-cancel-edit').style.visibility = 'hidden';
  ['wn-name', 'wn-winery', 'wn-region', 'wn-desc', 'wn-pglass', 'wn-pbottle'].forEach((id) => { document.getElementById(id).value = ''; });
  document.getElementById('wn-type-sel').value = '';
  document.getElementById('wn-type-other').style.display = 'none';
  document.getElementById('wn-type-other').value = '';
  document.getElementById('wn-cat').value = '';
  document.getElementById('wn-group').value = '';
  const old = document.getElementById('wn-archive-btn');
  if (old) old.remove();
  const offBtn = document.getElementById('wn-off-btn');
  if (offBtn) offBtn.remove();
  if (wines.length) renderWines();
}

async function saveWine() {
  const name = document.getElementById('wn-name').value.trim();
  const group = document.getElementById('wn-group').value;
  const missing = [];
  if (!name) missing.push('Name');
  if (!document.getElementById('wn-cat').value) missing.push('Category');
  if (!group) missing.push('Display Group');
  if (group === 'Wine by the Bottle' && parseCurrency('wn-pbottle') == null) missing.push('Bottle Price');
  else if (group && group !== 'Wine by the Bottle' && parseCurrency('wn-pglass') == null && parseCurrency('wn-pbottle') == null) missing.push('a Glass/Per Unit or Bottle Price');
  if (missing.length) { wineAlert('Required: ' + missing.join(', '), true); return; }
  const payload = {
    name,
    winery: document.getElementById('wn-winery').value.trim() || null,
    region: document.getElementById('wn-region').value.trim() || null,
    type: getWineTypeValue() || null,
    category: document.getElementById('wn-cat').value || null,
    display_group: document.getElementById('wn-group').value || null,
    description: document.getElementById('wn-desc').value.trim() || null,
    price_glass: parseCurrency('wn-pglass'),
    price_bottle: parseCurrency('wn-pbottle'),
  };
  try {
    if (wineEditMode && selWine) {
      const { error } = await window.supabase.from('wine_menu').update(payload).eq('id', selWine);
      if (error) throw error;
      toast(name + ' updated');
    } else {
      payload.status = 'active';
      const { error } = await window.supabase.from('wine_menu').insert(payload);
      if (error) throw error;
      toast(name + ' added');
    }
    cancelWineEdit();
    await loadWines();
  } catch (e) {
    wineAlert('Error: ' + e.message, true);
  }
}

function wineAlert(msg, isError) {
  const el = document.getElementById('wine-alert');
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(224,82,82,0.15)' : 'rgba(42,184,166,0.15)';
  el.style.border = '1px solid ' + (isError ? 'var(--red)' : 'var(--teal)');
  el.style.color = isError ? 'var(--red)' : 'var(--teal)';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

async function archiveWine(id, name) {
  // Archiving zeroes the linked inventory (database trigger), so say so first.
  const { data: linked } = await window.supabase.from('inventory_items').select('percent_remaining').eq('wine_menu_id', id);
  const stock = (linked || []).find((r) => r.percent_remaining > 0);
  const warning = stock ? ' It still has ' + stock.percent_remaining + '% in inventory, and archiving will zero out that remaining stock.' : '';
  if (!confirm('Archive ' + name + '?' + warning)) return;
  const { error } = await window.supabase.from('wine_menu').update({ status: 'archived' }).eq('id', id);
  if (error) { toast('Error', true); return; }
  toast(name + ' archived');
  cancelWineEdit();
  await loadWines();
}
async function restoreWine(id, name) {
  if (!confirm('Restore ' + name + ' to active?')) return;
  const { error } = await window.supabase.from('wine_menu').update({ status: 'active' }).eq('id', id);
  if (error) { toast('Error', true); return; }
  toast(name + ' restored');
  setWineFilterBtn('active');
  cancelWineEdit();
  await loadWines();
}

// ── COFFEE MENU (customer-facing) ───────────────────────────
let coffeeItems = [], selCoffeeItem = null, coffeeEditMode = false, coffeeFilter = 'active';

async function loadCoffeeMenu() {
  const el = document.getElementById('coffee-list');
  el.innerHTML = '<div class="loading">Loading...</div>';
  const { data, error } = await window.supabase.from('coffee_menu').select('*').order('sort_order', { ascending: true });
  if (error) { el.innerHTML = '<div class="loading">Error: ' + escHtml(error.message) + '</div>'; return; }
  coffeeItems = data || [];
  renderCoffeeMenu();
}

function setCoffeeFilter(status) {
  coffeeFilter = status;
  document.getElementById('cff-current').classList.toggle('active', status === 'active');
  document.getElementById('cff-retired').classList.toggle('active', status === 'archived');
  selCoffeeItem = null;
  renderCoffeeMenu();
}

function renderCoffeeMenu() {
  const el = document.getElementById('coffee-list');
  const admin = isMenuAdmin();
  const list = coffeeItems.filter((c) => (coffeeFilter === 'archived' ? c.status === 'archived' : c.status !== 'archived'));
  if (!list.length) {
    el.innerHTML = '<div class="loading">' + (coffeeFilter === 'archived' ? 'No archived items' : 'No active items') + '</div>';
    return;
  }
  const groups = {}, order = [];
  list.forEach((c) => { if (!groups[c.drink_name]) { groups[c.drink_name] = []; order.push(c.drink_name); } groups[c.drink_name].push(c); });
  let rows = '';
  order.forEach((name) => {
    rows += '<tr><td colspan="3" style="background:var(--raised);font-size:10px;font-family:\'DM Mono\',monospace;color:var(--muted);letter-spacing:2px;text-transform:uppercase;padding:6px 16px">' + escHtml(name) + '</td></tr>';
    groups[name].forEach((c) => {
      const sel = c.id === selCoffeeItem;
      rows += '<tr style="cursor:' + (admin ? 'pointer' : 'default') + (sel ? ';background:rgba(42,184,166,0.06)' : '') + '"' + (admin ? ' onclick="pickCoffeeItem(\'' + c.id + '\')"' : '') + '>'
        + '<td style="font-weight:500' + (sel ? ';color:var(--teal)' : '') + '">' + escHtml(c.drink_name) + '</td>'
        + '<td style="font-size:12px;color:var(--sub)">' + escHtml(c.size_label) + offBadge(c) + '</td>'
        + '<td style="font-family:\'DM Mono\',monospace;font-size:12px">$' + Number(c.price).toFixed(2) + '</td></tr>';
    });
  });
  el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Drink</th><th>Size</th><th>Price</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function pickCoffeeItem(id) {
  if (!isMenuAdmin()) return;
  selCoffeeItem = id;
  renderCoffeeMenu();
  const c = coffeeItems.find((x) => x.id === id);
  if (c) loadCoffeeItemIntoForm(c);
}

function loadCoffeeItemIntoForm(c) {
  coffeeEditMode = true;
  selCoffeeItem = c.id;
  document.getElementById('cf-form-label').textContent = 'Edit Menu Item';
  document.getElementById('btn-save-coffee').textContent = 'Save Changes';
  document.getElementById('cf-cancel-edit').style.visibility = 'visible';
  document.getElementById('cf-name').value = c.drink_name || '';
  document.getElementById('cf-size').value = c.size_label || '';
  document.getElementById('cf-price').value = c.price != null ? Number(c.price).toFixed(2) : '';
  document.getElementById('cf-desc').value = c.description || '';

  const old = document.getElementById('cf-archive-btn');
  if (old) old.remove();
  const abtn = document.createElement('button');
  abtn.id = 'cf-archive-btn';
  if (c.status !== 'archived') {
    abtn.className = 'btn btn-sm btn-danger';
    abtn.textContent = 'Retire Item';
    abtn.addEventListener('click', () => retireCoffeeItem(c.id, c.drink_name));
  } else {
    abtn.className = 'btn btn-sm btn-success';
    abtn.textContent = 'Restore Item';
    abtn.addEventListener('click', () => restoreCoffeeItem(c.id, c.drink_name));
  }
  document.getElementById('btn-save-coffee').parentNode.insertBefore(abtn, document.getElementById('btn-save-coffee'));
  setMenuOffButton('cf', 'btn-save-coffee', c, c.drink_name, 'coffee_menu', () => { cancelCoffeeEdit(); loadCoffeeMenu(); });
}

function cancelCoffeeEdit() {
  coffeeEditMode = false;
  selCoffeeItem = null;
  const label = document.getElementById('cf-form-label');
  if (!label) return;
  label.textContent = 'Add Menu Item';
  document.getElementById('btn-save-coffee').textContent = 'Add to Menu';
  document.getElementById('cf-cancel-edit').style.visibility = 'hidden';
  ['cf-name', 'cf-size', 'cf-price', 'cf-desc'].forEach((id) => { document.getElementById(id).value = ''; });
  const old = document.getElementById('cf-archive-btn');
  if (old) old.remove();
  const offBtn = document.getElementById('cf-off-btn');
  if (offBtn) offBtn.remove();
  if (coffeeItems.length) renderCoffeeMenu();
}

async function saveCoffeeItem() {
  const name = document.getElementById('cf-name').value.trim();
  const size = document.getElementById('cf-size').value.trim();
  if (!name) { coffeeAlert('Drink name required', true); return; }
  if (!size) { coffeeAlert('Size required', true); return; }
  const payload = {
    drink_name: name,
    size_label: size,
    price: parseCurrency('cf-price'),
    description: document.getElementById('cf-desc').value.trim() || null,
  };
  try {
    if (coffeeEditMode && selCoffeeItem) {
      const { error } = await window.supabase.from('coffee_menu').update(payload).eq('id', selCoffeeItem);
      if (error) throw error;
      toast(name + ' updated');
    } else {
      payload.status = 'active';
      const { error } = await window.supabase.from('coffee_menu').insert(payload);
      if (error) throw error;
      toast(name + ' added');
    }
    cancelCoffeeEdit();
    await loadCoffeeMenu();
  } catch (e) {
    coffeeAlert('Error: ' + e.message, true);
  }
}

function coffeeAlert(msg, isError) {
  const el = document.getElementById('coffee-alert');
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(224,82,82,0.15)' : 'rgba(42,184,166,0.15)';
  el.style.border = '1px solid ' + (isError ? 'var(--red)' : 'var(--teal)');
  el.style.color = isError ? 'var(--red)' : 'var(--teal)';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

async function retireCoffeeItem(id, name) {
  if (!confirm('Retire ' + name + '?')) return;
  const { error } = await window.supabase.from('coffee_menu').update({ status: 'archived' }).eq('id', id);
  if (error) { toast('Error', true); return; }
  toast(name + ' retired');
  cancelCoffeeEdit();
  setCoffeeFilter('active');
  await loadCoffeeMenu();
}
async function restoreCoffeeItem(id, name) {
  const { error } = await window.supabase.from('coffee_menu').update({ status: 'active' }).eq('id', id);
  if (error) { toast('Error', true); return; }
  toast(name + ' restored');
  cancelCoffeeEdit();
  setCoffeeFilter('active');
  await loadCoffeeMenu();
}

// ── COFFEE RECIPES (staff reference — never printed) ────────
let recipes = [], selRecipe = null, recipeEditMode = false;

async function loadRecipes() {
  const el = document.getElementById('recipe-list');
  el.innerHTML = '<div class="loading">Loading...</div>';
  const { data, error } = await window.supabase.from('coffee_recipes').select('*').order('sort_order', { ascending: true });
  if (error) { el.innerHTML = '<div class="loading">Error: ' + escHtml(error.message) + '</div>'; return; }
  recipes = data || [];
  renderRecipes();
}

function renderRecipes() {
  const el = document.getElementById('recipe-list');
  const admin = isMenuAdmin();
  if (!recipes.length) { el.innerHTML = '<div class="loading">No recipes yet</div>'; return; }
  const rows = recipes.map((r) => {
    const sel = r.id === selRecipe;
    return '<tr style="cursor:' + (admin ? 'pointer' : 'default') + (sel ? ';background:rgba(42,184,166,0.06)' : '') + '"' + (admin ? ' onclick="pickRecipe(\'' + r.id + '\')"' : '') + '>'
      + '<td style="font-weight:500' + (sel ? ';color:var(--teal)' : '') + '">' + escHtml(r.drink_name) + (r.size_label ? ' <span style="color:var(--sub);font-weight:400">(' + escHtml(r.size_label) + ')</span>' : '') + '</td>'
      + '<td style="font-size:12px;color:var(--sub)">' + escHtml(r.recipe) + '</td></tr>';
  }).join('');
  el.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Drink</th><th>Recipe</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function pickRecipe(id) {
  if (!isMenuAdmin()) return;
  selRecipe = id;
  renderRecipes();
  const r = recipes.find((x) => x.id === id);
  if (r) loadRecipeIntoForm(r);
}

function loadRecipeIntoForm(r) {
  recipeEditMode = true;
  selRecipe = r.id;
  document.getElementById('cr-form-label').textContent = 'Edit Recipe';
  document.getElementById('btn-save-recipe').textContent = 'Save Changes';
  document.getElementById('cr-cancel-edit').style.visibility = 'visible';
  document.getElementById('cr-name').value = r.drink_name || '';
  document.getElementById('cr-size').value = r.size_label || '';
  document.getElementById('cr-recipe').value = r.recipe || '';

  const old = document.getElementById('cr-delete-btn');
  if (old) old.remove();
  const dbtn = document.createElement('button');
  dbtn.id = 'cr-delete-btn';
  dbtn.className = 'btn btn-sm btn-danger';
  dbtn.textContent = 'Delete Recipe';
  dbtn.addEventListener('click', () => deleteRecipe(r.id, r.drink_name));
  document.getElementById('btn-save-recipe').parentNode.insertBefore(dbtn, document.getElementById('btn-save-recipe'));
}

function cancelRecipeEdit() {
  recipeEditMode = false;
  selRecipe = null;
  const label = document.getElementById('cr-form-label');
  if (!label) return;
  label.textContent = 'Add Recipe';
  document.getElementById('btn-save-recipe').textContent = 'Add Recipe';
  document.getElementById('cr-cancel-edit').style.visibility = 'hidden';
  ['cr-name', 'cr-size', 'cr-recipe'].forEach((id) => { document.getElementById(id).value = ''; });
  const old = document.getElementById('cr-delete-btn');
  if (old) old.remove();
  if (recipes.length) renderRecipes();
}

async function saveRecipe() {
  const name = document.getElementById('cr-name').value.trim();
  const recipeText = document.getElementById('cr-recipe').value.trim();
  if (!name) { recipeAlert('Drink name required', true); return; }
  if (!recipeText) { recipeAlert('Recipe required', true); return; }
  const payload = {
    drink_name: name,
    size_label: document.getElementById('cr-size').value.trim() || null,
    recipe: recipeText,
  };
  try {
    if (recipeEditMode && selRecipe) {
      const { error } = await window.supabase.from('coffee_recipes').update(payload).eq('id', selRecipe);
      if (error) throw error;
      toast(name + ' updated');
    } else {
      const { error } = await window.supabase.from('coffee_recipes').insert(payload);
      if (error) throw error;
      toast(name + ' added');
    }
    cancelRecipeEdit();
    await loadRecipes();
  } catch (e) {
    recipeAlert('Error: ' + e.message, true);
  }
}

function recipeAlert(msg, isError) {
  const el = document.getElementById('recipe-alert');
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = isError ? 'rgba(224,82,82,0.15)' : 'rgba(42,184,166,0.15)';
  el.style.border = '1px solid ' + (isError ? 'var(--red)' : 'var(--teal)');
  el.style.color = isError ? 'var(--red)' : 'var(--teal)';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

async function deleteRecipe(id, name) {
  if (!confirm('Delete the recipe for ' + name + '? This cannot be undone.')) return;
  const { error } = await window.supabase.from('coffee_recipes').delete().eq('id', id);
  if (error) { toast('Error', true); return; }
  toast('Recipe deleted');
  cancelRecipeEdit();
  await loadRecipes();
}

// ── COFFEE GUIDE (staff reference — single free-text document) ──
let coffeeGuideId = null;

async function loadCoffeeGuide() {
  const { data } = await window.supabase.from('coffee_guide').select('*').limit(1).maybeSingle();
  if (data) {
    coffeeGuideId = data.id;
    document.getElementById('cg-content').value = data.content || '';
  }
}

async function saveCoffeeGuide() {
  const content = document.getElementById('cg-content').value;
  const status = document.getElementById('coffee-guide-status');
  try {
    if (coffeeGuideId) {
      const { error } = await window.supabase.from('coffee_guide').update({ content, updated_at: new Date().toISOString() }).eq('id', coffeeGuideId);
      if (error) throw error;
    } else {
      const { data, error } = await window.supabase.from('coffee_guide').insert({ content }).select().single();
      if (error) throw error;
      coffeeGuideId = data.id;
    }
    status.textContent = 'Saved';
    setTimeout(() => { status.textContent = ''; }, 3000);
  } catch (e) {
    status.textContent = 'Error: ' + e.message;
  }
}

// ── MENU GENERATOR (print-ready HTML, opened in a new tab) ──
function fmtP(n) { return n ? '$' + Number(n).toFixed(2) : ''; }
function genStatus(msg) { const el = document.getElementById('gen-status'); if (el) el.textContent = msg; }
function openHtml(html, opts) {
  if (isAppleTouch()) { openPdfPrint(html, opts); return; }
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const FONT_LINK = '<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:ital,wght@0,300;0,400;0,600;0,700;1,300;1,400&display=swap" rel="stylesheet">';
const PRINT_RESET = '@media print{*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}@page{size:8.5in 11in;margin:0;}body{margin:0;}}';
const LOGO_URL = (window.LVBC_CONFIG.SUPABASE_URL || '') + '/storage/v1/object/public/assets/lvbc-logo.png';

async function fetchBeersForMenu() {
  const { data } = await window.supabase.from('beers').select('*').eq('status', 'active').order('name', { ascending: true });
  const rows = data || [];
  const CAT_ORDER = ['Light & Lager', 'Ales & IPAs', 'Strong & Specialty', 'Dark', 'Guest Tap', 'Non-Alcoholic'];
  rows.sort((a, b) => {
    let ai = CAT_ORDER.indexOf(a.category || ''); if (ai === -1) ai = 99;
    let bi = CAT_ORDER.indexOf(b.category || ''); if (bi === -1) bi = 99;
    if (ai !== bi) return ai - bi;
    return (a.name || '').localeCompare(b.name || '');
  });
  return rows;
}
async function fetchWinesForMenu() {
  const { data } = await window.supabase.from('wine_menu').select('*').eq('status', 'active').order('sort_order', { ascending: true });
  return data || [];
}

const BEER_BADGE_MAP = { new_release: { cls: 'badge-new', label: 'New' }, back_again: { cls: 'badge-back', label: 'Back Again' }, seasonal: { cls: 'badge-seasonal', label: 'Seasonal' }, limited: { cls: 'badge-limited', label: 'Limited Time' }, collab: { cls: 'badge-collab', label: 'Collaboration' }, lactose: { cls: 'badge-lactose', label: 'Contains Lactose' }, reduced_gluten: { cls: 'badge-gluten', label: 'Reduced gluten' }, wheat: { cls: 'badge-wheat', label: 'Contains Wheat' }, leaving_soon: { cls: 'badge-gone', label: 'Almost gone!' } };
// Pills offered in the beer form's dropdown, in the order they appear there. (Older 'limited' pills on existing beers are kept.)
const BEER_PILL_OPTIONS = ['new_release', 'back_again', 'collab', 'lactose', 'seasonal', 'reduced_gluten', 'wheat', 'leaving_soon'];
let beerPills = [];
function renderBeerPills() {
  const sel = document.getElementById('bn-pill-add');
  if (sel && sel.options.length <= 1) BEER_PILL_OPTIONS.forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = BEER_BADGE_MAP[k].label; sel.appendChild(o); });
  const collabEl = document.getElementById('bn-collab');
  if (collabEl) collabEl.style.display = beerPills.includes('collab') ? 'block' : 'none';
  const el = document.getElementById('bn-pill-list');
  if (!el) return;
  el.innerHTML = '';
  beerPills.forEach((k) => {
    const chip = document.createElement('span');
    chip.className = 'badge badge-teal';
    chip.style.cssText = 'cursor:pointer;';
    chip.title = 'Click to remove';
    chip.textContent = ((BEER_BADGE_MAP[k] || {}).label || k) + ' ✕';
    chip.addEventListener('click', () => { beerPills = beerPills.filter((x) => x !== k); renderBeerPills(); });
    el.appendChild(chip);
  });
}
function addBeerPill(sel) {
  const k = sel.value;
  sel.value = '';
  if (k && !beerPills.includes(k)) { beerPills.push(k); renderBeerPills(); }
}
renderBeerPills();

const TAP_CSS = PRINT_RESET + '*{box-sizing:border-box;margin:0;padding:0;}body{background:#ccc;font-family:\'Inter\',sans-serif;}.page{width:8.5in;height:11in;margin:0 auto;background:#ffffff;padding:0.35in 0.35in 0.3in 0.35in;display:flex;flex-direction:column;overflow:hidden;}.header{display:flex;align-items:center;border-bottom:2.5px solid #1a1410;padding-bottom:10px;margin-bottom:10px;flex-shrink:0;}.header-logo{width:58px;height:58px;object-fit:contain;flex-shrink:0;}.header-title{flex:1;font-family:\'Oswald\',sans-serif;font-size:38px;font-weight:700;letter-spacing:0.12em;color:#1a1410;text-align:center;line-height:1;text-transform:uppercase;}.menu-body{flex:1;display:flex;flex-direction:column;}.category-label{font-family:\'Oswald\',sans-serif;font-size:11px;font-weight:600;letter-spacing:0.15em;color:#8b3a1a;text-transform:uppercase;border-bottom:1.5px solid rgba(139,58,26,0.5);padding:3px 0;margin:9px 0 3px 0;flex-shrink:0;}.beer{display:grid;grid-template-columns:1fr 60px;align-items:center;gap:0 6px;padding:4px 0 3px 0;flex-shrink:0;}.beer+.beer{border-top:1px solid rgba(26,20,16,0.1);}.beer-text{display:flex;flex-direction:column;gap:2px;}.beer-line1{display:flex;align-items:center;flex-wrap:wrap;line-height:1;gap:4px;}.beer-name{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;letter-spacing:0.03em;color:#1a1410;text-transform:uppercase;line-height:1;flex-shrink:0;}.sep{font-size:13px;font-weight:700;color:#1a1410;margin:0 3px;flex-shrink:0;}.beer-style{font-family:\'Inter\',sans-serif;font-size:13px;font-style:italic;color:#3a3530;flex-shrink:0;}.beer-abv{font-family:\'Inter\',sans-serif;font-size:13px;font-weight:700;color:#1a1410;flex-shrink:0;}.badge{font-family:\'Inter\',sans-serif;font-size:7.5px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;border-radius:999px;white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;height:16px;padding:0 9px;}.badge-new{background:#E8724A;color:#fff;}.badge-back{background:#4A8C52;color:#fff;}.badge-seasonal{background:#94bde9;color:#1a3a5c;}.badge-limited{background:#94bde9;color:#1a3a5c;}.badge-collab{background:#4A2C6E;color:#fff;}.badge-lactose{background:#c0392b;color:#fff;}.badge-wheat{background:#c0392b;color:#fff;}.badge-gluten{background:#b8860b;color:#fff;}.badge-gone{background:#1a1410;color:#fff;}.beer-line2{font-family:\'Inter\',sans-serif;font-size:12px;font-weight:300;font-style:italic;color:#5a544e;line-height:1.3;}.beer-price{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;color:#1a1410;text-align:right;}.footer-cta{margin-top:auto;padding-top:10px;border-top:1px solid rgba(26,20,16,0.15);text-align:center;flex-shrink:0;font-family:\'Inter\',sans-serif;font-size:16px;font-weight:400;font-style:italic;color:#3a3530;}';
function tapBadgesHtml(badges, collabPartner) {
  return (badges || []).map((b) => {
    const m = BEER_BADGE_MAP[b];
    if (!m) return '';
    let label = m.label;
    if (b === 'collab' && collabPartner) label = m.label + ' · ' + escHtml(collabPartner);
    return '<span class="badge ' + m.cls + '">' + label + '</span>';
  }).join('');
}
function tapFullRow(b) {
  return '<div class="beer"><div class="beer-text"><div class="beer-line1">'
    + '<span class="beer-name">' + escHtml(b.name) + '</span>'
    + (b.style ? '<span class="sep">·</span><span class="beer-style">' + escHtml(b.style) + '</span>' : '')
    + (b.abv ? '<span class="beer-abv">· ' + b.abv + '% ABV</span>' : '')
    + tapBadgesHtml(b.badges, b.collab_partner) + '</div>'
    + (b.description ? '<div class="beer-line2">' + escHtml(b.description) + '</div>' : '') + '</div><div class="beer-price">' + fmtP(b.price) + '</div></div>';
}
function tapFullPage(body) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' + FONT_LINK + '<style>' + TAP_CSS + '</style></head><body>'
    + '<div class="page"><div class="header">' + '<img class="header-logo" src="' + LOGO_URL + '">' + '<div class="header-title">What\'s On Tap</div>' + '<img class="header-logo" src="' + LOGO_URL + '">' + '</div><div class="menu-body">' + body + '<div class="footer-cta">Follow us on Facebook and Instagram for upcoming events and beer releases!</div>' + '</div></div></body></html>';
}
async function genTapList() {
  genStatus('Fetching tap list...');
  try {
    const rows = await fetchBeersForMenu();
    const cats = {}, catOrder = [];
    rows.forEach((b) => { const c = b.category || 'Other'; if (!cats[c]) { cats[c] = []; catOrder.push(c); } cats[c].push(b); });
    let body = '';
    catOrder.forEach((cat) => { body += '<div class="category-label">' + escHtml(cat) + '</div>'; cats[cat].forEach((b) => { body += tapFullRow(b); }); });
    openHtml(tapFullPage(body));
    genStatus('Tap list generated — use Ctrl+P / Cmd+P to print.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const COFFEE_EXTRA_CSS = '.header-stack{flex:1;display:flex;flex-direction:column;align-items:center;}.header-stack .header-title{flex:none;}.header-subtitle{font-family:\'Inter\',sans-serif;font-size:12px;font-weight:600;letter-spacing:0.2em;color:#8b3a1a;text-transform:uppercase;margin-top:4px;}.coffee-cols{display:grid;grid-template-columns:1fr 1fr;gap:0 32px;flex:1;}.coffee-drink{margin-bottom:10px;}.coffee-drink-name{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;letter-spacing:0.03em;color:#1a1410;text-transform:uppercase;border-bottom:1.5px solid rgba(139,58,26,0.5);padding-bottom:2px;margin-bottom:3px;}.coffee-desc{font-family:\'Inter\',sans-serif;font-size:11px;font-style:italic;color:#5a544e;margin-bottom:4px;line-height:1.3;}.coffee-size-row{display:flex;justify-content:space-between;padding:2px 0;font-family:\'Inter\',sans-serif;font-size:13px;}.coffee-size-label{color:#3a3530;}.coffee-size-price{font-family:\'Oswald\',sans-serif;font-weight:700;color:#1a1410;}.coffee-footer{grid-column:1/-1;margin-top:14px;padding-top:12px;border-top:1px solid rgba(26,20,16,0.15);text-align:center;font-family:\'Inter\',sans-serif;}.coffee-footer-title{font-family:\'Oswald\',sans-serif;font-size:15px;font-weight:700;letter-spacing:0.1em;color:#8b3a1a;text-transform:uppercase;margin-bottom:4px;}.coffee-footer-line{font-size:12px;color:#3a3530;margin-bottom:2px;}';
function fmtPFull(n) { return n != null ? '$' + Number(n).toFixed(2) : ''; }
function coffeeDrinkBlock(name, items) {
  const desc = (items.find((c) => c.description) || {}).description;
  const rows = items.map((c) => '<div class="coffee-size-row"><span class="coffee-size-label">' + escHtml(c.size_label) + '</span><span class="coffee-size-price">' + fmtPFull(c.price) + '</span></div>').join('');
  return '<div class="coffee-drink"><div class="coffee-drink-name">' + escHtml(name) + '</div>' + (desc ? '<div class="coffee-desc">' + escHtml(desc) + '</div>' : '') + rows + '</div>';
}
async function genCoffeeMenu() {
  genStatus('Fetching coffee menu...');
  try {
    const { data, error } = await window.supabase.from('coffee_menu').select('*').eq('status', 'active').order('sort_order', { ascending: true });
    if (error) throw error;
    const rows = data || [];
    const groups = {}, order = [];
    rows.forEach((c) => { if (!groups[c.drink_name]) { groups[c.drink_name] = []; order.push(c.drink_name); } groups[c.drink_name].push(c); });
    const mid = Math.ceil(order.length / 2);
    const leftCol = order.slice(0, mid).map((name) => coffeeDrinkBlock(name, groups[name])).join('');
    const rightCol = order.slice(mid).map((name) => coffeeDrinkBlock(name, groups[name])).join('');
    const footer = '<div class="coffee-footer"><div class="coffee-footer-title">Make It Yours</div>'
      + '<div class="coffee-footer-line">Vanilla · Caramel · Lavender · Raspberry · Hazelnut — flavor +$0.75</div>'
      + '<div class="coffee-footer-line">Extra Shot +$1.00 · Oat Milk +$0.75</div>'
      + '<div class="coffee-footer-line" style="font-style:italic;margin-top:6px;">Brewed for Lago Vista</div></div>';
    const body = '<div class="coffee-cols"><div>' + leftCol + '</div><div>' + rightCol + '</div>' + footer + '</div>';
    const html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' + FONT_LINK + '<style>' + TAP_CSS + COFFEE_EXTRA_CSS + '</style></head><body>'
      + '<div class="page"><div class="header">' + '<img class="header-logo" src="' + LOGO_URL + '">'
      + '<div class="header-stack"><div class="header-title">Coffee Menu</div><div class="header-subtitle">Coffee · Good Times · Caffeine</div></div>'
      + '<img class="header-logo" src="' + LOGO_URL + '">' + '</div><div class="menu-body">' + body + '</div></div></body></html>';
    openHtml(html);
    genStatus('Coffee menu generated — use Ctrl+P / Cmd+P to print.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const HALF_BASE_CSS = PRINT_RESET + '*{box-sizing:border-box;margin:0;padding:0;}body{background:#777;display:flex;justify-content:center;font-family:\'Inter\',sans-serif;}.page{width:8.5in;height:11in;background:white;display:flex;flex-direction:column;overflow:hidden;position:relative;}.half-slot{width:8.5in;height:5.5in;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;}.cut-line{position:absolute;top:5.5in;left:0;width:100%;border-top:1px dashed #aaa;z-index:10;}@media print{.cut-line{display:none;}}.half-card{width:5.5in;height:8.5in;transform:rotate(-90deg);transform-origin:center center;background:#ffffff;padding:0.18in 0.15in 0.15in 0.15in;display:flex;flex-direction:column;overflow:hidden;flex-shrink:0;}.card-header{display:flex;align-items:baseline;gap:10px;border-bottom:2px solid #1a1410;padding-bottom:4px;margin-bottom:5px;flex-shrink:0;}.card-title{font-family:\'Oswald\',sans-serif;font-size:22px;font-weight:700;letter-spacing:0.12em;color:#1a1410;text-transform:uppercase;line-height:1;}.card-sub{font-family:\'Oswald\',sans-serif;font-size:11px;font-weight:500;letter-spacing:0.15em;color:#8b3a1a;text-transform:uppercase;}.card-body{flex:1;display:flex;flex-direction:column;overflow:hidden;}.section-label{font-family:\'Oswald\',sans-serif;font-size:9.5px;font-weight:600;letter-spacing:0.2em;color:#8b3a1a;text-transform:uppercase;border-bottom:1.5px solid rgba(139,58,26,0.4);padding-bottom:1px;margin-top:5px;margin-bottom:2px;flex-shrink:0;}.section-label:first-child{margin-top:0;}.beer-row{display:flex;justify-content:space-between;align-items:baseline;padding:1px 0 0 0;gap:8px;flex-shrink:0;}.beer-left{display:flex;align-items:baseline;gap:4px;flex:1;flex-wrap:wrap;}.beer-name{font-family:\'Oswald\',sans-serif;font-size:12.5px;font-weight:700;color:#1a1410;text-transform:uppercase;letter-spacing:0.03em;white-space:nowrap;line-height:1.2;}.beer-sep{color:#c8a882;font-size:11px;flex-shrink:0;}.beer-style{font-family:\'Inter\',sans-serif;font-size:10.5px;font-weight:300;font-style:italic;color:#5a544e;white-space:nowrap;}.beer-right{display:flex;align-items:baseline;gap:5px;white-space:nowrap;flex-shrink:0;}.beer-abv{font-family:\'Inter\',sans-serif;font-size:10.5px;color:#7a6e66;}.beer-price{font-family:\'Oswald\',sans-serif;font-size:12.5px;font-weight:700;color:#1a1410;min-width:28px;text-align:right;}.beer-desc{font-family:\'Inter\',sans-serif;font-size:9.5px;font-style:italic;color:#7a6e66;line-height:1.3;padding-bottom:2px;border-bottom:1px dotted rgba(26,20,16,0.12);flex-shrink:0;}.badge{font-family:\'Oswald\',sans-serif;font-size:8px;font-weight:600;letter-spacing:0.08em;padding:1px 7px;border-radius:999px;text-transform:uppercase;vertical-align:middle;margin-left:3px;flex-shrink:0;line-height:1.4;}.badge-new{background:#8b3a1a;color:#f4efe6;}.badge-back{background:#4a7c2f;color:#f4efe6;}.badge-seasonal{background:#94bde9;color:#1a3a5c;}.badge-limited{background:#94bde9;color:#1a3a5c;}.badge-collab{background:#4A2C6E;color:#f4efe6;}.badge-lactose{background:#c0392b;color:#f4efe6;}.badge-wheat{background:#c0392b;color:#f4efe6;}.badge-gluten{background:#b8860b;color:#f4efe6;}.badge-gone{background:#1a1410;color:#f4efe6;}';
function halfPage(title, inner, extraCss) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' + FONT_LINK + '<style>' + HALF_BASE_CSS + (extraCss || '') + '</style></head><body>'
    + '<div class="page">' + '<div class="half-slot"><div class="half-card">' + '<div class="card-header"><span class="card-title">' + title + '</span><span class="card-sub">Lago Vista Brewing Company</span></div>' + '<div class="card-body">' + inner + '</div></div></div>'
    + '<div class="cut-line"></div>' + '<div class="half-slot"><div class="half-card">' + '<div class="card-header"><span class="card-title">' + title + '</span><span class="card-sub">Lago Vista Brewing Company</span></div>' + '<div class="card-body">' + inner + '</div></div></div>' + '</div></body></html>';
}
function halfTapRow(b) {
  return '<div class="beer-row"><div class="beer-left">' + '<span class="beer-name">' + escHtml(b.name) + '</span>' + (b.style ? '<span class="beer-sep">·</span><span class="beer-style">' + escHtml(b.style) + '</span>' : '') + '</div><div class="beer-right">' + (b.abv ? '<span class="beer-abv">' + b.abv + '% ABV</span>' : '') + tapBadgesHtml(b.badges, b.collab_partner) + (b.price ? '<span class="beer-price">' + fmtP(b.price) + '</span>' : '') + '</div></div>'
    + (b.description ? '<div class="beer-desc">' + escHtml(b.description) + '</div>' : '');
}
async function genTapHalf() {
  genStatus('Fetching tap list...');
  try {
    const rows = await fetchBeersForMenu();
    const cats = {}, catOrder = [];
    rows.forEach((b) => { const c = b.category || 'Other'; if (!cats[c]) { cats[c] = []; catOrder.push(c); } cats[c].push(b); });
    let inner = '';
    catOrder.forEach((cat) => { inner += '<div class="section-label">' + escHtml(cat) + '</div>'; cats[cat].forEach((b) => { inner += halfTapRow(b); }); });
    openHtml(halfPage('What’s on Tap', inner, ''));
    genStatus('Tap half-sheet generated.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const WINE_FULL_CSS = PRINT_RESET + '*{box-sizing:border-box;margin:0;padding:0;}body{background:#ccc;font-family:\'Inter\',sans-serif;}.page{width:8.5in;height:11in;margin:0 auto;background:#ffffff;padding:0.35in 0.35in 0.3in 0.35in;display:flex;flex-direction:column;overflow:hidden;}.header{display:flex;align-items:center;border-bottom:2.5px solid #1a1410;padding-bottom:10px;margin-bottom:10px;flex-shrink:0;}.header-logo{width:58px;height:58px;object-fit:contain;flex-shrink:0;}.header-title{flex:1;font-family:\'Oswald\',sans-serif;font-size:38px;font-weight:700;letter-spacing:0.12em;color:#1a1410;text-align:center;line-height:1;text-transform:uppercase;}.sec-rule{border:none;border-top:1.5px solid rgba(139,58,26,0.5);margin-bottom:0;}.sec-title{font-family:\'Oswald\',sans-serif;font-size:11px;font-weight:600;letter-spacing:0.15em;color:#8b3a1a;text-transform:uppercase;padding:3px 0;margin-bottom:3px;}.badge{min-width:46px;text-align:center;font-family:\'Inter\',sans-serif;font-size:7.5px;font-weight:800;letter-spacing:0.06em;color:white;padding:0 6px;border-radius:2px;white-space:nowrap;line-height:1;display:inline-flex;align-items:center;justify-content:center;height:16px;}.badge-bottle{background:#3eb17a;}.badge-glass{background:#ef915e;}.badge-can{background:#94bde9;color:#1a3a5c;}.inline-name{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;letter-spacing:0.03em;color:#1a1410;text-transform:uppercase;line-height:1;}.inline-type{font-family:\'Inter\',sans-serif;font-size:13px;font-style:italic;color:#3a3530;font-weight:400;}.inline-sep{color:#3a3530;font-size:13px;font-style:italic;}.inline-note{font-family:\'Inter\',sans-serif;font-style:italic;color:#5a544e;font-size:12px;font-weight:300;}.name-wrap{min-width:0;}.row-bottle{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:0 10px;padding:4px 0 3px 0;}.row-bottle+.row-bottle{border-top:1px solid rgba(26,20,16,0.1);}.bottle-price{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;white-space:nowrap;min-width:36px;text-align:right;color:#1a1410;}.row-glass{display:grid;grid-template-columns:1fr auto auto;align-items:start;gap:0 8px;padding:4px 0 3px 0;}.row-glass+.row-glass{border-top:1px solid rgba(26,20,16,0.1);}.glass-badges{display:flex;flex-direction:column;gap:2px;align-items:center;}.glass-prices{display:flex;flex-direction:column;gap:2px;align-items:flex-end;font-family:\'Oswald\',sans-serif;font-weight:700;white-space:nowrap;min-width:36px;color:#1a1410;}.gp-line{font-size:15px;line-height:1.3;}.row-can{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:0 10px;padding:4px 0 3px 0;}.row-can+.row-can{border-top:1px solid rgba(26,20,16,0.1);}.na-beer-block{padding-bottom:4px;}.na-beer-block+.na-beer-block{border-top:1px solid rgba(26,20,16,0.1);}.row-na-beer{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:0 8px;padding:4px 0 0 0;}.na-beer-desc{font-family:\'Inter\',sans-serif;font-size:12px;font-weight:300;font-style:italic;color:#5a544e;line-height:1.3;padding-bottom:2px;}.row-na{display:grid;grid-template-columns:1fr auto;align-items:center;gap:0 10px;padding:4px 0 3px 0;}.row-na+.row-na{border-top:1px solid rgba(26,20,16,0.1);}.na-price{font-family:\'Oswald\',sans-serif;font-size:16px;font-weight:700;white-space:nowrap;color:#1a1410;}.two-col{display:grid;grid-template-columns:1fr 1fr;gap:0 24px;}.opt-row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:0 8px;padding:6px 0;}.opt-col>.opt-row+.opt-row{border-top:1px solid rgba(26,20,16,0.1);}.opt-name{font-family:\'Oswald\',sans-serif;font-size:15px;font-weight:700;letter-spacing:0.03em;color:#1a1410;text-transform:uppercase;line-height:1.1;}.opt-sub{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#5a544e;}.opt-price{font-family:\'Oswald\',sans-serif;font-size:15px;font-weight:700;white-space:nowrap;color:#1a1410;}';
function wineNameBlock(w) {
  let html = '<div class="name-wrap"><span class="inline-name">' + escHtml(w.name) + '</span>';
  if (w.type) html += '&nbsp;&nbsp;<span class="inline-type">' + escHtml(w.type) + '</span>';
  if (w.winery && w.region) html += '<span class="inline-sep"> &mdash; </span><span class="inline-note">' + escHtml(w.winery) + ', ' + escHtml(w.region) + '</span>';
  else if (w.winery) html += '<span class="inline-sep"> &mdash; </span><span class="inline-note">' + escHtml(w.winery) + '</span>';
  if (w.description) html += '<span class="inline-sep"> &mdash; </span><span class="inline-note">' + escHtml(w.description) + '</span>';
  html += '</div>';
  return html;
}
// A by-the-glass wine with both prices gets the GLASS + BOTTLE layout; one with a single price is a can.
function isGlassAndBottle(w) { return !!(w.price_glass && w.price_bottle); }
function wineFullRow(w) {
  const nb = wineNameBlock(w);
  const gp = fmtP(w.price_glass), bp = fmtP(w.price_bottle), unitP = gp || bp;
  if (w.display_group === 'Wine by the Bottle') return '<div class="row-bottle">' + nb + '<span class="badge badge-bottle">BOTTLE</span><div class="bottle-price">' + bp + '</div></div>';
  if (w.display_group === 'Wine by the Glass') {
    if (isGlassAndBottle(w)) return '<div class="row-glass">' + nb + '<div class="glass-badges"><span class="badge badge-glass">GLASS</span><span class="badge badge-bottle">BOTTLE</span></div>' + '<div class="glass-prices"><div class="gp-line">' + gp + '</div><div class="gp-line">' + bp + '</div></div></div>';
    return '<div class="row-can">' + nb + '<span class="badge badge-can">CAN</span><div class="bottle-price">' + unitP + '</div></div>';
  }
  if (w.display_group === 'N/A Beer') return '<div class="na-beer-block"><div class="row-na-beer">' + '<div class="name-wrap"><span class="inline-name">' + escHtml(w.name) + '</span>' + (w.type ? '&nbsp;&nbsp;<span class="inline-type">' + escHtml(w.type) + '</span>' : '') + '</div><span class="badge badge-can">CAN</span>' + '<div class="na-price">' + unitP + '</div></div>' + (w.description ? '<div class="na-beer-desc">' + escHtml(w.description) + '</div>' : '') + '</div>';
  return null;
}
function wineOptRow(w) {
  const price = fmtP(w.price_glass || w.price_bottle);
  const sub = w.type || (w.winery ? w.winery + (w.region ? ', ' + w.region : '') : '');
  return '<div class="opt-row"><div><div class="opt-name">' + escHtml(w.name) + '</div>' + (sub ? '<div class="opt-sub">' + escHtml(sub) + '</div>' : '') + '</div><div class="opt-price">' + escHtml(price) + '</div></div>';
}
function wineFullBody(rows) {
  const groupOrder = ['Wine by the Bottle', 'Wine by the Glass', 'N/A Beer', 'N/A Options'];
  const groups = {};
  rows.forEach((w) => { const g = w.display_group || 'N/A Options'; (groups[g] = groups[g] || []).push(w); });
  let html = '';
  groupOrder.forEach((grp) => {
    if (!groups[grp]) return;
    html += '<hr class="sec-rule"><div class="sec-title">' + escHtml(grp) + '</div>';
    if (grp === 'N/A Options') {
      const mid = Math.ceil(groups[grp].length / 2);
      html += '<div class="two-col"><div class="opt-col">' + groups[grp].slice(0, mid).map(wineOptRow).join('') + '</div>' + '<div class="opt-col">' + groups[grp].slice(mid).map(wineOptRow).join('') + '</div></div>';
    } else {
      groups[grp].forEach((w) => { const r = wineFullRow(w); if (r) html += r; });
    }
  });
  return html;
}
async function genWineMenu() {
  genStatus('Fetching wine menu...');
  try {
    const rows = await fetchWinesForMenu();
    const body = wineFullBody(rows);
    const html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' + FONT_LINK + '<style>' + WINE_FULL_CSS + '</style></head><body>' + '<div class="page"><div class="header">' + '<img class="header-logo" src="' + LOGO_URL + '">' + '<div class="header-title">Wine &amp; N/A Drinks</div>' + '<img class="header-logo" src="' + LOGO_URL + '">' + '</div>' + body + '</div></body></html>';
    openHtml(html);
    genStatus('Wine menu generated.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const WINE_HALF_EXTRA = '.wine-entry{display:flex;flex-direction:column;flex-shrink:0;border-bottom:1px solid rgba(160,130,90,0.25);}.wine-row{display:flex;justify-content:space-between;align-items:flex-start;padding:1px 0 0 0;gap:6px;flex-shrink:0;}.wine-desc{font-family:\'Inter\',sans-serif;font-size:9px;font-style:italic;color:#7a6e66;line-height:1.2;padding:0 0 2px 0;flex-shrink:0;}.wine-left{display:flex;align-items:baseline;gap:4px;flex:1;min-width:0;flex-wrap:wrap;}.wine-name{font-family:\'Oswald\',sans-serif;font-size:12.5px;font-weight:700;color:#1a1410;text-transform:uppercase;letter-spacing:0.03em;white-space:nowrap;line-height:1.2;}.wine-type{font-family:\'Inter\',sans-serif;font-size:10px;font-weight:300;font-style:italic;color:#5a544e;white-space:nowrap;}.wine-sep{color:#c8a882;font-size:10px;flex-shrink:0;}.wine-right{display:flex;flex-direction:column;align-items:flex-end;gap:0;flex-shrink:0;min-width:60px;}.wine-right-line{display:flex;align-items:center;justify-content:space-between;width:100%;gap:4px;line-height:1.2;}.wine-badge-text{font-family:\'Oswald\',sans-serif;font-size:9px;font-weight:600;color:#6b5840;text-transform:uppercase;letter-spacing:0.05em;width:36px;text-align:left;display:inline-block;flex-shrink:0;}.wine-price{font-family:\'Oswald\',sans-serif;font-size:10px;font-weight:700;color:#1a1410;white-space:nowrap;line-height:1.2;}.na-beer-entry{display:flex;flex-direction:column;flex-shrink:0;border-bottom:1px solid rgba(160,130,90,0.25);}.na-beer-row{display:flex;justify-content:space-between;align-items:flex-start;padding:1px 0 0 0;gap:6px;flex-shrink:0;}.na-beer-desc{font-family:\'Inter\',sans-serif;font-size:9px;font-style:italic;color:#7a6e66;line-height:1.3;padding-bottom:3px;flex-shrink:0;}.na-item{display:flex;justify-content:space-between;align-items:center;padding:2px 0 3px 0;border-bottom:1px solid rgba(160,130,90,0.25);gap:5px;flex-shrink:0;}.na-left{display:flex;flex-direction:column;flex:1;}.na-name{font-family:\'Oswald\',sans-serif;font-size:11px;font-weight:700;color:#1a1410;text-transform:uppercase;letter-spacing:0.03em;}.na-sub{font-family:\'Inter\',sans-serif;font-size:9px;font-weight:300;font-style:italic;color:#5a544e;}';
function wineHalfInner(rows) {
  const groupOrder = ['Wine by the Bottle', 'Wine by the Glass', 'N/A Beer', 'N/A Options'];
  const groups = {};
  rows.forEach((w) => { const g = w.display_group || 'N/A Options'; (groups[g] = groups[g] || []).push(w); });
  let html = '';
  groupOrder.forEach((grp) => {
    if (!groups[grp]) return;
    html += '<div class="section-label">' + escHtml(grp) + '</div>';
    groups[grp].forEach((w) => {
      const badges = w.badge || [];
      const isGB = isGlassAndBottle(w);
      const isCan = badges.some((b) => b.toLowerCase() === 'can');
      const gp = fmtP(w.price_glass), bp = fmtP(w.price_bottle), unitP = gp || bp;
      if (grp === 'Wine by the Bottle') {
        html += '<div class="wine-entry"><div class="wine-row">' + '<div class="wine-left"><span class="wine-name">' + escHtml(w.name) + '</span>' + (w.type ? '<span class="wine-sep">·</span><span class="wine-type">' + escHtml(w.type) + '</span>' : '') + '</div><div class="wine-right"><div class="wine-right-line">' + '<span class="wine-badge-text">Bottle</span><span class="wine-price">' + bp + '</span>' + '</div></div></div>' + (w.description ? '<div class="wine-desc">' + escHtml(w.description) + '</div>' : '') + '</div>';
      } else if (grp === 'Wine by the Glass') {
        if (isGB) {
          html += '<div class="wine-entry"><div class="wine-row">' + '<div class="wine-left"><span class="wine-name">' + escHtml(w.name) + '</span>' + (w.type ? '<span class="wine-sep">·</span><span class="wine-type">' + escHtml(w.type) + '</span>' : '') + '</div><div class="wine-right">' + '<div class="wine-right-line"><span class="wine-badge-text">Glass</span><span class="wine-price">' + gp + '</span></div>' + '<div class="wine-right-line"><span class="wine-badge-text">Bottle</span><span class="wine-price">' + bp + '</span></div>' + '</div></div>' + (w.description ? '<div class="wine-desc">' + escHtml(w.description) + '</div>' : '') + '</div>';
        } else {
          html += '<div class="wine-entry"><div class="wine-row">' + '<div class="wine-left"><span class="wine-name">' + escHtml(w.name) + '</span>' + (w.type ? '<span class="wine-sep">·</span><span class="wine-type">' + escHtml(w.type) + '</span>' : '') + '</div><div class="wine-right"><div class="wine-right-line">' + '<span class="wine-badge-text">Can</span><span class="wine-price">' + unitP + '</span>' + '</div></div></div>' + (w.description ? '<div class="wine-desc">' + escHtml(w.description) + '</div>' : '') + '</div>';
        }
      } else if (grp === 'N/A Beer') {
        html += '<div class="na-beer-entry"><div class="na-beer-row">' + '<div class="wine-left"><span class="wine-name">' + escHtml(w.name) + '</span>' + (w.type ? '<span class="wine-sep">·</span><span class="wine-type">' + escHtml(w.type) + '</span>' : '') + '</div><div class="wine-right"><div class="wine-right-line">' + '<span class="wine-badge-text">Can</span><span class="wine-price">' + unitP + '</span>' + '</div></div></div>' + (w.description ? '<div class="na-beer-desc">' + escHtml(w.description) + '</div>' : '') + '</div>';
      } else {
        const price = unitP;
        const badgeText = isCan ? 'Can' : (badges.some((b) => b.toLowerCase() === 'bottle') ? 'Bottle' : '');
        html += '<div class="na-item"><div class="na-left">' + '<span class="na-name">' + escHtml(w.name) + '</span>' + (w.description ? '<span class="na-sub">' + escHtml(w.description) + '</span>' : '') + '</div><div class="wine-right"><div class="wine-right-line">' + (badgeText ? '<span class="wine-badge-text">' + badgeText + '</span>' : '<span style="width:36px;display:inline-block"></span>') + '<span class="wine-price">' + escHtml(price) + '</span>' + '</div></div></div>';
      }
    });
  });
  return html;
}
async function genWineHalf() {
  genStatus('Fetching wine menu...');
  try {
    const rows = await fetchWinesForMenu();
    openHtml(halfPage('Wine &amp; N/A Drinks', wineHalfInner(rows), WINE_HALF_EXTRA));
    genStatus('Wine half-sheet generated.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const COFFEE_HALF_EXTRA = '.half-card{width:5.1in;height:8.1in;padding:0.4in 0.35in;}.coffee-half-cols{display:flex;gap:0.3in;flex:1;}.coffee-half-cols>div{flex:1;min-width:0;}.coffee-half-cols .section-label{margin-top:8px;}.coffee-half-cols .section-label:first-child{margin-top:0;}.coffee-half-cols .beer-desc{font-style:normal;font-size:11px;color:#4a4440;margin-bottom:2px;}.coffee-half-footer{padding-top:14px;text-align:center;font-family:\'Inter\',sans-serif;flex-shrink:0;}.coffee-half-footer-title{font-family:\'Oswald\',sans-serif;font-size:14px;font-weight:700;letter-spacing:0.1em;color:#8b3a1a;text-transform:uppercase;margin-bottom:6px;}.coffee-half-footer-line{font-size:11.5px;color:#3a3530;margin-bottom:3px;}';
function coffeeHalfEntry(name, items) {
  const desc = (items.find((c) => c.description) || {}).description;
  const rows = items.map((c) => '<div class="beer-row"><div class="beer-left"><span class="beer-name">' + escHtml(c.size_label) + '</span></div><div class="beer-right"><span class="beer-price">' + fmtPFull(c.price) + '</span></div></div>').join('');
  return '<div class="section-label">' + escHtml(name) + '</div>' + rows + (desc ? '<div class="beer-desc">' + escHtml(desc) + '</div>' : '');
}
async function genCoffeeHalf() {
  genStatus('Fetching coffee menu...');
  try {
    const { data, error } = await window.supabase.from('coffee_menu').select('*').eq('status', 'active').order('sort_order', { ascending: true });
    if (error) throw error;
    const rows = data || [];
    const groups = {}, order = [];
    rows.forEach((c) => { if (!groups[c.drink_name]) { groups[c.drink_name] = []; order.push(c.drink_name); } groups[c.drink_name].push(c); });
    const mid = Math.ceil(order.length / 2);
    const leftCol = order.slice(0, mid).map((name) => coffeeHalfEntry(name, groups[name])).join('');
    const rightCol = order.slice(mid).map((name) => coffeeHalfEntry(name, groups[name])).join('');
    const footer = '<div class="coffee-half-footer"><div class="coffee-half-footer-title">Make It Yours</div>'
      + '<div class="coffee-half-footer-line">Vanilla · Caramel · Lavender · Raspberry · Hazelnut — flavor +$0.75</div>'
      + '<div class="coffee-half-footer-line">Extra Shot +$1.00 · Oat Milk +$0.75</div></div>';
    const inner = '<div class="coffee-half-cols"><div>' + leftCol + '</div><div>' + rightCol + '</div></div>' + footer;
    openHtml(halfPage('Coffee Menu', inner, COFFEE_HALF_EXTRA));
    genStatus('Coffee half-sheet generated.');
  } catch (e) { genStatus('Error: ' + e.message); }
}

const LABEL_CSS = '@import url(\'https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:ital,wght@0,300;0,400;0,700;1,300;1,400&display=swap\');@media print{*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}@page{size:8.5in 11in portrait;margin:0.25in;}body{margin:0;background:white;}}*{box-sizing:border-box;margin:0;padding:0;}body{background:#eee;font-family:\'Inter\',sans-serif;padding:0.25in;}.grid{display:flex;flex-wrap:wrap;gap:0.12in;}.card{width:3.94in;height:1.57in;background:#ffffff;border:1px solid #c8b89a;border-radius:3px;padding:5px 8px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;page-break-inside:avoid;}.card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:4px;}.card-name{font-family:\'Oswald\',sans-serif;font-size:20px;font-weight:700;color:#1a1410;text-transform:uppercase;letter-spacing:0.04em;line-height:1.1;}.card-badge-wrap{display:flex;flex-direction:column;gap:2px;align-items:flex-end;flex-shrink:0;padding-top:2px;}.lbl-badge{font-family:\'Oswald\',sans-serif;font-size:8px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;border-radius:2px;white-space:nowrap;display:inline-flex;align-items:center;height:14px;padding:0 5px;}.badge-new{background:#E8724A;color:#fff;}.badge-back{background:#4A8C52;color:#fff;}.badge-leaving{background:#94bde9;color:#1a3a5c;}.badge-lactose{background:#c0392b;color:#fff;}.card-style{font-family:\'Inter\',sans-serif;font-size:12px;font-style:italic;color:#5a544e;font-weight:300;margin-top:1px;line-height:1.2;}.card-desc{font-family:\'Inter\',sans-serif;font-size:11px;font-style:italic;color:#4a4440;line-height:1.35;flex:1;margin-top:3px;overflow:hidden;font-weight:400;}.card-bottom{display:flex;align-items:baseline;justify-content:space-between;border-top:1.5px solid rgba(139,58,26,0.35);padding-top:4px;margin-top:3px;}.card-abv{font-size:12px;color:#7a6e66;font-weight:600;white-space:nowrap;flex-shrink:0;}.card-price-main{font-family:\'Oswald\',sans-serif;font-size:18px;font-weight:700;color:#1a1410;white-space:nowrap;}.card-price-sub{font-size:13px;color:#5a544e;white-space:nowrap;}@media print{body{background:#fff!important;}}';
const LABEL_BADGE_MAP = { new_release: { cls: 'badge-new', label: 'New!!' }, back_again: { cls: 'badge-back', label: 'Back Again' }, leaving_soon: { cls: 'badge-leaving', label: 'Leaving Soon' }, lactose: { cls: 'badge-lactose', label: 'Includes Lactose' } };
function buildLabelHtml(beerList) {
  const cards = beerList.map((b) => {
    const badges = (b.badges || []).map((bk) => { const m = LABEL_BADGE_MAP[bk]; return m ? '<span class="lbl-badge ' + m.cls + '">' + m.label + '</span>' : ''; }).join('');
    const isNA = (b.category || '').toLowerCase().indexOf('non-alc') !== -1;
    const packPrice = isNA ? '$15.00' : '$18.00';
    const canPrice = b.price ? '$' + (Number(b.price) + 1).toFixed(2) : '';
    return '<div class="card">' + '<div class="card-top"><div>' + '<div class="card-name">' + escHtml(b.name) + '</div>' + '<div class="card-style">' + escHtml(b.style || '') + '</div>' + '</div>' + (badges ? '<div class="card-badge-wrap">' + badges + '</div>' : '') + '</div>' + '<div class="card-desc">' + escHtml(b.description || '') + '</div>' + '<div class="card-bottom">' + '<span class="card-abv">' + escHtml(String(b.abv || '')) + '% ABV</span>' + '<div style="display:flex;align-items:baseline;gap:6px;">' + '<span class="card-price-sub"><em>Build a 4-pack for ' + packPrice + ' or</em></span>' + '<span class="card-price-main">' + canPrice + '/can</span>' + '</div></div></div>';
  }).join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Fridge Labels — Lago Vista Brewing</title><style>' + LABEL_CSS + '</style></head><body><div class="grid">' + cards + '</div></body></html>';
}
async function openLabelPicker() {
  genStatus('Loading beers...');
  try {
    labelBeerList = (await fetchBeersForMenu()).filter((b) => (b.category || '').toLowerCase().indexOf('guest') === -1);
    labelSelected = {};
    labelBeerList.forEach((b) => { labelSelected[b.id] = true; });
    renderLabelPicker();
    document.getElementById('label-modal').style.display = 'flex';
    genStatus('');
  } catch (e) { genStatus('Error: ' + e.message); }
}
function renderLabelPicker() { renderBeerPickerList('label-picker-list', labelBeerList, labelSelected, renderLabelPicker); }
function renderBeerPickerList(elId, beerList, selected, rerender) {
  const el = document.getElementById(elId);
  if (!beerList.length) { el.innerHTML = '<div style="color:var(--muted);font-size:13px;font-family:\'DM Mono\',monospace;">No active beers found.</div>'; return; }
  const cats = {}, catOrder = [];
  beerList.forEach((b) => { const c = b.category || 'Other'; if (!cats[c]) { cats[c] = []; catOrder.push(c); } cats[c].push(b); });
  el.innerHTML = '';
  catOrder.forEach((cat) => {
    const hdr = document.createElement('div');
    hdr.style.cssText = 'font-size:10px;font-family:\'DM Mono\',monospace;color:var(--muted);letter-spacing:2px;text-transform:uppercase;padding:8px 0 4px 0;border-top:1px solid var(--border);margin-top:4px;';
    hdr.textContent = cat;
    el.appendChild(hdr);
    cats[cat].forEach((b) => {
      const sel = !!selected[b.id];
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:8px 12px;border-radius:6px;cursor:pointer;border:1px solid ' + (sel ? 'var(--teal)' : 'var(--border)') + ';background:' + (sel ? 'rgba(42,184,166,0.06)' : 'var(--raised)') + ';transition:all 0.12s;';
      row.innerHTML = '<div style="width:16px;height:16px;border-radius:4px;border:2px solid ' + (sel ? 'var(--teal)' : 'var(--muted)') + ';background:' + (sel ? 'var(--teal)' : 'transparent') + ';flex-shrink:0;display:flex;align-items:center;justify-content:center;">' + (sel ? '<svg width="10" height="8" viewBox="0 0 10 8"><polyline points="1,4 4,7 9,1" fill="none" stroke="#0D1117" stroke-width="2"/></svg>' : '') + '</div>'
        + '<div style="flex:1;"><div style="font-size:13px;font-weight:500;">' + escHtml(b.name || '') + '</div>' + '<div style="font-size:11px;color:var(--sub);font-family:\'DM Mono\',monospace;">' + escHtml(b.style || '') + ' · ' + (b.abv || '') + '%</div></div>'
        + '<div style="font-size:13px;font-family:\'DM Mono\',monospace;color:var(--teal);">' + (b.price ? '$' + Number(b.price).toFixed(2) : '') + '</div>';
      row.addEventListener('click', () => { selected[b.id] = !selected[b.id]; rerender(); });
      el.appendChild(row);
    });
  });
}
function labelSelectAll() { labelBeerList.forEach((b) => { labelSelected[b.id] = true; }); renderLabelPicker(); }
function labelSelectNone() { labelBeerList.forEach((b) => { labelSelected[b.id] = false; }); renderLabelPicker(); }
function closeLabelPicker() { document.getElementById('label-modal').style.display = 'none'; }
function genFridgeLabels() {
  const selected = labelBeerList.filter((b) => !!labelSelected[b.id]);
  if (!selected.length) { genStatus('No beers selected.'); return; }
  closeLabelPicker();
  openHtml(buildLabelHtml(selected));
  genStatus(selected.length + ' label' + (selected.length !== 1 ? 's' : '') + ' generated.');
}

// ---------- Flip Menus (half-sheet table flip-card inserts) ----------
const FLIP_FONT_LINK = '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet">';
function flipStatus(msg) { const el = document.getElementById('flip-status'); if (el) el.textContent = msg; }
function flipAsset(name) { return new URL('assets/' + name, window.location.href).href; }

const FLIP_CSS = '.half-card{padding:0!important;position:relative;background:#fff;font-family:\'Poppins\',sans-serif;color:#1d1d1b;}.flip-border{position:absolute;inset:0;width:100%;height:100%;}.flip-inner{position:absolute;top:0.78in;bottom:0.72in;left:0.78in;right:0.78in;display:flex;flex-direction:column;align-items:center;text-align:center;}'
  + '.flip-logo{height:0.95in;width:auto;margin-bottom:10px;}.flip-title{font-size:23px;font-weight:700;letter-spacing:0.14em;margin-bottom:12px;}.flip-intro{font-size:13.5px;font-weight:600;line-height:1.35;margin-bottom:14px;}'
  + '.flip-rules{list-style:disc;text-align:left;font-size:12.5px;line-height:1.55;padding-left:18px;margin:0 0 14px;}.flip-rules li{margin-bottom:5px;}.flip-fail{font-size:13px;font-weight:600;line-height:1.35;margin-bottom:14px;}.flip-thanks{font-size:14px;font-weight:600;margin-bottom:4px;}'
  + '.flip-wifi{font-size:19px;letter-spacing:0.08em;line-height:1.35;margin-top:auto;}.flip-wifi b{font-weight:700;}';

function flipPage(title, inner, extraCss) {
  const slot = '<div class="half-slot"><div class="half-card">' + flipBrickBorderSvg() + '<div class="flip-inner">' + inner + '</div></div></div>';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>' + title + ' — Lago Vista Brewing</title>' + FLIP_FONT_LINK + '<style>' + HALF_BASE_CSS + FLIP_CSS + (extraCss || '') + '</style></head><body>'
    + '<div class="page">' + slot + '<div class="cut-line"></div>' + slot + '</div></body></html>';
}

const POLICY_DEFAULTS = {
  rules: [
    'No smoking or vaping anywhere on the premises.',
    'Outside food and drinks are not permitted.',
    'Children MUST be supervised by their guardians at all times.',
    'No climbing on retaining walls or the fountain outside.',
    'No moving or throwing rocks',
    'Dogs are welcome but must be kept on a leash at all times and off furniture. Pet messes should be promptly cleaned up by their owners.',
    'All visitors must wear shirts, pants, and shoes at all times.',
    'Visitors should not turn on heaters or fire pit without staff assistance.',
    'Please return games to the designated game area after use for others to enjoy.',
  ],
  wifi_name: 'Lago Vista Brewing',
  wifi_password: 'CheersLVBC',
};
// Caps keep any edit inside the card: the default text is ~560 chars across 9 bullets.
const POLICY_MAX_RULES = 10, POLICY_MAX_RULE_CHARS = 140, POLICY_MAX_TOTAL_CHARS = 620;
let policyDraft = [];

async function fetchPolicies() {
  const { data, error } = await window.supabase.from('flip_policies').select('rules,wifi_name,wifi_password').eq('id', 1).maybeSingle();
  if (error || !data || !Array.isArray(data.rules) || !data.rules.length) return POLICY_DEFAULTS;
  return data;
}

function flipPoliciesInner(p) {
  return '<img class="flip-logo" src="' + flipAsset('lvbc-arch-logo.png') + '">'
    + '<div class="flip-title">POLICIES</div>'
    + '<div class="flip-intro">Please help us keep Lago Vista Brewing<br>Company a safe and fun place!</div>'
    + '<ul class="flip-rules">' + p.rules.map((r) => '<li>' + escHtml(r) + '</li>').join('') + '</ul>'
    + '<div class="flip-fail">Failure to abide by these policies may result in staff asking you to leave the premises.</div>'
    + '<div class="flip-thanks">Thank you!</div>'
    + '<div class="flip-wifi"><b>WIFI:</b> ' + escHtml(p.wifi_name) + '<br><b>PASSWORD:</b> ' + escHtml(p.wifi_password) + '</div>';
}
async function genFlipPolicies() {
  flipStatus('Loading policies...');
  const p = await fetchPolicies();
  openHtml(flipPage('Policies', flipPoliciesInner(p)));
  flipStatus('Policies flip card generated — print on 8.5×11, two per sheet.');
}

async function openPoliciesEditor() {
  const p = await fetchPolicies();
  policyDraft = p.rules.slice();
  document.getElementById('pol-wifi-name').value = p.wifi_name;
  document.getElementById('pol-wifi-pass').value = p.wifi_password;
  renderPolicyRules();
  document.getElementById('policies-modal').style.display = 'flex';
}
function closePoliciesEditor() { document.getElementById('policies-modal').style.display = 'none'; }
function renderPolicyRules() {
  const el = document.getElementById('pol-rules');
  el.innerHTML = '';
  policyDraft.forEach((r, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;align-items:flex-start;margin-bottom:6px;';
    const ta = document.createElement('textarea');
    ta.rows = 2; ta.maxLength = POLICY_MAX_RULE_CHARS; ta.value = r;
    ta.style.cssText = 'flex:1;resize:none;';
    ta.addEventListener('input', () => { policyDraft[i] = ta.value; updatePolicyTotal(); });
    const del = document.createElement('button');
    del.className = 'btn btn-secondary btn-sm'; del.textContent = '✕'; del.title = 'Remove';
    del.addEventListener('click', () => { policyDraft.splice(i, 1); renderPolicyRules(); });
    row.appendChild(ta); row.appendChild(del);
    el.appendChild(row);
  });
  updatePolicyTotal();
}
function updatePolicyTotal() {
  const t = policyDraft.reduce((n, r) => n + r.trim().length, 0);
  const el = document.getElementById('pol-total');
  el.textContent = t + ' / ' + POLICY_MAX_TOTAL_CHARS + ' characters · ' + POLICY_MAX_RULE_CHARS + ' per bullet';
  el.style.color = t > POLICY_MAX_TOTAL_CHARS ? '#e5484d' : '';
  document.getElementById('pol-add').disabled = policyDraft.length >= POLICY_MAX_RULES;
}
function polAddRule() {
  if (policyDraft.length >= POLICY_MAX_RULES) return;
  policyDraft.push('');
  renderPolicyRules();
}
function polResetDefaults() {
  policyDraft = POLICY_DEFAULTS.rules.slice();
  document.getElementById('pol-wifi-name').value = POLICY_DEFAULTS.wifi_name;
  document.getElementById('pol-wifi-pass').value = POLICY_DEFAULTS.wifi_password;
  renderPolicyRules();
}
async function savePolicies() {
  const rules = policyDraft.map((r) => r.trim()).filter(Boolean);
  const wifi_name = document.getElementById('pol-wifi-name').value.trim();
  const wifi_password = document.getElementById('pol-wifi-pass').value.trim();
  if (!rules.length) { toast('Add at least one bullet point.', true); return; }
  if (rules.reduce((n, r) => n + r.length, 0) > POLICY_MAX_TOTAL_CHARS) { toast('Too much text — shorten the bullets to fit the card.', true); return; }
  if (!wifi_name || !wifi_password) { toast('WiFi name and password are required.', true); return; }
  const { error } = await window.supabase.from('flip_policies').upsert({ id: 1, rules, wifi_name, wifi_password, updated_at: new Date().toISOString() });
  if (error) { toast('Save failed: ' + error.message, true); return; }
  closePoliciesEditor();
  toast('Policies card updated.');
  flipStatus('Policies text saved — Generate Policies to print the new version.');
}
// ---- Flip Menus: Upcoming Releases (four beer styles, each with an optional flavor/color subtitle, tap list QR) ----
const RELEASES_MAX_ITEMS = 4, RELEASES_MAX_STYLE_CHARS = 40, RELEASES_MAX_NOTE_CHARS = 90;
const RELEASES_DEFAULTS = [
  { style: 'Cold IPA', note: '' },
  { style: 'Lagoritaville Mexican Lager', note: '' },
  { style: 'Apple Strudel Lager', note: '' },
  { style: '', note: '' },
];
const FLIP_RELEASES_CSS = '.flip-rel{margin-bottom:22px;}.flip-rel-style{font-size:21px;font-weight:700;line-height:1.15;}.flip-rel-note{font-size:13.5px;font-weight:400;line-height:1.4;margin-top:4px;color:#3a3530;}'
  + '.flip-rel-list{margin-top:6px;}.flip-rel-qr{margin-top:auto;width:100%;display:flex;justify-content:center;}.flip-rel-qr .flip-qr{width:1.5in;}.flip-rel-qr .flip-qr svg{width:1.15in;height:1.15in;}';

async function fetchReleases() {
  const { data, error } = await window.supabase.from('flip_releases').select('items').eq('id', 1).maybeSingle();
  if (error || !data || !Array.isArray(data.items) || !data.items.length) return RELEASES_DEFAULTS;
  return data.items;
}

function flipReleasesInner(items) {
  const rows = items.filter((i) => i.style && i.style.trim()).slice(0, RELEASES_MAX_ITEMS);
  return '<img class="flip-logo" src="' + flipAsset('lvbc-arch-logo.png') + '">'
    + '<div class="flip-title">UPCOMING RELEASES</div>'
    + '<div class="flip-rel-list">' + rows.map((i) => '<div class="flip-rel"><div class="flip-rel-style">' + escHtml(i.style.trim()) + '</div>'
      + (i.note && i.note.trim() ? '<div class="flip-rel-note">' + escHtml(i.note.trim()) + '</div>' : '') + '</div>').join('') + '</div>'
    + '<div class="flip-rel-qr">' + flipQr(FLIP_QR.tap, 'Our Tap List') + '</div>';
}
async function genFlipReleases() {
  flipStatus('Loading releases...');
  const items = await fetchReleases();
  openHtml(flipPage('Upcoming Releases', flipReleasesInner(items), FLIP_RELEASES_CSS + '.flip-qr-label{font-size:11px;font-weight:600;text-align:center;margin-top:4px;}'));
  flipStatus('Upcoming Releases flip card generated — print on 8.5×11, two per sheet.');
}

async function openReleasesEditor() {
  const items = await fetchReleases();
  for (let n = 0; n < RELEASES_MAX_ITEMS; n++) {
    document.getElementById('rel-style-' + n).value = (items[n] && items[n].style) || '';
    document.getElementById('rel-note-' + n).value = (items[n] && items[n].note) || '';
  }
  document.getElementById('releases-modal').style.display = 'flex';
}
function closeReleasesEditor() { document.getElementById('releases-modal').style.display = 'none'; }
function relResetDefaults() {
  for (let n = 0; n < RELEASES_MAX_ITEMS; n++) {
    document.getElementById('rel-style-' + n).value = RELEASES_DEFAULTS[n].style;
    document.getElementById('rel-note-' + n).value = RELEASES_DEFAULTS[n].note;
  }
}
async function saveReleases() {
  const items = [];
  for (let n = 0; n < RELEASES_MAX_ITEMS; n++) {
    items.push({ style: document.getElementById('rel-style-' + n).value.trim(), note: document.getElementById('rel-note-' + n).value.trim() });
  }
  if (!items.some((i) => i.style)) { toast('Enter at least one beer style.', true); return; }
  if (items.some((i) => i.note && !i.style)) { toast('A subtitle needs a beer style above it.', true); return; }
  const { error } = await window.supabase.from('flip_releases').upsert({ id: 1, items, updated_at: new Date().toISOString() });
  if (error) { toast('Save failed: ' + error.message, true); return; }
  closeReleasesEditor();
  toast('Upcoming Releases card updated.');
  flipStatus('Upcoming Releases saved — Generate Upcoming Releases to print the new version.');
}

function genFlipPending(what) { flipStatus(what + ' has not been built yet.'); }

// ---- Flip Menus: beer cards (glass-brick tile border, logo at the bottom, two different beers per sheet) ----
// Teal subway-tile frame like the taproom wall: tiles in running bond, clipped to a ring around the card.
function flipBrickBorderSvg(o) {
  const { W, H, m, band, tw, th, gap } = Object.assign({ W: 550, H: 850, m: 12, band: 48, tw: 48, th: 24, gap: 3 }, o);
  const colors = ['#0a5f4a', '#0c694f', '#085641', '#0d6d52', '#095c47'];
  const x0 = m, y0 = m, x1 = W - m, y1 = H - m, ix0 = x0 + band, iy0 = y0 + band, ix1 = x1 - band, iy1 = y1 - band;
  let tiles = '';
  for (let r = 0, y = y0; y < y1; r++, y += th) {
    for (let x = x0 - (r % 2 ? tw / 2 : 0), c = 0; x < x1; x += tw, c++) {
      if (x >= ix0 - 0.5 && x + tw <= ix1 + 0.5 && y >= iy0 - 0.5 && y + th <= iy1 + 0.5) continue;
      const col = colors[(r * 7 + c * 3 + (r % 3)) % colors.length];
      tiles += '<rect x="' + (x + gap / 2) + '" y="' + (y + gap / 2) + '" width="' + (tw - gap) + '" height="' + (th - gap) + '" rx="3" fill="' + col + '"/>'
        + '<rect x="' + (x + gap / 2 + 2) + '" y="' + (y + gap / 2 + 1.5) + '" width="' + (tw - gap - 4) + '" height="5" rx="2.5" fill="#fff" opacity="0.2"/>';
    }
  }
  const ring = 'M' + x0 + ',' + y0 + 'H' + x1 + 'V' + y1 + 'H' + x0 + 'Z M' + ix0 + ',' + iy0 + 'V' + iy1 + 'H' + ix1 + 'V' + iy0 + 'Z';
  return '<svg class="flip-border" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"><defs><clipPath id="ring"><path clip-rule="evenodd" d="' + ring + '"/></clipPath></defs>'
    + '<g clip-path="url(#ring)"><rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" fill="#d6e9e4"/>' + tiles + '</g></svg>';
}
const FLIP_BEER_CSS = 'body{flex-direction:column;align-items:center;}.page{page-break-after:always;margin-bottom:12px;}@media print{body{display:block;}.page{margin:0;}.page:last-child{page-break-after:auto;}}'
  + '.flip-inner{top:0.78in;bottom:0.72in;left:0.78in;right:0.78in;}'
  + '.flip-beer-name{font-size:30px;font-weight:700;line-height:1.1;margin-bottom:6px;}.flip-beer-meta{font-size:14px;font-weight:400;color:#3a3530;margin-bottom:12px;}'
  + '.flip-beer-photo{width:3.1in;height:3.1in;object-fit:cover;border-radius:8px;flex-shrink:0;}.flip-beer-photo-empty{width:3.1in;height:3.1in;border:1.5px dashed #bbb;border-radius:8px;display:flex;align-items:center;justify-content:center;color:#aaa;font-size:13px;flex-shrink:0;}'
  + '.flip-beer-desc{font-size:12.5px;line-height:1.45;margin:12px 0 8px;color:#2a2a28;overflow:hidden;min-height:0;}.flip-beer-footer{margin-top:auto;width:100%;display:flex;align-items:flex-start;justify-content:space-between;flex-shrink:0;}.flip-beer-logo{height:1.05in;width:auto;margin-top:-0.075in;}.flip-qr{width:1.25in;display:flex;flex-direction:column;align-items:center;}.flip-qr svg{width:0.9in;height:0.9in;}.flip-qr-label{font-size:12.5px;font-weight:600;line-height:1.2;margin-top:3px;text-align:center;min-height:2.4em;}';
// QR modules as SVG path data (33x33), generated from the two URLs.
const FLIP_QR = { tap: { n: 33, p: 'M0,0h7v1h-7zM8,0h1v1h-1zM11,0h4v1h-4zM17,0h2v1h-2zM21,0h2v1h-2zM26,0h7v1h-7zM0,1h1v1h-1zM6,1h1v1h-1zM8,1h1v1h-1zM12,1h3v1h-3zM16,1h1v1h-1zM18,1h2v1h-2zM24,1h1v1h-1zM26,1h1v1h-1zM32,1h1v1h-1zM0,2h1v1h-1zM2,2h3v1h-3zM6,2h1v1h-1zM8,2h1v1h-1zM12,2h3v1h-3zM16,2h1v1h-1zM19,2h1v1h-1zM21,2h2v1h-2zM26,2h1v1h-1zM28,2h3v1h-3zM32,2h1v1h-1zM0,3h1v1h-1zM2,3h3v1h-3zM6,3h1v1h-1zM11,3h1v1h-1zM14,3h1v1h-1zM16,3h1v1h-1zM18,3h1v1h-1zM20,3h1v1h-1zM22,3h2v1h-2zM26,3h1v1h-1zM28,3h3v1h-3zM32,3h1v1h-1zM0,4h1v1h-1zM2,4h3v1h-3zM6,4h1v1h-1zM8,4h3v1h-3zM13,4h1v1h-1zM15,4h3v1h-3zM21,4h1v1h-1zM26,4h1v1h-1zM28,4h3v1h-3zM32,4h1v1h-1zM0,5h1v1h-1zM6,5h1v1h-1zM10,5h7v1h-7zM18,5h2v1h-2zM22,5h2v1h-2zM26,5h1v1h-1zM32,5h1v1h-1zM0,6h7v1h-7zM8,6h1v1h-1zM10,6h1v1h-1zM12,6h1v1h-1zM14,6h1v1h-1zM16,6h1v1h-1zM18,6h1v1h-1zM20,6h1v1h-1zM22,6h1v1h-1zM24,6h1v1h-1zM26,6h7v1h-7zM9,7h1v1h-1zM13,7h1v1h-1zM15,7h2v1h-2zM18,7h1v1h-1zM22,7h1v1h-1zM24,7h1v1h-1zM0,8h1v1h-1zM3,8h6v1h-6zM10,8h3v1h-3zM16,8h2v1h-2zM24,8h2v1h-2zM28,8h1v1h-1zM30,8h3v1h-3zM1,9h1v1h-1zM4,9h1v1h-1zM8,9h1v1h-1zM10,9h6v1h-6zM17,9h1v1h-1zM19,9h1v1h-1zM21,9h3v1h-3zM28,9h3v1h-3zM0,10h1v1h-1zM4,10h6v1h-6zM13,10h1v1h-1zM15,10h2v1h-2zM20,10h1v1h-1zM22,10h5v1h-5zM28,10h5v1h-5zM0,11h1v1h-1zM2,11h1v1h-1zM5,11h1v1h-1zM11,11h3v1h-3zM15,11h1v1h-1zM18,11h1v1h-1zM20,11h3v1h-3zM27,11h1v1h-1zM30,11h3v1h-3zM0,12h1v1h-1zM3,12h4v1h-4zM9,12h1v1h-1zM11,12h1v1h-1zM13,12h1v1h-1zM15,12h1v1h-1zM17,12h1v1h-1zM19,12h1v1h-1zM21,12h1v1h-1zM24,12h1v1h-1zM26,12h1v1h-1zM0,13h1v1h-1zM2,13h3v1h-3zM8,13h2v1h-2zM12,13h1v1h-1zM14,13h1v1h-1zM18,13h3v1h-3zM23,13h1v1h-1zM27,13h1v1h-1zM29,13h1v1h-1zM5,14h2v1h-2zM12,14h2v1h-2zM15,14h1v1h-1zM17,14h4v1h-4zM24,14h1v1h-1zM26,14h1v1h-1zM28,14h3v1h-3zM1,15h1v1h-1zM5,15h1v1h-1zM7,15h1v1h-1zM9,15h2v1h-2zM12,15h1v1h-1zM14,15h1v1h-1zM16,15h1v1h-1zM18,15h1v1h-1zM20,15h1v1h-1zM25,15h1v1h-1zM28,15h1v1h-1zM30,15h1v1h-1zM32,15h1v1h-1zM0,16h7v1h-7zM8,16h1v1h-1zM11,16h2v1h-2zM14,16h2v1h-2zM22,16h8v1h-8zM2,17h4v1h-4zM8,17h2v1h-2zM11,17h1v1h-1zM15,17h1v1h-1zM17,17h4v1h-4zM22,17h1v1h-1zM24,17h3v1h-3zM28,17h1v1h-1zM30,17h1v1h-1zM32,17h1v1h-1zM0,18h2v1h-2zM6,18h1v1h-1zM9,18h2v1h-2zM14,18h6v1h-6zM21,18h3v1h-3zM25,18h3v1h-3zM29,18h2v1h-2zM32,18h1v1h-1zM1,19h1v1h-1zM4,19h1v1h-1zM7,19h4v1h-4zM13,19h1v1h-1zM15,19h2v1h-2zM20,19h1v1h-1zM22,19h2v1h-2zM28,19h3v1h-3zM0,20h1v1h-1zM3,20h1v1h-1zM5,20h3v1h-3zM10,20h1v1h-1zM16,20h1v1h-1zM18,20h2v1h-2zM21,20h2v1h-2zM27,20h1v1h-1zM29,20h1v1h-1zM31,20h1v1h-1zM0,21h1v1h-1zM3,21h1v1h-1zM7,21h1v1h-1zM13,21h1v1h-1zM21,21h1v1h-1zM23,21h1v1h-1zM27,21h3v1h-3zM0,22h1v1h-1zM2,22h1v1h-1zM6,22h2v1h-2zM10,22h1v1h-1zM14,22h1v1h-1zM17,22h1v1h-1zM19,22h2v1h-2zM22,22h6v1h-6zM31,22h2v1h-2zM0,23h1v1h-1zM2,23h3v1h-3zM9,23h2v1h-2zM12,23h4v1h-4zM17,23h1v1h-1zM19,23h2v1h-2zM25,23h2v1h-2zM30,23h2v1h-2zM0,24h3v1h-3zM5,24h2v1h-2zM9,24h1v1h-1zM11,24h2v1h-2zM14,24h1v1h-1zM16,24h1v1h-1zM24,24h5v1h-5zM8,25h2v1h-2zM14,25h4v1h-4zM21,25h4v1h-4zM28,25h1v1h-1zM30,25h2v1h-2zM0,26h7v1h-7zM8,26h1v1h-1zM11,26h1v1h-1zM13,26h3v1h-3zM17,26h1v1h-1zM19,26h2v1h-2zM23,26h2v1h-2zM26,26h1v1h-1zM28,26h1v1h-1zM30,26h1v1h-1zM0,27h1v1h-1zM6,27h1v1h-1zM8,27h1v1h-1zM10,27h1v1h-1zM12,27h1v1h-1zM16,27h3v1h-3zM20,27h5v1h-5zM28,27h3v1h-3zM0,28h1v1h-1zM2,28h3v1h-3zM6,28h1v1h-1zM8,28h2v1h-2zM12,28h2v1h-2zM16,28h2v1h-2zM19,28h1v1h-1zM21,28h8v1h-8zM31,28h1v1h-1zM0,29h1v1h-1zM2,29h3v1h-3zM6,29h1v1h-1zM8,29h1v1h-1zM10,29h2v1h-2zM13,29h2v1h-2zM16,29h3v1h-3zM22,29h1v1h-1zM25,29h1v1h-1zM27,29h1v1h-1zM30,29h1v1h-1zM32,29h1v1h-1zM0,30h1v1h-1zM2,30h3v1h-3zM6,30h1v1h-1zM9,30h2v1h-2zM12,30h1v1h-1zM14,30h2v1h-2zM19,30h1v1h-1zM24,30h1v1h-1zM27,30h2v1h-2zM31,30h2v1h-2zM0,31h1v1h-1zM6,31h1v1h-1zM9,31h6v1h-6zM19,31h2v1h-2zM27,31h6v1h-6zM0,32h7v1h-7zM8,32h1v1h-1zM10,32h1v1h-1zM12,32h1v1h-1zM15,32h3v1h-3zM19,32h1v1h-1zM23,32h2v1h-2zM26,32h3v1h-3z' }, mug: { n: 29, p: 'M0,0h7v1h-7zM10,0h4v1h-4zM16,0h5v1h-5zM22,0h7v1h-7zM0,1h1v1h-1zM6,1h1v1h-1zM12,1h5v1h-5zM20,1h1v1h-1zM22,1h1v1h-1zM28,1h1v1h-1zM0,2h1v1h-1zM2,2h3v1h-3zM6,2h1v1h-1zM8,2h2v1h-2zM12,2h1v1h-1zM15,2h1v1h-1zM18,2h3v1h-3zM22,2h1v1h-1zM24,2h3v1h-3zM28,2h1v1h-1zM0,3h1v1h-1zM2,3h3v1h-3zM6,3h1v1h-1zM8,3h1v1h-1zM11,3h4v1h-4zM17,3h1v1h-1zM19,3h1v1h-1zM22,3h1v1h-1zM24,3h3v1h-3zM28,3h1v1h-1zM0,4h1v1h-1zM2,4h3v1h-3zM6,4h1v1h-1zM8,4h2v1h-2zM11,4h1v1h-1zM16,4h1v1h-1zM18,4h2v1h-2zM22,4h1v1h-1zM24,4h3v1h-3zM28,4h1v1h-1zM0,5h1v1h-1zM6,5h1v1h-1zM8,5h1v1h-1zM10,5h7v1h-7zM18,5h1v1h-1zM22,5h1v1h-1zM28,5h1v1h-1zM0,6h7v1h-7zM8,6h1v1h-1zM10,6h1v1h-1zM12,6h1v1h-1zM14,6h1v1h-1zM16,6h1v1h-1zM18,6h1v1h-1zM20,6h1v1h-1zM22,6h7v1h-7zM8,7h4v1h-4zM14,7h1v1h-1zM16,7h1v1h-1zM0,8h1v1h-1zM2,8h5v1h-5zM10,8h1v1h-1zM15,8h3v1h-3zM20,8h1v1h-1zM22,8h5v1h-5zM1,9h3v1h-3zM5,9h1v1h-1zM7,9h2v1h-2zM13,9h1v1h-1zM16,9h1v1h-1zM18,9h3v1h-3zM22,9h3v1h-3zM28,9h1v1h-1zM0,10h1v1h-1zM2,10h1v1h-1zM5,10h3v1h-3zM9,10h3v1h-3zM13,10h5v1h-5zM20,10h1v1h-1zM23,10h1v1h-1zM4,11h2v1h-2zM9,11h5v1h-5zM15,11h2v1h-2zM21,11h1v1h-1zM24,11h2v1h-2zM27,11h1v1h-1zM1,12h1v1h-1zM6,12h2v1h-2zM9,12h1v1h-1zM12,12h1v1h-1zM14,12h2v1h-2zM17,12h1v1h-1zM19,12h1v1h-1zM23,12h1v1h-1zM25,12h2v1h-2zM2,13h2v1h-2zM7,13h2v1h-2zM12,13h1v1h-1zM16,13h9v1h-9zM28,13h1v1h-1zM0,14h2v1h-2zM3,14h1v1h-1zM5,14h2v1h-2zM11,14h2v1h-2zM15,14h1v1h-1zM17,14h1v1h-1zM21,14h2v1h-2zM25,14h2v1h-2zM1,15h1v1h-1zM3,15h2v1h-2zM14,15h1v1h-1zM19,15h2v1h-2zM23,15h1v1h-1zM27,15h1v1h-1zM0,16h2v1h-2zM4,16h6v1h-6zM12,16h1v1h-1zM15,16h3v1h-3zM20,16h1v1h-1zM25,16h2v1h-2zM0,17h3v1h-3zM4,17h1v1h-1zM9,17h2v1h-2zM12,17h3v1h-3zM16,17h1v1h-1zM19,17h2v1h-2zM22,17h1v1h-1zM24,17h1v1h-1zM26,17h1v1h-1zM28,17h1v1h-1zM0,18h1v1h-1zM3,18h1v1h-1zM6,18h10v1h-10zM17,18h1v1h-1zM23,18h2v1h-2zM26,18h1v1h-1zM0,19h1v1h-1zM2,19h1v1h-1zM4,19h2v1h-2zM8,19h2v1h-2zM13,19h1v1h-1zM18,19h4v1h-4zM27,19h1v1h-1zM0,20h1v1h-1zM2,20h1v1h-1zM6,20h1v1h-1zM8,20h2v1h-2zM11,20h1v1h-1zM14,20h2v1h-2zM17,20h1v1h-1zM19,20h6v1h-6zM26,20h3v1h-3zM8,21h1v1h-1zM11,21h2v1h-2zM16,21h3v1h-3zM20,21h1v1h-1zM24,21h5v1h-5zM0,22h7v1h-7zM9,22h2v1h-2zM15,22h2v1h-2zM18,22h3v1h-3zM22,22h1v1h-1zM24,22h3v1h-3zM0,23h1v1h-1zM6,23h1v1h-1zM8,23h2v1h-2zM11,23h1v1h-1zM14,23h2v1h-2zM20,23h1v1h-1zM24,23h1v1h-1zM27,23h2v1h-2zM0,24h1v1h-1zM2,24h3v1h-3zM6,24h1v1h-1zM8,24h2v1h-2zM11,24h2v1h-2zM15,24h1v1h-1zM17,24h1v1h-1zM20,24h5v1h-5zM26,24h1v1h-1zM0,25h1v1h-1zM2,25h3v1h-3zM6,25h1v1h-1zM8,25h2v1h-2zM13,25h2v1h-2zM16,25h1v1h-1zM23,25h1v1h-1zM25,25h4v1h-4zM0,26h1v1h-1zM2,26h3v1h-3zM6,26h1v1h-1zM8,26h2v1h-2zM12,26h4v1h-4zM17,26h2v1h-2zM20,26h8v1h-8zM0,27h1v1h-1zM6,27h1v1h-1zM10,27h1v1h-1zM15,27h2v1h-2zM20,27h2v1h-2zM23,27h3v1h-3zM27,27h1v1h-1zM0,28h7v1h-7zM8,28h1v1h-1zM11,28h2v1h-2zM15,28h3v1h-3zM19,28h1v1h-1zM22,28h2v1h-2zM26,28h1v1h-1z' } };
function flipQr(q, label) {
  return '<div class="flip-qr"><svg viewBox="-1 -1 ' + (q.n + 2) + ' ' + (q.n + 2) + '" shape-rendering="crispEdges"><path d="' + q.p + '" fill="#000"/></svg><div class="flip-qr-label">' + label + '</div></div>';
}
function flipBeerInner(b) {
  const meta = [b.style, b.abv ? b.abv + '% ABV' : '', b.price ? fmtP(b.price) : ''].filter(Boolean).map((s) => escHtml(String(s))).join(' &nbsp;·&nbsp; ');
  const photo = b.image_url ? '<img class="flip-beer-photo" src="' + escHtml(b.image_url) + '">' : '<div class="flip-beer-photo-empty">Beer photo</div>';
  return '<div class="flip-beer-name">' + escHtml(b.name || '') + '</div><div class="flip-beer-meta">' + meta + '</div>' + photo
    + '<div class="flip-beer-desc">' + escHtml(b.long_description || b.description || '') + '</div>'
    + '<div class="flip-beer-footer">' + flipQr(FLIP_QR.tap, 'Our Tap List') + '<img class="flip-beer-logo" src="' + flipAsset('lvbc-arch-logo.png') + '">' + flipQr(FLIP_QR.mug, 'Join Our Mug Club!') + '</div>';
}
function flipBeerSlot(b) {
  return '<div class="half-slot">' + (b ? '<div class="half-card">' + flipBrickBorderSvg() + '<div class="flip-inner">' + flipBeerInner(b) + '</div></div>' : '') + '</div>';
}
function buildFlipBeerHtml(beerList) {
  // A single beer prints twice on its sheet; otherwise two different beers share each sheet.
  const list = beerList.length === 1 ? [beerList[0], beerList[0]] : beerList;
  let pages = '';
  for (let i = 0; i < list.length; i += 2) pages += '<div class="page">' + flipBeerSlot(list[i]) + '<div class="cut-line"></div>' + flipBeerSlot(list[i + 1]) + '</div>';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Beer Flip Cards — Lago Vista Brewing</title>' + FLIP_FONT_LINK + '<style>' + HALF_BASE_CSS + FLIP_CSS + FLIP_BEER_CSS + '</style></head><body>' + pages + '</body></html>';
}
let flipBeerList = [], flipSelected = {}, flipPickerFull = false;
async function openFlipBeerPicker() {
  flipPickerFull = false;
  document.getElementById('flip-photo-opts').style.display = 'none';
  flipStatus('Loading beers...');
  try {
    flipBeerList = (await fetchBeersForMenu()).filter((b) => (b.category || '').toLowerCase().indexOf('guest') === -1);
    flipSelected = {};
    flipBeerList.forEach((b) => { flipSelected[b.id] = true; });
    renderFlipPicker();
    document.getElementById('flip-modal').style.display = 'flex';
    flipStatus('');
  } catch (e) { flipStatus('Error: ' + e.message); }
}
function renderFlipPicker() { renderBeerPickerList('flip-picker-list', flipBeerList, flipSelected, renderFlipPicker); }
function flipSelectAll() { flipBeerList.forEach((b) => { flipSelected[b.id] = true; }); renderFlipPicker(); }
function flipSelectNone() { flipBeerList.forEach((b) => { flipSelected[b.id] = false; }); renderFlipPicker(); }
function closeFlipPicker() { document.getElementById('flip-modal').style.display = 'none'; }
function genFlipBeers() {
  const selected = flipBeerList.filter((b) => !!flipSelected[b.id]);
  if (!selected.length) { flipStatus('No beers selected.'); return; }
  closeFlipPicker();
  if (flipPickerFull) {
    openHtml(flipFullPage('Beer Full Sheets', selected.map(flipBeerInner), flipPhotoCss()));
    flipStatus(selected.length + ' full beer sheet' + (selected.length !== 1 ? 's' : '') + ' generated — one per 8.5×11 page.');
    return;
  }
  openHtml(buildFlipBeerHtml(selected));
  flipStatus(selected.length + ' beer flip card' + (selected.length !== 1 ? 's' : '') + ' generated — two per sheet.');
}

// ---- Flip Menus: Full Sheets (8.5x11 versions of the flip cards, one card per page) ----
// Same inner markup as the half-sheet cards, restyled ~1.35x larger inside a taller brick frame.
const FLIP_FULL_BORDER = { W: 850, H: 1100, m: 25, band: 62, tw: 62, th: 31, gap: 4 };
const FLIP_FULL_CSS = '.page .full-card{width:8.5in;height:11in;transform:none;}.full-card .flip-inner{top:1.05in;bottom:1in;left:1.05in;right:1.05in;}'
  + '.full-card .flip-logo{height:1.2in;margin-bottom:12px;}.full-card .flip-title{font-size:30px;margin-bottom:14px;}.full-card .flip-intro{font-size:17.5px;margin-bottom:16px;}'
  + '.full-card .flip-rules{font-size:16.5px;padding-left:24px;margin-bottom:16px;}.full-card .flip-rules li{margin-bottom:6px;}.full-card .flip-fail{font-size:17px;margin-bottom:16px;}.full-card .flip-thanks{font-size:18px;margin-bottom:6px;}.full-card .flip-wifi{font-size:26px;}'
  + '.full-card .flip-rel{margin-bottom:40px;}.full-card .flip-rel-style{font-size:36px;}.full-card .flip-rel-note{font-size:21px;margin-top:8px;}.full-card .flip-rel-list{margin-top:8px;}.full-card .flip-rel-qr .flip-qr{width:2in;}.full-card .flip-rel-qr .flip-qr svg{width:1.5in;height:1.5in;}'
  + '.full-card .flip-beer-name{font-size:44px;margin-bottom:8px;}.full-card .flip-beer-meta{font-size:19px;margin-bottom:16px;}.full-card .flip-beer-photo,.full-card .flip-beer-photo-empty{width:3.64in;height:3.29in;border-radius:10px;}'
  + '.full-card .flip-beer-desc{font-size:18.5px;margin:16px 0 10px;}.full-card .flip-beer-logo{height:1.4in;margin-top:-0.1in;}.full-card .flip-qr{width:1.7in;}.full-card .flip-qr svg{width:1.2in;height:1.2in;}.full-card .flip-qr-label{font-size:16px;}';
function flipFullPage(title, innerList, extraCss) {
  const pages = innerList.map((inner) => '<div class="page"><div class="half-card full-card">' + flipBrickBorderSvg(FLIP_FULL_BORDER) + '<div class="flip-inner">' + inner + '</div></div></div>').join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>' + title + ' — Lago Vista Brewing</title>' + FLIP_FONT_LINK + '<style>' + HALF_BASE_CSS + FLIP_CSS + FLIP_BEER_CSS + FLIP_RELEASES_CSS + FLIP_FULL_CSS + (extraCss || '') + '</style></head><body>' + pages + '</body></html>';
}
async function genFullPolicies() {
  flipStatus('Loading policies...');
  openHtml(flipFullPage('Policies Full Sheet', [flipPoliciesInner(await fetchPolicies())], ''));
  flipStatus('Policies full sheet generated — 8.5×11.');
}
async function genFullReleases() {
  flipStatus('Loading releases...');
  openHtml(flipFullPage('Upcoming Releases Full Sheet', [flipReleasesInner(await fetchReleases())], ''));
  flipStatus('Upcoming Releases full sheet generated — 8.5×11.');
}
// Print-time photo framing for the full sheets: "whole" shows the entire photo at the chosen height;
// "crop" fills a frame and slides the crop up/down.
function flipPhotoOptsChanged() {
  const crop = document.getElementById('flip-ph-fit').value === 'crop';
  document.getElementById('flip-ph-pos-wrap').style.display = crop ? 'block' : 'none';
  document.getElementById('flip-ph-size-val').textContent = document.getElementById('flip-ph-size').value;
  document.getElementById('flip-ph-pos-val').textContent = document.getElementById('flip-ph-pos').value;
}
function flipPhotoCss() {
  const h = Number(document.getElementById('flip-ph-size').value) || 3.6;
  const crop = document.getElementById('flip-ph-fit').value === 'crop';
  const pos = Number(document.getElementById('flip-ph-pos').value);
  const w = Math.min(6.2, h * 1.15).toFixed(2);
  return crop
    ? '.full-card .flip-beer-photo,.full-card .flip-beer-photo-empty{width:' + w + 'in;height:' + h + 'in;object-fit:cover;object-position:50% ' + pos + '%;}'
    : '.full-card .flip-beer-photo{width:auto;height:' + h + 'in;max-width:100%;object-fit:contain;}.full-card .flip-beer-photo-empty{width:' + w + 'in;height:' + h + 'in;}';
}
async function openFullBeerPicker() {
  await openFlipBeerPicker();
  flipPickerFull = true;
  document.getElementById('flip-photo-opts').style.display = 'block';
  flipPhotoOptsChanged();
}
