// Obraz: czerń i biel, wykrywanie etykiet na kartce, wiersze dla głowicy.
import { HEAD, ROW } from './printer.js?v=9';

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

function gray(cv) {
  const { width: w, height: h } = cv, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}

const BAYER = Array.from({ length: 64 }, (_, i) => {
  let v = 0; for (let b = 0, x = i & 7, y = i >> 3; b < 3; b++) v = v * 4 + (((x >> b & 1) ^ (y >> b & 1)) * 2 + (y >> b & 1));
  return (v + .5) * 4;
});

/** 1 = czarny punkt. mode: auto (tekst ostry, zdjęcia rastrowane), text, photo. dark: -5..5 */
export function toBits(cv, mode = 'auto', dark = 0) {
  const w = cv.width, h = cv.height, g = gray(cv), out = new Uint8Array(w * h);
  const thr = 165 + dark * 14, B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  let photo = null;
  if (mode !== 'text') {
    photo = new Uint8Array(bw * bh);
    if (mode === 'photo') photo.fill(1);
    else {
      const mid = new Uint16Array(bw * bh);
      for (let y = 0; y < h; y++) for (let x = 0, r = y * w; x < w; x++) { const v = g[r + x]; if (v > 45 && v < 236) mid[(y >> 4) * bw + (x >> 4)]++; }
      const hot = mid.map(n => n > B * B * .62 ? 1 : 0);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (hot[y * bw + x]) {
        let n = 0;
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) n += hot[(y + j) * bw + x + i] || 0;
        if (n >= 4) photo[y * bw + x] = 1;
      }
    }
  }
  // Zdjęcia: stały wzór 8 × 8. Pakuje się pięć razy lepiej niż rozpraszanie, więc papier nie czeka na dane.
  const sh = -dark * 14;
  for (let y = 0; y < h; y++) {
    const r = y * w, pb = (y >> 4) * bw, m = (y & 7) * 8;
    for (let x = 0; x < w; x++)
      out[r + x] = photo && photo[pb + (x >> 4)] ? (g[r + x] < 6 || g[r + x] <= 250 && g[r + x] + sh < BAYER[m + (x & 7)] ? 1 : 0) : g[r + x] < thr ? 1 : 0;
  }
  return out;
}

export function bitsToCanvas(bits, w, h, cv = canvas(w, h)) {
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const im = new ImageData(w, h), p = new Uint32Array(im.data.buffer);
  for (let i = 0; i < bits.length; i++) p[i] = bits[i] ? 0xFF1E1814 : 0xFFFFFFFF;
  cv.getContext('2d').putImageData(im, 0, 0); return cv;
}

/** Układa kartkę w × h punktów na głowicy: left = gdzie leży lewa krawędź papieru, dy = przesunięcie w dół, rows = długość wydruku. */
export function toHead(bits, w, h, left, dy = 0, rows = h) {
  const out = new Uint8Array(Math.max(1, rows) * ROW);
  for (let y = 0; y < rows; y++) {
    const sy = y - dy; if (sy < 0 || sy >= h) continue;
    for (let x = Math.max(0, -left), n = Math.min(w, HEAD - left); x < n; x++)
      if (bits[sy * w + x]) { const X = x + left; out[y * ROW + (X >> 3)] |= 128 >> (X & 7); }
  }
  return out;
}

/** Pierwszy i ostatni wiersz, w którym coś jest. */
export function inkRows(bits, w, h) {
  let a = 0, b = h - 1; const ink = y => bits.subarray(y * w, y * w + w).includes(1);
  while (a < h && !ink(a)) a++;
  if (a === h) return null;
  while (!ink(b)) b--;
  return { top: a, end: b + 1 };
}

/** Szuka na stronie osobnych etykiet. Zwraca prostokąty 0..1, najlepszy pierwszy. */
export function findLabels(src, aspect) {
  const W = Math.min(1000, src.width), k = W / src.width, H = Math.round(src.height * k), c = canvas(W, H);
  const cx = c.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); cx.drawImage(src, 0, 0, W, H);
  const g = gray(c), q = 4, w = Math.ceil(W / q), h = Math.ceil(H / q), ink = new Uint8Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] < 200) ink[(y >> 2) * w + (x >> 2)] = 1;
  const all = bounds(ink, w, h);
  if (!all) return { boxes: [], all: null, many: [] };
  const boxes = [];
  for (const [r, trust] of [[2, 1], [5, 1], [9, .95], [14, .85], [20, .75]]) for (const b of merge(components(dilate(ink, w, h, r), ink, w, h)))
    if ((b[2] - b[0]) * (b[3] - b[1]) > w * h * .03 && b[2] - b[0] > w * .12 && b[3] - b[1] > h * .06 && !boxes.some(o => iou(o, b) > .82)) { b.trust = trust; b.bar = hasBarcode(g, W, H, b.map(v => v * q)); boxes.push(b); }
  const area = b => (b[2] - b[0]) * (b[3] - b[1]);
  const fit = b => { const a = (b[2] - b[0]) / (b[3] - b[1]); return Math.max(Math.min(a / aspect, aspect / a), Math.min(a * aspect, 1 / (a * aspect))); };
  const score = b => Math.sqrt(area(b)) * fit(b) ** 3 * b.trust * (b.bar ? 2.2 : 1);
  // Prostokąt dosunięty dokładnie do treści, żeby nie zostawał pusty pasek.
  const norm = b => {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = b[1] * q; y < Math.min(H, b[3] * q); y++) for (let x = b[0] * q; x < Math.min(W, b[2] * q); x++) if (g[y * W + x] < 200) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W, x1 + 2); y1 = Math.min(H, y1 + 2);
    return { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, bar: b.bar };
  };
  // Kilka podobnych etykiet z kodem obok siebie: każda pójdzie osobno.
  let many = boxes.filter(b => b.bar && area(b) > w * h * .09 && fit(b) > .74);
  many = many.filter(b => !many.some(o => o !== b && area(o) < area(b) * .8 && inside(o, b)));
  if (many.length < 2 || many.some(b => area(b) < area(many[0]) * .75 || area(b) > area(many[0]) * 1.33)) many = [];
  many.sort((a, b) => Math.abs(a[1] - b[1]) > h * .05 ? a[1] - b[1] : a[0] - b[0]);
  const best = boxes.map(b => [score(b), b]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => norm(x[1]));
  return { boxes: best, all: norm(all), many: many.map(norm) };
}
const inside = (a, b) => a[0] >= b[0] - 1 && a[1] >= b[1] - 1 && a[2] <= b[2] + 1 && a[3] <= b[3] + 1;
function bounds(m, w, h) {
  let a = w, b = h, c = -1, d = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  return c < 0 ? null : [a, b, c + 1, d + 1];
}
function dilate(m, w, h, r) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) t[y * w + i] = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x]) for (let i = Math.max(0, y - r); i <= Math.min(h - 1, y + r); i++) o[i * w + x] = 1;
  return o;
}
function components(m, ink, w, h) {
  const seen = new Uint8Array(w * h), st = [], res = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    let a = w, b = h, c = -1, d = -1; st.push(s); seen[s] = 1;
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p - x) / w;
      if (ink[p]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
      if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
      if (x < w - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
      if (y > 0 && m[p - w] && !seen[p - w]) { seen[p - w] = 1; st.push(p - w); }
      if (y < h - 1 && m[p + w] && !seen[p + w]) { seen[p + w] = 1; st.push(p + w); }
    }
    if (c >= 0) res.push([a, b, c + 1, d + 1]);
  }
  return res;
}
function merge(l) {
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < l.length; i++) for (let j = l.length - 1; j > i; j--) {
      const a = l[i], b = l[j];
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) { l[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; l.splice(j, 1); again = true; }
    }
  }
  return l;
}
function iou(a, b) {
  const i = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
}
function hasBarcode(g, W, H, [x0, y0, x1, y1]) {
  x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const scan = (a0, a1, b0, b1, at) => { // kreski powtarzają się identycznie kilka punktów dalej
    let run = 0;
    for (let b = b0; b < b1 - 6; b += 3) {
      let ch = 0, diff = 0, prev = -1;
      for (let a = a0; a < a1; a++) { const v = at(a, b) < 128 ? 1 : 0; if (v !== prev) { ch++; prev = v; } if (v !== (at(a, b + 6) < 128 ? 1 : 0)) diff++; }
      if (ch > 44 && diff < ch * .35) { if (++run >= 5) return true; } else run = 0;
    }
    return false;
  };
  return scan(x0, x1, y0, y1, (a, b) => g[b * W + a]) || scan(y0, y1, x0, x1, (a, b) => g[a * W + b]);
}

/** Linijka na całą szerokość głowicy: liczby to milimetry od lewej krawędzi druku. */
export function rulerBits(rows) {
  const c = canvas(HEAD, rows), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, HEAD, rows); x.fillStyle = '#000';
  x.fillRect(0, 24, HEAD, 2); x.font = '600 26px Onest, sans-serif'; x.textAlign = 'center';
  for (let mm = 0; mm <= 205; mm++) {
    const big = mm % 10 === 0, half = mm % 5 === 0;
    x.fillRect(mm * 8, 26, 2, big ? 44 : half ? 30 : 16);
    if (big) x.fillText(mm, Math.min(HEAD - 24, Math.max(10, mm * 8 + 1)), 98);
  }
  return toHead(toBits(c, 'text'), HEAD, rows, 0);
}
