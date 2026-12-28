'use strict';
/* Fotos ruins, separacao por visita e album da obra. Usa o estado e as telas de app.js. */

/* ---------- fotos ruins ---------- */
const BAD = ['', 'Borradas', 'Muito escuras', 'Estouradas de luz'];
const badOf = m => (S.an && S.an.b && S.an.b[anKey(m)]) || 0;
const badList = () => eligible().filter(m => badOf(m) && pend(m));
function badText() {
  if (AN.fail) return 'A análise parou. Reabra o app para continuar';
  const n = badList().length, a = !AN.done ? 'Começa depois das repetidas' : !AN.badDone ? `Analisando ${num(AN.bn)} de ${num(AN.total)}` : '';
  return [n ? itens(n) + ' para revisar' : a ? '' : 'Nenhuma encontrada', a].filter(Boolean).join(' · ');
}
function bad(el) {
  const l = badList();
  if (!l.length) {
    el.innerHTML = head('Fotos ruins', '') + `<div class="empty" style="margin:auto"><b id="badt">${badText()}</b>${AN.badDone ? '' : 'Elas aparecem aqui conforme a análise avança.'}</div>`;
    return on(el, { back });
  }
  el.innerHTML = head('Fotos ruins', `<span id="badt">${badText()}</span>`) + `<div class="body"><p class="note" style="padding-top:14px">Toque em uma foto para ver de perto e manter, se ela for importante mesmo assim.</p></div>
    <div class="foot"><button class="btn del" data-a="go">Apagar ${itens(l.length)} · ${mb(soma(l))}</button></div>`;
  scr.had = true;
  const b = el.querySelector('.body');
  [1, 2, 3].forEach(k => {
    const x = l.filter(m => badOf(m) === k).sort(ORD.new); if (!x.length) return;
    b.insertAdjacentHTML('beforeend', `<h2>${BAD[k]}<small>${num(x.length)}</small></h2>`);
    grid(b, x, m => view(m, 'Manter esta', 'keep', () => { S.kept[m.key] = 1; save(); redraw(); }));
  });
  // Apaga exatamente o que esta na tela, nao o que a analise achou depois.
  on(el, { back, go() { const k = l.filter(pend); k.forEach(m => S.queue[m.key] = [m.name, m.size]); run('trash', k.map(m => m.key), k.map(m => m.key)); } });
}

/* ---------- separar por visita ---------- */
const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function visits() { // nova visita: outro dia ou mais de 90 min sem fotos
  const res = [];
  for (const m of media.filter(m => m.cat !== 'tela' && !tagOf(m) && !queued(m)).sort(ORD.new)) {
    const v = res[res.length - 1], u = v && v[v.length - 1];
    if (u && u.date - m.date < 54e5 && new Date(u.date).toDateString() === new Date(m.date).toDateString()) v.push(m); else res.push([m]);
  }
  return res;
}
function pick(el) {
  const sel = scr.sel = scr.sel || new Set(), alvo = S.obras.find(o => o.id === scr.id), vs = visits();
  if (!vs.length) { el.innerHTML = head('Separar por visita', '') + '<div class="empty" style="margin:auto"><b>Nenhuma foto para separar</b>Todas já estão em alguma obra.</div>'; return on(el, { back }); }
  el.innerHTML = head(alvo ? 'Adicionar a ' + alvo.name : 'Separar por visita', 'Segure uma foto para ver de perto') + '<div class="body"></div><div class="foot"><button class="btn" data-a="go"></button></div>';
  const b = el.querySelector('.body'), btn = el.querySelector('.foot .btn');
  const foot = () => { btn.disabled = !sel.size; btn.textContent = !sel.size ? 'Nenhuma foto selecionada' : alvo ? `Adicionar ${itens(sel.size)}` : `Enviar ${itens(sel.size)} para uma obra`; };
  const end = document.createElement('div'); end.style.height = '1px'; b.append(end); let n = 0;
  const more = () => {
    let c = 0;
    while (n < vs.length && c < 150) {
      const v = vs[n++], s = document.createElement('section'), a = hora(v[v.length - 1].date), z = hora(v[0].date); c += v.length;
      s.innerHTML = `<div class="gh vh"><span><b>${dia(v[0].date)}</b><small>${a === z ? a : a + ' às ' + z} · ${itens(v.length)}</small></span><button></button></div>`;
      const t = s.querySelector('button'), mark = () => {
        t.textContent = v.every(m => sel.has(m.key)) ? 'Desmarcar' : 'Selecionar';
        s.querySelectorAll('.cell').forEach(x => { const y = sel.has(x.dataset.k); x.classList.toggle('sel', y); x.setAttribute('aria-pressed', y); }); foot();
      };
      t.onclick = () => { const all = v.every(m => sel.has(m.key)); v.forEach(m => all ? sel.delete(m.key) : sel.add(m.key)); mark(); };
      grid(s, v, m => { sel.has(m.key) ? sel.delete(m.key) : sel.add(m.key); mark(); }, b, mark);
      end.before(s); mark();
    }
  };
  more(); new IntersectionObserver(es => { if (es[0].isIntersecting) more(); }, { root: b, rootMargin: '900px' }).observe(end); foot();
  // Segurar abre a foto; o toque que vem ao soltar nao pode marcar.
  let hold, held = false, x0 = 0, y0 = 0;
  const stop = () => clearTimeout(hold);
  b.addEventListener('pointerdown', e => {
    held = false; x0 = e.clientX; y0 = e.clientY; stop(); const c = e.target.closest('.cell');
    if (c) hold = setTimeout(() => { held = true; const m = byKey.get(c.dataset.k); if (m) view(m, 'Fechar', 'alt', () => { }); }, 450);
  });
  b.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) b.addEventListener(ev, stop);
  b.addEventListener('click', e => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } }, true);
  b.addEventListener('contextmenu', e => e.preventDefault());
  const send = id => {
    const l = [...sel].map(k => byKey.get(k)).filter(Boolean); setTags(l, id); save(); scr.sel = new Set(); redraw();
    toast(`${itens(l.length)} em ${S.obras.find(o => o.id === id).name}.`);
  };
  on(el, { back, go() { if (!sel.size) return; alvo ? send(alvo.id) : chooseObra(send); } });
}
function setTags(l, id) {
  l.forEach(m => { S.tags[m.key] = [id, m.name, m.size]; delete S.queue[m.key]; delete S.kept[m.key]; });
  const o = S.obras.find(o => o.id === id); if (o) o.used = Date.now(); indexTags();
}

/* ---------- album da obra ---------- */
const nomePasta = o => o.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').replace(/\.{2,}/g, '.') || 'Sem nome';
const pasta = o => `Pictures/Obras/${nomePasta(o)}/`;
// Fotos do WhatsApp ficam onde estao: se mudassem de pasta, sumiriam das conversas.
const foraDoAlbum = o => obraList(o.id).filter(m => m.cat !== 'zap' && m.path.toLowerCase() !== pasta(o).toLowerCase());
function criarAlbum(o) {
  const l = foraDoAlbum(o); if (!l.length) return;
  confirmar(`Mover ${itens(l.length)} para o álbum “${nomePasta(o)}”?`,
    'Os arquivos saem da pasta atual e aparecem como um álbum na galeria. Se você faz backup das fotos, ative também essa pasta no app de backup. Fotos do WhatsApp ficam onde estão, para não sumirem das conversas.',
    'Mover para o álbum', () => {
      const k = foraDoAlbum(o).map(m => m.key); if (job || !k.length) return;
      job = { op: 'album', keys: k, done: 0, cur: [], pasta: pasta(o), nome: nomePasta(o) }; step();
    }, '');
}
function albumResult(ok, err) { // resposta ao pedido de permissao do Android
  const j = job;
  if (ok) return Android.move(JSON.stringify(j.cur), j.pasta);
  job = null;
  toast(err ? 'O Android recusou a operação: ' + err : j.done ? `${itens(j.done)} no álbum. O restante continua onde estava.` : 'Nada foi alterado.');
  scan();
}
function onMoved(n, err) {
  if (!job || job.op !== 'album') return scan();
  const j = job; j.done += n;
  if (!err && n >= j.cur.length && j.done < j.keys.length) return step();
  job = null;
  toast(err || j.done < j.keys.length ? `${num(j.done)} de ${itens(j.keys.length)} no álbum. O restante continua onde estava.${err ? ' Motivo: ' + err : ''}` : `${itens(j.done)} no álbum ${j.nome}.`);
  scan();
}
