// App da Ilha (modelo 2 "painel"): início, listas, Sexta, avisos e ajustes, com a barra embaixo. A conversa fica em sexta.js.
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
  const st = { app: { texto: 'Carregando…', ponto: '' }, pc: null, pcVisto: null, listas: null, pendentes: [], pensando: false, aba: 'inicio' };

  // ---------- topo: saudação + selo do PC ----------
  function desenharTopo() {
    const h = new Date().getHours();
    const dentro = !$('abas').hidden;
    const titulos = { inicio: h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite', listas: 'Listas', sexta: 'Sexta', avisos: 'Avisos', ajustes: 'Ajustes' };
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
  const TELAS = { inicio: 'tela-inicio', listas: 'tela-listas', sexta: 'tela-sexta', avisos: 'tela-avisos', ajustes: 'tela-ajustes' };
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
  }
  document.querySelectorAll('#abas button[data-aba]').forEach((b) => b.addEventListener('click', () => ir(b.dataset.aba)));
  document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => ir(b.dataset.ir)));
  // a Sexta (sexta.js) abre a própria tela por aqui
  document.addEventListener('ilha:ir', (e) => ir(e.detail));
  const abrirSexta = () => document.dispatchEvent(new CustomEvent('ilha:abrir-sexta'));
  $('pend-btn').addEventListener('click', abrirSexta);

  // a conversa (sexta.js) conversa com o app por aqui
  window.IlhaApp = {
    pc: (pc) => { st.pc = pc ? !!pc.vivo : null; st.pcVisto = pc && pc.visto; desenharTopo(); desenharAgentes(); },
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
    if (!porAgente.size) box.append(el('p', 'ag-nota', 'Nenhum agente esperando você agora.'));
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
    if (!f || !Array.isArray(f.listas) || !Number(f.ts)) return null;
    return { v: 1, ts: Number(f.ts), fonte: f.fonte === 'nuvem' ? 'nuvem' : 'pc', listas: f.listas.slice(0, 30).map((l) => ({ n: String(l.n || '').slice(0, 40), p: Number(l.pct) || 0, pend: Number(l.pend) || 0, at: Number(l.at) || 0, tot: Number(l.tot) || 0 })) };
  }
  async function lerListas() {
    const [g, n] = await Promise.allSettled([lerListasPC(), lerListasNuvem()]);
    const a = g.status === 'fulfilled' ? g.value : null, b = n.status === 'fulfilled' ? n.value : null;
    if (!a && !b) { if (g.status === 'rejected') throw g.reason; return null; }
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
      if (falha) { nota.hidden = false; nota.textContent = 'Não consegui ler as listas agora (' + String(falha.message || falha).slice(0, 60) + '). Tento de novo em 1 minuto e meio.'; }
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
      row.append(el('small', null, rodandoEsta ? num(l.pend) + ' faltam de ' + num(l.tot) + ' · ' + num(l.at) + ' atendidos' : num(l.tot) + ' números · ' + num(l.at) + ' atendidos'));
      todas.append(row);
    }
    const velho = Date.now() - d.ts > 10 * 60000;
    nota.hidden = !velho && !falha;
    if (velho) nota.textContent = 'Última leitura às ' + hora(d.ts) + (d.fonte === 'nuvem' ? '. A nuvem não está conseguindo ler o O2 agora.' : '. O computador pode estar desligado.');
    else if (!falha) nota.hidden = true;
  }
  setInterval(() => { if (!document.hidden && !$('abas').hidden) desenharListas(); }, 90000);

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
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('abas').hidden) { desenharTopo(); desenhar(); } });

  desenharAgentes();
  iniciar();
})();
