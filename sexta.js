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
  const ilha = () => window.IlhaApp || { pc() {}, pendente() {}, pensando() {}, listas: () => null };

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
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');
  const pendentes = () => conversa.filter((m) => (m.tipo === 'confirmar' || m.tipo === 'pedido') && !m.feito && Date.now() - m.ts < 30 * 60000);
  function atualizarIlha() {
    const p = pendentes();
    const n = $('sexta-n'); n.hidden = !p.length; n.textContent = String(p.length);
    const u = p[p.length - 1];
    ilha().pendente(u ? { agente: u.tipo === 'confirmar' ? 'Sexta' : u.agente, titulo: u.titulo } : null);
    if (ilha().pendentes) ilha().pendentes(p.map((m) => ({ agente: m.tipo === 'confirmar' ? 'Sexta' : m.agente, titulo: m.titulo })));
    ilha().pensando(conversa.some((m) => m.pensando && Date.now() - m.ts < 5 * 60000));
  }
  // foto das listas no momento da resposta (só nomes e contagens, do arquivo criptografado que o app já lê)
  function fotoListas() {
    const d = ilha().listas();
    if (!d) return null;
    const rod = d.listas.filter((l) => l.pend > 0).sort((a, b) => a.p - b.p).slice(0, 5);
    return rod.length ? { ts: d.ts, l: rod.map((l) => ({ n: String(l.n).slice(0, 40), pend: Number(l.pend) || 0, p: Number(l.p) || 0 })) } : null;
  }
  const falaDeListas = (m) => (m.acoes || []).includes('listas_o2') || (m.nuvem && /lista/i.test(m.pergunta_txt || ''));

  function el(tag, cls, texto) { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; }
  function orbe(cls) { return el('span', 'orbe ' + cls); }
  const rascunhos = new Map(); // resposta digitada que ainda não foi enviada (não some quando a tela redesenha)
  function desenhar() {
    const box = $('s-msgs'); box.textContent = '';
    let anterior = 0;
    for (const m of conversa) {
      if (m.ts - anterior > 30 * 60000) box.append(el('span', 'hora', (new Date(m.ts).toDateString() === new Date().toDateString() ? 'Hoje ' : new Date(m.ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ') + hora(m.ts)));
      anterior = m.ts;
      if (m.tipo === 'sistema') { box.append(el('span', 'aviso-off', m.texto)); continue; }
      if (m.tipo === 'confirmar' || m.tipo === 'pedido') {
        const c = el('div', 'pede');
        const cab = el('div', 'p-cab');
        cab.append(m.tipo === 'confirmar' ? orbe('m') : el('span', 'letra', String(m.agente || '?').trim().charAt(0).toUpperCase()));
        const t = el('div'); t.append(el('b', null, m.tipo === 'confirmar' ? 'Sexta quer fazer no seu PC' : (m.agente || 'Agente') + ' está esperando você'), el('strong', null, (m.titulo || m.texto || '').replace(/^Posso\s+/i, '').replace(/^./, (x) => x.toUpperCase())));
        cab.append(t, el('time', null, hora(m.ts)));
        c.append(cab);
        if (m.tipo === 'pedido' && m.texto && m.texto !== m.titulo) c.append(el('p', 'p-det', m.texto));
        if (m.fimTexto) {
          const f = el('div', 'feito'); f.append(el('i', m.fimTexto.startsWith('Este') ? 'nao' : ''), el('span', null, m.fimTexto)); c.append(f);
        } else if (m.feito) {
          const f = el('div', 'feito'); const sim = m.feito === 'Sim, pode' || (m.tipo === 'pedido' && ((m.opcoes || [])[0] === m.feito || !(m.opcoes || []).includes(m.feito)));
          f.append(el('i', sim ? '' : 'nao'), el('span', null, m.tipo === 'confirmar' ? (sim ? 'Você autorizou' : 'Você não autorizou') : 'Você respondeu: ' + m.feito));
          c.append(f);
        } else if (Date.now() - m.ts > 30 * 60000) {
          c.append(el('div', 'feito', 'Este pedido expirou'));
        } else {
          const bt = el('div', 'p-bt');
          const opcoes = m.tipo === 'confirmar' ? [['Sim, pode', m.botao || 'Pode fazer'], ['Não', 'Agora não']] : (m.opcoes || []).map((o) => [o, o]);
          opcoes.forEach(([valor, rotulo], i) => {
            const b = el('button', i === 0 ? 'sim' : '', rotulo); b.type = 'button';
            b.addEventListener('click', () => responderCartao(m, valor));
            bt.append(b);
          });
          if (opcoes.length) c.append(bt);
          // pedido de agente: também dá para responder digitando
          if (m.tipo === 'pedido') {
            const f = el('form', 'p-resp'); f.autocomplete = 'off';
            const campo = el('input'); campo.type = 'text'; campo.maxLength = 500; campo.enterKeyHint = 'send';
            campo.placeholder = opcoes.length ? 'Ou responda digitando' : 'Digite a sua resposta';
            campo.value = rascunhos.get(m.id) || '';
            campo.addEventListener('input', () => rascunhos.set(m.id, campo.value));
            const b = el('button', 'sim', 'Enviar'); b.type = 'submit';
            f.append(campo, b);
            f.addEventListener('submit', (e) => { e.preventDefault(); const t = campo.value.trim().slice(0, 500); if (t) { rascunhos.delete(m.id); responderCartao(m, t); } });
            c.append(f);
          }
        }
        box.append(c); continue;
      }
      if (m.de === 'eu') { box.append(el('div', 'eu', m.texto)); continue; }
      const d = el('div', 'ela');
      d.append(orbe('p' + (m.nuvem ? ' nuvem' : '') + (m.pensando ? ' pensa' : '')));
      if (m.pensando) { const p = el('div', 'pensa3'); p.append(el('b'), el('b'), el('b')); d.append(p); box.append(d); continue; }
      const txt = el('div', 'txt', m.texto);
      if (m.listas && m.listas.l && m.listas.l.length) {
        const mini = el('div', 'mini');
        for (const l of m.listas.l) {
          const feito = Math.max(0, Math.min(100, Math.round(100 - l.p)));
          const row = el('div'); row.append(el('b', null, l.n), el('span', null, num(l.pend) + ' faltam'));
          const br = el('span', 'barra'); const i = el('i', l.pend <= 300 ? 'quase' : ''); i.style.width = feito + '%'; br.append(i); row.append(br);
          mini.append(row);
        }
        mini.append(el('small', null, 'Leitura das ' + hora(m.listas.ts)));
        txt.append(mini);
      }
      txt.append(el('small', null, hora(m.ts) + (m.nuvem ? ' · pela nuvem' : '')));
      d.append(txt); box.append(d);
    }
    $('s-vazio').hidden = conversa.length > 0 || !cfg;
    atualizarIlha();
    requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
  }

  async function responderCartao(m, opcao) {
    if (m.feito) return;
    m.feito = opcao; await salvar(); desenhar();
    try {
      if (m.tipo === 'confirmar') await nuvem('/c/enviar', { blob: await cifrar({ t: 'autorizar', id: m.id, sim: opcao === 'Sim, pode', d: 'c', n: novoId(), ts: Date.now() }) });
      else await nuvem('/c/enviar', { blob: await cifrar({ t: 'responder_pedido', id: m.id, resposta: opcao, d: 'c', n: novoId(), ts: Date.now() }) });
      esperarAte = Date.now() + 180000;
    } catch (e) { m.feito = null; await salvar(); desenhar(); sistema('Não consegui mandar a resposta: ' + String(e.message || e).slice(0, 60)); }
  }
  async function sistema(texto) { conversa.push({ tipo: 'sistema', texto, ts: Date.now() }); await salvar(); desenhar(); }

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
          const acoes = Array.isArray(m.acoes) ? m.acoes.map(String).slice(0, 10) : [];
          let p = conversa.find((c) => c.pergunta === m.id);
          if (!p) { p = { de: 'ela' }; conversa.push(p); }
          Object.assign(p, { pensando: false, texto: String(m.texto || ''), ts: Date.now(), acoes });
          if (falaDeListas(p)) p.listas = fotoListas();
          mudou = true; esperarAte = Date.now() + 20000;
        } else if (m.t === 'confirmar') {
          const texto = String(m.texto || '').slice(0, 400);
          const botao = /^Posso abrir/i.test(texto) ? 'Pode abrir' : /^Posso ler/i.test(texto) ? 'Pode ler' : 'Pode fazer';
          conversa.push({ tipo: 'confirmar', id: m.id, titulo: texto.replace(/\?$/, ''), botao, ts: Date.now() }); mudou = true; esperarAte = Date.now() + 180000; avisarAba();
        } else if ((m.t === 'painel' || m.t === 'tarefa' || m.t === 'comando' || m.t === 'repetir') && esperandoCanal.has(m.id)) {
          // respostas do painel dos agentes, das tarefas e dos comandos (canal abaixo)
          const r = esperandoCanal.get(m.id); esperandoCanal.delete(m.id); r(m);
        } else if (m.t === 'pedido_fim') {
          // resolvido no computador: some dos pendentes e fica marcado
          const p = conversa.find((x) => x.tipo === 'pedido' && x.id === m.id && !x.feito);
          if (p) { p.feito = String(m.resposta || '') || 'ok'; p.fimTexto = m.expirou ? 'Este pedido expirou' : (m.resposta ? 'Respondido no computador: ' + String(m.resposta).slice(0, 160) : 'Resolvido no computador'); mudou = true; }
        } else if (m.t === 'pedido' && /^[A-Za-z0-9_-]{8,64}$/.test(String(m.id))) {
          conversa.push({ tipo: 'pedido', id: m.id, agente: String(m.agente || '').slice(0, 40), titulo: String(m.titulo || '').slice(0, 160), texto: String(m.texto || '').slice(0, 1500), opcoes: (Array.isArray(m.opcoes) ? m.opcoes : []).slice(0, 4).map((o) => String(o).slice(0, 40)), ts: Date.now() });
          mudou = true; esperarAte = Date.now() + 180000; avisarAba();
        }
      }
      if (mudou) { await salvar(); desenhar(); }
    } catch (e) { mostrarModo(null); } finally { puxando = false; }
  }
  function avisarAba() { /* o número na aba e a ilha já mostram (atualizarIlha) */ }

  // ---------- enviar ----------
  let pcVivo = null, avisouOff = false;
  function mostrarModo(pc) {
    ilha().pc(pc);
    pcVivo = pc ? !!pc.vivo : null;
    document.querySelectorAll('#s-sug [data-pc]').forEach((b) => { b.hidden = pcVivo === false; });
    $('s-texto').placeholder = pcVivo === false ? 'Pergunte algo' : 'Pergunte ou peça algo';
    if (pcVivo) avisouOff = false;
  }
  async function enviar(ev, textoPronto) {
    if (ev) ev.preventDefault();
    const campo = $('s-texto'); const texto = (textoPronto || campo.value).trim();
    if (!texto || !cfg) return;
    if (!textoPronto) { campo.value = ''; ajustar(); }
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
        if (!avisouOff) { avisouOff = true; conversa.push({ tipo: 'sistema', texto: 'Com o PC desligado eu só consulto a última leitura das listas', ts: Date.now() }); }
        const p = { de: 'ela', pergunta: id, pensando: true, texto: '', ts: Date.now(), nuvem: true, pergunta_txt: texto.slice(0, 200) };
        conversa.push(p); await salvar(); desenhar();
        const r = await nuvem('/c/nuvem', { texto });
        Object.assign(p, { pensando: false, texto: String(r.texto || ''), ts: Date.now() });
        if (falaDeListas(p)) p.listas = fotoListas();
      }
    } catch (e) {
      const p = conversa.find((c) => c.pergunta === id);
      if (p) Object.assign(p, { pensando: false, texto: 'Não consegui mandar: ' + String(e.message || e).slice(0, 80) });
      else conversa.push({ tipo: 'sistema', texto: 'Não consegui mandar: ' + String(e.message || e).slice(0, 80), ts: Date.now() });
    }
    await salvar(); desenhar();
    $('s-enviar').disabled = false;
  }
  function ajustar() { const c = $('s-texto'); c.style.height = 'auto'; c.style.height = Math.min(120, c.scrollHeight) + 'px'; }

  // ---------- canal: painel dos agentes, tarefas e comandos (o app manda, a ilha responde pelo mesmo correio) ----------
  const esperandoCanal = new Map(); // id -> resolver
  async function canal(tipo, dados, esperarMs) {
    if (!(await preparar())) throw new Error('A Sexta ainda não está ligada neste celular');
    const est = await nuvem('/c/estado', {}); mostrarModo(est.pc);
    if (!est.pc || !est.pc.vivo) throw new Error('O computador está desligado');
    const id = novoId();
    const resposta = new Promise((ok, falha) => {
      const t = setTimeout(() => { esperandoCanal.delete(id); falha(new Error('O computador não respondeu a tempo')); }, esperarMs || 25000);
      esperandoCanal.set(id, (m) => { clearTimeout(t); ok(m); });
    });
    await nuvem('/c/enviar', { blob: await cifrar({ ...dados, t: tipo, id, d: 'c', n: novoId(), ts: Date.now() }) });
    esperarAte = Math.max(esperarAte, Date.now() + (esperarMs || 25000));
    receber();
    return resposta;
  }
  window.IlhaCanal = {
    painel: () => canal('painel', {}, 20000),
    tarefa: (agente, texto) => canal('tarefa', { agente: String(agente).slice(0, 40), texto: String(texto).slice(0, 1500) }, 25000),
    comando: (c) => canal('comando', { c }, c === 'ler_listas' ? 90000 : 25000),
    // repetir lista do O2: segundos null = só os não atendidos; 5, 10 ou 15 = itens com essa duração máxima
    repetir: (nome, segundos) => canal('repetir', { nome: String(nome).slice(0, 80), segundos: segundos == null ? null : Number(segundos) }, 150000)
  };

  // repetir lista direto pela nuvem (usuário robô do O2; funciona com o PC desligado)
  window.IlhaNuvem = {
    repetir: (nome, segundos) => nuvem('/c/repetir', { nome: String(nome).slice(0, 80), segundos: segundos == null ? null : Number(segundos) }),
    renitencia: (nome) => nuvem('/c/renitencia', { nome: String(nome).slice(0, 80) }),
    codigo: (codigo) => nuvem('/c/codigo', { codigo: String(codigo).replace(/\D/g, '').slice(0, 8) })
  };
  // ---------- abas ----------
  async function abrirSexta() {
    document.dispatchEvent(new CustomEvent('ilha:ir', { detail: 'sexta' })); // o app (app.js) mostra a tela e marca a aba
    const ok = await preparar();
    $('s-sem').hidden = ok; $('s-rod').hidden = !ok;
    await carregar(); desenhar();
    if (ok) receber();
  }
  $('aba-sexta').addEventListener('click', abrirSexta);
  document.addEventListener('ilha:abrir-sexta', abrirSexta);
  $('s-form').addEventListener('submit', enviar);
  $('s-texto').addEventListener('input', ajustar);
  $('s-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) enviar(e); });
  $('s-sug').addEventListener('click', (e) => { const b = e.target.closest('button[data-p]'); if (b && !$('s-enviar').disabled) enviar(null, b.dataset.p); });

  // abre direto na Sexta quando veio de um aviso dela
  let abrirNaSexta = location.hash === '#sexta';
  new MutationObserver(() => { if (abrirNaSexta && !$('abas').hidden) { abrirNaSexta = false; abrirSexta(); } })
    .observe($('abas'), { attributes: true, attributeFilter: ['hidden'] });

  // ao abrir o app: carrega a conversa (para a ilha mostrar pendências) e confere o PC
  (async () => { if (await preparar()) { await carregar(); atualizarIlha(); receber(); } })();

  // busca resposta: rápido quando esperando algo, a cada 2,5 s com a conversa aberta, a cada 20 s nos avisos, e para com o app fechado
  let tique = 0;
  setInterval(async () => {
    if (document.hidden) return;
    if (!cfg && !(await preparar())) return;
    tique++;
    if (Date.now() < esperarAte || !$('tela-sexta').hidden || tique % 8 === 0) receber();
  }, 2500);
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.abrir === 'sexta') abrirSexta(); if (e.data && e.data.novo) { preparar().then((ok) => { if (ok) receber(); }); } });
})();
