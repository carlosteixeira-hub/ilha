// App da Ilha (só avisos). Nada aqui manda ordem para o computador: o app só recebe e mostra.
(function () {
  const $ = (id) => document.getElementById(id);
  const instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const deB64u = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };

  function mostrar(id) { ['tela-instalar', 'tela-parear', 'tela-avisos'].forEach((t) => { $(t).hidden = t !== id; }); }
  function estado(txt, ok) { $('estado').textContent = txt; $('ponto').className = 'ponto' + (ok ? ' ok' : ''); }
  function erro(txt) { const e = $('erro'); e.textContent = txt || ''; e.hidden = !txt; }

  // ---------- avisos guardados pelo service worker ----------
  function banco() {
    return new Promise((ok, falha) => {
      const r = indexedDB.open('ilha', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('avisos', { keyPath: 'n' }); };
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
  const ROTULO = { listas: 'Listas', agentes: 'Agentes', email: 'E-mail', seguranca: 'Segurança', pareado: 'Ilha', teste: 'Teste', geral: 'Ilha' };
  function quando(ts) {
    const d = new Date(ts), hoje = new Date();
    const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoje.toDateString()) return h;
    const ontem = new Date(hoje); ontem.setDate(hoje.getDate() - 1);
    if (d.toDateString() === ontem.toDateString()) return 'ontem ' + h;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + h;
  }
  async function desenhar() {
    const lista = await avisos();
    const ul = $('lista'); ul.textContent = '';
    for (const a of lista) {
      const li = document.createElement('li'); li.className = 'aviso t-' + (ROTULO[a.tipo] ? a.tipo : 'geral');
      const topo = document.createElement('div'); topo.className = 'av-topo';
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = ROTULO[a.tipo] || 'Ilha';
      const hr = document.createElement('time'); hr.textContent = quando(a.ts);
      topo.append(tag, hr);
      const t = document.createElement('strong'); t.textContent = a.titulo;
      const p = document.createElement('p'); p.textContent = a.texto;
      li.append(topo, t, p); ul.append(li);
    }
    $('vazio').hidden = lista.length > 0;
    const pareado = lista.some((a) => a.tipo === 'pareado') || guardado('pareado') === '1';
    if (lista.some((a) => a.tipo === 'pareado')) guardado('pareado', '1');
    estado(pareado ? 'Ligada à sua ilha · avisos chegam com o app fechado' : 'Esperando a ilha confirmar o pareamento…', pareado);
  }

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
