// App da Ilha (modelo 2 "painel"): início, listas, Sexta, avisos e ajustes, com a barra embaixo. A conversa fica em sexta.js.
// v12: relatório das listas (com compartilhar), agentes (ver o que fazem e mandar tarefa) e atalhos do computador.
// Tudo que vem de fora (avisos, listas) é mostrado só como texto; nada vira HTML nem código.
(function () {
  const $ = (id) => document.getElementById(id);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');
  const el = (tag, cls, texto) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; };
  const feitoDe = (l) => Math.max(0, Math.min(100, Math.round(100 - l.p)));

  // ---------- estado da tela (um lugar só) ----------
  const st = { app: { texto: 'Carregando…', ponto: '' }, pc: null, pcVisto: null, listas: null, pendentes: [], pensando: false, aba: 'inicio', detalhe: null, painel: null };

  // ---------- topo: saudação + selo do PC ----------
  function desenharTopo() {
    const h = new Date().getHours();
    const dentro = !$('abas').hidden;
    const titulos = { inicio: h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite', listas: 'Listas', sexta: 'Sexta', avisos: 'Avisos', ajustes: 'Ajustes', agentes: 'Agentes' };
    $('saudacao').textContent = dentro ? titulos[st.aba] || 'Ilha' : 'Ilha';
    const d = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    $('data-hoje').textContent = d.charAt(0).toUpperCase() + d.slice(1);
    let texto = st.app.texto, ponto = st.app.ponto;
    if (dentro && st.pc === true) { texto = 'PC ligado'; ponto = 'ok'; }
    else if (dentro && st.pc === false) { texto = 'PC desligado' + (st.pcVisto ? ' desde ' + hora(st.pcVisto) : ''); ponto = 'off'; }
    $('estado').textContent = texto;
    $('ponto').className = ponto;
  }
  function estado(txt, ok) { st.app = { texto: txt, ponto: ok ? 'ok' : '' }; desenharTopo(); }
  function erro(txt) { const e = $('erro'); e.textContent = txt || ''; e.hidden = !txt; }

  // ---------- navegação ----------
  const TELAS = { inicio: 'tela-inicio', listas: 'tela-listas', sexta: 'tela-sexta', avisos: 'tela-avisos', ajustes: 'tela-ajustes', agentes: 'tela-agentes' };
  const TODAS = ['tela-instalar', 'tela-parear', ...Object.values(TELAS)];
  function mostrar(id) {
    TODAS.forEach((t) => { $(t).hidden = t !== id; });
    const dentro = Object.values(TELAS).includes(id);
    $('abas').hidden = !dentro; $('guarda').hidden = dentro;
    document.body.classList.toggle('dentro', dentro);
    desenharTopo();
  }
  function ir(aba) {
    if (!TELAS[aba]) return;
    st.aba = aba;
    mostrar(TELAS[aba]);
    document.querySelectorAll('#abas button').forEach((b) => {
      const ativa = (b.dataset.aba || (b.id === 'aba-sexta' ? 'sexta' : '')) === aba;
      b.classList.toggle('ativa', ativa);
      if (ativa) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (aba === 'avisos' || aba === 'inicio') desenhar();
    if (aba === 'listas') desenharListas();
    if (aba === 'agentes') { desenharTelaAgentes(); lerPainel(true); }
    if (aba === 'inicio') lerPainel(false);
  }
  document.querySelectorAll('#abas button[data-aba]').forEach((b) => b.addEventListener('click', () => ir(b.dataset.aba)));
  document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => ir(b.dataset.ir)));
  // a Sexta (sexta.js) abre a própria tela por aqui
  document.addEventListener('ilha:ir', (e) => ir(e.detail));
  const abrirSexta = () => document.dispatchEvent(new CustomEvent('ilha:abrir-sexta'));
  $('pend-btn').addEventListener('click', abrirSexta);

  // a conversa (sexta.js) conversa com o app por aqui
  window.IlhaApp = {
    pc: (pc) => { const antes = st.pc; st.pc = pc ? !!pc.vivo : null; st.pcVisto = pc && pc.visto; desenharTopo(); desenharAgentes(); desenharAtalhos(); if (antes !== st.pc && st.aba === 'agentes') desenharTelaAgentes(); },
    pendente: () => {},
    pendentes: (lista) => { st.pendentes = Array.isArray(lista) ? lista : []; desenharAgentes(); },
    pensando: (v) => { st.pensando = !!v; $('orbe-nav').classList.toggle('pensa', st.pensando); },
    listas: () => st.listas
  };

  // ---------- agentes: a Sexta e quem está esperando você ----------
  function desenharAgentes() {
    const box = $('agentes'); box.textContent = '';
    const sexta = el('div', 'ag');
    const av = el('span', 'ag-av sexta' + (st.pc === false ? ' off' : ''));
    sexta.append(av, el('b', null, 'Sexta'), el('small', null, st.pc === true ? 'pronta' : st.pc === false ? 'pela nuvem' : '…'));
    box.append(sexta);
    // um avatar por agente esperando (até 3)
    const porAgente = new Map();
    for (const p of st.pendentes) { const k = String(p.agente || 'Sexta'); porAgente.set(k, (porAgente.get(k) || 0) + 1); }
    let n = 0;
    // quem está trabalhando (do painel), depois de quem está esperando você
    const trabalhando = st.pc === true && st.painel ? st.painel.agentes.filter((a) => a.situacao === 'trabalhando' && !porAgente.has(a.agente)) : [];
    for (const [nome, qtd] of porAgente) {
      if (n++ >= 3) break;
      const b = el('button', 'ag'); b.type = 'button';
      const a = el('span', 'ag-av espera', /^sexta/i.test(nome) ? '' : nome.trim().charAt(0).toUpperCase());
      if (/^sexta/i.test(nome)) a.className = 'ag-av sexta espera';
      a.append(el('span', 'n', String(qtd)));
      const s = el('small', 'espera', 'espera você');
      b.append(a, el('b', null, nome), s);
      b.addEventListener('click', abrirSexta);
      box.append(b);
    }
    for (const a of trabalhando) {
      if (n++ >= 3) break;
      const b = el('button', 'ag'); b.type = 'button';
      b.append(el('span', 'ag-av trab', String(a.agente).trim().charAt(0).toUpperCase()), el('b', null, a.agente), el('small', 'trab', 'trabalhando'));
      b.addEventListener('click', () => ir('agentes'));
      box.append(b);
    }
    if (!porAgente.size && !trabalhando.length) box.append(el('p', 'ag-nota', 'Nenhum agente esperando você agora.'));
    const u = st.pendentes[st.pendentes.length - 1];
    $('pendente').hidden = !u;
    if (u) {
      $('pend-quem').textContent = (u.agente || 'Sexta') + (u.agente && !/^sexta/i.test(u.agente) ? ' pergunta' : ' quer a sua autorização');
      $('pend-titulo').textContent = String(u.titulo || 'Toque para responder');
    }
  }

  // ---------- avisos guardados pelo service worker ----------
  function banco() {
    return new Promise((ok, falha) => {
      const r = indexedDB.open('ilha', 2);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('avisos')) db.createObjectStore('avisos', { keyPath: 'n' }); if (!db.objectStoreNames.contains('config')) db.createObjectStore('config'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
    });
  }
  async function avisos() {
    const db = await banco();
    return new Promise((ok) => { const r = db.transaction('avisos').objectStore('avisos').getAll(); r.onsuccess = () => ok((r.result || []).sort((a, b) => b.ts - a.ts).slice(0, 100)); r.onerror = () => ok([]); });
  }
  async function limpar() {
    const db = await banco();
    await new Promise((ok) => { const t = db.transaction('avisos', 'readwrite'); t.objectStore('avisos').clear(); t.oncomplete = ok; });
    desenhar();
  }
  const TIPO = { sexta: 'sexta', listas: 'listas', agentes: 'agentes', pedido: 'pedido', chave: 'ok', email: 'email', seguranca: 'seguranca', pareado: 'ok', teste: 'ok', geral: 'geral' };
  const ICONE = {
    sexta: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z"/>',
    listas: '<path d="M12 7v6M12 17h.01"/>',
    agentes: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    pedido: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    seguranca: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    ok: '<path d="m5 12 5 5 9-10"/>', geral: '<circle cx="12" cy="12" r="3"/>'
  };
  const COR = { sexta: 'agentes', listas: 'listas', agentes: 'agentes', pedido: 'agentes', ok: 'ok', email: 'email', seguranca: 'seguranca', geral: 'geral' };
  const NS = 'http://www.w3.org/2000/svg';
  function icone(tipo) {
    const t = TIPO[tipo] || 'geral';
    const span = document.createElement('span'); span.className = 'ic c-' + (COR[t] || 'geral');
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    // ícones fixos do próprio app (nunca vêm do aviso)
    const tmp = new DOMParser().parseFromString('<svg xmlns="' + NS + '">' + (ICONE[t] || ICONE.geral) + '</svg>', 'image/svg+xml');
    [...tmp.documentElement.childNodes].forEach((n) => svg.appendChild(document.importNode(n, true)));
    span.appendChild(svg); return span;
  }
  function dia(ts) {
    const d = new Date(ts), hoje = new Date(); const ontem = new Date(hoje); ontem.setDate(hoje.getDate() - 1);
    if (d.toDateString() === hoje.toDateString()) return 'Hoje';
    if (d.toDateString() === ontem.toDateString()) return 'Ontem';
    const s = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function haQuanto(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`;
    const h = Math.round(m / 60); return h < 24 ? `há ${h} h` : dia(ts).toLowerCase();
  }
  async function desenhar() {
    const lista = await avisos();
    // tela de avisos: agrupados por dia
    const g = $('grupos'); g.textContent = '';
    let atual = null, ul = null;
    for (const a of lista) {
      const d = dia(a.ts);
      if (d !== atual) {
        atual = d;
        if (g.childNodes.length) { const h = el('div', 'sec'); h.append(el('span', null, d)); g.append(h); } else $('sec-titulo').textContent = d;
        ul = el('ul', 'lista caixa'); g.append(ul);
      }
      ul.append(linhaAviso(a));
    }
    $('vazio').hidden = lista.length > 0;
    $('sec-cab').hidden = lista.length === 0;
    // início: os 3 últimos
    const u = $('ultimos'); u.textContent = '';
    lista.slice(0, 3).forEach((a) => u.append(linhaAviso(a)));
    u.hidden = !lista.length; $('ultimos-vazio').hidden = lista.length > 0;
    const pareado = lista.some((a) => a.tipo === 'pareado') || guardado('pareado') === '1';
    if (lista.some((a) => a.tipo === 'pareado')) guardado('pareado', '1');
    estado(pareado ? 'Ligada ao PC' : 'Esperando a ilha confirmar…', pareado);
    desenharListas();
  }
  function linhaAviso(a) {
    const li = el('li', 'aviso');
    const txt = el('div');
    txt.append(el('strong', null, a.titulo));
    if (a.texto) txt.append(el('p', null, a.texto));
    li.append(icone(a.tipo), txt, el('time', null, hora(a.ts)));
    return li;
  }

  // ---------- listas ao vivo ----------
  // Duas fontes, vale a leitura mais nova:
  // - o arquivo secreto criptografado que a ilha do PC publica (só este celular tem a chave);
  // - a caixa da nuvem, que lê as listas direto da API do O2 a cada minuto (funciona com o PC desligado).
  async function lerConfig(k) {
    const db = await banco();
    return new Promise((ok) => { const r = db.transaction('config').objectStore('config').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
  }
  const configListas = () => lerConfig('listas');
  const NUVEM_OK = /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/;
  async function lerListasNuvem() {
    const S = await lerConfig('sexta');
    if (!S || !/^[A-Za-z0-9_-]{43}$/.test(S.a || '') || !NUVEM_OK.test(S.w || '')) return null;
    const r = await fetch(S.w + '/c/listas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ilha-Aparelho': S.a }, body: '{}', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!r.ok) return null; // nuvem antiga (sem /c/listas) ou fora do ar: fica com o arquivo do PC
    const j = await r.json().catch(() => null);
    const f = j && j.foto;
    st.o2Nuvem = j && j.o2 && typeof j.o2 === 'object' ? { ok: !!j.o2.ok, ts: Number(j.o2.ts) || 0, erro: String(j.o2.erro || '').slice(0, 120) } : null; // como foi a última leitura da nuvem
    if (!f || !Array.isArray(f.listas) || !Number(f.ts)) return null;
    return { v: 1, ts: Number(f.ts), fonte: f.fonte === 'nuvem' ? 'nuvem' : 'pc', listas: f.listas.slice(0, 30).map((l) => ({ n: String(l.n || '').slice(0, 40), p: Number(l.pct) || 0, pend: Number(l.pend) || 0, at: Number(l.at) || 0, tot: Number(l.tot) || 0, fim: Number(l.fim) || null })) };
  }
  async function lerListas() {
    const [g, n] = await Promise.allSettled([lerListasPC(), lerListasNuvem()]);
    const a = g.status === 'fulfilled' ? g.value : null, b = n.status === 'fulfilled' ? n.value : null;
    if (a && a.listas.some((l) => l.proc != null || l.na != null)) st.detalhe = a; // o relatório usa o arquivo do PC (tem ocupado, não atenderam...)
    if (!a && !b) { if (g.status === 'rejected') throw g.reason; return null; }
    // a previsão de fim só a nuvem calcula: passa para a leitura do PC também
    if (a && b) for (const l of a.listas) { const x = b.listas.find((y) => y.n === l.n); if (x && x.fim) l.fim = x.fim; }
    if (!a || (b && b.ts > a.ts)) return b;
    return a;
  }
  let chaveCripto = null, chaveDe = null;
  async function lerListasPC() {
    const cfg = await configListas();
    if (!cfg || !/^[0-9a-f]{20,40}$/.test(cfg.gist)) return null;
    if (!chaveCripto || chaveDe !== cfg.chave) { chaveCripto = await crypto.subtle.importKey('raw', deB64u(cfg.chave), { name: 'AES-GCM' }, false, ['decrypt']); chaveDe = cfg.chave; }
    // dono do arquivo: o que veio no aviso; se faltar, o próprio endereço do app (dono.github.io)
    const doSite = /^([A-Za-z0-9-]{1,39})\.github\.io$/.exec(location.hostname);
    const dono = /^[A-Za-z0-9-]{1,39}$/.test(cfg.dono || '') ? cfg.dono : (doSite ? doSite[1] : null);
    if (!dono) return null;
    const r = await fetch('https://gist.githubusercontent.com/' + dono + '/' + cfg.gist + '/raw/ilha.txt?t=' + Date.now(), { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const bin = deB64u((await r.text()).trim());
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin.slice(0, 12) }, chaveCripto, bin.slice(12)); // falha se alguém mexeu
    const d = JSON.parse(new TextDecoder().decode(claro));
    return d && d.v === 1 && Array.isArray(d.listas) ? d : null;
  }
  // "acaba ~16h10" (ou "acaba amanhã ~9h") pela previsão da nuvem
  function previsao(l) {
    if (!l.fim || !(l.pend > 0)) return '';
    const f = new Date(l.fim), hoje = new Date();
    const hm = f.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    if (f.toDateString() === hoje.toDateString()) return 'acaba ~' + hm;
    const amanha = new Date(hoje); amanha.setDate(hoje.getDate() + 1);
    if (f.toDateString() === amanha.toDateString()) return 'acaba amanhã ~' + hm;
    return 'acaba ' + f.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') + ' ~' + hm;
  }
  function barra(feito, quase) {
    const b = el('span', 'barra');
    const i = el('i'); i.style.width = feito + '%'; if (quase) i.className = 'quase'; b.append(i); return b;
  }
  const NS2 = 'http://www.w3.org/2000/svg';
  function anel(feito) {
    const a = el('span', 'anel');
    const svg = document.createElementNS(NS2, 'svg'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('aria-hidden', 'true');
    const c1 = document.createElementNS(NS2, 'circle'); c1.setAttribute('cx', '32'); c1.setAttribute('cy', '32'); c1.setAttribute('r', '27'); c1.setAttribute('class', 'a-fundo');
    const c2 = document.createElementNS(NS2, 'circle'); c2.setAttribute('cx', '32'); c2.setAttribute('cy', '32'); c2.setAttribute('r', '27'); c2.setAttribute('class', 'a-cor');
    c2.style.strokeDashoffset = String(169.6 * (1 - feito / 100));
    svg.append(c1, c2); a.append(svg, el('span', null, feito + '%'));
    return a;
  }
  async function desenharListas() {
    let d = null, falha = null;
    try { d = await lerListas(); } catch (e) { falha = e; }
    const car = $('carrossel'); const todas = $('todas-listas'); const nota = $('l-nota');
    if (!d) {
      if (!falha && !st.listas) { car.textContent = ''; car.append(el('div', 'cl vazia', 'As listas aparecem aqui quando a ilha (ou a nuvem) ler o O2.')); $('listas-vazio').hidden = false; todas.hidden = true; }
      if (falha) { nota.hidden = false; nota.textContent = 'Não consegui ler as listas agora (' + String(falha.message || falha).slice(0, 60) + '). Tento de novo em 1 minuto.'; }
      if (!st.listas) return;
      d = st.listas;
    }
    st.listas = d;
    const rodando = d.listas.filter((l) => l.pend > 0).sort((a, b) => a.p - b.p);
    const paradas = d.listas.filter((l) => !(l.pend > 0));
    // resumo do topo
    $('r-rodando').textContent = String(rodando.length);
    $('r-faltam').textContent = num(rodando.reduce((s, l) => s + (l.pend || 0), 0));
    $('r-atend').textContent = num(rodando.reduce((s, l) => s + (l.at || 0), 0));
    // carrossel: as que estão rodando, a mais perto do fim primeiro
    car.textContent = '';
    if (!rodando.length) car.append(el('div', 'cl vazia', 'Nenhuma lista rodando agora · leitura das ' + hora(d.ts)));
    for (const l of rodando.slice(0, 8)) {
      const f = feitoDe(l); const quase = l.pend <= 300;
      const c = el('button', 'cl'); c.type = 'button';
      const top = el('div', 'cl-top'); top.append(anel(f), el('span', 'selo' + (quase ? ' quase' : ''), quase ? 'Quase no fim' : 'Rodando'));
      const t = el('div'); t.append(el('strong', null, l.n), el('small', null, num(l.pend) + ' faltam · ' + num(l.at) + ' atendidos'));
      if (previsao(l)) t.append(el('small', 'prev', previsao(l)));
      c.append(top, t);
      c.addEventListener('click', () => ir('listas'));
      car.append(c);
    }
    // tela de listas: todas
    todas.textContent = ''; todas.hidden = false; $('listas-vazio').hidden = d.listas.length > 0;
    for (const l of [...rodando, ...paradas].slice(0, 30)) {
      const f = feitoDe(l); const rodandoEsta = l.pend > 0; const quase = rodandoEsta && l.pend <= 300;
      const row = el('div', 'lt' + (rodandoEsta ? '' : ' terminou'));
      const cab = el('div', 'lt-cab'); cab.append(el('strong', null, l.n), rodandoEsta ? el('span', null, f + '%') : el('span', 'selo fim', 'Terminou'));
      row.append(cab);
      if (rodandoEsta) row.append(barra(f, quase));
      row.append(el('small', null, rodandoEsta ? num(l.pend) + ' faltam de ' + num(l.tot) + ' · ' + num(l.at) + ' atendidos' + (previsao(l) ? ' · ' + previsao(l) : '') : num(l.tot) + ' números · ' + num(l.at) + ' atendidos'));
      todas.append(row);
    }
    const velho = Date.now() - d.ts > 10 * 60000;
    nota.hidden = !velho && !falha;
    const o = st.o2Nuvem;
    if (velho) nota.textContent = 'Última leitura às ' + hora(d.ts) + (o && !o.ok && o.erro ? '. A nuvem não conseguiu ler o O2: ' + o.erro + '.' : d.fonte === 'nuvem' ? '. A nuvem não está conseguindo ler o O2 agora.' : '. O computador pode estar desligado.');
    else if (!falha && d.fonte === 'nuvem') { nota.hidden = false; nota.textContent = 'Lido direto do O2 pela nuvem às ' + hora(d.ts) + '. Atualiza a cada minuto.'; }
    else if (!falha) nota.hidden = true;
    desenharRelatorio();
  }
  // ---------- lembretes (a nuvem avisa na hora, com o PC ligado ou não) ----------
  async function nuvemSexta(caminho, corpo) {
    const S = await lerConfig('sexta');
    if (!S || !/^[A-Za-z0-9_-]{43}$/.test(S.a || '') || !NUVEM_OK.test(S.w || '')) throw new Error('A Sexta ainda não está ligada neste celular.');
    const r = await fetch(S.w + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ilha-Aparelho': S.a }, body: JSON.stringify(corpo || {}), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.texto || j.erro || 'nuvem ' + r.status);
    return { ...j, w: S.w };
  }
  function quandoTxt(t) {
    const d = new Date(t), hoje = new Date(); const amanha = new Date(hoje); amanha.setDate(hoje.getDate() + 1);
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoje.toDateString()) return 'hoje ' + hm;
    if (d.toDateString() === amanha.toDateString()) return 'amanhã ' + hm;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + hm;
  }
  const paraInput = (t) => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  async function desenharLembretes() {
    const box = $('lemb-lista'); const vazio = $('lemb-vazio');
    let j; try { j = await nuvemSexta('/c/lembrete', { acao: 'listar' }); } catch (e) { box.textContent = ''; vazio.hidden = false; vazio.textContent = String(e.message || e); return; }
    box.textContent = '';
    const ls = (j.lembretes || []).filter((x) => x.quando > Date.now() - 60000);
    vazio.hidden = ls.length > 0; vazio.textContent = 'Nenhum lembrete marcado.';
    for (const l of ls) {
      const li = el('li', 'lemb');
      const t = el('div'); t.append(el('strong', null, l.texto), el('small', null, quandoTxt(l.quando)));
      const x = el('button', 'lemb-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Apagar lembrete');
      x.addEventListener('click', async () => { x.disabled = true; try { await nuvemSexta('/c/lembrete', { acao: 'apagar', id: l.id }); } catch { /* tenta de novo na próxima */ } desenharLembretes(); });
      li.append(t, x); box.append(li);
    }
  }
  function prepararLembretes() {
    const f = $('lemb-form'); if (!f) return;
    const q = $('lemb-quando');
    q.value = paraInput(Date.now() + 3600000);
    document.querySelectorAll('[data-lemb]').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.lemb; const d = new Date();
      if (v === 'amanha9') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); } else d.setTime(Date.now() + Number(v) * 60000);
      q.value = paraInput(d.getTime());
    }));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const texto = $('lemb-texto').value.trim(); const quando = new Date(q.value).getTime();
      const nota = $('lemb-nota'); nota.hidden = false;
      if (!texto) { nota.textContent = 'Escreva o que é para lembrar.'; return; }
      if (!Number.isFinite(quando) || quando < Date.now() - 60000) { nota.textContent = 'Escolha uma hora que ainda não passou.'; return; }
      $('lemb-btn').disabled = true;
      try { await nuvemSexta('/c/lembrete', { acao: 'criar', texto, quando }); $('lemb-texto').value = ''; nota.textContent = 'Combinado: aviso ' + quandoTxt(quando) + ', mesmo com o computador desligado.'; }
      catch (e) { nota.textContent = String(e.message || e); }
      $('lemb-btn').disabled = false; desenharLembretes();
    });
    desenharLembretes();
  }
  prepararLembretes();

  // ---------- widget da tela de bloqueio (app Scriptable) ----------
  function scriptWidget(w, chave) {
    return `// Ilha · widget da tela de bloqueio (Scriptable). Só lê o resumo das listas.
const URL_ILHA = "${w}/w/resumo";
const CHAVE = "${chave}";
async function ler() {
  const r = new Request(URL_ILHA); r.method = "POST"; r.timeoutInterval = 15;
  r.headers = { "Content-Type": "application/json", "X-Ilha-Widget": CHAVE }; r.body = "{}";
  return await r.loadJSON();
}
const hm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + "h" + String(d.getMinutes()).padStart(2, "0"); };
let d; try { d = await ler(); } catch (e) { d = { ok: false }; }
const w = new ListWidget();
const fam = config.widgetFamily || "medium";
if (!d.ok) { w.addText("Ilha: sem dados"); }
else if (fam === "accessoryCircular") {
  const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
  const a = s.addText(String(d.rodando)); a.font = Font.boldSystemFont(20); a.centerAlignText();
  const b = s.addText("listas"); b.font = Font.systemFont(10); b.centerAlignText();
} else if (fam === "accessoryInline") {
  const l = d.listas[0];
  w.addText(l ? \`\${d.rodando} listas · \${l.n} \${l.feito}%\` : "Nenhuma lista rodando");
} else if (fam === "accessoryRectangular") {
  const t = w.addText(\`\${d.rodando} listas rodando\`); t.font = Font.boldSystemFont(13);
  for (const l of d.listas.slice(0, 2)) { const x = w.addText(\`\${l.n} \${l.feito}%\${l.fim ? " · ~" + hm(l.fim) : ""}\`); x.font = Font.systemFont(12); }
} else {
  w.backgroundColor = new Color("#14161a");
  const t = w.addText("Ilha"); t.font = Font.boldSystemFont(14); t.textColor = new Color("#8fe3c0");
  const r = w.addText(\`\${d.rodando} listas · \${d.faltam} faltam · \${d.atendidos} atend.\`); r.font = Font.systemFont(12); r.textColor = Color.white();
  w.addSpacer(6);
  for (const l of d.listas.slice(0, fam === "small" ? 2 : 4)) { const x = w.addText(\`\${l.n}  \${l.feito}%\${l.fim ? "  · acaba ~" + hm(l.fim) : ""}\`); x.font = Font.systemFont(12); x.textColor = new Color("#d6d9de"); }
  if (d.lembrete) { w.addSpacer(6); const x = w.addText("⏰ " + hm(d.lembrete.quando) + " " + d.lembrete.texto); x.font = Font.systemFont(11); x.textColor = new Color("#f2c94c"); }
}
w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
Script.complete();
`;
  }
  function prepararWidget() {
    const b = $('wid-gerar'); if (!b) return;
    b.addEventListener('click', async () => {
      const nota = $('wid-nota'); nota.hidden = false;
      b.disabled = true; nota.textContent = 'Criando a chave…';
      try {
        const j = await nuvemSexta('/c/widget', { acao: 'gerar' });
        const s = scriptWidget(j.w, j.chave);
        try { await navigator.clipboard.writeText(s); nota.textContent = 'Script copiado. Abra o Scriptable, toque em +, cole e salve com o nome "Ilha". Depois adicione o widget na tela de bloqueio. Uma chave nova desliga a anterior.'; }
        catch { $('wid-script').hidden = false; $('wid-script').value = s; nota.textContent = 'Copie o texto abaixo e cole no Scriptable.'; }
      } catch (e) { nota.textContent = String(e.message || e); }
      b.disabled = false;
    });
    $('wid-apagar').addEventListener('click', async () => {
      const nota = $('wid-nota'); nota.hidden = false;
      try { await nuvemSexta('/c/widget', { acao: 'apagar' }); nota.textContent = 'Widget desligado: a chave antiga não funciona mais.'; } catch (e) { nota.textContent = String(e.message || e); }
    });
  }
  prepararWidget();

  // a nuvem lê o O2 a cada minuto: o app busca no mesmo ritmo, e na hora em que você volta para ele
  setInterval(() => { if (!document.hidden && !$('abas').hidden) desenharListas(); }, 60000);

  // ---------- relatório das listas ----------
  const pctTxt = (a, b) => (b ? (Math.round((a / b) * 1000) / 10).toLocaleString('pt-BR') + '%' : '–');
  const ou0 = (v) => Number(v) || 0;
  function linhasRelatorio() {
    const d = st.detalhe || st.listas;
    if (!d) return null;
    const ls = [...d.listas].sort((x, y) => (y.pend > 0) - (x.pend > 0)).slice(0, 12).map((l) => {
      const disc = l.proc != null ? ou0(l.proc) : Math.max(0, ou0(l.tot) - ou0(l.pend));
      const outros = ['ind', 'inv', 'fa', 'bl'].reduce((s2, k) => s2 + ou0(l[k]), 0);
      return { n: l.n, rodando: l.pend > 0, pend: ou0(l.pend), tot: ou0(l.tot), disc, at: ou0(l.at), na: l.na != null ? ou0(l.na) : null, oc: l.oc != null ? ou0(l.oc) : null, outros: l.na != null ? outros : null };
    });
    return { ts: d.ts, detalhe: d === st.detalhe, ls };
  }
  function desenharRelatorio() {
    const R = linhasRelatorio(); const box = $('rel-listas'); box.textContent = '';
    if (!R || !R.ls.length) { $('rel-total').hidden = true; $('rel-comp').hidden = true; $('rel-nota').textContent = 'O relatório aparece quando a ilha ler as listas do O2.'; return; }
    $('rel-total').hidden = false; $('rel-comp').hidden = false;
    const disc = R.ls.reduce((s2, l) => s2 + l.disc, 0), at = R.ls.reduce((s2, l) => s2 + l.at, 0);
    $('rel-disc').textContent = num(disc); $('rel-at').textContent = num(at); $('rel-taxa').textContent = pctTxt(at, disc);
    for (const l of R.ls) {
      const row = el('div', 'rel');
      const cab = el('div', 'rel-cab'); const tx = el('span', null, pctTxt(l.at, l.disc)); tx.append(el('small', null, 'atend.'));
      cab.append(el('strong', null, l.n), tx); row.append(cab);
      const g = el('div', 'rel-nums');
      const caixa = (v, t) => { const c = el('div'); c.append(el('b', null, v == null ? '–' : num(v)), el('span', null, t)); g.append(c); };
      caixa(l.at, 'atendidos'); caixa(l.na, 'não atend.'); caixa(l.oc, 'ocupado'); caixa(l.outros, 'outros');
      row.append(g, el('small', null, num(l.disc) + ' discados de ' + num(l.tot) + (l.rodando ? ' · ' + num(l.pend) + ' faltam' : ' · terminou')));
      row.append(blocoRepetir(l));
      box.append(row);
    }
    $('rel-nota').textContent = 'Leitura das ' + hora(R.ts) + '.' + (R.detalhe ? '' : ' Ocupado e não atenderam aparecem quando o computador ler o O2 pela API.') + ' "Outros" soma indisponível, inválido, falha e bloqueado.';
  }
  // ---------- rodar a lista de novo (Repetir do Controle de Disparo do O2, pela ilha do PC) ----------
  const repetirEstado = new Map(); // nome -> { aberto, opcao, segundos, enviando, msg, ok }
  function blocoRepetir(l) {
    const e = repetirEstado.get(l.n) || { aberto: false, opcao: 'cp', segundos: 5 };
    const wrap = el('div', 'rep');
    if (!e.aberto) {
      const b = el('button', 'rep-abrir', 'Rodar de novo'); b.type = 'button';
      b.addEventListener('click', () => { repetirEstado.set(l.n, { ...e, aberto: true, msg: '' }); desenharRelatorio(); });
      wrap.append(b);
      if (e.msg) wrap.append(el('p', 'rep-msg' + (e.ok ? ' ok' : e.pedeCodigo ? '' : ' erro'), e.msg));
      if (e.pedeCodigo) {
        const lin = el('div', 'rep-cod');
        const inp = el('input'); inp.type = 'text'; inp.inputMode = 'numeric'; inp.autocomplete = 'one-time-code'; inp.maxLength = 8; inp.placeholder = 'Código do e-mail';
        const env = el('button', 'btn', e.enviando ? 'Enviando…' : 'Enviar código'); env.type = 'button'; env.disabled = !!e.enviando;
        env.addEventListener('click', async () => {
          const cod = inp.value.replace(/\D/g, '');
          if (cod.length < 4) { inp.focus(); return; }
          e.enviando = true; repetirEstado.set(l.n, e); desenharRelatorio();
          let m; try { m = await window.IlhaNuvem.codigo(cod); } catch (x) { m = { ok: false, texto: String((x && x.message) || x) }; }
          if (m && m.precisaCodigo) Object.assign(e, { enviando: false, pedeCodigo: true, ok: false, msg: String(m.texto) });
          else Object.assign(e, { enviando: false, pedeCodigo: false, ok: !!(m && m.ok), msg: String((m && m.texto) || 'Não deu.') });
          repetirEstado.set(l.n, e); desenharRelatorio();
        });
        lin.append(inp, env); wrap.append(lin);
      }
      return wrap;
    }
    const op = (valor, texto) => {
      const lab = el('label', 'rep-op'); const r = el('input'); r.type = 'radio'; r.name = 'rep-' + l.n; r.checked = e.opcao === valor; r.disabled = !!e.enviando;
      r.addEventListener('change', () => { e.opcao = valor; repetirEstado.set(l.n, e); desenharRelatorio(); });
      lab.append(r, el('span', null, texto)); return lab;
    };
    const seg = el('select', 'rep-seg'); seg.disabled = !!e.enviando;
    for (const v of [5, 10, 15]) { const o = el('option', null, String(v)); o.value = String(v); o.selected = e.segundos === v; seg.append(o); }
    seg.addEventListener('change', () => { e.segundos = Number(seg.value); e.opcao = 'seg'; repetirEstado.set(l.n, e); desenharRelatorio(); });
    const opSeg = op('seg', 'Itens com duração máxima de '); opSeg.append(seg, el('span', null, ' s'));
    const resumo = e.opcao === 'cp' ? `Religar quem caiu na caixa postal na ${l.n}? O O2 tenta de novo 1 vez, logo em seguida.` : e.opcao === 'na' ? `Rodar a ${l.n} de novo só com quem não atendeu?` : `Rodar a ${l.n} de novo com os itens de até ${e.segundos} s?`;
    const sim = el('button', 'btn rep-sim', e.enviando ? 'Mandando para o O2…' : 'Sim, rodar de novo'); sim.type = 'button'; sim.disabled = !!e.enviando;
    const nao = el('button', 'rep-nao', 'Cancelar'); nao.type = 'button'; nao.disabled = !!e.enviando;
    nao.addEventListener('click', () => { repetirEstado.set(l.n, { ...e, aberto: false, msg: '' }); desenharRelatorio(); });
    const terminar = (m) => {
      if (m && m.precisaCodigo) Object.assign(e, { enviando: false, aberto: false, pedeCodigo: true, ok: false, msg: String(m.texto || 'Digite o código do O2.') });
      else Object.assign(e, { enviando: false, aberto: false, pedeCodigo: false, ok: !!(m && m.ok), msg: String((m && m.texto) || (m && m.ok ? 'Pronto.' : 'Não deu.')) });
      repetirEstado.set(l.n, e); desenharRelatorio();
    };
    sim.addEventListener('click', async () => {
      if (!window.IlhaCanal && !window.IlhaNuvem) { e.msg = 'A Sexta ainda não está ligada neste celular.'; e.ok = false; e.aberto = false; repetirEstado.set(l.n, e); desenharRelatorio(); return; }
      e.enviando = true; repetirEstado.set(l.n, e); desenharRelatorio();
      const seg = e.opcao === 'na' ? null : e.segundos;
      if (e.opcao === 'cp') { // renitência pela nuvem (API do O2), não precisa do PC
        try { terminar(await window.IlhaNuvem.renitencia(l.n)); } catch (x) { terminar({ ok: false, texto: String((x && x.message) || x) }); }
        return;
      }
      try {
        // 1º a nuvem (usuário robô, sem precisar do PC); se ela ainda não tem o robô, vai pelo PC
        let m = window.IlhaNuvem ? await window.IlhaNuvem.repetir(l.n, seg).catch((x) => { if (/nuvem 404/.test(String(x && x.message))) return { semRobo: true }; throw x; }) : { semRobo: true }; // 404 = nuvem antiga
        if (m && m.semRobo) m = await window.IlhaCanal.repetir(l.n, seg);
        terminar(m);
      } catch (x) { terminar({ ok: false, texto: String((x && x.message) || x) }); }
    });
    wrap.classList.add('aberto');
    wrap.append(op('cp', 'Religar caixa postal (pela nuvem, sem o PC)'), op('na', 'Repetir só os não atendidos (como no site)'), opSeg, el('p', 'rep-pergunta', resumo), el('p', 'rep-aviso', e.opcao === 'cp' ? 'Liga para os clientes de verdade.' : 'Liga para os clientes de verdade. Precisa do computador ligado.'));
    const bts = el('div', 'rep-bts'); bts.append(nao, sim); wrap.append(bts);
    return wrap;
  }
  function textoRelatorio() {
    const R = linhasRelatorio(); if (!R) return '';
    const d = new Date(R.ts);
    const linhas = ['*Relatório das listas* · ' + d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + hora(R.ts), ''];
    for (const l of R.ls) {
      let t = `*${l.n}*${l.rodando ? '' : ' (terminou)'}: ${num(l.disc)} discados · ${num(l.at)} atendidos (${pctTxt(l.at, l.disc)})`;
      if (l.na != null) t += ` · ${num(l.na)} não atenderam · ${num(l.oc)} ocupado`;
      if (l.rodando) t += ` · ${num(l.pend)} faltam`;
      linhas.push(t);
    }
    const disc = R.ls.reduce((s2, l) => s2 + l.disc, 0), at = R.ls.reduce((s2, l) => s2 + l.at, 0);
    linhas.push('', `*Total:* ${num(disc)} discados · ${num(at)} atendidos (${pctTxt(at, disc)})`);
    return linhas.join('\n');
  }
  $('rel-comp').addEventListener('click', async () => {
    const texto = textoRelatorio(); if (!texto) return;
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    location.href = 'https://wa.me/?text=' + encodeURIComponent(texto);
  });
  document.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-seg]').forEach((x) => { const a = x === b; x.classList.toggle('ativa', a); x.setAttribute('aria-selected', String(a)); });
    $('seg-andamento').hidden = b.dataset.seg !== 'andamento'; $('seg-relatorio').hidden = b.dataset.seg !== 'relatorio';
    if (b.dataset.seg === 'relatorio') desenharRelatorio();
  }));

  // ---------- agentes: o que cada um está fazendo e mandar tarefa (pela Sexta: canal criptografado com a ilha) ----------
  const canal = () => window.IlhaCanal || null;
  let lendoPainel = false, painelEm = 0;
  async function lerPainel(forcar) {
    if (lendoPainel || !canal() || st.pc === false) return;
    if (!forcar && Date.now() - painelEm < 30000) return;
    lendoPainel = true; painelEm = Date.now();
    try {
      const m = await canal().painel();
      st.painel = { ts: Date.now(), agentes: Array.isArray(m.agentes) ? m.agentes.slice(0, 12) : [], disponiveis: Array.isArray(m.disponiveis) ? m.disponiveis.map(String).slice(0, 12) : [], pausaAte: Number(m.pausaAte) || 0, ocupado: !!m.ocupado };
    } catch { /* PC desligado ou sem resposta: fica com o último */ } finally { lendoPainel = false; }
    desenharAgentes(); desenharAtalhos(); if (st.aba === 'agentes') desenharTelaAgentes();
  }
  setInterval(() => { if (document.hidden || $('abas').hidden) return; if (st.aba === 'agentes') lerPainel(true); else if (st.aba === 'inicio') lerPainel(false); }, 6000);
  let agenteEscolhido = null, mandando = false;
  function desenharTelaAgentes() {
    const off = st.pc === false;
    $('a-off').hidden = !off; $('t-form').hidden = off; $('a-lista').parentElement.hidden = off;
    if (off) return;
    const P = st.painel;
    // escolher o agente
    const chips = $('t-agentes'); chips.textContent = '';
    const nomes = P ? P.disponiveis : [];
    if (agenteEscolhido && !nomes.includes(agenteEscolhido)) agenteEscolhido = null;
    if (!agenteEscolhido && nomes.length) agenteEscolhido = nomes.find((x) => /^douglas$/i.test(x)) || nomes[0];
    for (const nome of nomes) {
      const b = el('button', null, nome); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(nome === agenteEscolhido));
      b.addEventListener('click', () => { agenteEscolhido = nome; desenharTelaAgentes(); });
      chips.append(b);
    }
    if (!nomes.length) chips.append(el('p', 'nota', P ? 'Nenhum agente instalado na ilha.' : 'Carregando os agentes…'));
    $('t-enviar').disabled = mandando || !agenteEscolhido || !!(P && P.ocupado);
    $('t-enviar').textContent = mandando ? 'Mandando…' : P && P.ocupado ? 'Esperando a tarefa atual terminar' : agenteEscolhido ? 'Mandar para o ' + agenteEscolhido : 'Mandar';
    // o que cada um está fazendo
    const lista = $('a-lista'); lista.textContent = '';
    const ags = P ? P.agentes : [];
    $('a-vazio').hidden = !P || ags.length > 0; lista.hidden = !ags.length;
    $('a-hora').textContent = P ? 'atualizado às ' + hora(P.ts) : '';
    for (const a of ags) {
      const sit = /esperando/.test(a.situacao) ? 'esperando' : a.situacao === 'terminou' ? 'terminou' : 'trabalhando';
      const row = el('div', 'at');
      row.append(el('span', 'ag-av' + (sit === 'trabalhando' ? ' trab' : sit === 'esperando' ? ' espera' : ''), String(a.agente || '?').trim().charAt(0).toUpperCase()));
      const d = el('div'); const cab = el('strong', null, String(a.agente || '')); d.append(cab, el('em', sit, sit === 'esperando' ? 'esperando você' : sit));
      const det = sit === 'esperando' ? a.pergunta : sit === 'terminou' ? a.resultado : (a.agora || a.tarefa);
      if (det) d.append(el('p', null, String(det).slice(0, 300)));
      if (a.ha) d.append(el('small', null, String(a.ha)));
      if (sit === 'esperando') { d.style.cursor = 'pointer'; d.addEventListener('click', () => document.dispatchEvent(new CustomEvent('ilha:abrir-sexta'))); }
      row.append(d); lista.append(row);
    }
  }
  $('t-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = $('t-texto').value.trim();
    if (!texto || !agenteEscolhido || mandando || !canal()) return;
    mandando = true; desenharTelaAgentes();
    const nota = $('t-nota');
    try {
      const m = await canal().tarefa(agenteEscolhido, texto);
      nota.textContent = String(m.texto || (m.ok ? 'Mandei.' : 'Não deu para mandar.'));
      nota.className = m.ok ? 'nota ok' : 'nota erro';
      if (m.ok) $('t-texto').value = '';
    } catch (err) { nota.textContent = String(err.message || err); nota.className = 'nota erro'; }
    mandando = false; lerPainel(true); desenharTelaAgentes();
  });

  // ---------- atalhos do computador ----------
  let rodandoCmd = false;
  function desenharAtalhos() {
    const off = st.pc !== true;
    document.querySelectorAll('#atalhos button').forEach((b) => { b.disabled = off || rodandoCmd; });
    const pausado = st.painel && st.painel.pausaAte > Date.now();
    const bp = $('cmd-pausa'); bp.dataset.cmd = pausado ? 'retomar' : 'pausar'; bp.classList.toggle('ligado', !!pausado);
    bp.querySelector('span').textContent = pausado ? 'Avisos pausados até ' + hora(st.painel.pausaAte) : 'Pausar avisos 1h';
    if (off && !rodandoCmd) { const n = $('cmd-nota'); n.hidden = false; n.className = 'cmd-nota'; n.textContent = st.pc === false ? 'Precisa do computador ligado com a ilha aberta.' : 'Conferindo o computador…'; }
    else if (!rodandoCmd && /computador|Conferindo/.test($('cmd-nota').textContent)) $('cmd-nota').hidden = true;
  }
  $('atalhos').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-cmd]'); if (!b || b.disabled || !canal()) return;
    const c = b.dataset.cmd;
    if (c === 'reiniciar' && !confirm('Reiniciar a ilha no computador? Ela fecha e abre de novo em uns 20 segundos.')) return;
    const n = $('cmd-nota'); n.hidden = false; n.className = 'cmd-nota';
    n.textContent = c === 'ler_listas' ? 'Pedindo ao computador para ler as listas…' : 'Mandando ao computador…';
    rodandoCmd = true; desenharAtalhos();
    try {
      const m = await canal().comando(c);
      n.textContent = String(m.texto || (m.ok ? 'Feito.' : 'Não deu.')); n.className = 'cmd-nota ' + (m.ok ? 'ok' : 'erro');
      if (st.painel && (c === 'pausar' || c === 'retomar') && m.ok) st.painel.pausaAte = Number(m.pausaAte) || 0;
      if (c === 'ler_listas' && m.ok) setTimeout(desenharListas, 8000);
    } catch (err) { n.textContent = String(err.message || err); n.className = 'cmd-nota erro'; }
    rodandoCmd = false; desenharAtalhos();
  });

  // ---------- inscrever e parear ----------
  let reg = null;
  async function inscricao(criar) {
    if (!reg) reg = await navigator.serviceWorker.ready;
    let s = await reg.pushManager.getSubscription();
    if (!s && criar) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64u(self.ILHA.vapid) });
    return s;
  }

  async function iniciar() {
    if (!self.ILHA || /PREENCHER/.test(self.ILHA.vapid)) { estado('App ainda não foi configurado pela ilha.'); return; }
    if (!instalado) { estado('Abra pelo ícone da tela de início'); mostrar('tela-instalar'); return; }
    if (!suporta) { mostrar('tela-parear'); $('sem-suporte').hidden = false; $('passo-permissao').hidden = true; estado('Sem suporte a avisos'); return; }
    try { reg = await navigator.serviceWorker.register('sw.js', { scope: './' }); } catch (e) { estado('Não consegui ligar o app'); return; }
    const s = Notification.permission === 'granted' ? await inscricao(false) : null;
    if (s && guardado('enviado') === '1') { ir('inicio'); return; }
    mostrar('tela-parear');
    estado('Falta ligar os avisos');
    const em = guardado('email'); if (em) $('email').value = em;
    if (Notification.permission === 'granted') { $('passo-permissao').hidden = true; $('passo-codigo').hidden = false; }
  }

  $('btn-permissao').addEventListener('click', async () => {
    erro('');
    try {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { erro('Sem permissão, a Ilha não consegue avisar. Ajustes › Notificações › Ilha › Permitir.'); return; }
      await inscricao(true);
      $('passo-permissao').hidden = true; $('passo-codigo').hidden = false;
      estado('Falta parear com a ilha');
    } catch (e) { erro('Não consegui ligar os avisos: ' + (e && e.message || e)); }
  });

  $('codigo').addEventListener('input', (e) => {
    let v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (v.length > 4) v = v.slice(0, 4) + '-' + v.slice(4);
    e.target.value = v;
  });

  $('btn-enviar').addEventListener('click', async () => {
    erro('');
    const cod = $('codigo').value.replace(/[^A-Z0-9]/g, '');
    const email = $('email').value.trim();
    if (cod.length !== 8) { erro('O código tem 8 letras e números, como aparece na ilha.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { erro('Coloque o seu e-mail, o mesmo que a ilha lê.'); return; }
    guardado('email', email);
    try {
      const s = await inscricao(true);
      const dados = btoa(unescape(encodeURIComponent(JSON.stringify(s.toJSON())))).replace(/(.{60})/g, '$1\n');
      const aparelho = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Celular';
      const assunto = `[Ilha] Parear ${cod.slice(0, 4)}-${cod.slice(4)}`;
      const corpo = `Pode enviar este e-mail como está. A ilha confere o código, guarda os dados abaixo e apaga este e-mail.\n\nAPARELHO:${aparelho}\nILHA-PAREAR:\n${dados}\n:FIM`;
      guardado('enviado', '1');
      location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
      setTimeout(() => ir('inicio'), 800);
    } catch (e) { erro('Não consegui preparar o pareamento: ' + (e && e.message || e)); }
  });

  $('btn-limpar').addEventListener('click', () => { if (confirm('Apagar todos os avisos deste celular?')) limpar(); });
  $('btn-repar').addEventListener('click', () => {
    if (!confirm('Parear de novo? Só faça isso se a ilha do computador pediu ou se os avisos pararam de chegar.')) return;
    guardado('enviado', '0'); guardado('pareado', '0'); mostrar('tela-parear');
    $('passo-permissao').hidden = Notification.permission === 'granted'; $('passo-codigo').hidden = Notification.permission !== 'granted'; estado('Parear de novo');
  });
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.novo) desenhar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('abas').hidden) { desenharTopo(); desenhar(); desenharListas(); } });

  desenharAgentes();
  desenharAtalhos();
  iniciar();
})();
