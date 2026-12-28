'use strict';
/* Compara fotos so com calculo de imagem, dentro do aparelho. Nao entende o conteudo:
   nao sabe quem esta na foto nem se alguem piscou. */
const Sim = (() => {
  const V = 1; // mude quando o calculo mudar, para refazer a analise
  function pixels(img, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }
  function gray(d) {
    const g = new Float32Array(d.length / 4);
    for (let i = 0, j = 0; i < d.length; i += 4) g[j++] = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
    return g;
  }
  function load(url) {
    return new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; });
  }
  // Papel com texto: paginas e notas parecidas entre si nao sao repeticao.
  function isDoc(img) {
    const k = 256 / Math.max(img.naturalWidth, img.naturalHeight), w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k));
    const d = pixels(img, w, h), g = gray(d), s = Float32Array.from(g).sort(), top = s[Math.floor(s.length * .9)];
    let paper = 0, ink = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, gg, b), sat = mx ? (mx - Math.min(r, gg, b)) / mx : 0;
      const lap = Math.max(Math.abs(g[i - 1] + g[i + 1] - 2 * g[i]), Math.abs(g[i - w] + g[i + w] - 2 * g[i]));
      if (g[i] > top * .72 && sat < .28 && lap < top * .05) paper++; // papel liso
      if (lap > top * .1) ink++;                                       // tracos finos
    }
    let tiles = 0; const T = 12;
    for (let ty = 0; ty < T; ty++) for (let tx = 0; tx < T; tx++) {
      const v = [];
      for (let y = Math.floor(ty * h / T); y < Math.floor((ty + 1) * h / T); y++) for (let x = Math.floor(tx * w / T); x < Math.floor((tx + 1) * w / T); x++) v.push(g[y * w + x]);
      v.sort((p, q) => p - q); if (v[Math.floor(v.length * .85)] > top * .85) tiles++;
    }
    const n = (w - 2) * (h - 2);
    return top > 90 && paper / n > .2 && ink / n > .22 && tiles / (T * T) > .5;
  }
  /* Assinatura curta: hash de 64 bits + cores 3x3 + proporcao. '-' = fora da comparacao. */
  function feature(img) {
    const g = gray(pixels(img, 9, 8)); let mean = 0, sd = 0;
    for (const v of g) mean += v / 72; for (const v of g) sd += (v - mean) ** 2 / 72;
    if (Math.sqrt(sd) < 6 || isDoc(img)) return '-';
    let hash = '';
    for (let y = 0; y < 8; y++) { let b = 0; for (let x = 0; x < 8; x++) b = b << 1 | (g[y * 9 + x] < g[y * 9 + x + 1] ? 1 : 0); hash += b.toString(16).padStart(2, '0'); }
    const c = pixels(img, 3, 3); let col = '';
    for (let i = 0; i < 36; i++) if (i % 4 < 3) col += (c[i] >> 4).toString(16);
    return hash + col + Math.round(100 * Math.log2(img.naturalWidth / img.naturalHeight) + 500).toString(36).padStart(2, '0');
  }
  const pop = n => { n -= n >>> 1 & 0x55555555; n = (n & 0x33333333) + (n >>> 2 & 0x33333333); return (n + (n >>> 4) & 0x0f0f0f0f) * 0x01010101 >>> 24; };
  function parse(f) {
    return { a: parseInt(f.slice(0, 8), 16) | 0, b: parseInt(f.slice(8, 16), 16) | 0, c: [...f.slice(16, 43)].map(x => parseInt(x, 16)), r: parseInt(f.slice(43), 36), bands: [0, 4, 8, 12].map(i => i + f.slice(i, i + 4)) };
  }
  const ham = (p, q) => pop(p.a ^ q.a) + pop(p.b ^ q.b);
  function color(p, q) { // ignora mudanca geral de brilho
    let m = 0, s = 0; for (let i = 0; i < 27; i++) m += (p.c[i] - q.c[i]) / 27;
    for (let i = 0; i < 27; i++) s += Math.abs(p.c[i] - q.c[i] - m); return s / 27;
  }
  const near = (p, q) => Math.abs(p.r - q.r) <= 6 && ham(p, q) <= 22 && color(p, q) <= 1.5;
  const same = (p, q) => Math.abs(p.r - q.r) <= 6 && ham(p, q) <= 4 && color(p, q) <= 1;
  /* Quanto as duas imagens coincidem (0 a 1), tolerando a mao ter se mexido um pouco. */
  const N = 32, M = 4;
  const fine = img => gray(pixels(img, N, N));
  function match(p, q) {
    let best = -1;
    for (let dy = -M; dy <= M; dy++) for (let dx = -M; dx <= M; dx++) {
      let n = 0, sp = 0, sq = 0, pp = 0, qq = 0, pq = 0;
      for (let y = Math.max(0, dy); y < Math.min(N, N + dy); y++) for (let x = Math.max(0, dx); x < Math.min(N, N + dx); x++) {
        const a = p[y * N + x], b = q[(y - dy) * N + x - dx]; n++; sp += a; sq += b; pp += a * a; qq += b * b; pq += a * b;
      }
      const v = (pq - sp * sq / n) / Math.sqrt(Math.max(1, (pp - sp * sp / n) * (qq - sq * sq / n)));
      if (v > best) best = v;
    }
    return best;
  }
  /* [nitidez (log), parte estourada ou apagada] */
  function quality(img) {
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(24, Math.round(img.naturalWidth * k)), h = Math.max(24, Math.round(img.naturalHeight * k));
    const g = gray(pixels(img, w, h)), T = 8, tiles = []; let clip = 0;
    for (const v of g) if (v > 251 || v < 5) clip++;
    for (let ty = 0; ty < T; ty++) for (let tx = 0; tx < T; tx++) {
      const x0 = Math.max(1, Math.floor(tx * w / T)), x1 = Math.min(w - 1, Math.floor((tx + 1) * w / T)), y0 = Math.max(1, Math.floor(ty * h / T)), y1 = Math.min(h - 1, Math.floor((ty + 1) * h / T));
      let n = 0, s = 0, ss = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x, l = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i]; n++; s += l; ss += l * l; }
      if (n) tiles.push(ss / n - (s / n) ** 2);
    }
    tiles.sort((a, b) => b - a); const t = tiles.slice(0, 16);
    return [Math.log(1 + t.reduce((a, b) => a + b, 0) / t.length), clip / g.length];
  }
  /* 0 normal, 1 borrada, 2 escura, 3 estourada. So acusa quando nem a parte mais nitida da foto tem detalhe
     fino, entao fundo desfocado de proposito nao conta. */
  function defect(img) {
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(24, Math.round(img.naturalWidth * k)), h = Math.max(24, Math.round(img.naturalHeight * k));
    const g = gray(pixels(img, w, h)), s = Float32Array.from(g).sort();
    if (s[Math.floor(s.length * .95)] < 40) return 2;
    if (s[Math.floor(s.length * .3)] >= 250) return isDoc(img) ? 0 : 3;
    const T = 8, all = [], dir = [], off = [1, w, w + 1, w - 1];
    for (let ty = 0; ty < T; ty++) for (let tx = 0; tx < T; tx++) {
      const x0 = Math.max(1, Math.floor(tx * w / T)), x1 = Math.min(w - 1, Math.floor((tx + 1) * w / T)), y0 = Math.max(1, Math.floor(ty * h / T)), y1 = Math.min(h - 1, Math.floor((ty + 1) * h / T));
      const L = [0, 0, 0, 0], G = [0, 0, 0, 0]; let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * w + x, c = 2 * g[i]; n++;
        for (let d = 0; d < 4; d++) { const o = off[d], a = g[i - o], b = g[i + o]; L[d] += (a + b - c) ** 2; G[d] += (b - a) ** 2 / 4; }
      }
      // Tremor apaga o detalhe em uma direcao so, por isso olha tambem a pior das quatro.
      if ((G[0] + G[1]) / n > 6) { all.push((L[0] + L[1]) / (G[0] + G[1])); dir.push(Math.min(...L.map((l, d) => l / (G[d] + 1)))); }
    }
    if (all.length < 8) return 0; // pouca textura para julgar
    const top = v => v.sort((a, b) => b - a)[Math.floor(v.length * .1)];
    return top(all) < .6 || top(dir) < .7 ? 1 : 0;
  }
  return { V, load, isDoc, defect, feature, parse, near, same, fine, match, quality, ham, color, NEAR: .7, SAME: .97 };
})();
