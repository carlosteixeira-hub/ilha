// App da Ilha: a ilha no topo, os avisos e as listas. A conversa com a Sexta fica em sexta.js.
// Tudo que vem de fora (avisos, listas) é mostrado só como texto; nada vira HTML nem código.
(function () {
  const $ = (id) => document.getElementById(id);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');

  // ---------- a ilha: um só lugar decide o que ela mostra ----------
  // prioridade: alguém esperando você > Sexta/estado do PC > situação do app
  const ilhaEstado = { app: { titulo: 'Ilha', texto: 'Carregando…', ponto: '' }, pc: null, listas: null, pendente: null, aba: 'avisos', pensando: false };
  let ultimaChave = '';
  function desenharIlha() {
    const e = ilhaEstado;
    const pareado = !$('abas').hidden;
    let titulo, texto, ponto = '', letra = null, botao = false, nota = false, nuvem = false;
    const rodando = e.listas ? e.listas.listas.filter((l) => l.pend > 0).sort((a, b) => a.p - b.p) : [];
    if (pareado && e.pendente) {
      titulo = (e.pendente.agente || 'Sexta') + ' espera você';
      texto = String(e.pendente.titulo || 'Toque para responder').replace(/^Posso\s+/i, '').replace(/^./, (x) => x.toUpperCase());
      letra = /^sexta/i.test(e.pendente.agente || 'Sexta') ? null : String(e.pendente.agente || '?').trim().charAt(0).toUpperCase();
      botao = true;
    } else if (pareado && e.pc === false) {
      titulo = 'Sexta pela nuvem'; ponto = 'off'; nota = true; nuvem = true;
      texto = 'PC desligado' + (e.pcVisto ? ' desde ' + hora(e.pcVisto) : '');
    } else if (pareado) {
      titulo = 'Sexta'; ponto = e.pc === true ? 'ok' : (e.app.ponto || '');
      texto = e.pc === true ? 'PC ligado' + (rodando.length ? ' · ' + rodando.length + (rodando.length > 1 ? ' listas rodando' : ' lista rodando') : '') : e.app.texto;
    } else { titulo = e.app.titulo; texto = e.app.texto; ponto = e.app.ponto; }

    $('ilha-titulo').textContent = titulo;
    $('estado').textContent = texto;
    $('ponto').className = ponto; $('ponto').hidden = !ponto;
    $('ilha-orbe').hidden = !!letra; $('ilha-letra').hidden = !letra; if (letra) $('ilha-letra').textContent = letra;
    $('ilha-orbe').className = 'orbe' + (nuvem ? ' nuvem' : '') + (e.pensando ? ' pensa' : '');
    $('ilha-btn').hidden = !botao; $('ilha-nota').hidden = !nota || botao;
    // anel: a lista mais perto do fim
    const top = !botao && !nota && pareado ? rodando[0] : null;
    $('ilha-anel').hidden = !top;
    if (top) {
      const feito = Math.max(0, Math.min(100, Math.round(100 - top.p)));
      $('anel-pct').textContent = feito + '%';
      $('anel-cor').style.strokeDashoffset = String(113.1 * (1 - feito / 100));
      $('ilha-anel').classList.toggle('quase', top.pend <= 300);
    }
    // anima só quando o "assunto" da ilha muda
    const chave = titulo + '|' + !!letra + '|' + botao + '|' + nota;
    if (chave !== ultimaChave && ultimaChave) { const i = $('ilha'); i.classList.remove('troca'); void i.offsetWidth; i.classList.add('troca'); }
    ultimaChave = chave;
  }
  // a conversa (sexta.js) conversa com a ilha por aqui
  window.IlhaApp = {
    pc: (pc) => { ilhaEstado.pc = pc ? !!pc.vivo : null; ilhaEstado.pcVisto = pc && pc.visto; desenharIlha(); },
    pendente: (p) => { ilhaEstado.pendente = p || null; desenharIlha(); },
    pensando: (v) => { ilhaEstado.pensando = !!v; desenharIlha(); },
    listas: () => ilhaEstado.listas
  };
  $('ilha-btn').addEventListener('click', () => document.dispatchEvent(new CustomEvent('ilha:abrir-sexta')));

  function mostrar(id) {
    ['tela-instalar', 'tela-parear', 'tela-avisos', 'tela-sexta'].forEach((t) => { $(t).hidden = t !== id; });
    const dentro = id === 'tela-avisos' || id === 'tela-sexta';
    $('abas').hidden = !dentro; $('guarda').hidden = dentro;
    desenharIlha();
  }
  function estado(txt, ok) { ilhaEstado.app = { titulo: 'Ilha', texto: txt, ponto: ok ? 'ok' : '' }; desenharIlha(); }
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
    const g = $('grupos'); g.textContent = '';
    let atual = null, ul = null;
    for (const a of lista) {
      const d = dia(a.ts);
      if (d !== atual) {
        atual = d;
        if (g.childNodes.length) { const h = document.createElement('div'); h.className = 'sec'; const s = document.createElement('span'); s.textContent = d; h.append(s); g.append(h); } else $('sec-titulo').textContent = d;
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
    $('sec-cab').hidden = lista.length === 0;
    const pareado = lista.some((a) => a.tipo === 'pareado') || guardado('pareado') === '1';
    if (lista.some((a) => a.tipo === 'pareado')) guardado('pareado', '1');
    estado(pareado ? 'Ligada ao PC' + (lista.length ? ' · último aviso ' + haQuanto(lista[0].ts) : '') : 'Esperando a ilha confirmar o pareamento…', pareado);
    desenharListas();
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
    const b = document.createElement('span'); b.className = 'barra';
    const i = document.createElement('i'); i.style.width = feito + '%'; if (quase) i.className = 'quase'; b.append(i); return b;
  }
  async function desenharListas() {
    let d = null, falha = null;
    try { d = await lerListas(); } catch (e) { falha = e; }
    const bloco = $('listas-bloco');
    if (!d && falha) { // tem chave mas não conseguiu ler: mostra o motivo em vez de sumir
      bloco.hidden = false; $('l-top').hidden = true; $('l-linhas').textContent = '';
      $('l-nota').hidden = false; $('l-nota').textContent = 'Não consegui ler as listas agora (' + String(falha.message || falha).slice(0, 60) + '). Tento de novo em 1 minuto e meio.';
      return;
    }
    if (!d) { bloco.hidden = true; return; }
    ilhaEstado.listas = d; desenharIlha();
    bloco.hidden = false; $('l-top').hidden = false;
    const rodando = d.listas.filter((l) => l.pend > 0).sort((a, b) => a.p - b.p);
    const lin = $('l-linhas'); lin.textContent = '';
    if (!rodando.length) {
      $('l-rotulo').textContent = 'Listas · leitura das ' + hora(d.ts); $('l-nome').textContent = 'Nenhuma rodando agora';
      $('l-info').textContent = ''; $('l-pct').textContent = ''; $('l-top').classList.remove('com-linhas');
    } else {
      const t = rodando[0]; const feito = Math.max(0, Math.min(100, Math.round(100 - t.p)));
      $('l-rotulo').textContent = 'Mais perto do fim · ' + hora(d.ts);
      $('l-nome').textContent = t.n;
      $('l-info').textContent = num(t.pend) + ' números faltam · ' + num(t.at) + ' atendidos';
      $('l-pct').textContent = feito + '%'; $('l-pct').className = 'big' + (t.pend <= 300 ? ' quase' : '');
      $('l-top').classList.toggle('com-linhas', rodando.length > 1);
      for (const l of rodando.slice(1, 6)) {
        const f = Math.max(0, Math.min(100, Math.round(100 - l.p)));
        const row = document.createElement('div'); row.className = 'lr';
        const nome = document.createElement('b'); nome.textContent = l.n;
        const pct = document.createElement('span'); pct.textContent = f + '%';
        row.append(nome, barra(f, l.pend <= 300), pct); lin.append(row);
      }
    }
    const velho = Date.now() - d.ts > 10 * 60000;
    $('l-nota').hidden = !velho;
    if (velho) $('l-nota').textContent = 'Última leitura às ' + hora(d.ts) + (d.fonte === 'nuvem' ? '. A nuvem não está conseguindo ler o O2 agora.' : '. O computador pode estar desligado.');
  }
  setInterval(() => { if (!document.hidden && !$('abas').hidden) desenharListas(); }, 90000);

  // ---------- abas ----------
  function abrirAvisos() {
    $('tela-sexta').hidden = true; $('tela-avisos').hidden = false;
    $('aba-sexta').classList.remove('ativa'); $('aba-avisos').classList.add('ativa');
    $('aba-sexta').setAttribute('aria-pressed', 'false'); $('aba-avisos').setAttribute('aria-pressed', 'true');
    ilhaEstado.aba = 'avisos'; desenharIlha();
  }
  $('aba-avisos').addEventListener('click', abrirAvisos);
  document.addEventListener('ilha:aba', (e) => { ilhaEstado.aba = e.detail; });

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
  $('btn-repar').addEventListener('click', () => {
    if (!confirm('Parear de novo? Só faça isso se a ilha do computador pediu ou se os avisos pararam de chegar.')) return;
    guardado('enviado', '0'); guardado('pareado', '0'); mostrar('tela-parear');
    $('passo-permissao').hidden = Notification.permission === 'granted'; $('passo-codigo').hidden = Notification.permission !== 'granted'; estado('Parear de novo');
  });
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.novo) desenhar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('tela-avisos').hidden) desenhar(); });

  iniciar();
})();
