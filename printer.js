// Sterownik Fichero A4 6181 przez Web Bluetooth.
// Protokół: github.com/gueritta/fichero-protocol-re, github.com/Dilaaw/fichero-desktop (MIT).

import './vendor/pako_deflate.min.js';

export const HEAD = 1648;            // punktów w głowicy; szerszy obraz ZAWIESZA drukarkę
export const ROW = HEAD / 8;         // 206 bajtów na wiersz
export const FEED = { roll: 1, label: 3, sheet: 3 };
const SHEET_FOOT = 16;               // dół arkusza zostaje pusty, żeby druk nie wszedł na następny
const uuid = n => `0000${n}-0000-1000-8000-00805f9b34fb`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ERR = {
  cover: 'Klapka drukarki jest otwarta. Zamknij ją i drukuj ponownie.',
  paper: 'Brak papieru albo jest źle włożony. Popraw papier i drukuj ponownie.',
  hot: 'Drukarka się przegrzała. Odczekaj kilka minut i drukuj ponownie.',
  battery: 'Bateria drukarki jest prawie pusta. Podłącz ładowarkę.',
  lost: 'Połączenie z drukarką się urwało. Połącz ponownie.',
  silent: 'Drukarka nie odpowiada. Wyłącz ją, włącz i połącz ponownie.',
  model: 'To inny model. Ta aplikacja obsługuje tylko drukarkę FICHERO 6181.',
};
export class PrinterError extends Error {
  constructor(code) { super(ERR[code] || code); this.code = code; }
}
const faultBits = b => b & 2 ? 'cover' : b & 4 ? 'paper' : b & 0x50 ? 'hot' : b & 8 ? 'battery' : null;
const faultFrame = b => b.length === 2 && b[0] === 0xFF
  ? (b[1] & 2 ? 'cover' : b[1] & 4 ? 'paper' : b[1] & 1 ? 'hot' : b[1] & 8 ? 'battery' : null) : null;

export class Printer extends EventTarget {
  connected = false; busy = false; battery = null; charging = false; name = ''; last = null;
  #dev; #tx; #credits = 0; #gated = false; #packet = 20; #max = 180;
  #replies = []; #landed = false; #wake = new Set(); #fault = null;

  static get supported() { return !!navigator.bluetooth?.requestDevice; }
  #emit() { this.dispatchEvent(new Event('change')); }

  async connect(known) {
    const dev = known || await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'FICHERO' }], optionalServices: [uuid('ff00')] });
    if (this.#dev !== dev) dev.addEventListener('gattserverdisconnected', () => this.#lost());
    this.#dev = dev;
    this.#credits = 0; this.#gated = false; this.#packet = 20; this.#max = 180; this.#replies = [];
    const gatt = await dev.gatt.connect();
    const svc = await gatt.getPrimaryService(uuid('ff00'));
    this.#tx = await svc.getCharacteristic(uuid('ff02'));
    for (const [id, fn] of [['ff03', b => this.#flow(b)], ['ff01', b => this.#reply(b)]]) {
      const ch = await svc.getCharacteristic(uuid(id));
      ch.addEventListener('characteristicvaluechanged', e => {
        const v = e.target.value; fn(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
      });
      await ch.startNotifications();
    }
    for (let i = 0; i < 15 && !this.#gated; i++) await sleep(100);
    this.connected = true; this.name = dev.name || '';
    const model = await this.#query([0x10, 0xFF, 0x20, 0xF0], r => /FICHERO|D8\d|A40/i.test(text(r)) ? text(r) : null);
    if (!`${model || ''} ${this.name}`.includes('6181')) { this.disconnect(); throw new PrinterError('model'); }
    await this.refresh();
    this.#emit();
  }
  /** Powrót do ostatniej drukarki bez pytania, jeśli przeglądarka to potrafi. */
  async reconnect() {
    const list = await navigator.bluetooth?.getDevices?.().catch(() => []) || [];
    const d = this.#dev || list.find(x => x.name?.startsWith('FICHERO'));
    if (d) await this.connect(d);
    return !!d;
  }
  disconnect() { this.#dev?.gatt?.disconnect(); this.#lost(); }
  #lost() { this.connected = false; this.battery = null; this.#poke(); this.#emit(); }

  // --- odbiór ---
  #poke() { for (const f of this.#wake) f(); this.#wake.clear(); }
  #wait(ms) { return new Promise(r => { const t = setTimeout(done, ms); const s = this.#wake; function done() { clearTimeout(t); s.delete(done); r(); } s.add(done); }); }
  #flow(b) { // 01 n: zgoda na n paczek; 02 lo hi: wielkość paczki; reszta to zwykła odpowiedź
    let i = 0;
    while (i < b.length) {
      if (b[i] === 1 && i + 1 < b.length) { this.#credits += b[i + 1]; this.#gated = true; i += 2; }
      else if (b[i] === 2 && i + 2 < b.length) { this.#packet = Math.max(20, b[i + 1] | b[i + 2] << 8); i += 3; }
      else break;
    }
    if (i === 0) this.#reply(b); else this.#poke();
  }
  #reply(b) {
    if (b.length === 2 && b[0] === 0xFE) this.#landed = true;       // arkusz dojechał na miejsce
    else if (b.length === 2 && b[0] === 0xFB) { /* tętno drukarki */ }
    else { const f = faultFrame(b); if (f && this.#credible(f)) this.#fault = f; this.#replies.push(b); }
    this.#poke();
  }
  // Czarne pola na chwilę obniżają napięcie, więc „słaba bateria" liczy się dopiero przy niskim procencie.
  #credible(f) { return f !== 'battery' || (this.battery != null && this.battery <= 15); }

  // --- wysyłka ---
  async #write(bytes, patience = 5000) {
    let off = 0;
    while (off < bytes.length) {
      if (!this.connected) throw new PrinterError('lost');
      if (this.#gated) {
        const end = Date.now() + patience;
        while (this.#credits < 1) {
          if (!this.connected) throw new PrinterError('lost');
          if (Date.now() > end) throw new PrinterError(this.#fault || 'silent');
          await this.#wait(250);
        }
      }
      const n = Math.min(this.#packet, this.#max), part = bytes.slice(off, off + n);
      try {
        if (this.#gated && this.#tx.writeValueWithoutResponse) await this.#tx.writeValueWithoutResponse(part);
        else await (this.#tx.writeValueWithResponse || this.#tx.writeValue).call(this.#tx, part);
      } catch (e) {
        if (!this.#dev?.gatt?.connected) throw new PrinterError('lost');
        if (this.#max > 20) { this.#max = this.#max > 100 ? 100 : 20; await sleep(30); continue; }
        throw new PrinterError('lost');
      }
      if (this.#gated) this.#credits--;
      off += part.length;
    }
  }
  async #next(ms) {
    const end = Date.now() + ms;
    for (;;) {
      if (this.#replies.length) return this.#replies.shift();
      if (!this.connected) throw new PrinterError('lost');
      const left = end - Date.now(); if (left <= 0) return null;
      await this.#wait(left);
    }
  }
  async #ask(cmd, ms) { this.#replies = []; await this.#write(Uint8Array.from(cmd)); return this.#next(ms); }
  async #query(cmd, read) {
    const end = Date.now() + 1000; let r = await this.#ask(cmd, 1000);
    while (r) { const v = read(r); if (v != null) return v; r = await this.#next(Math.max(0, end - Date.now())); }
    return null;
  }
  async refresh() {
    const bat = await this.#query([0x10, 0xFF, 0x50, 0xF1], r => r.length === 2 && r[0] !== 0xFF && r[1] > 0 && r[1] <= 100 ? r[1] : null);
    if (bat) this.battery = bat;
    const st = await this.#query([0x10, 0xFF, 0x40], r => r.length === 1 && r[0] !== 0xAA ? r[0] : null);
    let f = null;
    if (st != null) { this.charging = !!(st & 0x20); f = faultBits(st); if (f && !this.#credible(f)) f = null; }
    this.#fault = null;
    this.#emit();
    return f;
  }

  /**
   * pages: Uint8Array[] (po ROW bajtów na wiersz, 1 = czarny)
   * opt: { feed: 'roll'|'label'|'sheet', density: 0..4, tail: wiersze wysuwu na rolce,
   *        nextSheet(i, znowu): czeka na następną kartkę albo na oderwanie z rolki, false = koniec }
   */
  async print(pages, opt, onProgress = () => {}, signal) {
    if (this.busy) return false;
    if (!pages.every(p => p.length && p.length % ROW === 0)) throw new Error('Zły rozmiar obrazu');
    this.busy = true; this.#emit();
    try {
      const f = await this.refresh();
      if (f && f !== 'battery') throw new PrinterError(f);
      await this.#ask([0x10, 0xFF, 0x10, 0x00, Math.min(4, Math.max(0, opt.density))], 1500);
      for (let i = 0; i < pages.length; i++) {
        // Rolka: strona stoi już na ząbkach, trzeba ją oderwać przed następną.
        if (i && opt.feed === 'roll' && opt.nextSheet && !await opt.nextSheet(i, false)) return false;
        // Kartki luzem: po każdej drukarka jest pusta. Składanka: papier jest, więc drukujemy dalej.
        for (let again = false; i && opt.feed === 'sheet' && await this.refresh() === 'paper'; again = true)
          if (!await opt.nextSheet?.(i, again)) return false;
        await this.#page(pages[i], opt, i === pages.length - 1, p => onProgress(i, p), signal);
        if (signal?.aborted) return false;
      }
      return true;
    } finally {
      if (this.connected) await this.refresh().catch(() => {});
      this.busy = false; this.#emit();
    }
  }
  async #page(bits, opt, last, onProgress, signal) {
    const roll = opt.feed === 'roll', media = [0x10, 0xFF, 0x10, 0x03, FEED[opt.feed]];
    const enable = [0x10, 0xFF, 0xFE, 0x01], wake = new Uint8Array(12);
    if (roll) { await this.#ask(enable, 600); await this.#write(wake); await this.#ask(media, 600); }
    else { await this.#ask(media, 600); await this.#write(wake); await this.#ask(enable, 600); }

    let rows = bits.length / ROW;
    if (!roll) rows = Math.max(1, rows - SHEET_FOOT);
    const tail = roll ? opt.tail : 0, total = Math.min(65535, rows + tail);
    const raster = new Uint8Array(total * ROW);
    raster.set(bits.subarray(0, Math.min(rows, total) * ROW));
    const data = pack(raster, total), t0 = performance.now();
    this.#replies = []; this.#landed = false; this.#fault = null;
    for (let off = 0; off < data.length;) {
      const n = Math.min(this.#packet, this.#max) * 8;
      await this.#write(data.subarray(off, off + n), 60000);
      off += n; onProgress(Math.min(1, off / data.length)); // przerwanie działa od następnej strony, bo ucięty obraz zawiesza drukarkę
    }
    this.last = { kb: data.length / 1024, s: (performance.now() - t0) / 1000 };
    if (!roll) await this.#write(Uint8Array.of(0x1D, 0x0C));
    this.#replies = [];
    await this.#write(Uint8Array.of(0x10, 0xFF, 0xFE, 0x45));
    try { await this.#settle(); }
    catch (e) { if (!(e.code === 'paper' && (opt.feed === 'sheet' || last && !roll))) throw e; } // kartka wyszła cała, dalej nic nie ma
  }
  async #settle() {
    const end = Date.now() + 120000; let idle = 0;
    while (Date.now() < end) {
      const turn = Date.now() + 500; let r;
      while ((r = await this.#next(Math.max(0, turn - Date.now())))) {
        if (r[0] === 0xAA || text(r).startsWith('OK')) return;
        const f = faultFrame(r) || (r.length === 1 ? faultBits(r[0]) : null);
        if (f && this.#credible(f)) throw new PrinterError(f);
        if (r.length === 1) idle = r[0] & 1 ? 0 : idle + 1;
      }
      if (this.#landed || idle >= 2) return;
      await this.#write(Uint8Array.of(0x10, 0xFF, 0x40));
    }
    throw new PrinterError('silent');
  }
}
/**
 * Obraz spakowany jak w aplikacji producenta: 1F 10, liczby od starszego bajtu, zlib z oknem 4 KB.
 * Bez pakowania strona ma 474 KB, dane docierają wolniej, niż jedzie papier, i wydruk się rozciąga.
 */
export function pack(raster, rows) {
  const z = globalThis.pako.deflate(raster, { level: 6, windowBits: 12 }), n = z.length, out = new Uint8Array(10 + n);
  out.set([0x1F, 0x10, ROW >> 8, ROW & 255, rows >> 8, rows & 255, n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]);
  out.set(z, 10); return out;
}
const text = b => new TextDecoder().decode(b).trim();
