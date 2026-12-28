'use strict';
const $ = s => document.querySelector(s);
const DAY = 864e5, BIG = 50 * 1048576, BATCH = 500;
const CATS = [
  ['cam', 'Câmera', '#1F9E86'], ['zap', 'WhatsApp', '#7CC36A'],
  ['tela', 'Capturas e gravações de tela', '#6C8FD6'], ['outros', 'Downloads e outros', '#A9BBB7']];
const VIRT = { video: 'Vídeos grandes', todas: 'Tudo' };
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>', del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', keep: '<path d="M5 13l4 4L19 7"/>',
  obra: '<path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6"/>', undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  play: '<path d="M8 5l12 7-12 7z"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', next: '<path d="M9 5l7 7-7 7"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const nf = new Intl.NumberFormat('pt-BR');
const num = n => nf.format(n);
const itens = n => n === 1 ? '1 item' : num(n) + ' itens';
function mb(b) {
  if (b >= 1073741824) return (b / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' GB';
  if (b >= 1048576) return Math.round(b / 1048576) + ' MB';
  return Math.max(b ? 1 : 0, Math.round(b / 1024)) + ' KB';
}
const dia = t => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const dur = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const soma = l => l.reduce((a, m) => a + m.size, 0);

/* ---------- estado ----------
   tags:  chave -> [obraId, nome, tamanho]   (protegidas)
   kept:  chave -> 1                         (ja decididas: manter)
   queue: chave -> [nome, tamanho]           (marcadas para apagar)
   log:   chave -> {n, s, t}                 (enviadas por este app para a lixeira) */
let S = { v: 1, obras: [], tags: {}, kept: {}, queue: {}, log: {} };
let blocked = false;      // estado ilegivel: nao grava por cima
let media = [], byKey = new Map(), tagIdx = new Map();
let scr = { name: 'load' }, hist = [], saveT = 0;

function loadState() {
  const raw = Android.load();
  if (!raw) return;
  try {
    if (raw[0] === '!') throw 0;
    const o = JSON.parse(raw);
    if (o.v !== 1) throw 0;
    S = Object.assign(S, o);
  } catch (e) { blocked = true; }
}
function flush() {
  clearTimeout(saveT); saveT = 0;
  if (blocked) return false;
  const ok = Android.save(JSON.stringify(S));
  if (!ok) toast('Não consegui salvar suas escolhas. Verifique se há espaço livre no celular.');
  return ok;
}
function save() { if (!saveT) saveT = setTimeout(flush, 300); }
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) flush(); });

/* ---------- galeria ---------- */
function catOf(path, bucket) {
  const p = (path + '/' + bucket).toLowerCase();
  if (p.includes('whatsapp')) return 'zap';
  if (/screenshot|screen ?record|captura/.test(p)) return 'tela';
  if (p.startsWith('dcim/camera')) return 'cam';
  return 'outros';
}
function indexTags() {
  tagIdx = new Map();
  for (const k in S.tags) { const t = S.tags[k]; tagIdx.set(t[1] + '|' + t[2], t[0]); }
}
// Protege pela chave do Android e tambem por nome+tamanho, caso o Android renumere a galeria.
function tagOf(m) {
  const t = S.tags[m.key];
  if (t && (t[1] === m.name || t[2] === m.size)) return t[0];
  return tagIdx.get(m.name + '|' + m.size) || null;
}
const queued = m => { const q = S.queue[m.key]; return !!q && q[0] === m.name && q[1] === m.size; };
const pend = m => !tagOf(m) && !S.kept[m.key] && !queued(m);
const queueList = () => media.filter(m => queued(m) && !tagOf(m));
const obraList = id => media.filter(m => tagOf(m) === id);
const inCat = (m, c) => c === 'todas' || (c === 'video' ? m.vid && m.size >= BIG : m.cat === c);

function ingest(rows) {
  media = rows.map(r => ({
    key: r[0], name: r[1], bucket: r[2], path: r[3], size: r[4], date: r[5], dur: r[6],
    vid: r[0][0] === 'v', cat: catOf(r[3], r[2])
  }));
  byKey = new Map(media.map(m => [m.key, m]));
  indexTags();
  if (Android.perm() === 'full') {
    for (const k in S.queue) { const m = byKey.get(k); if (!m || !queued(m)) delete S.queue[k]; }
  }
  // O que voltou a aparecer na galeria nao esta mais na lixeira; o que passou de 30 dias, o Android ja apagou.
  for (const k in S.log) if (byKey.has(k) || Date.now() - S.log[k].t > 30 * DAY) delete S.log[k];
  save();
}
let scanning = false;
function scan() { if (!scanning) { scanning = true; Android.scan(); } }
function onScan(err) {
  scanning = false;
  if (err) { scr = { name: 'erro', msg: err }; draw(); return Android.ready(); }
  ingest(JSON.parse(Android.takeScan()));
  if (['load', 'perm', 'erro'].includes(scr.name)) scr = { name: 'home' };
  if (scr.name === 'review' && !queueList().length) scr = { name: 'home' };
  if (scr.name === 'trash' && !trashList().length) scr = { name: 'home' };
  if (scr.name === 'deck') deckRefresh();
  draw();
  Android.ready();
  maybeUpdate();
}

/* ---------- miniaturas ---------- */
let tok = 0; const waits = new Map(), cache = new Map();
function thumb(key, size) {
  const id = key + '@' + size;
  if (cache.has(id)) { const p = cache.get(id); cache.delete(id); cache.set(id, p); return p; }
  const p = new Promise(ok => { waits.set(++tok, ok); Android.thumb(key, size, tok); });
  cache.set(id, p);
  let big = 0;
  for (const k of [...cache.keys()].reverse()) if (k.endsWith('@1080') && ++big > 8) cache.delete(k);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  p.then(u => { if (!u) cache.delete(id); });
  return p;
}
function onThumb(t, url) { const ok = waits.get(t); waits.delete(t); if (ok) ok(url); }
function photo(box, m) {
  thumb(m.key, 1080).then(u => {
    if (!box.isConnected) return;
    if (u) { const i = new Image(); i.alt = ''; i.src = u; box.prepend(i); }
    else box.insertAdjacentHTML('afterbegin', '<div class="x">Sem visualização para este arquivo</div>');
    if (m.vid) {
      box.insertAdjacentHTML('beforeend', `<button class="play" aria-label="Assistir ao vídeo">${ic('play')}</button>`);
      box.querySelector('.play').onclick = () => { if (!Android.open(m.key)) toast('Nenhum app do celular abriu este vídeo.'); };
    }
  });
}

/* ---------- navegacao ---------- */
function go(s) { hist.push(scr); scr = s; draw(); }
function back() { scr = hist.pop() || { name: 'home' }; draw(); maybeUpdate(); }
function onBack() {
  if ($('#layer').firstChild) { closeLayer(); return true; }
  if (['home', 'load', 'perm', 'erro'].includes(scr.name)) return false;
  back(); return true;
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 4500);
}
function closeLayer() { $('#layer').innerHTML = ''; }
const head = (t, sub, extra = '') => `<header><button class="ic" data-a="back" aria-label="Voltar">${ic('back')}</button><div class="tt"><h1>${esc(t)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</header>`;
function on(root, map) {
  root.onclick = e => { const b = e.target.closest('[data-a]'); if (b && map[b.dataset.a]) map[b.dataset.a](b.dataset.v, b); };
}
function draw() {
  const el = document.createElement('div');
  el.className = 'screen'; el.id = scr.name;
  $('#app').replaceChildren(el);
  ({ home, deck, review, obra, trash, perm, erro, load })[scr.name](el);
}
function load(el) { el.innerHTML = '<div class="empty" style="margin:auto"><b>Lendo sua galeria</b>Suas fotos não saem do celular.</div>'; }
function erro(el) {
  el.innerHTML = `<div class="empty" style="margin:auto"><b>Não consegui ler a galeria</b>${esc(scr.msg)}<button class="btn" data-a="re">Tentar de novo</button></div>`;
  on(el, { re() { scr = { name: 'load' }; draw(); scan(); } });
}
function perm(el) {
  el.innerHTML = `<div class="empty" style="margin:auto"><b>Permita o acesso às fotos</b>Escolha “Permitir tudo” para o app enxergar a galeria inteira. Suas fotos não saem do celular: a internet só é usada para baixar atualizações do app.
    <button class="btn" data-a="ask">Permitir acesso</button>${scr.denied ? '<button class="btn alt" data-a="cfg">Abrir configurações do app</button>' : ''}</div>`;
  on(el, { ask: () => Android.askPerm(), cfg: () => Android.openSettings() });
}

/* ---------- inicio ---------- */
function home(el) {
  const total = soma(media), q = queueList(), tr = trashList();
  const row = (id, nome, cor) => {
    const l = media.filter(m => inCat(m, id)), p = l.filter(pend);
    return `<button class="row" data-a="cat" data-v="${id}"><i class="sw" style="background:${cor}"></i><span class="m"><b>${nome}</b><small>${!l.length ? 'Nada aqui' : p.length ? num(p.length) + ' para ver' : 'Tudo visto'}</small></span><span class="r">${mb(soma(l))}</span></button>`;
  };
  const obras = [...S.obras].sort((a, b) => b.used - a.used);
  el.innerHTML = `<div class="body"><div class="hero"><div class="big">${mb(total)}</div><div class="sub">em ${itens(media.length)} na galeria</div>
    <div class="bar" aria-hidden="true">${CATS.map(c => [c, soma(media.filter(m => m.cat === c[0]))]).filter(x => x[1]).map(([c, s]) => `<i style="flex:${s};background:${c[2]}"></i>`).join('')}</div></div>
    ${blocked ? '<div class="warn">Não consegui ler suas escolhas anteriores. Para não perder nada, o que você fizer agora não será salvo.</div>' : ''}
    ${Android.perm() === 'partial' ? '<div class="warn">O app só está vendo as fotos que você selecionou.<br><button data-a="ask">Permitir a galeria toda</button></div>' : ''}
    ${CATS.map(c => row(...c)).join('')}
    <h2>Atalhos</h2>${row('video', VIRT.video, '#E5532D')}${row('todas', VIRT.todas, '#14211F')}
    <h2>Obras e clientes<button data-a="nova">Adicionar</button></h2>
    ${obras.length ? obras.map(o => { const l = obraList(o.id); return `<button class="row" data-a="obra" data-v="${o.id}"><i class="sw" style="background:var(--obra)"></i><span class="m"><b>${esc(o.name)}</b><small>${itens(l.length)}</small></span><span class="r">${mb(soma(l))}</span></button>`; }).join('') : '<p class="note">Fotos enviadas para uma obra ficam protegidas: nunca voltam como sugestão para apagar.</p>'}
    ${tr.length ? `<h2>Lixeira</h2><button class="row" data-a="trash"><i class="sw" style="background:var(--del)"></i><span class="m"><b>Apagadas por aqui</b><small>${itens(tr.length)}, ainda dá para recuperar</small></span><span class="r">${mb(soma(tr))}</span></button>` : ''}
    ${semApk ? '<div class="warn">Há uma novidade que precisa de um APK novo. O resto continua funcionando.</div>' : ''}
    <button class="ver" data-a="upd">Versão ${VER.versao}. Procurar atualização</button></div>
    ${q.length ? `<div class="foot"><button class="btn del" data-a="rev">Revisar ${itens(q.length)} · ${mb(soma(q))}</button></div>` : ''}`;
  on(el, {
    cat: v => { go({ name: 'deck', cat: v, order: v === 'video' ? 'big' : 'new' }); },
    obra: v => go({ name: 'obra', id: v }), rev: () => go({ name: 'review' }), trash: () => go({ name: 'trash' }),
    ask: () => Android.askPerm(), upd: () => Android.checkNow(),
    nova: () => ask('Nova obra ou cliente', '', 'Adicionar', n => { addObra(n); draw(); })
  });
}
function addObra(name) {
  name = name.trim().replace(/\s+/g, ' ');
  const same = S.obras.find(o => o.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
  if (same) return same.id;
  const id = 'o' + Date.now().toString(36) + S.obras.length;
  S.obras.push({ id, name, used: Date.now() }); save(); return id;
}

/* ---------- triagem ---------- */
let undo = [];
const ORD = { new: (a, b) => b.date - a.date, old: (a, b) => a.date - b.date, big: (a, b) => b.size - a.size };
function deckRefresh() { scr.list = media.filter(m => inCat(m, scr.cat) && pend(m)).sort(ORD[scr.order]); }
function deck(el) {
  if (!scr.list) { undo = []; }
  deckRefresh();
  const nome = VIRT[scr.cat] || CATS.find(c => c[0] === scr.cat)[1];
  el.innerHTML = head(nome, '<span id="left"></span>', `<select aria-label="Ordem">${[['new', 'Recentes'], ['old', 'Antigas'], ['big', 'Maiores']].map(o => `<option value="${o[0]}"${o[0] === scr.order ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>`) +
    `<div class="stage"></div><div class="info"></div><div class="acts">
    <button class="d" data-a="d">${ic('del')}Apagar</button><button data-a="u">${ic('undo')}Desfazer</button>
    <button class="o" data-a="o">${ic('obra')}Obra</button><button class="k" data-a="k">${ic('keep')}Manter</button></div>`;
  el.querySelector('select').onchange = e => { scr.order = e.target.value; deckRefresh(); card(); };
  on(el, { back, d: () => decide('d'), k: () => decide('k'), o: pickObra, u: doUndo, rev: () => go({ name: 'review' }) });
  card();
}
function card() {
  const st = $('#deck .stage'), m = scr.list[0], info = $('#deck .info');
  $('#left').textContent = m ? (scr.list.length === 1 ? 'Falta 1' : 'Faltam ' + num(scr.list.length)) : 'Tudo visto';
  for (const b of document.querySelectorAll('.acts button')) b.disabled = b.dataset.a === 'u' ? !undo.length : !m;
  if (!m) {
    const q = queueList();
    st.innerHTML = `<div class="empty"><b>Tudo visto por aqui</b>${q.length ? 'Falta revisar o que você marcou para apagar.' : 'Nada marcado para apagar.'}<button class="btn" data-a="${q.length ? 'rev' : 'back'}">${q.length ? 'Revisar ' + itens(q.length) : 'Voltar ao início'}</button></div>`;
    info.innerHTML = ''; return;
  }
  st.innerHTML = '<div class="ph"><i class="stamp d" style="font-style:normal">Apagar</i><i class="stamp k" style="font-style:normal">Manter</i><i class="stamp o" style="font-style:normal">Obra</i></div>';
  const box = st.firstChild; photo(box, m); drag(box);
  info.innerHTML = `<b>${dia(m.date)} · ${mb(m.size)}${m.vid ? ' · ' + dur(m.dur) : ''}</b><span>${esc(m.bucket || m.path)}</span>`;
  scr.list.slice(1, 4).forEach(x => thumb(x.key, 1080));
}
function drag(box) {
  let x0, y0, dx = 0, dy = 0, live = false;
  const st = c => box.querySelector('.stamp.' + c);
  const which = () => dy < -110 && -dy > Math.abs(dx) ? 'o' : Math.abs(dx) > 95 ? (dx < 0 ? 'd' : 'k') : '';
  const reset = () => { live = false; dx = dy = 0; box.style.transition = 'transform .18s'; box.style.transform = ''; 'dko'.split('').forEach(c => st(c).style.opacity = 0); };
  box.onpointerdown = e => { if (live || e.target.closest('.play')) return; live = true; x0 = e.clientX; y0 = e.clientY; box.style.transition = ''; box.setPointerCapture(e.pointerId); };
  box.onpointermove = e => {
    if (!live) return;
    dx = e.clientX - x0; dy = Math.min(0, e.clientY - y0);
    box.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 26}deg)`;
    const w = which();
    'dko'.split('').forEach(c => st(c).style.opacity = c === w ? 1 : 0);
  };
  box.onpointerup = () => { if (!live) return; const w = which(); if (w === 'd' || w === 'k') decide(w); else { reset(); if (w === 'o') pickObra(); } };
  box.onpointercancel = reset;
}
function decide(a, obraId) {
  const m = scr.list && scr.list[0]; if (!m) return;
  if (a === 'd') S.queue[m.key] = [m.name, m.size];
  else if (a === 'k') S.kept[m.key] = 1;
  else setTag(m, obraId);
  undo.push([m, a]); scr.list.shift(); save(); card();
}
function setTag(m, id) {
  S.tags[m.key] = [id, m.name, m.size]; delete S.queue[m.key]; delete S.kept[m.key];
  const o = S.obras.find(o => o.id === id); if (o) o.used = Date.now();
  indexTags();
}
function clearTag(m) {
  delete S.tags[m.key];
  for (const k in S.tags) if (S.tags[k][1] === m.name && S.tags[k][2] === m.size) delete S.tags[k];
  indexTags();
}
function doUndo() {
  const u = undo.pop(); if (!u) return;
  const [m, a] = u;
  if (a === 'd') delete S.queue[m.key]; else if (a === 'k') delete S.kept[m.key]; else clearTag(m);
  if (byKey.has(m.key)) scr.list.unshift(m);
  save(); card();
}
function pickObra() {
  if (!scr.list[0]) return;
  const obras = [...S.obras].sort((a, b) => b.used - a.used), L = $('#layer');
  L.innerHTML = `<div class="veil" data-a="x"><div class="sheet" data-a="n"><h3>Enviar para qual obra ou cliente?</h3>
    <form class="new"><input type="text" maxlength="80" placeholder="Nova obra ou cliente" aria-label="Nova obra ou cliente"><button class="btn">Criar</button></form>
    ${obras.length ? `<div class="list">${obras.map(o => `<button class="row" data-a="o" data-v="${o.id}"><i class="sw" style="background:var(--obra)"></i><span class="m"><b>${esc(o.name)}</b></span></button>`).join('')}</div>` : ''}</div></div>`;
  on(L, { x: closeLayer, n() { }, o: v => { closeLayer(); decide('o', v); } });
  L.querySelector('form').onsubmit = e => { e.preventDefault(); const n = L.querySelector('input').value; if (!n.trim()) return; closeLayer(); decide('o', addObra(n)); };
}

/* ---------- grades ---------- */
function grid(el, list, onTap) {
  const g = document.createElement('div'); g.className = 'grid'; el.append(g);
  const end = document.createElement('div'); end.style.height = '1px'; el.append(end);
  let n = 0;
  const seen = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; seen.unobserve(e.target);
    thumb(e.target.dataset.k, 256).then(u => { if (u) { const i = new Image(); i.alt = ''; i.src = u; e.target.prepend(i); } });
  }), { root: el, rootMargin: '300px' });
  const more = () => {
    list.slice(n, n + 120).forEach(m => {
      const c = document.createElement('button'); c.className = 'cell'; c.dataset.k = m.key;
      c.setAttribute('aria-label', `${m.vid ? 'Vídeo' : 'Foto'}, ${mb(m.size)}`);
      c.innerHTML = `<span>${m.vid ? '▶ ' : ''}${mb(m.size)}</span>`; c.onclick = () => onTap(m); g.append(c); seen.observe(c);
    });
    n += 120;
  };
  more();
  new IntersectionObserver(es => { if (es[0].isIntersecting && n < list.length) more(); }, { root: el, rootMargin: '800px' }).observe(end);
}
function view(m, label, cls, act) {
  const L = $('#layer');
  L.innerHTML = `<div class="screen" id="view">${head(m.name || 'Arquivo', `${dia(m.date)} · ${mb(m.size)}`)}<div class="stage"><div class="ph"></div></div><div class="foot"><button class="btn ${cls}" data-a="act">${label}</button></div></div>`;
  photo(L.querySelector('.ph'), m);
  on(L, { back: closeLayer, act() { closeLayer(); act(); } });
}
function redraw() { const b = $('.body'), y = b ? b.scrollTop : 0; draw(); if ($('.body')) $('.body').scrollTop = y; }

function review(el) {
  const l = queueList().sort(ORD.big);
  if (!l.length) { back(); return; }
  el.innerHTML = head('Revisar antes de apagar', `${itens(l.length)} · ${mb(soma(l))}`) +
    `<div class="body"><p class="note" style="padding-top:14px">Toque em uma foto para ver de perto ou desistir de apagar.</p></div>
    <div class="foot"><button class="btn del" data-a="go">Mover ${itens(l.length)} para a lixeira</button></div>`;
  grid(el.querySelector('.body'), l, m => view(m, 'Manter esta', 'keep', () => { delete S.queue[m.key]; S.kept[m.key] = 1; save(); redraw(); }));
  on(el, { back, go: () => run('trash', queueList().map(m => m.key)) });
}
function obra(el) {
  const o = S.obras.find(o => o.id === scr.id); if (!o) return back();
  const l = obraList(o.id).sort(ORD.new);
  el.innerHTML = head(o.name, `${itens(l.length)} · ${mb(soma(l))}`, `<button class="ic" data-a="ren" aria-label="Renomear">${ic('edit')}</button><button class="ic" data-a="rm" aria-label="Remover obra">${ic('del')}</button>`) +
    `<div class="body">${l.length ? '' : '<div class="empty"><b>Nenhuma foto aqui ainda</b>Na triagem, deslize para cima ou toque em Obra.</div>'}</div>`;
  if (l.length) grid(el.querySelector('.body'), l, m => view(m, 'Tirar desta obra', 'alt', () => { clearTag(m); save(); redraw(); toast('Tirada da obra. O arquivo continua na galeria.'); }));
  on(el, {
    back, ren: () => ask('Renomear', o.name, 'Salvar', n => {
      n = n.trim();
      if (S.obras.some(x => x !== o && x.name.toLocaleLowerCase('pt-BR') === n.toLocaleLowerCase('pt-BR'))) return toast('Já existe uma obra ou cliente com esse nome.');
      o.name = n; save(); redraw();
    }),
    rm: () => confirmar(`Remover “${o.name}”?`, 'As fotos continuam na galeria, mas perdem a proteção e voltam para a triagem.', 'Remover da lista', () => {
      for (const k in S.tags) if (S.tags[k][0] === o.id) delete S.tags[k];
      S.obras = S.obras.filter(x => x !== o); indexTags(); save(); back();
    })
  });
}

/* ---------- lixeira ---------- */
const trashList = () => Object.keys(S.log).map(k => ({ key: k, vid: k[0] === 'v', name: S.log[k].n, size: S.log[k].s, date: S.log[k].t }));
function trash(el) {
  const l = trashList().sort(ORD.new);
  if (!l.length) { back(); return; }
  el.innerHTML = head('Lixeira', `${itens(l.length)} · ${mb(soma(l))}`) +
    `<div class="body"><p class="note" style="padding-top:14px">O Android apaga cada item 30 dias depois. Até lá, ele ainda ocupa espaço. Toque em um item para recuperar.</p></div>
    <div class="foot"><button class="btn" data-a="res">Recuperar tudo</button><button class="btn alt" data-a="del" style="color:var(--del)">Apagar de vez e liberar ${mb(soma(l))}</button></div>`;
  grid(el.querySelector('.body'), l, m => view(m, 'Recuperar', 'keep', () => run('restore', [m.key])));
  on(el, {
    back, res: () => run('restore', trashList().map(m => m.key)),
    del: () => confirmar(`Apagar ${itens(l.length)} de vez?`, 'Não dá para recuperar depois.', 'Apagar de vez', () => run('delete', trashList().map(m => m.key)))
  });
}

/* ---------- operacoes no Android ---------- */
let job = null;
function run(op, keys) {
  if (job || !keys.length) return;
  if (op === 'trash') {
    // Ultima trava: so segue o que esta marcado, existe e nao e de obra.
    keys = keys.filter(k => { const m = byKey.get(k); return m && queued(m) && !tagOf(m); });
    if (!keys.length) return;
  }
  job = { op, keys, done: 0, cur: [] }; step();
}
function step() {
  job.cur = job.keys.slice(job.done, job.done + BATCH);
  if (job.op === 'trash') {
    job.cur.forEach(k => { const m = byKey.get(k); S.log[k] = { n: m.name, s: m.size, t: Date.now() }; });
    flush(); // grava antes, para saber o que recuperar mesmo se o app fechar no meio
  }
  Android.media(job.op, JSON.stringify(job.cur));
}
function onMediaResult(ok, err) {
  if (!job) return scan();
  const j = job;
  if (ok) {
    j.done += j.cur.length;
    if (j.op === 'trash') j.cur.forEach(k => delete S.queue[k]);
    else j.cur.forEach(k => { delete S.log[k]; if (j.op === 'restore') S.kept[k] = 1; });
    save();
    if (j.done < j.keys.length) return step();
  } else if (j.op === 'trash') j.cur.forEach(k => delete S.log[k]);
  job = null; save();
  const feito = { trash: 'na lixeira', restore: 'de volta na galeria', delete: 'apagados de vez' }[j.op];
  if (j.done) toast(`${itens(j.done)} ${j.op === 'delete' && j.done === 1 ? 'apagado de vez' : feito}.${ok ? '' : ' O restante não foi alterado.'}`);
  else toast(err ? 'O Android recusou a operação: ' + err : 'Nada foi alterado.');
  scan();
}

/* ---------- dialogos ---------- */
function confirmar(t, p, b, fn) {
  const L = $('#layer');
  L.innerHTML = `<div class="veil" data-a="x"><div class="sheet" data-a="n"><h3>${esc(t)}</h3><p>${esc(p)}</p><button class="btn del" data-a="ok">${esc(b)}</button><button class="btn alt" data-a="x">Cancelar</button></div></div>`;
  on(L, { x: closeLayer, n() { }, ok() { closeLayer(); fn(); } });
}
function ask(t, v, b, fn) {
  const L = $('#layer');
  L.innerHTML = `<div class="veil" data-a="x"><div class="sheet" data-a="n"><h3>${esc(t)}</h3><form class="new"><input type="text" maxlength="80" aria-label="Nome" value="${esc(v)}"><button class="btn">${esc(b)}</button></form></div></div>`;
  on(L, { x: closeLayer, n() { } });
  const i = L.querySelector('input'); i.focus();
  L.querySelector('form').onsubmit = e => { e.preventDefault(); if (!i.value.trim()) return; closeLayer(); fn(i.value); };
}

/* ---------- atualizacao ---------- */
const VER = JSON.parse(Android.version());
let novo = false, semApk = false;
function onUpdate(v, pedido, err) {
  if (v > 0) novo = true;
  if (v < 0) { semApk = true; if (scr.name === 'home' && !$('#layer').firstChild) redraw(); }
  if (pedido) toast(err ? 'Não consegui verificar agora. Confira a internet e tente de novo.' : v > 0 ? 'Atualizando…' : v < 0 ? 'Esta novidade precisa de um APK novo.' : 'Você já está na versão mais recente.');
  maybeUpdate();
}
// So troca de versao na tela inicial, para nao interromper uma triagem.
function maybeUpdate() {
  if (!novo || job || scr.name !== 'home' || $('#layer').firstChild) return;
  if (!blocked && !flush()) return;
  novo = false; Android.applyUpdate();
}

/* ---------- partida ---------- */
function onPerm() {
  if (Android.perm() === 'none') { scr = { name: 'perm', denied: true }; return draw(); }
  hist = []; scr = { name: 'load' }; draw(); scan();
}
function onAppResume() {
  if (job) return;
  if (Android.perm() === 'none') { if (scr.name !== 'perm') { scr = { name: 'perm' }; draw(); } return; }
  if (scr.name === 'perm') { scr = { name: 'load' }; draw(); scan(); }
  else if (scr.name === 'home' && !$('#layer').firstChild) scan();
}
loadState();
if (S.ver !== VER.versao) { if (S.ver && VER.novidades) toast('Atualizado para a versão ' + VER.versao + '. ' + VER.novidades); S.ver = VER.versao; save(); }
if (Android.perm() === 'none') { scr = { name: 'perm' }; draw(); Android.ready(); } else { draw(); scan(); }
