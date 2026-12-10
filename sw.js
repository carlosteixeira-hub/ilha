// Service worker do app da Ilha: recebe o aviso, confere a assinatura da sua ilha e mostra a notificação.
// Não fala com servidor nenhum: só guarda os avisos aqui no celular.
// Avisos assinados pela NUVEM da ilha (chave que a própria ilha mandou, assinada) só valem se forem do tipo "listas".
importScripts('./config.js');

const VERSAO = 'ilha-v18';
const ARQUIVOS = ['./', './index.html', './app.js', './sexta.js', './estilo.css', './config.js', './manifest.webmanifest', './icone-180.png', './icone-192.png', './icone-512.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// só os próprios arquivos do app; nada de fora
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((r) => { const c = r.clone(); caches.open(VERSAO).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

// ---------- banco local de avisos (IndexedDB) ----------
function banco() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('ilha', 2);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('avisos')) db.createObjectStore('avisos', { keyPath: 'n' }); if (!db.objectStoreNames.contains('config')) db.createObjectStore('config'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
}
async function guardar(a) {
  const db = await banco();
  await new Promise((ok) => { const t = db.transaction('avisos', 'readwrite'); t.objectStore('avisos').put(a); t.oncomplete = ok; t.onerror = ok; });
}
async function jaVisto(n) {
  const db = await banco();
  return new Promise((ok) => { const r = db.transaction('avisos').objectStore('avisos').get(n); r.onsuccess = () => ok(!!r.result); r.onerror = () => ok(false); });
}

// ---------- assinatura ----------
const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
let chave = null;
async function conferir(dados, ass) {
  if (!chave) chave = await crypto.subtle.importKey('raw', deB64u(self.ILHA.assinatura), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, chave, deB64u(ass), new TextEncoder().encode(dados));
}

// chave da nuvem: chegou num aviso assinado pela ilha (tipo "nuvem") e fica guardada aqui no celular
let chaveNuvem = null, chaveNuvemDe = null;
async function conferirNuvem(dados, ass) {
  const db = await banco();
  const c = await new Promise((ok) => { const r = db.transaction('config').objectStore('config').get('nuvem'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
  if (!c || !/^[A-Za-z0-9_-]{87}$/.test(String(c.p || ''))) return false;
  if (!chaveNuvem || chaveNuvemDe !== c.p) { chaveNuvem = await crypto.subtle.importKey('raw', deB64u(c.p), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); chaveNuvemDe = c.p; }
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, chaveNuvem, deB64u(ass), new TextEncoder().encode(dados));
}

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let a = null;
    try {
      const p = e.data ? e.data.json() : null;
      let x = null;
      if (p && typeof p.d === 'string' && typeof p.s === 'string') {
        if (await conferir(p.d, p.s)) x = JSON.parse(p.d);
        else if (p.o === 'nuvem' && await conferirNuvem(p.d, p.s)) {
          const y = JSON.parse(p.d);
          if (y && (y.k === 'listas' || y.k === 'lembrete') && !y.e) x = y; // da nuvem, só aviso de listas ou lembrete, sem dados extras
        }
      }
      if (x) {
        const fresco = Math.abs(Date.now() - Number(x.ts)) < 48 * 3600000;
        if (x.v === 1 && fresco && typeof x.n === 'string' && !(await jaVisto(x.n))) a = x;
      }
    } catch (err) { a = null; }
    if (!a) {
      // o iPhone exige mostrar algo a cada aviso; o que não veio da sua ilha é descartado e dito assim
      return self.registration.showNotification('Ilha', { body: 'Chegou um aviso que não veio da sua ilha. Foi descartado.', icon: 'icone-192.png', tag: 'descartado' });
    }
    // aviso que traz a chave e o endereço do arquivo secreto das listas (assinado pela sua ilha, conferido acima)
    if (a.k === 'chave' && a.e && /^[A-Za-z0-9_-]{43}$/.test(String(a.e.c)) && /^[0-9a-f]{20,40}$/.test(String(a.e.g))) {
      const db = await banco();
      await new Promise((ok) => { const t = db.transaction('config', 'readwrite'); t.objectStore('config').put({ chave: a.e.c, gist: a.e.g, dono: /^[A-Za-z0-9-]{1,39}$/.test(String(a.e.u || '')) ? a.e.u : '', em: Date.now() }, 'listas'); t.oncomplete = ok; t.onerror = ok; });
    }
    // aviso (assinado pela sua ilha) que traz a chave da nuvem, para os avisos das listas com o PC desligado
    if (a.k === 'nuvem' && a.e && /^[A-Za-z0-9_-]{87}$/.test(String(a.e.p))) {
      const db = await banco();
      await new Promise((ok) => { const t = db.transaction('config', 'readwrite'); t.objectStore('config').put({ p: a.e.p, em: Date.now() }, 'nuvem'); t.oncomplete = ok; t.onerror = ok; });
    }
    // aviso que liga a Sexta neste celular: a chave do aparelho e o endereço da caixa de correio (assinado pela sua ilha)
    if (a.k === 'sexta' && a.e && /^[A-Za-z0-9_-]{43}$/.test(String(a.e.a)) && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(String(a.e.w))) {
      const db = await banco();
      await new Promise((ok) => { const t = db.transaction('config', 'readwrite'); t.objectStore('config').put({ a: a.e.a, w: a.e.w, em: Date.now() }, 'sexta'); t.oncomplete = ok; t.onerror = ok; });
    }
    const aviso = { n: a.n, titulo: String(a.t || 'Ilha').slice(0, 80), texto: String(a.x || '').slice(0, 200), tipo: String(a.k || 'geral').slice(0, 12), ts: Number(a.ts) };
    await guardar(aviso);
    const abertos = await self.clients.matchAll({ type: 'window' });
    abertos.forEach((c) => c.postMessage({ novo: true }));
    return self.registration.showNotification(aviso.titulo, { body: aviso.texto, icon: 'icone-192.png', badge: 'icone-192.png', tag: aviso.n, timestamp: aviso.ts, data: { tipo: aviso.tipo } });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const sexta = ['sexta', 'pedido'].includes(String((e.notification.data || {}).tipo));
    const abertos = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (abertos.length) { if (sexta) abertos[0].postMessage({ abrir: 'sexta' }); return abertos[0].focus(); }
    return self.clients.openWindow(sexta ? './#sexta' : './');
  })());
});
