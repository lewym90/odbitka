// Udawana drukarka 6181: kredyty, paczki max 182 B, odpowiedzi jak w prawdziwej.
(() => {
  const log = window.__log = { cmds: [], jobs: [], over: 0, noCredit: 0 }; let credits = 0, buf = [], fault = 0, media = 0;
  class Ch extends EventTarget {
    constructor(id) { super(); this.id = id; }
    async startNotifications() { if (this.id === 'ff03') { setTimeout(() => { send(c3, [2, 0xB9, 0]); grant(8); }, 60); } }
    async writeValueWithoutResponse(v) { rx(new Uint8Array(v.buffer ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v)); }
    async writeValueWithResponse(v) { return this.writeValueWithoutResponse(v); }
  }
  const c1 = new Ch('ff01'), c2 = new Ch('ff02'), c3 = new Ch('ff03');
  const send = (c, b) => { c.value = new DataView(Uint8Array.from(b).buffer); c.dispatchEvent(new Event('characteristicvaluechanged')); };
  const grant = n => { credits += n; send(c3, [1, n]); };
  function rx(b) {
    if (b.length > 182) { log.over++; throw new Error('too long'); }
    if (credits < 1) log.noCredit++; credits--; buf.push(...b); setTimeout(() => grant(1), window.__slow || 0); parse();
  }
  const hex = a => a.map(x => x.toString(16).padStart(2, '0')).join(' ');
  function parse() {
    for (;;) {
      if (!buf.length) return;
      if (buf[0] === 0) { buf.shift(); continue; }
      if (buf[0] === 0x1D && buf[1] === 0x76) { if (buf.length < 8) return; const rb = buf[4] | buf[5] << 8, r = buf[6] | buf[7] << 8, n = 8 + rb * r; if (buf.length < n) return; log.jobs.push({ rb, rows: r, media, data: buf.slice(8, n) }); buf = buf.slice(n); log.cmds.push(`raster ${rb}x${r}`); continue; }
      if (buf[0] === 0x1D && buf[1] === 0x0C) { buf.splice(0, 2); log.cmds.push('1d 0c'); continue; }
      const len = { 0x40: 3, 0x50: 4, 0x20: 4, 0xFE: 4, 0x10: 5 }[buf[2]]; if (buf.length < 3 || buf.length < len) return;
      if (!len) { log.cmds.push('??? ' + hex(buf.slice(0, 6))); buf = []; return; }
      const c = buf.splice(0, len), h = hex(c); log.cmds.push(h);
      const say = (b, t = 5) => setTimeout(() => { if (b[0] === 0xFE && window.__single) window.__fault = 4; send(c1, b); }, t), S = s => [...s].map(x => x.charCodeAt(0));
      if (h === '10 ff 20 f0') say(S('FICHERO_6181')); if (h === '10 ff 50 f1') say([0, 83]); if (h === '10 ff 40') say([window.__fault || 0]);
      if (c[2] === 0x10) { if (c[3] === 3) media = c[4]; say(S('OK')); }
      if (h === '10 ff fe 01') say(S('OK')); if (h === '10 ff fe 45') media === 1 ? say([0xAA], 80) : say([0xFE, 2], 150);
    }
  }
  const dev = new EventTarget(); dev.name = 'FICHERO_6181_BLE';
  dev.gatt = { connected: false, async connect() { this.connected = true; return this; }, disconnect() { this.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); }, async getPrimaryService() { return { async getCharacteristic(u) { return { ff01: c1, ff02: c2, ff03: c3 }[u.slice(4, 8)]; } }; } };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => dev, getDevices: async () => [] } });
})();
