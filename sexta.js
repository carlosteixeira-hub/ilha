// Conversa com a Sexta pelo app.
// - Com o PC ligado: a pergunta vai CRIPTOGRAFADA (chave que só este celular e a sua ilha têm) pela caixa de correio na nuvem;
//   a ilha responde do mesmo jeito. A nuvem só vê pacotes embaralhados.
// - Com o PC desligado: a pergunta vai para a nuvem, que responde só com a última leitura das listas (não faz nada).
// - Tudo que vem de fora é tratado como texto (nunca vira HTML nem código).
(function () {
  const $ = (id) => document.getElementById(id);
  const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const novoId = () => b64u(crypto.getRandomValues(new Uint8Array(12)));
  const NUVEM_OK = /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/;

  function banco() {
    return new Promise((ok, falha) => {
      const r = indexedDB.open('ilha', 2);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('avisos')) db.createObjectStore('avisos', { keyPath: 'n' }); if (!db.objectStoreNames.contains('config')) db.createObjectStore('config'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
    });
  }
  async function ler(k) { const db = await banco(); return new Promise((ok) => { const r = db.transaction('config').objectStore('config').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); }
  async function gravar(k, v) { const db = await banco(); return new Promise((ok) => { const t = db.transaction('config', 'readwrite'); t.objectStore('config').put(v, k); t.oncomplete = ok; t.onerror = ok; }); }

  // ---------- chaves ----------
  let cfg = null, chave = null;
  async function preparar() {
    const L = await ler('listas'), S = await ler('sexta');
    if (!L || !S || !/^[A-Za-z0-9_-]{43}$/.test(S.a || '') || !NUVEM_OK.test(S.w || '')) { cfg = null; return false; }
    if (!cfg || cfg.a !== S.a || cfg.c !== L.chave) {
      const base = await crypto.subtle.importKey('raw', deB64u(L.chave), 'HKDF', false, ['deriveKey']);
      chave = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('ilha-sexta'), info: new TextEncoder().encode('mensagens v1') },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      cfg = { a: S.a, w: S.w, c: L.chave };
    }
    return true;
  }
  async function cifrar(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(JSON.stringify(obj))));
    const tudo = new Uint8Array(12 + ct.length); tudo.set(iv); tudo.set(ct, 12);
    return b64u(tudo);
  }
  async function decifrar(blob) {
    const b = deB64u(blob);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, chave, b.slice(12)); // falha se alguém mexeu
    return JSON.parse(new TextDecoder().decode(claro));
  }
  async function nuvem(caminho, corpo) {
    const r = await fetch(cfg.w + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ilha-Aparelho': cfg.a }, body: JSON.stringify(corpo || {}), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || ('nuvem ' + r.status));
    return j;
  }

  // ---------- conversa guardada no celular ----------
  let conversa = [];
  async function carregar() { conversa = (await ler('conversa')) || []; }
  async function salvar() { conversa = conversa.slice(-80); await gravar('conversa', conversa); }
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  function desenhar() {
    const box = $('s-msgs'); box.textContent = '';
    for (const m of conversa) {
      if (m.tipo === 'confirmar' || m.tipo === 'pedido') {
        const c = document.createElement('div'); c.className = 'pede' + (m.feito ? ' feito' : '');
        const cab = document.createElement('div'); cab.className = 'd-cab';
        const s1 = document.createElement('span'); s1.textContent = m.tipo === 'confirmar' ? 'Sexta pede autorização' : (m.agente || 'Agente') + ' está esperando';
        const s2 = document.createElement('time'); s2.textContent = hora(m.ts);
        cab.append(s1, s2);
        const t = document.createElement('strong'); t.textContent = m.titulo || m.texto;
        c.append(cab, t);
        if (m.tipo === 'pedido' && m.texto) { const p = document.createElement('p'); p.textContent = m.texto; c.append(p); }
        if (m.feito) { const p = document.createElement('p'); p.textContent = 'Você respondeu: ' + m.feito; c.append(p); }
        const bt = document.createElement('div'); bt.className = 'botoes';
        const opcoes = m.tipo === 'confirmar' ? ['Sim, pode', 'Não'] : m.opcoes || [];
        opcoes.forEach((o, i) => {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = o; if (i === 0) b.className = 'sim';
          b.addEventListener('click', () => responderCartao(m, o));
          bt.append(b);
        });
        c.append(bt); box.append(c); continue;
      }
      const d = document.createElement('div');
      d.className = 'm ' + (m.de === 'eu' ? 'eu' : 'ela') + (m.pensando ? ' pensando' : '');
      d.textContent = m.pensando ? 'Pensando' : m.texto;
      const s = document.createElement('small'); s.textContent = hora(m.ts) + (m.nuvem ? ' · pela nuvem (PC desligado)' : '');
      if (!m.pensando) d.append(s);
      box.append(d);
    }
    $('s-vazio').hidden = conversa.length > 0 || !cfg;
    window.scrollTo(0, document.body.scrollHeight);
  }

  async function responderCartao(m, opcao) {
    if (m.feito) return;
    m.feito = opcao; await salvar(); desenhar();
    try {
      if (m.tipo === 'confirmar') await nuvem('/c/enviar', { blob: await cifrar({ t: 'autorizar', id: m.id, sim: opcao === 'Sim, pode', d: 'c', n: novoId(), ts: Date.now() }) });
      else await nuvem('/c/enviar', { blob: await cifrar({ t: 'responder_pedido', id: m.id, resposta: opcao, d: 'c', n: novoId(), ts: Date.now() }) });
      esperarAte = Date.now() + 180000;
    } catch (e) { m.feito = null; await salvar(); desenhar(); modo('Não consegui mandar a resposta: ' + e.message, true); }
  }

  // ---------- receber ----------
  const vistos = new Set();
  let esperarAte = 0, puxando = false;
  async function receber() {
    if (puxando || !cfg) return; puxando = true;
    try {
      const j = await nuvem('/c/receber', {});
      mostrarModo(j.pc);
      let mudou = false;
      for (const x of j.msgs || []) {
        let m; try { m = await decifrar(x.b); } catch { continue; } // pacote mexido ou de outra chave: ignora
        if (!m || m.d !== 'i' || Math.abs(Date.now() - Number(m.ts)) > 15 * 60000 || typeof m.id !== 'string') continue;
        const chaveVisto = m.t + ':' + m.id; if (vistos.has(chaveVisto)) continue; vistos.add(chaveVisto);
        if (m.t === 'pensando') { const p = conversa.find((c) => c.pergunta === m.id); if (p) { p.pensando = true; mudou = true; } }
        else if (m.t === 'resposta') {
          const p = conversa.find((c) => c.pergunta === m.id);
          if (p) { p.pensando = false; p.texto = String(m.texto || ''); p.ts = Date.now(); } else conversa.push({ de: 'ela', texto: String(m.texto || ''), ts: Date.now() });
          mudou = true; esperarAte = Date.now() + 20000;
        } else if (m.t === 'confirmar') { conversa.push({ tipo: 'confirmar', id: m.id, titulo: String(m.texto || '').slice(0, 400), ts: Date.now() }); mudou = true; esperarAte = Date.now() + 180000; avisarAba(); }
        else if (m.t === 'pedido' && /^[A-Za-z0-9_-]{8,64}$/.test(String(m.id))) {
          conversa.push({ tipo: 'pedido', id: m.id, agente: String(m.agente || '').slice(0, 40), titulo: String(m.titulo || '').slice(0, 160), texto: String(m.texto || '').slice(0, 1500), opcoes: (Array.isArray(m.opcoes) ? m.opcoes : []).slice(0, 4).map((o) => String(o).slice(0, 40)), ts: Date.now() });
          mudou = true; esperarAte = Date.now() + 180000; avisarAba();
        }
      }
      if (mudou) { await salvar(); desenhar(); }
    } catch (e) { modo('Sem conexão com a nuvem agora.', true); } finally { puxando = false; }
  }
  function avisarAba() { if ($('tela-sexta').hidden) $('sexta-bolinha').hidden = false; }

  // ---------- enviar ----------
  let pcVivo = null;
  function modo(t, alerta) { const e = $('s-modo'); e.textContent = t; e.className = 's-modo' + (alerta ? ' nuvem' : ''); }
  function mostrarModo(pc) {
    pcVivo = !!(pc && pc.vivo);
    if (pcVivo) modo('Computador ligado · a Sexta faz tudo e pede o seu Sim antes de agir');
    else modo('Computador desligado' + (pc && pc.visto ? ' desde ' + hora(pc.visto) : '') + ' · respondo pela nuvem, só consultando', true);
  }
  async function enviar(ev) {
    if (ev) ev.preventDefault();
    const campo = $('s-texto'); const texto = campo.value.trim();
    if (!texto || !cfg) return;
    campo.value = ''; ajustar();
    $('s-enviar').disabled = true;
    const id = novoId();
    conversa.push({ de: 'eu', texto, ts: Date.now() });
    try {
      const est = await nuvem('/c/estado', {}); mostrarModo(est.pc);
      if (est.pc && est.pc.vivo) {
        conversa.push({ de: 'ela', pergunta: id, pensando: true, texto: '', ts: Date.now() });
        await salvar(); desenhar();
        await nuvem('/c/enviar', { blob: await cifrar({ t: 'pergunta', id, texto, d: 'c', n: novoId(), ts: Date.now() }) });
        esperarAte = Date.now() + 200000;
      } else {
        const p = { de: 'ela', pergunta: id, pensando: true, texto: '', ts: Date.now(), nuvem: true };
        conversa.push(p); await salvar(); desenhar();
        const r = await nuvem('/c/nuvem', { texto });
        p.pensando = false; p.texto = String(r.texto || ''); p.ts = Date.now();
      }
    } catch (e) {
      const p = conversa.find((c) => c.pergunta === id); if (p) { p.pensando = false; p.texto = 'Não consegui mandar: ' + String(e.message || e).slice(0, 80); }
    }
    await salvar(); desenhar();
    $('s-enviar').disabled = false;
  }
  function ajustar() { const c = $('s-texto'); c.style.height = 'auto'; c.style.height = Math.min(120, c.scrollHeight) + 'px'; }

  // ---------- abas ----------
  async function abrirSexta() {
    $('tela-avisos').hidden = true; $('tela-sexta').hidden = false; $('sexta-bolinha').hidden = true;
    $('aba-avisos').classList.remove('ativa'); $('aba-sexta').classList.add('ativa');
    $('aba-avisos').setAttribute('aria-pressed', 'false'); $('aba-sexta').setAttribute('aria-pressed', 'true');
    const ok = await preparar();
    $('s-sem').hidden = ok; $('s-form').hidden = !ok;
    await carregar(); desenhar();
    if (ok) { receber(); }
  }
  function abrirAvisos() {
    $('tela-sexta').hidden = true; $('tela-avisos').hidden = false;
    $('aba-sexta').classList.remove('ativa'); $('aba-avisos').classList.add('ativa');
    $('aba-sexta').setAttribute('aria-pressed', 'false'); $('aba-avisos').setAttribute('aria-pressed', 'true');
  }
  $('aba-sexta').addEventListener('click', abrirSexta);
  $('aba-avisos').addEventListener('click', abrirAvisos);
  $('s-form').addEventListener('submit', enviar);
  $('s-texto').addEventListener('input', ajustar);
  $('s-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) enviar(e); });

  // as abas aparecem junto com a tela de avisos (já pareado)
  let abrirNaSexta = location.hash === '#sexta';
  new MutationObserver(() => {
    if (!$('tela-avisos').hidden || !$('tela-sexta').hidden) $('abas').hidden = false;
    if (abrirNaSexta && !$('tela-avisos').hidden) { abrirNaSexta = false; abrirSexta(); }
  }).observe($('tela-avisos'), { attributes: true, attributeFilter: ['hidden'] });

  // busca resposta: rápido quando esperando algo, devagar com a conversa aberta, e para com o app fechado
  setInterval(async () => {
    if (document.hidden) return;
    if (!cfg && !(await preparar())) return;
    if (Date.now() < esperarAte || !$('tela-sexta').hidden) receber();
  }, 2500);
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.abrir === 'sexta') abrirSexta(); if (e.data && e.data.novo) { preparar().then((ok) => { if (ok) receber(); }); } });
})();
