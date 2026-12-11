// Apex 20 yarış sunucusu
// Oyunun kendi kodunu (index.html içindeki betik) ekransız çalıştırır: her oda ayrı bir oyun örneğidir ve yarışı
// sunucu yürütür. Oyuncular tarayıcıdan WebSocket ile bağlanır; oyundaki "konuk" kodu değişmeden çalışır.
//   GET  /durum   → sunucu ayakta mı, sürüm, oda ve oyuncu sayısı
//   POST /oda     → yeni oda kurar, oda kodunu döner
//   POST /eslestir → hızlı yarış: bekleyen bir hızlı yarış odasının kodunu döner, yoksa yenisini kurar
//   GET  /odalar  → herkese açık, bekleyen odalar
//   WS   /ws      → oyuncu bağlantısı ({__j:"apex20-oda-KOD"} ile odaya girer)
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { WebSocketServer } from 'ws';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const AYAR = {
  port: +(process.env.PORT || 8080),
  maxOda: +(process.env.MAX_ODA || 10),          // aynı anda en çok kaç oda (her oda bir oyun örneği)
  bosOda: 90,                                    // kimsenin girmediği oda kaç saniye sonra kapanır
  odaDakika: 6,                                  // bir adresten dakikada en çok kaç oda kurulabilir
  maxIleti: 8192,                                // oyuncudan gelen bir iletinin en büyük boyutu (bayt)
  maxIletiSn: 240,                               // oyuncudan saniyede en çok kaç ileti
  oyun: process.env.OYUN || path.join(DIR, '..', 'index.html'),
  hiz: +(process.env.HIZ || 1),                 // yalnızca deneme için: zamanı hızlandırır
  botla: process.env.BOTLA === '1',              // yalnızca deneme için: oyuncu araçlarını yapay zekâ sürer
};

/* ---------- oyunun ekransız çalışması için sahte tarayıcı ---------- */
function U() {
  const store = {}; const f = function () {};
  return new Proxy(f, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === Symbol.iterator) return function* () {}; if (k === 'then') return undefined; if (k in store) return store[k]; return store[k] = U(); },
    set(t, k, v) { store[k] = v; return true; }, apply() { return U(); }, construct() { return U(); },
  });
}
globalThis.__U = U;
globalThis.document = U(); globalThis.window = U();
window.innerWidth = 1280; window.innerHeight = 720; window.devicePixelRatio = 1;
document.hidden = false;
const els = {}; document.getElementById = id => els[id] || (els[id] = U());
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.requestAnimationFrame = () => 0;
Object.defineProperty(globalThis, 'navigator', { value: { maxTouchPoints: 0 }, configurable: true });

/* ---------- oyun örneğinin "eş" bağlantısı: oyundaki Peer arayüzünün sunucu karşılığı ---------- */
class Em { constructor() { this.h = {}; } on(e, f) { (this.h[e] || (this.h[e] = [])).push(f); } emit(e, ...a) { for (const f of (this.h[e] || [])) { try { f(...a); } catch (x) { console.error('olay hatası', e, x && x.message); } } } }
const hub = new Map();                            // eş kimliği (apex20-oda-KOD) → oyun örneğinin eşi
class SPeer extends Em {
  constructor(id) { super(); this.id = id;
    setImmediate(() => { if (hub.has(id)) { this.emit('error', { type: 'unavailable-id' }); return; } hub.set(id, this); this.emit('open', id); }); }
  connect() { const c = new Em(); setImmediate(() => c.emit('error')); return c; }
  reconnect() {}
  destroy() { if (hub.get(this.id) === this) hub.delete(this.id); }
}
globalThis.__botla = process.env.BOTLA === '1';
window.__ApexPeer = SPeer; window.__ApexJoinRoom = null; window.__ApexNoBoard = true;

class SConn extends Em {                          // oyun örneğinin gördüğü oyuncu bağlantısı
  constructor(ws) { super(); this.ws = ws; this.open = true; }
  send(m) { const ws = this.ws; if (!this.open || ws.readyState !== 1) return;
    if (m && m.t === 's' && ws.bufferedAmount > 256 * 1024) return;      // yavaş bağlantıya anlık görüntü yığılmasın
    ws.send(JSON.stringify(m)); }
  close() { if (!this.open) return; this.open = false; try { this.ws.close(); } catch (e) {} }
}

/* ---------- oyun örnekleri ---------- */
const html = fs.readFileSync(AYAR.oyun, 'utf8');
let src = html.split('<script type="module">')[1].split('</script>')[0];
src = src.replace(/import \* as THREE[^\n]*\n/, 'const THREE=globalThis.__U();\n');
src += '\n;globalThis.__yeniOrnek({ev:c=>eval(c)});\n';
const GEN = path.join(os.tmpdir(), 'apex20_oyun_' + process.pid + '.mjs');
fs.writeFileSync(GEN, src);
let seq = 0;
async function yeniOrnek() {
  let got = null; globalThis.__yeniOrnek = o => { got = o; };
  await import(pathToFileURL(GEN).href + '?' + (seq++));
  if (!got) throw new Error('oyun yüklenemedi');
  // Sunucudaki yarış döngüsü: tarayıcıdaki çizim döngüsünün yerine geçer (çizim yok, yalnız benzetim)
  got.tick = got.ev(`(()=>{ let acc=0,resT=0; return dt=>{
    if(!NET.role||!NET.ded) return;
    if(inRace()){ if(globalThis.__botla) for(const c of R.players) c.bot=true; acc+=dt; let n=0; while(acc>=PHYS.dt&&n<240){ simStep(PHYS.dt); netHostStep(); acc-=PHYS.dt; n++; if(!inRace()) break; } if(n>=240) acc=0; rankCars(); resT=0; }
    else if(R.state==='podium'){ acc=0; R.podT+=dt; if(R.podT-RACE.parcTime>14) showResults(); }
    else if(R.state==='results'){ resT+=dt; if(resT>2){ resT=0; if(NET.auto) netApplySet(globalThis.__rastgele(TRACKS.length)); toMenu(true); } }
    else { acc=0; netLobbyTick(); }
  }; })()`);
  got.proto = got.ev('NET_CFG.proto');
  got.prefix = got.ev('NET_CFG.prefix');
  return got;
}
const bos = [];                                   // boşta bekleyen oyun örnekleri (yeniden kullanılır)
const odalar = new Map();                          // kod → oda
let ornekSayisi = 0, PROTO = 0, PREFIX = '';

// Hızlı yarış ayarları: her yarış rastgele bir pist, 5 tur, normal zorluk, çoğunlukla kuru hava
globalThis.__rastgele = n => ({ track: Math.floor(Math.random() * n), laps: 5, diff: 'normal', weather: Math.random() < 0.8 ? 'kuru' : 'degisken' });
async function odaKur(set, auto) {
  if (odalar.size >= AYAR.maxOda) return null;
  let o = bos.pop();
  if (!o) { o = await yeniOrnek(); ornekSayisi++; }
  o.ev('netDedHost(' + JSON.stringify(auto ? globalThis.__rastgele(o.ev('TRACKS.length')) : (set || null)) + '); NET.auto=' + (auto ? 'true' : 'false') + ';');
  for (let i = 0; i < 100; i++) { if (o.ev('NET.ready&&!!NET.code')) break; await new Promise(r => setTimeout(r, 20)); }
  if (!o.ev('NET.ready&&!!NET.code')) { odaKapat({ o }); return null; }
  const code = o.ev('NET.code');
  const oda = { o, code, kuruldu: Date.now(), girdi: 0, auto: !!auto };
  odalar.set(code, oda);
  console.log('oda kuruldu', code, '· açık oda', odalar.size);
  return oda;
}
function odaKapat(oda) {
  try { oda.o.ev("netLeave(); if(R.state!=='menu') toMenu();"); } catch (e) { console.error('oda kapatma', e && e.message); }
  if (oda.code) odalar.delete(oda.code);
  if (!bos.includes(oda.o)) bos.push(oda.o);
  if (oda.code) console.log('oda kapandı', oda.code, '· açık oda', odalar.size);
}
const durumOf = oda => oda.o.ev(`({role:NET.role,phase:NET.phase,on:NET.players.filter(q=>q.on&&q.conn).length,pub:NET.pub,
  n:(NET.players[1]&&NET.players[1].name)||'',tr:save.track,laps:save.laps,kalan:NET.cdEnd?NET.cdEnd-Date.now():-1,max:NET_CFG.max})`);

/* ---------- yarış döngüsü: tüm odalar saniyede 60 kez ilerler ---------- */
let son = performance.now(), yuk = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.25, (now - son) / 1000) * AYAR.hiz; son = now;
  for (const oda of odalar.values()) { try { oda.o.tick(dt); } catch (e) { console.error('oda', oda.code, e && e.stack); odaKapat(oda); } }
  yuk = yuk * 0.98 + (performance.now() - now) * 0.02;
}, 1000 / 60);
setInterval(() => {                                // boşalan odaları kapat
  const now = Date.now();
  for (const oda of [...odalar.values()]) {
    let d; try { d = durumOf(oda); } catch (e) { odaKapat(oda); continue; }
    if (!d.role) { odaKapat(oda); continue; }
    if (d.on > 0) { oda.girdi = 1; oda.bosT = 0; continue; }
    if (oda.girdi || now - oda.kuruldu > AYAR.bosOda * 1000) odaKapat(oda);
  }
}, 3000);

/* ---------- HTTP ---------- */
const kurulum = new Map();                         // adres → son oda kurma zamanları
const adres = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
function cevap(res, kod, veri) {
  res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(veri));
}
function oyuncuSayisi() { let n = 0; for (const oda of odalar.values()) { try { n += durumOf(oda).on; } catch (e) {} } return n; }
let sira = Promise.resolve();
async function eslestir(req, res, body) {
  let j = {}; try { j = JSON.parse(body || '{}'); } catch (e) {}
  if (j.v !== PROTO) return cevap(res, 409, { hata: 'sürüm', v: PROTO });
  const now = Date.now();
  let iyi = null, iyiN = -1;                        // en kalabalık, yeri ve zamanı olan bekleyen hızlı yarış odası
  for (const oda of odalar.values()) {
    if (!oda.auto) continue;
    let d; try { d = durumOf(oda); } catch (e) { continue; }
    oda.bekl = (oda.bekl || []).filter(t => now - t < 10000);      // kod verilmiş ama henüz bağlanmamış oyuncular
    const n = d.on + oda.bekl.length;
    if (d.phase !== 'lobby' || n >= d.max || (d.kalan >= 0 && d.kalan < 6000)) continue;
    if (n > iyiN) { iyi = oda; iyiN = n; }
  }
  try {
    if (!iyi) {
      const ip = adres(req), t = (kurulum.get(ip) || []).filter(x => now - x < 60000);
      if (t.length >= AYAR.odaDakika * 4) return cevap(res, 429, { hata: 'çok sık' });
      t.push(now); kurulum.set(ip, t);
      iyi = await odaKur(null, true);
    }
    if (!iyi) return cevap(res, 503, { hata: 'dolu' });
    (iyi.bekl || (iyi.bekl = [])).push(Date.now());
    cevap(res, 200, { code: iyi.code });
  } catch (e) { console.error('eşleştirme', e && e.stack); cevap(res, 500, { hata: 'iç' }); }
}
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (req.method === 'OPTIONS') return cevap(res, 204, {});
  if (req.method === 'GET' && (url === '/' || url === '/durum'))
    return cevap(res, 200, { ok: 1, ad: 'Apex 20 yarış sunucusu', v: PROTO, odalar: odalar.size, hizli: [...odalar.values()].filter(o => o.auto).length, maxOda: AYAR.maxOda, oyuncu: oyuncuSayisi(), yukMs: Math.round(yuk * 100) / 100 });
  if (req.method === 'GET' && url === '/odalar') {
    const list = [];
    for (const oda of odalar.values()) { try { const d = durumOf(oda); if (!oda.auto && d.phase === 'lobby' && d.pub && d.on > 0) list.push({ code: oda.code, n: d.n, p: d.on, tr: d.tr, laps: d.laps }); } catch (e) {} }
    list.sort((a, b) => b.p - a.p);
    return cevap(res, 200, list.slice(0, 10));
  }
  if (req.method === 'POST' && url === '/eslestir') {
    let body = '';
    req.on('data', d => { body += d; if (body.length > 2048) req.destroy(); });
    req.on('end', () => { sira = sira.then(() => eslestir(req, res, body)); });      // istekler sırayla: aynı anda gelenler aynı odaya düşer
    return;
  }
  if (req.method === 'POST' && url === '/oda') {
    let body = '';
    req.on('data', d => { body += d; if (body.length > 2048) req.destroy(); });
    req.on('end', async () => {
      const ip = adres(req), now = Date.now(), t = (kurulum.get(ip) || []).filter(x => now - x < 60000);
      if (t.length >= AYAR.odaDakika) return cevap(res, 429, { hata: 'çok sık' });
      let j = {}; try { j = JSON.parse(body || '{}'); } catch (e) {}
      if (j.v !== PROTO) return cevap(res, 409, { hata: 'sürüm', v: PROTO });
      t.push(now); kurulum.set(ip, t);
      try { const oda = await odaKur(j.set); if (!oda) return cevap(res, 503, { hata: 'dolu' }); cevap(res, 200, { code: oda.code }); }
      catch (e) { console.error('oda kurulamadı', e && e.stack); cevap(res, 500, { hata: 'iç' }); }
    });
    return;
  }
  cevap(res, 404, { hata: 'yok' });
});

/* ---------- WebSocket: bir bağlantı = bir oyuncu ---------- */
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: AYAR.maxIleti });
wss.on('connection', ws => {
  let conn = null, sayac = 0, sayT = Date.now();
  ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    const now = Date.now(); if (now - sayT > 1000) { sayT = now; sayac = 0; }
    if (++sayac > AYAR.maxIletiSn) { ws.close(1008, 'çok ileti'); return; }
    let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (!conn) {                                    // ilk ileti: hangi odaya giriliyor
      const peer = typeof m.__j === 'string' ? hub.get(m.__j) : null;
      if (!peer) { ws.send(JSON.stringify({ __no: 'none' })); return; }
      conn = new SConn(ws);
      const oda = odalar.get(m.__j.slice(PREFIX.length)); if (oda && oda.bekl && oda.bekl.length) oda.bekl.shift();
      peer.emit('connection', conn);
      ws.send(JSON.stringify({ __ok: 1 }));
      return;
    }
    conn.emit('data', m);
  });
  ws.on('close', () => { if (conn && conn.open) { conn.open = false; conn.emit('close'); } });
  ws.on('error', () => {});
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (e) {} } }, 20000);

/* ---------- başlat ---------- */
const ilk = await yeniOrnek(); ornekSayisi++; bos.push(ilk);
PROTO = ilk.proto; PREFIX = ilk.prefix;
server.listen(AYAR.port, () => console.log('Apex 20 yarış sunucusu · port', AYAR.port, '· sürüm', PROTO, '· en çok', AYAR.maxOda, 'oda'));
process.on('uncaughtException', e => console.error('yakalanmamış hata', e && e.stack));
process.on('unhandledRejection', e => console.error('yakalanmamış söz', e && (e.stack || e)));
