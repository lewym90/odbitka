import { Printer, HEAD } from './printer.js?v=9';
import { canvas, toBits, bitsToCanvas, toHead, inkRows, findLabels, rulerBits } from './imaging.js?v=9';

const $ = s => document.querySelector(s), D = 8; // 8 punktów na milimetr
// Cztery papiery, które naprawdę są w użyciu. feed mówi drukarce, jak go prowadzić.
const PAPERS = {
  a4k: { w: 210, h: 297, name: 'A4 składany', label: 'A4<small>składany</small>', margin: 0, feed: 'sheet', big: true },
  a4r: { w: 210, h: 297, name: 'A4 z rolki', label: 'A4<small>rolka</small>', margin: 0, feed: 'roll', big: true },
  lab: { w: 100, h: 150, name: 'Naklejki 10 × 15 cm', label: '10 × 15<small>naklejka</small>', margin: 2, feed: 'label' },
  sti: { w: 58, h: 43, name: 'Naklejki 58 × 43 mm', label: '58 × 43<small>naklejka</small>', margin: 1.5, feed: 'label' },
};
/**
 * Rolka A4. Druk zaczyna się LEAD wierszy od krawędzi oderwanej na ząbkach, więc tyle górnego marginesu
 * dokumentu pomijamy i cała reszta wypada dokładnie jak w pliku.
 * EXTRA: ile wierszy trzeba dosłać, żeby koniec kartki stanął na ząbkach (drukarka sama dosuwa papier).
 */
const LEAD = 20, EXTRA = 0;
const extra = () => EXTRA + Math.round((conf().tear || 0) * D);
function rollCut(bits, w, h) {
  const c = conf(), k = inkRows(bits, w, h) || { top: 0, end: 0 };
  if (c.full) return { from: LEAD, rows: h - LEAD + Math.round(c.fix * D) }; // jak w dokumencie, bez żadnego przesuwania
  const from = Math.max(Math.min(LEAD, k.top), k.top - 60); // za treścią: górny margines najwyżej 1 cm
  return { from, rows: k.end - from + c.gap * 10 * D };
}
const svg = n => `<svg><use href="#i-${n}"/></svg>`;
const S = { paper: 'lab', pages: [], cur: 0, copies: 1, sel: null, panel: null, set: {} };
try { const s = JSON.parse(localStorage.odbitka || '{}'); S.set = s.set || {}; if (PAPERS[s.paper]) S.paper = s.paper; } catch {}
const save = () => { try { localStorage.odbitka = JSON.stringify({ paper: S.paper, set: S.set }); } catch {} };
const P = () => PAPERS[S.paper], page = () => S.pages[S.cur];
const conf = (k = S.paper) => S.set[k] ||= { density: 2, left: null, dy: 0 };
for (const d of [conf('a4r')]) { d.gap ??= 2; d.fix ??= 0; if (!d.v6) { d.v6 = true; d.full = true; d.fix = 0; d.tear = 0; } } // na start rolka daje równe A4
const printer = new Printer();
let job = null;

// ---------- komunikaty ----------
let toastT;
function toast(msg, bad = false, ms = bad ? 7000 : 3200) {
  const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = '', ms);
}
const plural = (n, a, b, c) => n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c;

// ---------- wczytywanie ----------
let pdfjs;
async function loadPdf(data) {
  if (!pdfjs) { pdfjs = await import('./vendor/pdf.min.js'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', location.href).href; }
  return pdfjs.getDocument({ data, standardFontDataUrl: new URL('vendor/fonts/', location.href).href, isEvalSupported: false }).promise;
}
async function addFiles(files) {
  const list = [...files].filter(Boolean); if (!list.length) return;
  toast('Wczytuję…', false, 60000);
  const got = [];
  for (const f of list) {
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        const pdf = await loadPdf(await f.arrayBuffer());
        for (let i = 1; i <= Math.min(pdf.numPages, 60); i++) {
          const pg = await pdf.getPage(i), v1 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 1100 / v1.width });
          const src = canvas(v.width, v.height); await pg.render({ canvasContext: src.getContext('2d'), viewport: v }).promise;
          got.push(...split(newPage(src, pg)));
        }
        if (pdf.numPages > 60) toast('Wczytałem pierwsze 60 stron.');
      } else got.push(...split(newPage(await loadImage(f))));
    } catch (e) {
      console.error(e);
      toast(e?.name === 'PasswordException' ? 'Ten PDF jest zabezpieczony hasłem. Zapisz go bez hasła i wybierz ponownie.' : `Nie da się otworzyć pliku ${f.name}. Wybierz PDF albo zdjęcie.`, true);
      if (!got.length && list.length === 1) return;
    }
  }
  if (!got.length) return;
  const inked = got.filter(p => p.found.all).length;
  if (inked) got.forEach(p => { if (!p.found.all) p.on = false; }); // puste strony odznaczone
  S.pages.push(...got); S.cur = S.pages.indexOf(got.find(p => p.on) || got[0]); S.sel = S.panel = null;
  const cut = got.some(p => p.on && p.cut);
  const many = got.filter(p => p.many).length;
  if (many) toast(`Na kartce ${plural(many, 'jest', 'są', 'jest')} ${many} ${plural(many, 'etykieta', 'etykiety', 'etykiet')}. Rozdzieliłem je.`);
  else if (cut) toast('Wyciąłem samą etykietę z kartki.'); else $('#toast').className = '';
  render();
}
async function loadImage(f) {
  const url = URL.createObjectURL(f);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(im.naturalWidth * k, im.naturalHeight * k), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}
const FULL = { x: 0, y: 0, w: 1, h: 1 };
function newPage(src, pdf = null) {
  const p = { src, pdf, on: true, els: [], mode: 'auto', dark: 0, fit: conf().fit || 'margin', zoom: 1, dx: 0, dy: 0, rot: 0, crop: FULL, found: { boxes: [], all: null, many: [] }, manual: false, cut: false };
  if (src) { p.found = findLabels(src, P().w / P().h); autoCrop(p); }
  return p;
}
/** Kartka z kilkoma etykietami zamienia się w kilka osobnych. */
function split(p) {
  if (P().big || !isSheet(p) || p.found.many.length < 2) return [p];
  return p.found.many.map(b => { const c = { ...p, els: [], crop: b, manual: true, many: true, cut: true }; fitRot(c); return c; });
}
function isSheet(p) { // duża kartka, a nie gotowa etykieta A6 o tych samych proporcjach
  if (p.pdf) { const v = p.pdf.getViewport({ scale: 1 }); return Math.max(v.width, v.height) > 650; }
  const a = p.src.width / p.src.height; return [.707, 1.414, .773, 1.294].some(x => near(a, x)) && p.found.boxes.some(b => b.bar);
}
const near = (a, b) => Math.abs(Math.log(a / b)) < .06;
function autoCrop(p) {
  if (!p.src || p.manual) return;
  const a = p.src.width / p.src.height, pa = P().w / P().h; p.cut = false; p.crop = FULL;
  const samePaper = near(a, pa) || near(a, 1 / pa), big = isSheet(p);
  if (!P().big && p.found.all) {
    // Kartka A4 na małej naklejce: bierzemy samą etykietę. Inny obraz: tylko obcinamy puste brzegi.
    if (big || !samePaper) { p.crop = (big && p.found.boxes[0]) || p.found.all; p.cut = big && p.crop.w * p.crop.h < .8; }
  }
  fitRot(p);
}
function fitRot(p) {
  const a = p.crop.w * p.src.width / (p.crop.h * p.src.height), pa = P().w / P().h;
  p.rot = Math.abs(Math.log(a)) > .12 && (a > 1) !== (pa > 1) ? 90 : 0; p.zoom = 1; p.dx = p.dy = 0;
}

// ---------- składanie kartki ----------
function geometry(p, W, H, k) {
  // margin: bezpieczny odstęp; edge: do krawędzi w tych samych proporcjach; fill: cała naklejka, lekko rozciągnięte
  const m = (p.fit === 'margin' ? P().margin : P().big ? 0 : 1) * D * k, sw = p.crop.w * p.src.width, sh = p.crop.h * p.src.height, turned = p.rot % 180 !== 0;
  const mb = P().feed === 'label' ? Math.max(m, 2.2 * D * k) : m; // dolne 2 mm naklejki drukarka zostawia puste
  let sx = (W - 2 * m) / (turned ? sh : sw), sy = (H - m - mb) / (turned ? sw : sh);
  if (p.fit !== 'fill') sx = sy = Math.min(sx, sy);
  if (turned) [sx, sy] = [sy, sx];
  return { w: sw * sx * p.zoom, h: sh * sy * p.zoom, cx: W / 2 + p.dx * k, cy: (H + m - mb) / 2 + p.dy * k };
}
async function sharp(p, w, h) { // PDF rysowany od nowa dokładnie w rozdzielczości druku
  const key = [p.crop.x, p.crop.y, p.crop.w, p.crop.h, Math.round(w), Math.round(h)].join();
  if (p.hi?.key === key) return p.hi.cv;
  if (w * h > 16e6) return null;
  const v1 = p.pdf.getViewport({ scale: 1 }), s = w / (p.crop.w * v1.width), sy = h / (p.crop.h * v1.height);
  const cv = canvas(w, h), v = p.pdf.getViewport({ scale: s, offsetX: -p.crop.x * v1.width * s, offsetY: -p.crop.y * v1.height * s });
  await p.pdf.render({ canvasContext: cv.getContext('2d'), viewport: v, transform: [1, 0, 0, sy / s, 0, 0] }).promise;
  p.hi = { key, cv }; return cv;
}
async function compose(p, k = 1) {
  const W = Math.round(P().w * D * k), H = Math.round(P().h * D * k), cv = canvas(W, H), c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  if (p.src) {
    const g = geometry(p, W, H, k), hi = p.pdf && k === 1 ? await sharp(p, g.w, g.h).catch(() => null) : null;
    c.save(); c.translate(g.cx, g.cy); c.rotate(p.rot * Math.PI / 180); c.imageSmoothingQuality = 'high';
    if (hi) c.drawImage(hi, -g.w / 2, -g.h / 2, g.w, g.h);
    else c.drawImage(p.src, p.crop.x * p.src.width, p.crop.y * p.src.height, p.crop.w * p.src.width, p.crop.h * p.src.height, -g.w / 2, -g.h / 2, g.w, g.h);
    c.restore();
  }
  for (const e of p.els) drawEl(c, e, k);
  return { W, H, bits: toBits(cv, p.mode, p.dark) };
}
let qrlib;
function drawEl(c, e, k) {
  c.fillStyle = '#fff';
  if (e.t === 'erase') c.fillRect(e.x * k, e.y * k, e.w * k, e.h * k);
  if (e.t === 'text') {
    c.font = `${e.bold ? 750 : 500} ${e.size * k}px Onest, sans-serif`; c.textBaseline = 'top'; c.fillStyle = '#000';
    const lines = e.txt.split('\n'), w = Math.max(20 * k, ...lines.map(l => c.measureText(l).width));
    lines.forEach((l, i) => c.fillText(l, e.x * k + (w - c.measureText(l).width) / 2, (e.y + e.size * (.1 + i * 1.2)) * k));
    e.w = w / k; e.h = lines.length * e.size * 1.2;
  }
  if (e.t === 'qr' && e.txt && qrlib) {
    const q = qrlib(0, 'M'); q.addData(unescape(encodeURIComponent(e.txt))); q.make();
    const n = q.getModuleCount(), u = Math.max(1, Math.floor(e.size * k / (n + 4))), s = u * (n + 4); e.w = e.h = s / k;
    c.fillRect(e.x * k, e.y * k, s, s); c.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect(Math.round(e.x * k) + (x + 2) * u, Math.round(e.y * k) + (y + 2) * u, u, u);
  }
}

// ---------- podgląd ----------
let seq = 0, fineT;
async function draw(fast) {
  const p = page(); if (!p) return;
  const id = ++seq, k = fast ? (P().big ? .4 : S.paper === 'lab' ? .7 : 1) : 1;
  const r = await compose(p, k); if (id !== seq || p !== page()) return;
  bitsToCanvas(r.bits, r.W, r.H, $('#view')); marks(); tearLine(r, k);
  if (fast) { clearTimeout(fineT); fineT = setTimeout(() => draw(), 180); } else thumb(p, $('#view'));
}
function layout() {
  const st = $('#stage').getBoundingClientRect(), pad = P().feed === 'roll' ? 56 : 22, side = st.width < 700 ? 62 : 80, { w, h } = P();
  // Naklejki pokazane mniejsze niż A4, ale zawsze czytelne.
  const s = Math.min((st.width - side * 2) / w, (st.height - pad * 2) / h, S.paper === 'sti' ? 8 : 99);
  Object.assign($('#paper').style, { width: w * s + 'px', height: h * s + 'px' });
}
function marks() {
  const p = page(), W = P().w * D, H = P().h * D;
  $('#marks').innerHTML = p.els.map((e, i) => `<div class="el ${e.t} ${S.sel === e ? 'sel' : ''}" data-i="${i}" style="left:${e.x / W * 100}%;top:${e.y / H * 100}%;width:${(e.w || 40) / W * 100}%;height:${(e.h || 40) / H * 100}%"><b></b></div>`).join('');
}
/** Na podglądzie rolki: gdzie wypada oderwanie. */
function tearLine(r, k) {
  const el = $('#tear'); el.hidden = P().feed !== 'roll' || !!job; if (el.hidden) return;
  const c = conf(), k1 = inkRows(r.bits, r.W, r.H), at = c.full ? 1 : Math.min(1, ((k1?.end || 0) / k + c.gap * 10 * D) / (P().h * D));
  el.style.top = at * 100 + '%';
  $('#tear button').textContent = c.full ? 'Odrywasz tu, całe A4' : `Odrywasz tu, ${c.gap} cm za treścią`;
}
function thumb(p, cv) {
  const i = S.pages.indexOf(p), t = $(`#pages .pg[data-i="${i}"] canvas`); if (!t) return;
  t.height = 100; t.width = Math.max(1, 100 * cv.width / cv.height); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height);
}
async function thumbs() { for (const p of S.pages) if (p !== page()) { const r = await compose(p, P().big ? .25 : .5); thumb(p, bitsToCanvas(r.bits, r.W, r.H)); } }

const TOOLS = [['crop', 'Wytnij'], ['rot', 'Obróć'], ['fit', 'Rozmiar'], ['text', 'Tekst'], ['qr', 'Kod QR'], ['erase', 'Zamaż'], ['look', 'Wygląd']];
function render() {
  const has = S.pages.length > 0, p = page();
  $('#papers').innerHTML = Object.entries(PAPERS).map(([k, v]) => { const s = 34 / 297 * (v.big ? 1 : k === 'lab' ? 1.35 : 2.9); return `<button data-k="${k}" aria-pressed="${k === S.paper}" aria-label="${v.name}"><i class="${v.feed}" style="width:${v.w * s}px;height:${v.h * s}px"></i><span>${v.label}</span></button>`; }).join('');
  $('#empty').hidden = has; $('#paper').hidden = !has; $('#clear').hidden = !has || !!job; $('#setup').hidden = !!job; $('#tear').hidden = true;
  $('#pages').hidden = S.pages.length < 2 || !!S.panel || !!job;
  $('#pages').innerHTML = S.pages.map((q, i) => `<div class="pg ${q.on ? '' : 'off'}" data-i="${i}" role="button" tabindex="0" aria-label="Strona ${i + 1}" aria-current="${i === S.cur}"><canvas></canvas><button class="tick" aria-label="${q.on ? 'Nie drukuj' : 'Drukuj'} strony ${i + 1}"></button></div>`).join('');
  $('#tools').hidden = !has || !!S.panel || !!job;
  $('#tools').innerHTML = TOOLS.map(([k, n]) => `<button data-t="${k}" ${k === 'crop' && !p?.src || (k === 'rot' || k === 'fit') && !p?.src ? 'disabled' : ''}>${svg(k)}${n}</button>`).join('');
  renderPanel(); renderPrinter(); layout();
  if (has) { draw(); if (S.pages.length > 1) thumbs(); }
}
function renderPrinter() {
  const f = $('#printer'), on = S.pages.filter(p => p.on).length, n = on * S.copies;
  f.classList.toggle('live', printer.connected);
  $('#state').textContent = job ? job.stop.signal.aborted ? 'Kończę wydruk…' : `Drukuję ${job.i + 1} z ${job.n}` : S.linking ? 'Łączę…' : printer.connected ? `Połączona${printer.battery ? `, bateria ${printer.battery}%` : ''}` : 'Połącz drukarkę';
  $('#copies').hidden = !S.pages.length || !!job; $('#copies output').textContent = S.copies;
  const b = $('#print'); b.hidden = !S.pages.length; b.className = job ? 'stop' : ''; b.disabled = job ? job.stop.signal.aborted : !n || S.linking;
  b.textContent = job ? 'Przerwij' : n > 1 ? `Drukuj ${n}` : 'Drukuj';
}

// ---------- panele narzędzi ----------
const slider = (n, id, min, max, step, v) => `<label class="row"><span>${n}</span><input type="range" data-r="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
const seg = (id, opts, v) => `<div class="seg">${opts.map(([k, n]) => `<button data-s="${id}" data-v="${k}" aria-pressed="${k === v}">${n}</button>`).join('')}</div>`;
function renderPanel() {
  const el = $('#panel'), p = page(), e = S.sel; el.hidden = !S.panel || !!job; if (el.hidden) { el.innerHTML = ''; return; }
  const done = `<button class="btn main" data-a="done">Gotowe</button>`, del = `<button class="btn del" data-a="del">Usuń</button>`;
  if (S.panel === 'look') el.innerHTML = seg('mode', [['auto', 'Automat'], ['text', 'Same napisy'], ['photo', 'Zdjęcie']], p.mode) + slider('Czerń', 'dark', -5, 5, 1, p.dark) + `<div class="end"><button class="btn" data-a="reset">Przywróć</button>${done}</div>`;
  if (S.panel === 'fit') el.innerHTML = `<div class="seg">${[['margin', 'Z marginesem'], ['edge', 'Do krawędzi'], ['fill', 'Na całość']].map(([k, n]) => `<button data-s="fit" data-v="${k}" aria-pressed="${k === p.fit && p.zoom === 1}">${n}</button>`).join('')}</div><div>${{ margin: 'Bezpieczny odstęp od brzegów.', edge: 'Największa w tych samych proporcjach.', fill: 'Wypełnia papier, lekko rozciągnięta.' }[p.fit]}</div>` + slider('Wielkość', 'zoom', .3, 2.5, .01, p.zoom) + `<div class="end"><span></span>${done}</div>`;
  if (S.panel === 'text') el.innerHTML = `<textarea rows="2" placeholder="Wpisz tekst">${esc(e.txt)}</textarea>` + slider('Wielkość', 'size', 16, Math.round(P().w * D / 4), 1, e.size) + `<div class="end">${del}<button class="btn" data-a="bold" aria-pressed="${e.bold}">${e.bold ? 'Cieńszy' : 'Pogrub'}</button>${done}</div>`;
  if (S.panel === 'qr') el.innerHTML = `<input type="text" inputmode="url" autocapitalize="off" placeholder="Wklej link albo tekst do kodu" value="${esc(e.txt)}">` + slider('Wielkość', 'size', 80, Math.round(Math.min(P().w, P().h) * D), 4, e.size) + `<div class="end">${del}${done}</div>`;
  if (S.panel === 'erase') el.innerHTML = `<div>Przesuń białe pole na to, co ma zniknąć. Kropką zmienisz jego wielkość.</div><div class="end">${del}${done}</div>`;
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
async function openEl(e) {
  if (e.t === 'qr' && !qrlib) qrlib = (await import('./vendor/qrcode.js')).default;
  S.sel = e; S.panel = e.t; render();
  if (e.t !== 'erase' && !e.txt) $('#panel textarea, #panel input[type=text]')?.focus();
}
function closePanel() {
  const p = page(); if (p && S.sel && S.sel.t !== 'erase' && !S.sel.txt.trim()) p.els = p.els.filter(e => e !== S.sel);
  S.sel = S.panel = null; render();
}
function addEl(t) {
  const W = P().w * D, H = P().h * D, p = page(), e = { t, txt: '', bold: true, x: W * .1, y: H * .1 };
  if (t === 'erase') Object.assign(e, { w: W * .4, h: H * .12, x: W * .3, y: H * .44 });
  if (t === 'text') { e.size = Math.round(W / 14); e.y = p.src ? H * .06 : H * .3; }
  if (t === 'qr') { e.size = Math.round(Math.min(W, H) * .4); e.x = W - e.size - 16; e.y = H - e.size - 16; }
  p.els.push(e); openEl(e);
}
$('#tools').onclick = ev => {
  const t = ev.target.closest('button')?.dataset.t, p = page(); if (!t) return;
  if (t === 'crop') openCrop();
  else if (t === 'rot') { p.rot = (p.rot + 90) % 360; p.dx = p.dy = 0; draw(); }
  else if (t === 'look' || t === 'fit') { S.panel = t; render(); }
  else addEl(t);
};
$('#panel').oninput = ev => {
  const p = page(), i = ev.target, r = i.dataset.r;
  if (r === 'dark' || r === 'zoom') p[r] = +i.value;
  else if (r === 'size') { const e = S.sel, ow = e.w || 0, oh = e.h || 0; e.size = +i.value; const f = e.t === 'text' ? e.size / (e._s || e.size) : 1; e._s = e.size; if (f !== 1) { e.x += ow * (1 - f) / 2; e.y += oh * (1 - f) / 2; } }
  else { const e = S.sel, first = !e.txt; e.txt = i.value; if (first && e.t === 'text') e.fresh = true; if (e.fresh) requestAnimationFrame(() => centerText(e)); }
  draw(true);
};
function centerText(e) { const c = canvas(1, 1).getContext('2d'); c.font = `${e.bold ? 750 : 500} ${e.size}px Onest, sans-serif`; const w = Math.max(...e.txt.split('\n').map(l => c.measureText(l).width)); if (w > P().w * D * .92) e.size = Math.max(16, Math.floor(e.size * P().w * D * .92 / w)); e._s = e.size; e.x = Math.max(0, (P().w * D - Math.min(w, P().w * D * .92)) / 2); draw(true); }
$('#panel').onclick = ev => {
  const b = ev.target.closest('button'), p = page(); if (!b) return;
  if (b.dataset.s === 'mode') { p.mode = b.dataset.v; renderPanel(); draw(); }
  if (b.dataset.s === 'fit') { p.fit = conf().fit = b.dataset.v; p.zoom = 1; p.dx = p.dy = 0; save(); renderPanel(); draw(); }
  const a = b.dataset.a;
  if (a === 'done') closePanel();
  if (a === 'del') { p.els = p.els.filter(e => e !== S.sel); S.sel = S.panel = null; render(); }
  if (a === 'bold') { S.sel.bold = !S.sel.bold; renderPanel(); draw(); }
  if (a === 'reset') { p.mode = 'auto'; p.dark = 0; renderPanel(); draw(); }
};

// ---------- przesuwanie palcem ----------
{
  const el = $('#paper'), pts = new Map(); let g = null;
  const unit = () => P().w * D / el.clientWidth;
  el.onpointerdown = ev => {
    if (job) return;
    el.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, ev);
    const p = page(), n = ev.target.closest('.el');
    if (pts.size === 2) { const [a, b] = [...pts.values()]; g = { pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: p.zoom, sz: S.sel?.size }; return; }
    if (n) { const e = p.els[+n.dataset.i]; if (S.sel !== e) openEl(e); g = { e, size: ev.target.tagName === 'B', x: e.x, y: e.y, w: e.w, h: e.h, s: e.size, X: ev.clientX, Y: ev.clientY }; e.fresh = false; }
    else { if (S.sel) closePanel(); g = { x: p.dx, y: p.dy, X: ev.clientX, Y: ev.clientY, p }; }
  };
  el.onpointermove = ev => {
    if (!pts.has(ev.pointerId) || !g) return; pts.set(ev.pointerId, ev); const p = page(), u = unit();
    if (g.pinch) { if (pts.size < 2) return; const [a, b] = [...pts.values()], f = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / g.pinch; if (p.src) p.zoom = Math.min(5, Math.max(.2, g.z * f)); return draw(true); }
    const dx = (ev.clientX - g.X) * u, dy = (ev.clientY - g.Y) * u;
    if (Math.hypot(dx, dy) < 5 * u && !g.go) return; g.go = true;
    if (g.e && g.size) {
      if (g.e.t === 'erase') { g.e.w = Math.max(16, g.w + dx); g.e.h = Math.max(16, g.h + dy); }
      else { g.e.size = Math.round(Math.min(P().w * D / (g.e.t === 'text' ? 3 : 1), Math.max(16, g.s * (g.w + dx) / g.w))); g.e._s = g.e.size; const r = $('#panel [data-r=size]'); if (r) r.value = g.e.size; }
    } else if (g.e) { g.e.x = g.x + dx; g.e.y = g.y + dy; }
    else if (p.src) { p.dx = snap(g.x + dx); p.dy = snap(g.y + dy); } else return;
    draw(true);
  };
  const snap = v => Math.abs(v) < 10 ? 0 : v;
  el.onpointerup = el.onpointercancel = ev => { pts.delete(ev.pointerId); if (!pts.size) g = null; };
}

// ---------- wycinanie ----------
let cr;
function openCrop() {
  const p = page(), v = $('#cropSrc'); $('#crop').hidden = false;
  v.width = p.src.width; v.height = p.src.height; v.getContext('2d').drawImage(p.src, 0, 0);
  const a = $('#cropArea').getBoundingClientRect(), s = Math.min((a.width - 48) / v.width, (a.height - 32) / v.height);
  Object.assign($('#cropBox').style, { width: v.width * s + 'px', height: v.height * s + 'px' });
  const opts = p.found.boxes.map((b, i) => [p.found.boxes.length > 1 ? `Etykieta ${i + 1}` : 'Etykieta', b]);
  if (p.found.all) opts.push(['Bez pustych brzegów', p.found.all]); opts.push(['Cała strona', FULL]);
  cr = { r: { ...p.crop }, opts }; showCrop();
}
function showCrop() {
  const r = cr.r; Object.assign($('#cropRect').style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
  $('#cropPick').innerHTML = cr.opts.map(([n, b], i) => `<button data-i="${i}" aria-pressed="${['x', 'y', 'w', 'h'].every(k => Math.abs(b[k] - r[k]) < .004)}">${n}</button>`).join('');
}
$('#cropPick').onclick = e => { const i = e.target.dataset.i; if (i != null) { cr.r = { ...cr.opts[i][1] }; showCrop(); } };
$('#cropRect').onpointerdown = ev => {
  const h = ev.target.dataset.h || 'all', r0 = { ...cr.r }, b = $('#cropBox').getBoundingClientRect(), X = ev.clientX, Y = ev.clientY, el = $('#cropRect'); el.setPointerCapture(ev.pointerId);
  el.onpointermove = e => {
    const dx = (e.clientX - X) / b.width, dy = (e.clientY - Y) / b.height, cl = (v, a, z) => Math.min(z, Math.max(a, v)); let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h;
    if (h === 'all') { x0 = cl(x0 + dx, 0, 1 - r0.w); y0 = cl(y0 + dy, 0, 1 - r0.h); x1 = x0 + r0.w; y1 = y0 + r0.h; }
    else { if (h.includes('w')) x0 = cl(x0 + dx, 0, x1 - .03); if (h.includes('e')) x1 = cl(x1 + dx, x0 + .03, 1); if (h.includes('n')) y0 = cl(y0 + dy, 0, y1 - .03); if (h.includes('s')) y1 = cl(y1 + dy, y0 + .03, 1); }
    cr.r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; showCrop();
  };
  el.onpointerup = el.onpointercancel = () => el.onpointermove = null;
};
$('#cropCancel').onclick = () => $('#crop').hidden = true;
$('#cropOk').onclick = () => { const p = page(); p.crop = cr.r; p.manual = true; fitRot(p); $('#crop').hidden = true; draw(); };

// ---------- wybór papieru, stron, kopii ----------
$('#papers').onclick = e => {
  const k = e.target.closest('button')?.dataset.k; if (!k || job) return;
  if (k === S.paper) return;
  const o = P(); S.paper = k; save();
  for (const p of S.pages) {
    const fx = P().w / o.w, fy = P().h / o.h, f = Math.min(fx, fy);
    for (const el of p.els) { const cx = (el.x + (el.w || 0) / 2) * fx, cy = (el.y + (el.h || 0) / 2) * fy; for (const q of ['w', 'h', 'size']) if (el[q]) el[q] *= f; el._s = el.size; el.x = cx - (el.w || 0) / 2; el.y = cy - (el.h || 0) / 2; }
    p.hi = null; p.fit = conf().fit || 'margin'; if (p.src) { if (p.manual) fitRot(p); else { p.found = findLabels(p.src, P().w / P().h); autoCrop(p); } }
  }
  render();
};
$('#setup').onclick = $('#tear button').onclick = () => openSetup();
$('#tear').onpointerdown = e => e.stopPropagation();
$('#pages').onclick = e => {
  const n = e.target.closest('.pg'); if (!n) return; const i = +n.dataset.i;
  if (e.target.closest('.tick')) S.pages[i].on = !S.pages[i].on; else S.cur = i;
  const x = $('#pages').scrollLeft; render(); $('#pages').scrollLeft = x;
};
$('#pages').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.pg')) { S.cur = +e.target.dataset.i; render(); } };
$('#copies').onclick = e => { const d = +e.target.dataset.d; if (d) { S.copies = Math.min(99, Math.max(1, S.copies + d)); renderPrinter(); } };
$('#clear').onclick = () => { S.pages.forEach(p => p.pdf?.cleanup?.()); S.pages = []; S.cur = 0; S.copies = 1; S.sel = S.panel = null; render(); };
$('#file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); };
$('#write').onclick = () => { S.pages = [newPage(null)]; S.cur = 0; addEl('text'); };
function pasteText(t) { S.pages = [newPage(null)]; S.cur = 0; addEl('text'); S.sel.txt = t.trim().slice(0, 1500); render(); centerText(S.sel); }
$('#paste').onclick = async () => {
  try {
    for (const it of await navigator.clipboard.read()) {
      const im = it.types.find(t => t.startsWith('image/')); if (im) return addFiles([await it.getType(im)]);
      if (it.types.includes('text/plain')) { const t = await (await it.getType('text/plain')).text(); if (t.trim()) return pasteText(t); }
    }
    toast('W schowku nie ma obrazu ani tekstu.');
  } catch { toast('Nie mam dostępu do schowka. Zezwól na wklejanie i spróbuj ponownie.', true); }
};
addEventListener('paste', e => { if (e.target.closest?.('textarea,input')) return; const f = [...e.clipboardData.files]; if (f.length) addFiles(f); else if (!S.pages.length && e.clipboardData.getData('text')) pasteText(e.clipboardData.getData('text')); });
addEventListener('dragover', e => { e.preventDefault(); $('#stage').classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('#stage').classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); $('#stage').classList.remove('drop'); addFiles(e.dataTransfer.files); });

// ---------- okna ----------
const dlg = $('#sheet');
function sheet(html, onclick, onclose) {
  dlg.innerHTML = `<div class="in">${html}<button class="round" data-a="x" aria-label="Zamknij">${svg('x')}</button></div>`;
  dlg.onclick = e => { if (e.target === dlg || e.target.closest('[data-a=x]')) return dlg.close(); onclick?.(e.target.closest('button'), e); };
  dlg.onclose = () => { if (!dlg.open) onclose?.(); }; // spóźnione zamknięcie poprzedniego okna nie może skasować nowego
  if (!dlg.open) dlg.showModal();
}
function openSetup(fix = false) {
  const c = conf(), mid = (HEAD / D - P().w) / 2, left = c.left ?? mid, mm = v => `${v > 0 ? '+' : ''}${String(v).replace('.', ',')} mm`;
  const step = (n, id, txt) => `<div class="row"><span>${n}</span><div class="step"><button data-st="${id}" data-d="-1" aria-label="${n}: mniej">−</button><output>${txt}</output><button data-st="${id}" data-d="1" aria-label="${n}: więcej">+</button></div></div>`;
  const roll = P().feed === 'roll', opt = (list, id, v) => `<div class="seg">${list.map(([k, t]) => `<button data-${id}="${k}" aria-pressed="${k == v}">${t}</button>`).join('')}</div>`;
  sheet(`<h2>${P().name}</h2>
    ${roll ? `<div class="pickrow"><span>Gdzie odrywasz</span>${opt([[1, 'Całe A4'], [0, 'Za treścią']], 'full', c.full ? 1 : 0)}</div>
    ${c.full ? '' : `<div class="pickrow"><span>Ile centymetrów za treścią</span>${opt([1, 2, 3, 4, 5].map(n => [n, n]), 'gap', c.gap)}</div>`}` : ''}
    <div class="pickrow"><span>Jak ciemno drukować</span><div class="seg">${[[1, 'Jaśniej'], [2, 'Normalnie'], [4, 'Ciemniej']].map(([k, t]) => `<button data-den="${k}" aria-pressed="${k === c.density}">${t}</button>`).join('')}</div></div>
    <details ${fix ? 'open' : ''}><summary>Druk nie trafia równo w papier</summary>
      ${step('Przesuń w prawo', 'left', mm(Math.round((left - mid) * 2) / 2))}${roll ? step('Odrywanie dalej', 'tear', mm(c.tear || 0)) : step('Przesuń w dół', 'dy', mm(c.dy))}
      ${P().big ? '' : '<button class="btn" data-a="cal">Wydrukuj linijkę i wyrównaj</button>'}</details>
    ${P().big ? '<button class="btn" data-a="strip">Wydrukuj podziałkę próbną</button>' : ''}`, b => {
    if (!b || b.dataset.a === 'x') return; const s = b.dataset, d = +s.d;
    if (s.den) c.density = +s.den;
    if (s.st === 'left') c.left = Math.min(HEAD / D - 10, Math.max(-10, left + d * .5));
    if (s.st === 'dy') c.dy = Math.min(30, Math.max(-30, c.dy + d * .5));
    if (s.full) c.full = s.full === '1';
    if (s.gap) c.gap = +s.gap;
    if (s.st === 'tear') c.tear = Math.min(20, Math.max(-20, (c.tear || 0) + d));
    if (s.a === 'cal') return calibrate();
    if (s.a === 'strip') return testStrip();
    save(); openSetup(dlg.querySelector('details').open); if (P().feed === 'roll') draw();
  });
}
/** Czekamy, aż oderwie kartkę z rolki albo włoży następną. */
const askSheet = (i, n, again) => new Promise(res => {
  let go = false;
  sheet(`<h2>${P().feed === 'roll' ? 'Oderwij kartkę' : 'Włóż następną kartkę'}</h2><p>${again ? 'Drukarka jeszcze jej nie widzi. Wsuń kartkę głębiej, aż ją złapie.' : `Wydrukowane ${i} z ${n}.`}</p><button class="btn main" data-a="next">Drukuj ${i + 1} z ${n}</button>`, b => { if (b?.dataset.a === 'next') { go = true; dlg.close(); } }, () => res(go));
});
async function calibrate() {
  dlg.close(); if (!await link()) return;
  const c = conf(), rows = Math.min(P().h * D, 344);
  if (!await run([rulerBits(rows)], { feed: P().feed, density: c.density, tail: 0 })) return;
  sheet(`<h2>Jaka liczba wyszła przy lewej krawędzi papieru?</h2><p>Na wydruku jest linijka. Odczytaj milimetr, od którego zaczyna się papier.</p><input type="number" inputmode="decimal" step="0.5" min="0" max="200" placeholder="np. 53"><button class="btn main" data-a="ok">Zapisz</button>`, b => {
    if (b?.dataset.a !== 'ok') return; const v = parseFloat(dlg.querySelector('input').value.replace(',', '.'));
    if (!(v >= 0 && v <= 200)) return dlg.querySelector('input').focus();
    c.left = v; save(); dlg.close(); toast('Zapisane. Druk będzie równo na papierze.');
  });
}
/** Podziałka w milimetrach na całym papierze: przy krawędziach widać, gdzie drukarka naprawdę zaczyna i kończy. */
async function testStrip() {
  dlg.close(); if (!await link() || !await flush()) return;
  const roll = P().feed === 'roll', W = P().w * D, H = roll ? 100 * D : P().h * D, cv = canvas(W, H), x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000'; x.textBaseline = 'middle';
  for (let mm = 0; mm < H / D; mm++) {
    const ten = mm % 10 === 0, len = ten ? 90 : mm % 5 === 0 ? 60 : 36;
    for (const at of [160, 780, 1400]) x.fillRect(at, mm * D, len, 2);
    if (ten) for (const at of [160, 780, 1400]) { x.font = '700 40px Onest, sans-serif'; x.fillText(mm, at + 104, Math.max(20, mm * D)); }
  }
  for (let mm = 0; mm <= W / D; mm++) x.fillRect(mm * D, 24 * D, 2, mm % 10 === 0 ? 40 : 18); // w poprzek: czy druk jest na środku
  x.font = '600 34px Onest, sans-serif'; x.fillText(P().name, 420, 5 * D);
  if (printer.last) { x.font = '500 26px Onest, sans-serif'; x.fillText(`poprzednio ${printer.last.kb.toFixed(1)} KB w ${printer.last.s.toFixed(1)} s`.replaceAll(".", ","), 420, 9 * D); } // czy dane nadążają
  const bits = toBits(cv, 'text');
  if (await run([toHead(bits, W, H, leftEdge())], { feed: P().feed, density: 2, tail: roll ? extra() : 0 }) && roll) S.flush = true;
}
function nearEdge({ bits, W, H }) {
  const t = Math.floor(LEAD / 2) - 1, l = 7, ink = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (bits[y * W + x]) return true; return false; };
  return ink(0, W, 0, t) || ink(0, W, H - 7, H) || ink(0, l, 0, H) || ink(W - l, W, 0, H);
}
const askEdge = () => new Promise(res => {
  let a = null;
  sheet(`<h2>Treść sięga samej krawędzi</h2><p>Drukarka nie drukuje na skrajnych 2–3 mm papieru, więc ten kawałek zostanie ucięty.</p><button class="btn main" data-e="fit">Zmniejsz o 3%, żeby się zmieściło</button><button class="btn" data-e="cut">Drukuj w tej wielkości</button>`, b => { if (b?.dataset.e) { a = b.dataset.e; dlg.close(); } }, () => res(a));
});
const leftEdge = () => Math.round((conf().left ?? (HEAD / D - P().w) / 2) * D);
/** Rolka: przed pierwszym drukiem papier musi być oderwany na ząbkach, potem aplikacja sama tego pilnuje. */
const flush = () => S.flush || P().feed !== 'roll' ? true : new Promise(res => {
  let go = false;
  sheet(`<h2>Oderwij papier na ząbkach</h2><p>Oderwij wszystko, co teraz wystaje z drukarki. Dzięki temu marginesy będą dokładnie takie jak w dokumencie.</p><button class="btn main" data-a="go">Oderwane, drukuj</button>`, b => { if (b?.dataset.a === 'go') { go = true; dlg.close(); } }, () => res(go));
});
function help() {
  if (navigator.standalone) return sheet(`<h2>Ta ikona nie ma dostępu do Bluetooth</h2><p>Dodatek beacio działa tylko w Safari. Zrób ikonę jeszcze raz:</p>
    <ol><li>Usuń tę ikonę Odbitki z ekranu.</li><li>W Safari otwórz ${location.host}${location.pathname}</li><li>Stuknij Udostępnij, potem „Do ekranu początkowego”.</li><li>Wyłącz „Otwórz jako aplikację internetową” i stuknij „Dodaj”.</li></ol>
    <a class="btn main go" href="x-safari-${location.origin}${location.pathname}">Otwórz w Safari</a>`);
  const ios = /iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform);
  sheet(ios ? `<h2>Dodaj Bluetooth do Safari</h2>
    <ol><li>Zainstaluj darmowe <a href="https://apps.apple.com/app/beacio/id6761301368" target="_blank" rel="noopener">beacio z App Store</a> i otwórz je raz.</li>
    <li>Wróć tu w Safari. Stuknij ikonę po lewej stronie paska adresu, potem „Zarządzaj rozszerzeniami” i włącz beacio.</li>
    <li>Pozwól mu działać na tej stronie i odśwież ją.</li></ol>
    <p>Otwierasz aplikację z ikony na ekranie? Dodaj ikonę jeszcze raz z wyłączonym „Otwórz jako aplikację internetową”.</p>
    <p>Dalej nie działa? Otwórz ten adres w darmowej przeglądarce <a href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055" target="_blank" rel="noopener">Bluefy</a>.</p>
    ${S.pages.length ? '<hr><button class="btn" data-a="png">Zapisz gotowy obraz</button>' : ''}` :
    `<h2>Ta przeglądarka nie obsługuje Bluetooth</h2><p>Otwórz aplikację w Chrome albo Edge.</p>${S.pages.length ? '<button class="btn" data-a="png">Zapisz gotowy obraz</button>' : ''}`,
  b => { if (b?.dataset.a === 'png') exportPng(); });
}
async function exportPng() {
  const files = []; let n = 0;
  for (const p of S.pages.filter(p => p.on)) { const r = await compose(p), cv = bitsToCanvas(r.bits, r.W, r.H); files.push(new File([await new Promise(f => cv.toBlob(f))], `odbitka-${++n}.png`, { type: 'image/png' })); }
  dlg.close();
  if (navigator.canShare?.({ files })) return navigator.share({ files }).catch(() => {});
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }
}

// ---------- drukowanie ----------
async function link() {
  if (printer.connected || S.linking) return printer.connected;
  if (!Printer.supported) { help(); return false; }
  S.linking = true; renderPrinter();
  try { await printer.connect(); return true; }
  catch (e) { if (e.name !== 'NotFoundError' && e.name !== 'AbortError') toast(e.code ? e.message : 'Nie udało się połączyć. Włącz drukarkę, zamknij aplikację Fichero i spróbuj ponownie.', true); return false; }
  finally { S.linking = false; renderPrinter(); }
}
async function run(pages, opt) {
  const stop = new AbortController(); let lock; job = { i: 0, n: pages.length, stop };
  navigator.wakeLock?.request('screen').then(l => lock = l, () => {});
  render();
  const paper = $('#paper'), show = f => paper.style.transform = `translateY(${(1 - f) * ($('#stage').clientHeight / 2 + paper.clientHeight / 2)}px)`;
  try {
    if (S.pages.length) show(0);
    const ok = await printer.print(pages, { ...opt, nextSheet: (i, again) => askSheet(i, pages.length, again) }, (i, f) => { if (job.i !== i) { job.i = i; renderPrinter(); } show(f); }, stop.signal);
    toast(ok ? 'Wydrukowane' : 'Wydruk przerwany'); return ok;
  } catch (e) { console.error(e); toast(e.code ? e.message : 'Wydruk się nie udał. Spróbuj ponownie.', true); return false; }
  finally { job = null; paper.style.transform = ''; lock?.release?.(); render(); }
}
$('#print').onclick = async () => {
  if (job) { job.stop.abort(); return renderPrinter(); }
  if (S.panel) closePanel();
  if (!await link()) return;
  if (P().big) { // przy samej krawędzi drukarka fizycznie nie drukuje: mówimy o tym, zamiast po cichu uciąć
    const tight = []; for (const p of S.pages.filter(p => p.on)) if (nearEdge(await compose(p, .5))) tight.push(p);
    if (tight.length) { const a = await askEdge(); if (!a) return; if (a === 'fit') { for (const p of tight) p.zoom = Math.min(p.zoom, .97); draw(); } }
  }
  if (!await flush()) return;
  const c = conf(), left = leftEdge(), out = [];
  const list = S.pages.filter(p => p.on);
  for (const p of list) {
    const r = await compose(p); if (p !== page()) p.hi = null;
    const cut = P().feed === 'roll' && rollCut(r.bits, r.W, r.H);
    const h = cut ? toHead(r.bits.subarray(cut.from * r.W), r.W, r.H - cut.from, left, 0, cut.rows) : toHead(r.bits, r.W, r.H, left, Math.round(c.dy * D));
    for (let i = 0; i < S.copies; i++) out.push(h);
  }
  S.flush = await run(out, { feed: P().feed, density: c.density, tail: extra() }) && P().feed === 'roll';
};
$('#link').onclick = () => { if (job) return; if (!printer.connected) return link(); sheet(`<h2>Drukarka ${esc(printer.name.replace(/_BLE$/, '').replace('_', ' '))}</h2><p>${printer.charging ? 'Ładuje się' : 'Pracuje na baterii'}${printer.battery ? `, ${printer.battery}%` : ''}</p><button class="btn" data-a="off">Rozłącz</button>`, b => { if (b?.dataset.a === 'off') { printer.disconnect(); dlg.close(); } }); };
printer.addEventListener('change', () => { if (!printer.connected) S.flush = false; renderPrinter(); });

// ---------- start ----------
new ResizeObserver(() => { if (S.pages.length) layout(); }).observe($('#stage'));
render();
document.fonts?.load('750 40px Onest', 'Ąa').then(() => S.pages.length && draw());
printer.reconnect().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
window.launchQueue?.setConsumer(async l => { if (l.files?.length) addFiles(await Promise.all(l.files.map(f => f.getFile()))); });
if (new URLSearchParams(location.search).has('shared')) (async () => { // plik przysłany z menu „Udostępnij" (Android)
  history.replaceState(null, '', './'); const c = await caches.open('shared'), files = [];
  for (const k of await c.keys()) { const r = await c.match(k); files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') || 'plik'), { type: r.headers.get('content-type') })); await c.delete(k); }
  addFiles(files);
})();
