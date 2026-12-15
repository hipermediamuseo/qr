/* QR Studio — panel de QR dinámicos con diseño personalizable.
   Datos: links.json (contenido, lo lee index.html al escanear) y designs.json (estilo de cada QR).
   Con GitHub conectado guarda vía API; sin conexión guarda en este navegador (modo local). */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clone = o => JSON.parse(JSON.stringify(o));
const LS = { cfg: 'qrstudio.cfg', data: 'qrstudio.data', designs: 'qrstudio.designs' };

let cfg = JSON.parse(localStorage.getItem(LS.cfg) || '{}');
let data = { qrs: {} }, designs = {}, sha = { links: null, designs: null };
let curId = null, cur = null, curDesign = null, isNew = false, dirty = false;
const mediaCache = {}; // ruta en el repo -> dataURL (para ver al instante antes de que Pages publique)

const DEFAULT_DESIGN = {
  shape: 'square', margin: 12, ecl: 'Q',
  dots: { type: 'rounded', mode: 'solid', c1: '#111111', c2: '#7c3aed', rot: 45 },
  cornerSq: { type: 'extra-rounded', color: '#111111' },
  cornerDot: { type: 'dot', color: '#111111' },
  bg: { color: '#ffffff', transparent: false },
  logo: { src: null, size: 0.32, margin: 6, hide: true }
};

const PRESETS = {
  'Clásico':   { dots: { type: 'square', mode: 'solid', c1: '#000000' }, cornerSq: { type: 'square', color: '#000000' }, cornerDot: { type: 'square', color: '#000000' }, shape: 'square' },
  'Suave':     { dots: { type: 'rounded', mode: 'solid', c1: '#1f2937' }, cornerSq: { type: 'extra-rounded', color: '#1f2937' }, cornerDot: { type: 'dot', color: '#1f2937' }, shape: 'square' },
  'Puntos':    { dots: { type: 'dots', mode: 'solid', c1: '#111827' }, cornerSq: { type: 'dot', color: '#111827' }, cornerDot: { type: 'dot', color: '#111827' }, shape: 'square' },
  'Elegante':  { dots: { type: 'classy-rounded', mode: 'solid', c1: '#1e293b' }, cornerSq: { type: 'extra-rounded', color: '#a16207' }, cornerDot: { type: 'dot', color: '#a16207' }, shape: 'square' },
  'Violeta':   { dots: { type: 'rounded', mode: 'linear', c1: '#7c3aed', c2: '#db2777', rot: 45 }, cornerSq: { type: 'extra-rounded', color: '#7c3aed' }, cornerDot: { type: 'dot', color: '#db2777' }, shape: 'square' },
  'Océano':    { dots: { type: 'extra-rounded', mode: 'radial', c1: '#0284c7', c2: '#1e3a8a' }, cornerSq: { type: 'extra-rounded', color: '#1e3a8a' }, cornerDot: { type: 'dot', color: '#0284c7' }, shape: 'square' },
  'Bosque':    { dots: { type: 'classy', mode: 'linear', c1: '#15803d', c2: '#064e3b', rot: 90 }, cornerSq: { type: 'square', color: '#064e3b' }, cornerDot: { type: 'square', color: '#15803d' }, shape: 'square' },
  'Circular':  { dots: { type: 'dots', mode: 'linear', c1: '#111111', c2: '#4b5563', rot: 0 }, cornerSq: { type: 'dot', color: '#111111' }, cornerDot: { type: 'dot', color: '#111111' }, shape: 'circle' }
};

/* ---------- utilidades ---------- */
function getPath(o, p) { return p.split('.').reduce((a, k) => a && a[k], o); }
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k] ??= {}, o)[last] = v; }
function deepMerge(base, over) {
  const out = clone(base);
  for (const k in over) out[k] = over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) ? deepMerge(out[k] || {}, over[k]) : over[k];
  return out;
}
const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const b64enc = s => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); return btoa(bin); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function normUrl(u) { u = (u || '').trim(); if (!u) return ''; return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; }

let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', err ? 5000 : 2500); }

async function resizeImage(file, max, type, quality) {
  const url = await blobToDataURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const ctx = c.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL(type, quality);
}

/* ---------- GitHub ---------- */
const connected = () => !!(cfg.owner && cfg.repo && cfg.token);
const branch = () => cfg.branch || 'main';
function baseUrl(c = cfg) {
  if (c.baseUrl) return c.baseUrl.trim().replace(/\/?$/, '/');
  if (!c.owner || !c.repo) return null;
  const o = c.owner.toLowerCase();
  return c.repo.toLowerCase() === o + '.github.io' ? `https://${o}.github.io/` : `https://${o}.github.io/${c.repo}/`;
}
async function api(path, opts = {}, c = cfg) {
  const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}${path ? '/' + path : ''}`, {
    ...opts, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) }
  });
  if (r.status === 404 && (!opts.method || opts.method === 'GET')) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || 'HTTP ' + r.status); e.status = r.status; throw e; }
  return j;
}
async function readJson(path) {
  const j = await api(`contents/${path}?ref=${encodeURIComponent(branch())}`);
  if (!j) return { json: null, sha: null };
  let txt = j.content ? b64dec(j.content) : null;
  if (txt === null && j.download_url) txt = await (await fetch(j.download_url, { cache: 'no-store' })).text(); // >1 MB
  return { json: JSON.parse(txt || 'null'), sha: j.sha };
}
async function writeFile(path, contentB64, fileSha, message) {
  const body = { message, content: contentB64, branch: branch() };
  if (fileSha) body.sha = fileSha;
  const j = await api(`contents/${path}`, { method: 'PUT', body: JSON.stringify(body) });
  return j.content.sha;
}
async function writeJson(path, obj, key, message) {
  const content = b64enc(JSON.stringify(obj, null, 2) + '\n');
  try { sha[key] = await writeFile(path, content, sha[key], message); }
  catch (e) {
    if (e.status === 409 || e.status === 422) { // sha desactualizado: releer y reintentar
      const r = await api(`contents/${path}?ref=${encodeURIComponent(branch())}`);
      sha[key] = await writeFile(path, content, r && r.sha, message);
    } else throw e;
  }
}

/* ---------- carga / guardado ---------- */
function setStatus() {
  const s = $('#status');
  if (connected()) { s.textContent = `GitHub · ${cfg.owner}/${cfg.repo}`; s.className = 'pill ok'; }
  else { s.textContent = 'Modo local (sin GitHub)'; s.className = 'pill'; }
}
async function load() {
  setStatus();
  if (connected()) {
    try {
      const [a, b] = await Promise.all([readJson('links.json'), readJson('designs.json')]);
      data = a.json && a.json.qrs ? a.json : { qrs: {} }; sha.links = a.sha;
      designs = b.json || {}; sha.designs = b.sha;
    } catch (e) {
      $('#status').className = 'pill err'; $('#status').textContent = 'Error de GitHub';
      toast('No pude leer el repositorio: ' + e.message, true);
    }
  } else {
    data = JSON.parse(localStorage.getItem(LS.data) || '{"qrs":{}}');
    designs = JSON.parse(localStorage.getItem(LS.designs) || '{}');
  }
  renderList();
  const first = Object.keys(data.qrs)[0];
  if (first) select(first); else showEditor(false);
}

async function save() {
  readContentForm();
  const id = isNew ? slug($('#fId').value) : curId;
  if (!id) return toast('Ponle un ID (letras, números y guiones).', true);
  if (isNew && data.qrs[id]) return toast('Ya existe un QR con ese ID.', true);
  if (cur.type === 'link' && !cur.url) return toast('Escribe la URL de destino.', true);

  cur.updated = new Date().toISOString();
  const prevId = curId;
  data.qrs[id] = cur; designs[id] = curDesign;
  if (isNew && prevId && prevId !== id) { delete data.qrs[prevId]; delete designs[prevId]; }
  curId = id;

  const btn = $('#btnSave'); btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    if (connected()) {
      await writeJson('links.json', data, 'links', `QR "${id}": actualizar contenido`);
      await writeJson('designs.json', designs, 'designs', `QR "${id}": actualizar diseño`);
      toast('Guardado en GitHub. El cambio se ve al escanear en ~1 minuto.');
    } else {
      localStorage.setItem(LS.data, JSON.stringify(data));
      localStorage.setItem(LS.designs, JSON.stringify(designs));
      toast('Guardado en este navegador (modo local).');
    }
    isNew = false; setDirty(false); $('#fId').disabled = true;
    renderList(); renderQR();
  } catch (e) {
    toast('Error al guardar: ' + e.message, true);
  } finally { btn.disabled = false; btn.textContent = 'Guardar'; }
}

async function removeCurrent() {
  if (!curId) return;
  if (isNew) { cur = null; curId = null; isNew = false; setDirty(false); renderList(); return showEditor(false); }
  if (!(await ask(`¿Eliminar el QR "${curId}"? Los QR impresos con este ID dejarán de funcionar.`, 'Eliminar', true))) return;
  const id = curId;
  delete data.qrs[id]; delete designs[id];
  try {
    if (connected()) {
      await writeJson('links.json', data, 'links', `QR "${id}": eliminar`);
      await writeJson('designs.json', designs, 'designs', `QR "${id}": eliminar diseño`);
    } else {
      localStorage.setItem(LS.data, JSON.stringify(data));
      localStorage.setItem(LS.designs, JSON.stringify(designs));
    }
    toast('QR eliminado.');
  } catch (e) { toast('Error al eliminar: ' + e.message, true); }
  curId = null; cur = null; setDirty(false);
  renderList();
  const first = Object.keys(data.qrs)[0];
  first ? select(first) : showEditor(false);
}

async function uploadMedia(file, kind) {
  let dataUrl, ext;
  if (kind === 'image' && /^image\/(png|jpe?g|webp|bmp|heic|heif)$/i.test(file.type)) {
    dataUrl = await resizeImage(file, 1600, 'image/jpeg', 0.85); ext = 'jpg';
  } else {
    if (file.size > 25 * 1024 * 1024) throw new Error('El archivo pesa más de 25 MB.');
    dataUrl = await blobToDataURL(file);
    ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  if (!connected()) return dataUrl; // modo local: se guarda incrustado
  const base = slug(file.name.replace(/\.[^.]+$/, '')) || kind;
  const path = `media/${curId || 'qr'}-${base}-${Date.now().toString(36)}.${ext}`;
  await writeFile(path, dataUrl.split(',')[1], null, `Subir ${path}`);
  mediaCache[path] = dataUrl;
  return path;
}
const mediaSrc = p => mediaCache[p] || p;

/* ---------- lista ---------- */
function renderList() {
  const q = $('#search').value.toLowerCase();
  const ul = $('#qrList'); ul.innerHTML = '';
  const ids = Object.keys(data.qrs).sort((a, b) => (data.qrs[b].updated || '').localeCompare(data.qrs[a].updated || ''));
  if (isNew && curId && !ids.includes(curId)) ids.unshift(curId);
  for (const id of ids) {
    const e = id === curId && cur ? cur : data.qrs[id];
    if (q && !(id + ' ' + (e.name || '')).toLowerCase().includes(q)) continue;
    const li = document.createElement('li');
    li.className = (id === curId ? 'sel ' : '') + (e.active === false ? 'off' : '');
    const b = document.createElement('b'); b.textContent = e.name || id;
    const s = document.createElement('span'); s.textContent = `${id} · ${{ link: 'Enlace', page: 'Página', file: 'Archivo' }[e.type] || ''}${id === curId && isNew ? ' · sin guardar' : ''}`;
    li.append(b, s); li.onclick = () => select(id);
    ul.append(li);
  }
  if (!ul.children.length) ul.innerHTML = '<li class="muted small" style="cursor:default">Sin QR todavía.</li>';
}

// Diálogo propio (algunos navegadores integrados bloquean confirm())
function ask(msg, yes = 'Aceptar', danger = false) {
  return new Promise(res => {
    const d = $('#ask'); $('#askMsg').textContent = msg;
    const y = $('#askYes'); y.textContent = yes; y.className = 'btn ' + (danger ? 'danger-solid' : 'primary');
    d.returnValue = ''; d.onclose = () => res(d.returnValue === 'yes'); d.showModal();
  });
}
async function confirmDiscard() { return !dirty || ask('Tienes cambios sin guardar. ¿Descartarlos?', 'Descartar', true); }

async function select(id) {
  if (id === curId) return;
  if (!(await confirmDiscard())) return;
  isNew = false; curId = id;
  cur = clone(data.qrs[id]);
  curDesign = deepMerge(DEFAULT_DESIGN, designs[id] || {});
  fillForms(); setDirty(false); showEditor(true); renderList(); renderQR();
}

async function newQR() {
  if (!(await confirmDiscard())) return;
  isNew = true;
  let n = 1; while (data.qrs['qr-' + n]) n++;
  curId = 'qr-' + n;
  cur = { name: '', type: 'link', url: '', active: true, page: { title: '', text: '', images: [], buttons: [], accent: '#7c3aed' } };
  const lastId = Object.keys(designs)[0];
  curDesign = deepMerge(DEFAULT_DESIGN, lastId ? designs[lastId] : {}); // hereda el último estilo (y logo)
  fillForms(); setDirty(true); showEditor(true); renderList(); renderQR();
  $('#fName').focus();
}

function showEditor(on) { $('#empty').hidden = on; $('#editorBody').hidden = !on; if (!on) { $('#qrBox').innerHTML = ''; $('#qrUrl').textContent = '—'; $('#scanState').textContent = ''; $('#warn').hidden = true; } }
function setDirty(v) { dirty = v; $('#dirty').textContent = v ? '● Cambios sin guardar' : ''; }

/* ---------- formulario de contenido ---------- */
function fillForms() {
  $('#fName').value = cur.name || '';
  $('#fId').value = curId; $('#fId').disabled = !isNew; delete $('#fId').dataset.touched;
  $('#fActive').checked = cur.active !== false;
  $('#fUrl').value = cur.url || '';
  cur.page ??= { title: '', text: '', images: [], buttons: [], accent: '#7c3aed' };
  $('#pTitle').value = cur.page.title || '';
  $('#pText').value = cur.page.text || '';
  $('#pAccent').value = cur.page.accent || '#7c3aed';
  $('#fFileName').textContent = cur.file ? cur.file.startsWith('data:') ? 'Archivo cargado (modo local)' : cur.file : 'Sin archivo.';
  setType(cur.type || 'link', true);
  renderImages(); renderButtons(); fillDesign();
}
function readContentForm() {
  if (!cur) return;
  cur.name = $('#fName').value.trim();
  cur.active = $('#fActive').checked;
  cur.url = normUrl($('#fUrl').value);
  cur.page.title = $('#pTitle').value.trim();
  cur.page.text = $('#pText').value;
  cur.page.accent = $('#pAccent').value;
  cur.page.buttons = $$('#pButtons .btnrow').map(r => ({ label: r.children[0].value.trim(), url: normUrl(r.children[1].value) })).filter(b => b.url);
}
function setType(t, silent) {
  cur.type = t;
  $$('#fType button').forEach(b => b.classList.toggle('on', b.dataset.v === t));
  $$('[data-show]').forEach(el => el.hidden = el.dataset.show !== t);
  if (!silent) { setDirty(true); renderList(); renderQR(); }
}
function renderImages() {
  const box = $('#pImages'); box.innerHTML = '';
  (cur.page.images || []).forEach((src, i) => {
    const d = document.createElement('div'); d.className = 'thumb';
    const img = document.createElement('img'); img.src = mediaSrc(src);
    const x = document.createElement('button'); x.textContent = '×'; x.title = 'Quitar';
    x.onclick = () => { cur.page.images.splice(i, 1); renderImages(); setDirty(true); };
    d.append(img, x); box.append(d);
  });
}
function renderButtons() {
  const box = $('#pButtons'); box.innerHTML = '';
  (cur.page.buttons || []).forEach(b => addButtonRow(b));
}
function addButtonRow(b = { label: '', url: '' }) {
  const r = document.createElement('div'); r.className = 'btnrow';
  r.innerHTML = '<input class="input" placeholder="Texto del botón"><input class="input" placeholder="https://… / tel:… / mailto:…"><button class="btn small ghost">×</button>';
  r.children[0].value = b.label || ''; r.children[1].value = b.url || '';
  r.children[2].onclick = () => { r.remove(); setDirty(true); };
  $('#pButtons').append(r);
}

/* ---------- diseño ---------- */
function fillDesign() {
  $$('#tab-design [data-d]').forEach(el => {
    const v = getPath(curDesign, el.dataset.d);
    if (el.classList.contains('chips')) [...el.children].forEach(b => b.classList.toggle('on', b.dataset.v === v));
    else if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  });
  $$('[data-grad]').forEach(el => el.hidden = curDesign.dots.mode === 'solid');
  const lt = $('#logoThumb'); lt.innerHTML = '';
  if (curDesign.logo.src) { const i = document.createElement('img'); i.src = curDesign.logo.src; lt.append(i); } else lt.textContent = 'Sin logo';
}
function onDesignChange(path, value) {
  setPath(curDesign, path, value);
  if (path === 'dots.mode') $$('[data-grad]').forEach(el => el.hidden = value === 'solid');
  setDirty(true); renderQRDebounced();
}
function buildPresets() {
  const box = $('#presets');
  for (const [name, p] of Object.entries(PRESETS)) {
    const d = document.createElement('div'); d.className = 'preset';
    const opts = buildOptions(deepMerge(DEFAULT_DESIGN, p), 'https://qr.studio/preset', 120);
    if (window.QRCodeStyling) new QRCodeStyling(opts).append(d);
    d.append(name);
    d.onclick = () => {
      if (!curDesign) return;
      const keep = { logo: curDesign.logo, bg: curDesign.bg, margin: curDesign.margin, ecl: curDesign.ecl };
      curDesign = deepMerge(deepMerge(DEFAULT_DESIGN, p), keep);
      fillDesign(); setDirty(true); renderQR();
    };
    box.append(d);
  }
}

/* ---------- QR ---------- */
function qrData() {
  const b = baseUrl();
  const base = b || location.href.replace(/[^/]*([?#].*)?$/, ''); // modo local: misma carpeta que el panel
  return base + '?id=' + encodeURIComponent(curId);
}
function buildOptions(d, text, size) {
  const k = size / 300;
  const grad = d.dots.mode === 'solid' ? undefined : {
    type: d.dots.mode, rotation: (d.dots.rot || 0) * Math.PI / 180,
    colorStops: [{ offset: 0, color: d.dots.c1 }, { offset: 1, color: d.dots.c2 }]
  };
  const o = {
    width: size, height: size, type: 'canvas', shape: d.shape, data: text,
    margin: Math.round(d.margin * k),
    qrOptions: { errorCorrectionLevel: d.logo.src ? 'H' : d.ecl },
    dotsOptions: { type: d.dots.type, color: d.dots.c1, ...(grad ? { gradient: grad } : {}) },
    backgroundOptions: { color: d.bg.transparent ? 'rgba(0,0,0,0)' : d.bg.color },
    cornersSquareOptions: { type: d.cornerSq.type, color: d.cornerSq.color },
    cornersDotOptions: { type: d.cornerDot.type, color: d.cornerDot.color }
  };
  if (d.logo.src) {
    o.image = d.logo.src;
    o.imageOptions = { hideBackgroundDots: d.logo.hide, imageSize: d.logo.size, margin: Math.round(d.logo.margin * k), crossOrigin: 'anonymous' };
  }
  return o;
}

let renderSeq = 0;
async function renderQR() {
  if (!cur || !curDesign) return;
  if (!window.QRCodeStyling) { $('#qrBox').textContent = 'No se pudo cargar la librería de QR (¿sin internet?).'; return; }
  const text = qrData(); const seq = ++renderSeq;
  $('#qrUrl').textContent = text;
  $('#openLink').href = text;
  const box = $('#qrBox'); box.innerHTML = '';
  const qr = new QRCodeStyling(buildOptions(curDesign, text, 600));
  qr.append(box);
  checkContrast();
  // Verificación real: decodificar la imagen generada
  const st = $('#scanState'); st.textContent = 'Verificando lectura…'; st.className = 'scan';
  try {
    const blob = await qr.getRawData('png');
    if (seq !== renderSeq) return;
    const ok = await canDecode(blob, text);
    if (seq !== renderSeq) return;
    st.textContent = ok ? '✓ Se lee correctamente' : '⚠ No pude leerlo: sube el contraste, achica el logo o usa corrección máxima. Pruébalo con tu móvil.';
    st.className = 'scan ' + (ok ? 'ok' : 'bad');
  } catch (e) { st.textContent = ''; }
}
const renderQRDebounced = debounce(renderQR, 120);

async function canDecode(blob, expected) {
  if (!window.jsQR) return true;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    for (const size of [600, 300]) {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      const r = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, { inversionAttempts: 'attemptBoth' });
      if (r && r.data === expected) return true;
    }
    return false;
  } finally { URL.revokeObjectURL(url); }
}

function lum(hex) {
  const m = hex.replace('#', ''); const n = m.length === 3 ? m.split('').map(c => c + c).join('') : m.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(n.substr(i, 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
function checkContrast() {
  const d = curDesign; const bg = d.bg.transparent ? '#ffffff' : d.bg.color;
  const fgs = [d.dots.c1, ...(d.dots.mode !== 'solid' ? [d.dots.c2] : []), d.cornerSq.color, d.cornerDot.color];
  const msgs = [];
  if (fgs.some(c => contrast(c, bg) < 3)) msgs.push('Poco contraste entre los colores y el fondo: algunas cámaras no lo leerán.');
  if (fgs.some(c => lum(c) > lum(bg))) msgs.push('Módulos más claros que el fondo (QR invertido): muchos lectores antiguos fallan.');
  if (d.bg.transparent) msgs.push('Fondo transparente: imprímelo sobre un fondo claro.');
  if (d.logo.src && d.logo.size > 0.4) msgs.push('Logo grande: verifica que siga leyéndose.');
  $('#warn').hidden = !msgs.length; $('#warn').innerHTML = '';
  msgs.forEach(m => { const p = document.createElement('div'); p.textContent = '⚠ ' + m; $('#warn').append(p); });
}

function download(ext) {
  if (!cur) return;
  if (dirty && isNew) toast('Recuerda guardar el QR para que funcione al escanearlo.');
  const size = +$('#expSize').value;
  const o = buildOptions(curDesign, qrData(), size);
  o.type = ext === 'svg' ? 'svg' : 'canvas';
  if (ext === 'jpeg' && curDesign.bg.transparent) o.backgroundOptions.color = '#ffffff';
  new QRCodeStyling(o).download({ name: 'qr-' + curId, extension: ext });
}

/* ---------- ajustes ---------- */
function readSettingsForm() {
  return { owner: $('#sOwner').value.trim(), repo: $('#sRepo').value.trim(), branch: $('#sBranch').value.trim() || 'main', token: $('#sToken').value.trim(), baseUrl: $('#sBase').value.trim() };
}
function openSettings() {
  $('#sOwner').value = cfg.owner || ''; $('#sRepo').value = cfg.repo || ''; $('#sBranch').value = cfg.branch || 'main';
  $('#sToken').value = cfg.token || ''; $('#sBase').value = cfg.baseUrl || ''; $('#sResult').textContent = '';
  updateSettingsPreview(); $('#settings').showModal();
}
function updateSettingsPreview() { const b = baseUrl(readSettingsForm()); $('#sPreview').textContent = b ? b + '?id=…' : '—'; }
async function testConnection() {
  const c = readSettingsForm(); const out = $('#sResult');
  if (!c.owner || !c.repo || !c.token) { out.textContent = 'Completa usuario, repositorio y token.'; return false; }
  out.textContent = 'Probando…';
  try {
    const repo = await api('', {}, c);
    if (!repo) throw new Error('Repositorio no encontrado (o el token no tiene acceso).');
    if (repo.permissions && !repo.permissions.push) throw new Error('El token no tiene permiso de escritura.');
    out.textContent = '✓ Conexión correcta'; out.style.color = 'var(--ok)'; return true;
  } catch (e) { out.textContent = '✗ ' + e.message; out.style.color = 'var(--danger)'; return false; }
}
async function saveSettings() {
  const c = readSettingsForm();
  if (!(await testConnection())) return;
  const wasLocal = !connected();
  const localData = JSON.parse(localStorage.getItem(LS.data) || '{"qrs":{}}');
  cfg = c; localStorage.setItem(LS.cfg, JSON.stringify(cfg));
  $('#settings').close(); curId = null; cur = null; setDirty(false);
  await load();
  // Ofrecer subir lo creado en modo local
  const pending = Object.keys(localData.qrs || {}).filter(id => !data.qrs[id]);
  if (wasLocal && pending.length && await ask(`Tienes ${pending.length} QR creados en modo local. ¿Subirlos a GitHub? (Las imágenes y archivos se subirán incrustados en el JSON; conviene volver a subirlos desde el panel.)`, 'Subir')) {
    const localDesigns = JSON.parse(localStorage.getItem(LS.designs) || '{}');
    pending.forEach(id => { data.qrs[id] = localData.qrs[id]; designs[id] = localDesigns[id]; });
    try {
      await writeJson('links.json', data, 'links', 'Importar QR del modo local');
      await writeJson('designs.json', designs, 'designs', 'Importar diseños del modo local');
      toast('QR subidos a GitHub.'); renderList();
    } catch (e) { toast('Error al subir: ' + e.message, true); }
  }
}
async function disconnect() {
  if (!(await ask('¿Quitar la conexión y el token de este navegador? Los QR siguen funcionando.', 'Desconectar', true))) return;
  cfg = {}; localStorage.removeItem(LS.cfg); $('#settings').close(); curId = null; cur = null; setDirty(false); load();
}
function exportBackup() {
  const blob = new Blob([JSON.stringify({ links: data, designs }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `qr-respaldo-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (!j.links || !j.links.qrs) throw new Error('No es un respaldo válido.');
    if (!(await ask(`Importar ${Object.keys(j.links.qrs).length} QR. Los que tengan el mismo ID se sobrescriben. ¿Continuar?`, 'Importar'))) return;
    Object.assign(data.qrs, j.links.qrs); Object.assign(designs, j.designs || {});
    if (connected()) {
      await writeJson('links.json', data, 'links', 'Importar respaldo');
      await writeJson('designs.json', designs, 'designs', 'Importar respaldo de diseños');
    } else { localStorage.setItem(LS.data, JSON.stringify(data)); localStorage.setItem(LS.designs, JSON.stringify(designs)); }
    toast('Respaldo importado.'); renderList();
  } catch (e) { toast('Error: ' + e.message, true); }
}

/* ---------- eventos ---------- */
function wire() {
  $('#btnNew').onclick = newQR;
  $('#btnSave').onclick = save;
  $('#btnDelete').onclick = removeCurrent;
  $('#search').oninput = renderList;
  $('#btnSettings').onclick = openSettings;
  $$('.tab').forEach(t => t.onclick = () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.tabpane').forEach(p => p.hidden = p.id !== 'tab-' + t.dataset.tab);
  });

  // Contenido
  $('#fName').addEventListener('input', () => {
    if (isNew && !$('#fId').dataset.touched) { const s = slug($('#fName').value); if (s) { $('#fId').value = s; curId = s; renderQRDebounced(); } }
    cur.name = $('#fName').value; setDirty(true); renderList();
  });
  $('#fId').addEventListener('input', () => {
    $('#fId').dataset.touched = '1'; const s = slug($('#fId').value);
    if (s) { curId = s; renderQRDebounced(); renderList(); }
  });
  $('#fId').addEventListener('blur', () => { $('#fId').value = slug($('#fId').value) || curId; });
  $$('#fType button').forEach(b => b.onclick = () => setType(b.dataset.v));
  $('#tab-content').addEventListener('input', e => { if (e.target.id !== 'fName' && e.target.id !== 'fId') setDirty(true); });
  $('#fActive').onchange = () => { cur.active = $('#fActive').checked; setDirty(true); renderList(); };
  $('#pAddBtn').onclick = () => { addButtonRow(); setDirty(true); };
  $('#pImgUpload').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    for (const f of files) {
      try { toast('Subiendo ' + f.name + '…'); const p = await uploadMedia(f, 'image'); cur.page.images.push(p); renderImages(); setDirty(true); }
      catch (err) { toast('Error con ' + f.name + ': ' + err.message, true); }
    }
    toast('Imágenes listas. Recuerda Guardar.');
  };
  $('#fFileUpload').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { toast('Subiendo ' + f.name + '…'); cur.file = await uploadMedia(f, 'file'); $('#fFileName').textContent = cur.file.startsWith('data:') ? f.name + ' (modo local)' : cur.file; setDirty(true); toast('Archivo listo. Recuerda Guardar.'); }
    catch (err) { toast('Error: ' + err.message, true); }
  };

  // Diseño
  $$('#tab-design .chips').forEach(ch => ch.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    [...ch.children].forEach(x => x.classList.toggle('on', x === b));
    onDesignChange(ch.dataset.d, b.dataset.v);
  }));
  $$('#tab-design input[data-d]').forEach(inp => inp.addEventListener('input', () => {
    const v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
    onDesignChange(inp.dataset.d, v);
  }));
  $('#logoUpload').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      curDesign.logo.src = await resizeImage(f, 600, 'image/png');
      fillDesign(); setDirty(true); renderQR();
    } catch (err) { toast('No pude leer la imagen del logo.', true); }
  };
  $('#logoRemove').onclick = () => { curDesign.logo.src = null; fillDesign(); setDirty(true); renderQR(); };

  // Descargas
  $$('[data-dl]').forEach(b => b.onclick = () => download(b.dataset.dl));

  // Ajustes
  ['#sOwner', '#sRepo', '#sBase'].forEach(s => $(s).oninput = updateSettingsPreview);
  $('#sTest').onclick = testConnection;
  $('#sSave').onclick = saveSettings;
  $('#sDisconnect').onclick = disconnect;
  $('#sExport').onclick = exportBackup;
  $('#sImport').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); };

  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
}

wire();
buildPresets();
load();
