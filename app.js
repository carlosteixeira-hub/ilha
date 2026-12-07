// App da Ilha (só avisos). Nada aqui manda ordem para o computador: o app só recebe e mostra.
(function () {
  const $ = (id) => document.getElementById(id);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };

  function mostrar(id) { ['tela-instalar', 'tela-parear', 'tela-avisos', 'tela-sexta'].forEach((t) => { $(t).hidden = t !== id; }); if (id !== 'tela-avisos') $('abas').hidden = true; }
  function estado(txt, ok) { $('estado').textContent = txt; $('ponto').className = 'ponto' + (ok ? ' ok' : ''); }
  function erro(txt) { const e = $('erro'); e.textContent = txt || ''; e.hidden = !txt; }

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
  const TIPO = { sexta: 'agentes', listas: 'listas', agentes: 'agentes', pedido: 'agentes', chave: 'ok', email: 'email', seguranca: 'seguranca', pareado: 'ok', teste: 'ok', geral: 'geral' };
  const ICONE = {
    listas: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    agentes: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    pedido: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    seguranca: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    ok: '<path d="m5 12 5 5 9-10"/>', chave: '<path d="m5 12 5 5 9-10"/>', teste: '<path d="m5 12 5 5 9-10"/>', pareado: '<path d="m5 12 5 5 9-10"/>', geral: '<circle cx="12" cy="12" r="3"/>'
  };
  const NS = 'http://www.w3.org/2000/svg';
  function icone(tipo) {
    const span = document.createElement('span'); span.className = 'ic c-' + (TIPO[tipo] || 'geral');
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    // ícones fixos do próprio app (nunca vêm do aviso)
    const tmp = new DOMParser().parseFromString('<svg xmlns="' + NS + '">' + (ICONE[tipo] || ICONE.geral) + '</svg>', 'image/svg+xml');
    [...tmp.documentElement.childNodes].forEach((n) => svg.appendChild(document.importNode(n, true)));
    span.appendChild(svg); return span;
  }
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function dia(ts) {
    const d = new Date(ts), hoje = new Date(); const ontem = new Date(hoje); ontem.setDate(hoje.getDate() - 1);
    if (d.toDateString() === hoje.toDateString()) return 'Hoje';
    if (d.toDateString() === ontem.toDateString()) return 'Ontem';
    return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
  }
  function haQuanto(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`;
    const h = Math.round(m / 60); return h < 24 ? `há ${h} h` : dia(ts).toLowerCase();
  }
  async function desenhar() {
    const lista = await avisos();
    // destaque: o último pedido de agente das últimas 12 h
    const ped = lista.find((a) => a.tipo === 'pedido' && Date.now() - a.ts < 12 * 3600000);
    const lis = lista.find((a) => a.tipo === 'listas');
    $('destaque').hidden = !ped && !lis;
    const corpo = $('destaque').querySelector('.d-corpo');
    corpo.hidden = !ped; $('destaque').querySelector('.d-cab').hidden = !ped;
    if (ped) { $('d-hora').textContent = hora(ped.ts); $('d-titulo').textContent = ped.titulo; $('d-texto').textContent = (ped.texto ? ped.texto + ' ' : '') + 'Responda no computador.'; }
    $('d-lista').hidden = !lis; $('d-lista').classList.toggle('so', !ped);
    if (lis) $('d-lista-txt').textContent = lis.titulo.replace(/^Lista\s+/i, '').replace(/\s+quase no fim$/i, '') + ((lis.texto.match(/^(\d+) números/) || [])[1] ? ' · ' + lis.texto.match(/^(\d+) números/)[1] + ' rodando' : '');
    // avisos agrupados por dia
    const g = $('grupos'); g.textContent = '';
    let atual = null, ul = null;
    for (const a of lista) {
      const d = dia(a.ts);
      if (d !== atual) {
        atual = d;
        if (g.childNodes.length) { const h = document.createElement('h2'); h.className = 'sec'; h.textContent = d; g.append(h); } else $('sec-titulo').textContent = d;
        ul = document.createElement('ul'); ul.className = 'lista'; g.append(ul);
      }
      const li = document.createElement('li'); li.className = 'aviso';
      const txt = document.createElement('div');
      const t = document.createElement('strong'); t.textContent = a.titulo;
      const p = document.createElement('p'); p.textContent = a.texto;
      txt.append(t); if (a.texto) txt.append(p);
      const tm = document.createElement('time'); tm.textContent = hora(a.ts);
      li.append(icone(a.tipo), txt, tm); ul.append(li);
    }
    $('vazio').hidden = lista.length > 0;
    $('sec-titulo').parentElement.hidden = lista.length === 0;
    const pareado = lista.some((a) => a.tipo === 'pareado') || guardado('pareado') === '1';
    if (lista.some((a) => a.tipo === 'pareado')) guardado('pareado', '1');
    desenharListas();
    estado(pareado ? 'Ligada ao PC' + (lista.length ? ' · último aviso ' + haQuanto(lista[0].ts) : '') : 'Esperando a ilha confirmar o pareamento…', pareado);
  }

  // ---------- listas ao vivo: arquivo secreto criptografado (só este celular tem a chave) ----------
  async function configListas() {
    const db = await banco();
    return new Promise((ok) => { const r = db.transaction('config').objectStore('config').get('listas'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
  }
  let chaveCripto = null;
  async function lerListas() {
    const cfg = await configListas();
    if (!cfg || !/^[0-9a-f]{20,40}$/.test(cfg.gist)) return null;
    if (!chaveCripto) chaveCripto = await crypto.subtle.importKey('raw', deB64u(cfg.chave), { name: 'AES-GCM' }, false, ['decrypt']);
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
  async function desenharListas() {
    let d = null, erro = null;
    try { d = await lerListas(); } catch (e) { erro = e; }
    const bloco = $('listas-bloco');
    if (!d && erro) { // tem chave mas não conseguiu ler: mostra o motivo em vez de sumir
      bloco.hidden = false; $('l-linhas').textContent = ''; $('l-hora').textContent = '';
      $('l-nota').hidden = false; $('l-nota').textContent = 'Não consegui ler as listas agora (' + String(erro.message || erro).slice(0, 60) + '). Tento de novo em 1 minuto e meio.';
      return;
    }
    if (!d) { bloco.hidden = true; return; }
    bloco.hidden = false;
    $('d-lista').hidden = true; // as listas já estão no bloco de cima
    if ($('destaque').querySelector('.d-corpo').hidden) $('destaque').hidden = true;
    $('l-hora').textContent = 'às ' + hora(d.ts);
    const lin = $('l-linhas'); lin.textContent = '';
    const rodando = d.listas.filter((l) => l.pend > 0).sort((a, b) => a.p - b.p);
    for (const l of rodando.slice(0, 6)) {
      const feito = Math.max(0, Math.min(100, Math.round(100 - l.p)));
      const row = document.createElement('div'); row.className = 'l-linha';
      const nome = document.createElement('b'); nome.textContent = l.n;
      const pct = document.createElement('span'); pct.className = 'l-pct' + (l.pend <= 300 ? ' quase' : ''); pct.textContent = feito + '%';
      const info = document.createElement('small'); info.textContent = l.pend.toLocaleString('pt-BR') + ' rodando · ' + l.at.toLocaleString('pt-BR') + ' atendidos';
      const barra = document.createElement('div'); barra.className = 'l-barra'; const enc = document.createElement('span'); enc.style.width = feito + '%'; if (l.pend <= 300) enc.className = 'quase'; barra.append(enc);
      row.append(nome, pct, info, barra); lin.append(row);
    }
    if (!rodando.length) { const p = document.createElement('p'); p.className = 'l-vazio'; p.textContent = 'Nenhuma lista rodando agora.'; lin.append(p); }
    const velho = Date.now() - d.ts > 10 * 60000;
    $('l-nota').hidden = !velho;
    if (velho) $('l-nota').textContent = 'Última leitura às ' + hora(d.ts) + '. O computador pode estar desligado.';
  }
  setInterval(() => { if (!document.hidden && !$('tela-avisos').hidden) desenharListas(); }, 90000);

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
    if (s && guardado('enviado') === '1') { mostrar('tela-avisos'); desenhar(); return; }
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
      setTimeout(() => { mostrar('tela-avisos'); desenhar(); }, 800);
    } catch (e) { erro('Não consegui preparar o pareamento: ' + (e && e.message || e)); }
  });

  $('btn-limpar').addEventListener('click', () => { if (confirm('Apagar todos os avisos deste celular?')) limpar(); });
  $('btn-repar').addEventListener('click', () => { guardado('enviado', '0'); guardado('pareado', '0'); mostrar('tela-parear'); $('passo-permissao').hidden = Notification.permission === 'granted'; $('passo-codigo').hidden = Notification.permission !== 'granted'; estado('Parear de novo'); });
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.novo) desenhar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('tela-avisos').hidden) desenhar(); });

  iniciar();
})();
