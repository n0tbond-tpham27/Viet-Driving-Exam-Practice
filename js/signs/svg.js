// Procedural QCVN 41:2024 sign artwork as SVG strings. Pure (node + browser).
const RED = '#dc1018', BLUE = '#0b50a0', YEL = '#ffd100', BLK = '#111', WHT = '#fff';
const FONT = "font-family=\"'Roboto Condensed','Arial Narrow','Liberation Sans','DejaVu Sans',Arial,sans-serif\" font-weight=\"bold\"";

// ---------- primitives ----------
const P = (d, fill = BLK, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const S = (d, w, col = BLK, extra = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="miter" ${extra}/>`;
const R = (x, y, w, h, fill = BLK, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const C = (x, y, r, fill = BLK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const T = (x, y, s, str, fill = BLK, extra = '') => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" fill="${fill}" ${FONT} ${extra}>${str}</text>`;
const G = (x, y, s, inner, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${inner}</g>`;
const mirror = (inner) => `<g transform="scale(-1 1)">${inner}</g>`;
/** straight arrow from (x1,y1) to tip (x2,y2) */
function arrow(x1, y1, x2, y2, w, col = BLK, head = w * 2.3) {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, bx = x2 - ux * head, by = y2 - uy * head, hw = head * 0.65;
  return S(`M${x1} ${y1}L${bx + ux} ${by + uy}`, w, col) + P(`M${x2} ${y2}L${bx - uy * hw} ${by + ux * hw}L${bx + uy * hw} ${by - ux * hw}Z`, col);
}

// ---------- pictograms (centred on 0,0, about 100 units wide) ----------
const car = (col = BLK, gap = WHT) =>
  P('M-34-38Q-32-44-25-44H25Q32-44 34-38L42-8Q50-6 50 4V26H-50V4Q-50-6-42-8Z', col) + P('M-28-35H28L34-10Q0-14-34-10Z', gap) +
  R(-46, 24, 16, 16, col, 4) + R(30, 24, 16, 16, col, 4) + C(-35, 7, 7, gap) + C(35, 7, 7, gap) + R(-20, 3, 40, 4, gap) + R(-20, 12, 40, 4, gap);
const truck = (col = BLK, gap = WHT) =>
  R(-18, -32, 68, 48, col) + P('M-24-18H-40Q-44-18-46-12L-52 6V26H50V18H-24Z', col) + P('M-38-12H-28V2H-44Z', gap) +
  C(-32, 27, 13, col) + C(-32, 27, 5, gap) + C(14, 27, 13, col) + C(14, 27, 5, gap) + C(40, 27, 13, col) + C(40, 27, 5, gap);
const bus = (col = BLK, gap = WHT) =>
  R(-38, -46, 76, 76, col, 12) + R(-30, -34, 60, 30, gap, 3) + R(-16, -42, 32, 5, gap) + C(-24, 12, 7, gap) + C(24, 12, 7, gap) + R(-33, 28, 14, 14, col, 3) + R(19, 28, 14, 14, col, 3);
const wheel2 = (x, r, col) => S(`M${x - r} 22a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, 7, col);
const rider = (col) => C(3, -37, 10, col) + S('M-2-24L-12 2L10 6L12 26', 11, col) + S('M-3-18L16-4L26-6', 8, col);
const moto = (col = BLK) => wheel2(-33, 16, col) + wheel2(33, 16, col) + P('M-36 16L-20-2H8L20-16H28L22 0L34 22L18 22L6 14H-14L-20 24Z', col) + rider(col);
const moped = (col = BLK) => wheel2(-32, 15, col) + wheel2(32, 15, col) + S('M-32 22H4L22-14H32M32 22L24-6', 8, col) + R(-34, -2, 28, 9, col, 3) + R(-16, 4, 8, 18, col);
const bike = (col = BLK) => S('M-28 40a20 20 0 1 1 0.1 0M28 40a20 20 0 1 1 0.1 0', 6, col, 'transform="translate(0 -18)"') +
  S('M-28 2L-10-20H18L0 2ZM18-20L28 2M-10-20L-14-30M18-20L14-32H24M-20-30H-6', 6, col);
const cyclist = (col = BLK) => `<g transform="translate(0 8)">${bike(col)}</g>` + C(2, -42, 9, col) + S('M-12-22Q-8-34 2-30L14-20M-12-22L2-8L0 8', 8, col);
const person = (col = BLK) => C(6, -42, 10, col) + S('M2-29L-4 4L-20 40M-4 4L14 18L18 42M0-24L-18-10L-24 6M2-22L14-6L28-2', 10, col, 'stroke-linecap="round"');
const kids = (col = BLK) => G(-20, 0, 1, person(col)) + G(26, 12, 0.72, person(col));
const worker = (col = BLK) => G(-6, -6, 0.9, person(col)) + S('M6-8L36 34', 6, col) + P('M28 42Q40 14 56 42Z', col);
const cow = (col = BLK) => P('M-40-14Q-36-24-20-22H18L30-34L36-30L34-22L48-14L44-2L30-6L28 8V34H20L18 12H-10L-16 16V34H-24L-26 12L-36 4L-40 22H-45L-44-8Z', col);
const deer = (col = BLK) => P('M-38-2Q-30-12-10-10L12-12L22-36L34-38L42-28L30-24L26-4Q20 6 16 8L26 34H18L6 12H-18L-28 36H-36L-28 8Z', col) + S('M24-36L18-48M26-38L30-50M20-45L12-46', 4, col);
const plane = (col = BLK) => P('M0-44Q7-40 7-26V-10L46 12V22L7 10V28L18 38V44L0 39L-18 44V38L-7 28V10L-46 22V12L-7-10V-26Q-7-40 0-44Z', col);
const train = (col = BLK) => R(-30, -12, 34, 28, col) + R(4, -30, 26, 46, col) + R(10, -23, 14, 13, YEL) + R(-22, -30, 10, 20, col) + C(-18, 24, 10, col) + C(6, 24, 10, col) + C(26, 27, 7, col) + P('M-30 16L-46 26H-30Z', col);
const tram = (col = BLK) => R(-26, -24, 52, 58, col, 8) + R(-18, -15, 36, 20, YEL) + S('M-14-24L0-42L14-24M-16-42H16', 4, col) + C(-13, 19, 5, YEL) + C(13, 19, 5, YEL) + S('M-18 34L-28 48M18 34L28 48', 5, col);
const horn = (col = BLK) => P('M-46-10H-24L20-34V34L-24 10H-46Z', col) + R(20, -40, 9, 80, col, 3) + S('M38-18Q50 0 38 18M46-30Q64 0 46 30', 6, col);
const trafficLight = () => R(-18, -48, 36, 96, BLK, 8) + C(0, -29, 11, RED) + C(0, 0, 11, YEL) + C(0, 29, 11, '#169b47');

// Road-turn arrows, tails at y=+42
const aLeft = (c = BLK, w = 15) => S(`M18 44V0Q18-12 6-12H-8`, w, c) + P('M-42-12L-7-36V12Z', c);
const aRight = (c = BLK, w = 15) => mirror(aLeft(c, w));
const aUp = (c = BLK, w = 15) => arrow(0, 44, 0, -46, w, c, 34);
const aU = (c = BLK, w = 14) => S('M22 44V-10C22-44-20-44-20-10V6', w, c) + P('M-20 38L-42 4H2Z', c);

// ---------- bases ----------
const disc = (fill, ring, rw) => C(128, 128, 127, ring) + C(128, 128, 127 - rw, fill) ;
const prohib = (inner = '') => C(128, 128, 127, WHT) + C(128, 128, 125, RED) + C(128, 128, 92, WHT) + inner;
const slash = (col = RED, w = 17) => S('M62 62L194 194', w, col);
const slash2 = slash() + S('M194 62L62 194', 17, RED);
const no = (inner) => prohib(slash() + inner);
const cancel = (inner = '') => C(128, 128, 126, BLK) + C(128, 128, 119, WHT) + inner + [-28, -14, 0, 14, 28].map(o => S(`M${200 + o * 0.7} ${56 + o * 0.7}L${56 + o * 0.7} ${200 + o * 0.7}`, 5, BLK)).join('');
const mand = (inner) => C(128, 128, 127, WHT) + C(128, 128, 122, BLUE) + inner;
const tri = (inner) => P('M128 6Q137 6 142 15L252 206Q262 228 238 229H18Q-6 228 4 206L114 15Q119 6 128 6Z', RED) + P('M128 38L229 212H27Z', YEL) + inner;
const triDown = (inner = '') => `<g transform="translate(0 236) scale(1 -1)">${tri('')}</g>` + inner;
const at = (inner, s = 1, x = 128, y = 154) => G(x, y, s, inner);
const sq = (inner, w = 256, h = 256) => R(0, 0, w, h, WHT, 12) + R(6, 6, w - 12, h - 12, BLUE, 8) + inner;
const plate = (inner, w, h) => R(0, 0, w, h, BLK, 8) + R(5, 5, w - 10, h - 10, WHT, 5) + inner;
const whiteBox = (inner, y = 40, h = 176) => R(40, y, 176, h, WHT, 4) + inner;

const speedNum = (v) => T(128, v >= 100 ? 158 : 165, v >= 100 ? 90 : 108, v);
const tooth = (x, y) => arrow(x, y + 44, x, y - 44, 14, BLK, 32);
const junction = (d) => at(S(d, 17, BLK), 1, 128, 150);
const main207 = (side) => at(P('M-11 46V-22H-24L0-58L24-22H11V46Z') + side, 0.98, 128, 156);
const stAndrew = (double) => {
  const beam = (y, a) => G(128, y, 1, R(-122, -19, 244, 38, BLK, 4) + R(-116, -13, 232, 26, WHT, 2) + R(-116, -13, 50, 26, RED) + R(66, -13, 50, 26, RED), a);
  return beam(96, 26) + beam(96, -26) + (double ? G(128, 160, 1, S('M-100 40L0-8L100 40', 34, BLK) + S('M-96 38L0-8L96 38', 22, WHT), 0) : '');
};
const railDist = (n) => ({ w: 128, h: 320, body: R(0, 0, 128, 320, BLK, 8) + R(5, 5, 118, 310, WHT, 4) + Array.from({ length: n }, (_, i) => S(`M14 ${60 + i * 96 + (3 - n) * 48}L114 ${20 + i * 96 + (3 - n) * 48}`, 30, RED)).join('') });

// ---------- definitions: code -> body string | {w,h,body} ----------
const D = {
  'P.101': () => prohib(),
  'P.102': () => C(128, 128, 127, WHT) + C(128, 128, 125, RED) + R(38, 110, 180, 36, WHT),
  'P.103a': () => no(at(car(), 1.12, 128, 130)),
  'P.103b': () => no(G(128, 160, 0.82, car()) + G(132, 86, 0.62, aLeft(BLK, 18))),
  'P.103c': () => no(G(128, 160, 0.82, car()) + G(124, 86, 0.62, aRight(BLK, 18))),
  'P.104': () => no(at(moto(), 1.2, 128, 130)),
  'P.105': () => no(G(128, 100, 0.8, car()) + G(128, 171, 0.82, moto())),
  'P.106a': () => no(at(truck(), 1.25, 128, 128)),
  'P.107': () => no(G(100, 120, 0.82, bus()) + G(160, 150, 0.86, truck())),
  'P.107a': () => no(at(bus(), 1.15, 128, 128)),
  'P.110a': () => no(at(bike(), 1.4, 128, 128)),
  'P.111a': () => no(at(moped(), 1.4, 128, 122)),
  'P.112': () => no(at(person(), 1.35, 128, 130)),
  'P.115': () => prohib(T(128, 154, 78, '10t')),
  'P.117': () => prohib(P('M128 44L108 70H148ZM128 212L108 186H148Z') + T(128, 154, 70, '3,5m')),
  'P.118': () => prohib(P('M40 128L66 108V148ZM216 128L190 108V148Z') + T(128, 148, 56, '2,2m')),
  'P.119': () => prohib(G(128, 98, 0.8, truck()) + S('M62 150V180M194 150V180', 6) + arrow(128, 166, 64, 166, 6, BLK, 18) + arrow(128, 166, 192, 166, 6, BLK, 18) + T(128, 204, 36, '10m')),
  'P.121': () => prohib(G(90, 96, 0.55, car()) + G(166, 96, 0.55, car()) + arrow(128, 136, 72, 136, 6, BLK, 18) + arrow(128, 136, 184, 136, 6, BLK, 18) + T(128, 190, 50, '8m')),
  'P.123a': () => prohib(G(134, 128, 1.45, aLeft()) + slash()),
  'P.123b': () => prohib(G(122, 128, 1.45, aRight()) + slash()),
  'P.124a': () => prohib(G(128, 126, 1.45, aU()) + slash()),
  'P.124b': () => prohib(G(96, 122, 1.15, aU()) + G(158, 154, 0.75, car()) + slash()),
  'P.124c': () => prohib(G(92, 126, 1.05, aLeft()) + G(166, 130, 1.05, aU()) + slash()),
  'P.124d': () => prohib(G(90, 130, 1.05, aU()) + G(164, 126, 1.05, aRight()) + slash()),
  'P.125': () => prohib(G(92, 130, 0.7, car(RED)) + G(166, 130, 0.7, car(BLK))),
  'P.126': () => prohib(G(90, 130, 0.72, truck(RED)) + G(170, 132, 0.66, car(BLK))),
  'P.127': (v) => prohib(speedNum(v || 50)),
  'P.127a': (v) => prohib(T(128, 120, 68, v || 50) + P('M76 140H180Q172 196 128 198Q84 196 76 140Z', BLUE) + P('M138 150a20 20 0 1 0 8 32a17 17 0 1 1-8-32Z', WHT) + C(108, 160, 4, WHT) + C(100, 178, 3, WHT)),
  'P.128': () => no(at(horn(), 1.1, 122, 128)),
  'P.129': () => prohib(R(36, 122, 184, 12, BLK) + T(128, 108, 34, 'KIỂM TRA') + T(128, 178, 34, 'CONTROLE')),
  'P.130': () => disc(BLUE, RED, 26) + slash2,
  'P.131a': () => disc(BLUE, RED, 26) + slash(RED, 22),
  'P.131b': () => disc(BLUE, RED, 26) + R(118, 40, 20, 176, WHT) + slash(RED, 22),
  'P.131c': () => disc(BLUE, RED, 26) + R(96, 46, 20, 164, WHT) + R(140, 46, 20, 164, WHT) + slash(RED, 22),
  'P.132': () => prohib(arrow(100, 62, 100, 196, 22, BLK, 46) + arrow(158, 196, 158, 62, 16, RED, 40)),
  'DP.133': () => cancel(G(92, 130, 0.7, car('#999')) + G(166, 130, 0.7, car('#555'))),
  'DP.134': (v) => cancel(T(128, 165, 108, v || 50, '#999')),
  'DP.135': () => cancel(),

  'R.122': () => P('M75 1H181L255 75V181L181 255H75L1 181V75Z', WHT) + P('M78 8H178L248 78V178L178 248H78L8 178V78Z', RED) + T(128, 160, 92, 'STOP', WHT),
  'R.301a': () => mand(at(aUp(WHT, 30), 1.7, 128, 130)),
  'R.301b': () => mand(arrow(48, 128, 214, 128, 40, WHT, 76)),
  'R.301c': () => mand(arrow(208, 128, 42, 128, 40, WHT, 76)),
  'R.301d': () => mand(G(120, 130, 1.8, aRight(WHT, 22))),
  'R.301e': () => mand(G(136, 130, 1.8, aLeft(WHT, 22))),
  'R.301f': () => mand(arrow(96, 228, 96, 34, 24, WHT, 52) + S('M96 176V152Q96 136 114 136H170', 24, WHT) + P('M222 136L164 100V172Z', WHT)),
  'R.301g': () => mand(arrow(160, 228, 160, 34, 24, WHT, 52) + S('M160 176V152Q160 136 142 136H86', 24, WHT) + P('M34 136L92 100V172Z', WHT)),
  'R.301h': () => mand(S('M128 230V140M70 128H186', 26, WHT) + S('M128 150Q128 128 104 128M128 150Q128 128 152 128', 26, WHT) + P('M30 128L90 88V168ZM226 128L166 88V168Z', WHT)),
  'R.302a': () => mand(arrow(76, 76, 190, 190, 30, WHT, 66)),
  'R.302b': () => mand(arrow(180, 76, 66, 190, 30, WHT, 66)),
  'R.303': () => mand([0, 120, 240].map(a => G(128, 128, 1, S('M-64 24A68 68 0 0 1-30-61', 24, WHT) + P('M14-72L-34-90L-32-36Z', WHT), a)).join('')),
  'R.304': () => mand(at(bike(WHT), 1.55, 128, 128)),
  'R.305': () => mand(at(person(WHT), 1.6, 128, 130)),
  'R.306': (v) => mand(T(128, 165, 108, v || 30, WHT)),
  'R.307': (v) => mand(T(128, 165, 108, v || 30, WHT) + S('M200 56L56 200', 20, RED)),
  'R.403a': () => mand(at(car(WHT, BLUE), 1.45, 128, 126)),
  'R.403b': () => mand(G(128, 92, 0.9, car(WHT, BLUE)) + G(128, 172, 0.95, moto(WHT))),
  'R.420': () => resident(false),
  'R.421': () => resident(true),

  'W.201a': () => tri(at(S('M20 48V6Q20-8 8-18L-6-30', 17) + P('M-32-54L8-44L-24-12Z'), 1, 128, 152)),
  'W.201b': () => tri(at(mirror(S('M20 48V6Q20-8 8-18L-6-30', 17) + P('M-32-54L8-44L-24-12Z')), 1, 128, 152)),
  'W.202a': () => tri(at(S('M10 50V36Q10 24-4 16Q-18 8-12-6Q-6-16 6-24L12-30', 15) + P('M34-54L26-14L-2-42Z'), 0.95, 128, 152)),
  'W.202b': () => tri(at(mirror(S('M10 50V36Q10 24-4 16Q-18 8-12-6Q-6-16 6-24L12-30', 15) + P('M34-54L26-14L-2-42Z')), 0.95, 128, 152)),
  'W.203a': () => tri(at(S('M-32 46V26L-14 4V-44M32 46V26L14 4V-44', 12), 1, 128, 160)),
  'W.203b': () => tri(at(S('M-32 46V26L-14 4V-44M18 46V-44', 12), 1, 126, 160)),
  'W.203c': () => tri(at(S('M32 46V26L14 4V-44M-18 46V-44', 12), 1, 130, 160)),
  'W.204': () => tri(at(arrow(-20, -46, -20, 46, 13, BLK, 30) + arrow(20, 46, 20, -46, 13, BLK, 30), 1, 128, 156)),
  'W.205a': () => tri(junction('M0-48V48M-46 6H46')),
  'W.205b': () => tri(junction('M8-48V48M8 6H-44')),
  'W.205c': () => tri(junction('M-8-48V48M-8 6H44')),
  'W.205d': () => tri(junction('M-48-4H48M0-4V48')),
  'W.206': () => tri(at([0, 120, 240].map(a => G(0, 0, 0.62, S('M-55 22A59 59 0 0 1-26-53', 22) + P('M14-62L-30-80L-28-28Z'), a)).join(''), 1, 128, 154)),
  'W.207a': () => tri(main207(S('M-40 4H40', 10))),
  'W.207b': () => tri(main207(S('M0 4H40', 10))),
  'W.207c': () => tri(main207(S('M0 4H-40', 10))),
  'W.208': () => triDown(),
  'W.209': () => tri(at(trafficLight(), 0.95, 128, 152)),
  'W.210': () => tri(at(S('M-46-6H46M-46 22H46M-36-26V40M-12-26V40M12-26V40M36-26V40', 8), 1, 128, 154)),
  'W.211a': () => tri(at(train(), 1.05, 128, 160)),
  'W.211b': () => tri(at(tram(), 0.9, 128, 154)),
  'W.215a': () => tri(at(P('M-52 46V-30H-22L-8-14L-20 4L-4 20L-14 46Z') + S('M-10 40Q4 30 16 40T46 40', 6) + G(20, -6, 0.5, car(BLK, YEL), 38), 1, 128, 155)),
  'W.219': () => tri(at(P('M-58 40H52V34L-58-12Z') + G(8, -12, 0.55, car(BLK, YEL), 23) + T(16, 34, 22, '10%', YEL), 1, 128, 160)),
  'W.220': () => tri(at(P('M58 40H-52V34L58-12Z') + G(-8, -12, 0.55, car(BLK, YEL), -23) + T(-16, 34, 22, '10%', YEL), 1, 128, 160)),
  'W.221a': () => tri(at(P('M-56 24H-42Q-30-6-18 24Q-8 40 2 24Q16-6 30 24H56V38H-56Z'), 1, 128, 160)),
  'W.221b': () => tri(at(P('M-56 24H-34Q0-22 34 24H56V38H-56Z'), 1, 128, 160)),
  'W.222a': () => tri(at(G(0, -20, 0.62, car(BLK, YEL), -12) + S('M-18 2Q-36 14-20 28T-28 48M18-6Q4 10 20 22T12 48', 7), 1, 128, 160)),
  'W.224': () => tri(at(G(4, -6, 0.82, person()) + S('M-52 36H52', 4) + [-42, -20, 2, 24].map(x => P(`M${x} 40H${x + 12}L${x + 8} 52H${x - 4}Z`)).join(''), 1, 128, 152)),
  'W.225': () => tri(at(kids(), 0.82, 128, 164)),
  'W.226': () => tri(at(cyclist(), 0.95, 128, 160)),
  'W.227': () => tri(at(worker(), 0.92, 128, 164)),
  'W.230': () => tri(at(cow(), 1.05, 128, 160)),
  'W.231': () => tri(at(deer(), 1.02, 128, 160)),
  'W.233': () => tri(R(119, 90, 18, 72, BLK, 8) + C(128, 188, 12)),
  'W.234': () => tri(at(arrow(0, 8, -54, 8, 13, BLK, 28) + arrow(0, 8, 54, 8, 13, BLK, 28) + S('M0 8V48M0 8V-46', 13), 0.95, 128, 156)),
  'W.235': () => tri(at(arrow(-28, -48, -28, 48, 11, BLK, 26) + arrow(28, 48, 28, -48, 11, BLK, 26) + P('M0-22Q14 0 0 34Q-14 0 0-22Z'), 1, 128, 156)),
  'W.240': () => tri(at(P('M-54 42V-4Q-48-40 0-42Q48-40 54-4V42H30V6Q26-18 0-18Q-26-18-30 6V42Z'), 0.95, 128, 160)),
  'W.245a': () => tri(T(128, 168, 46, 'ĐI') + T(128, 205, 40, 'CHẬM')),
  'W.246a': () => tri(at(arrow(0, 46, -34, -30, 12, BLK, 28) + arrow(0, 46, 34, -30, 12, BLK, 28) + R(-9, -26, 18, 30), 1, 128, 158)),
  'W.247': () => tri(at(truck(BLK, YEL), 0.82, 128, 168) + R(119, 78, 18, 40, BLK, 6) + C(128, 130, 8)),
  'W.242a': () => ({ w: 256, h: 196, body: stAndrew(false) }),
  'W.242b': () => ({ w: 256, h: 232, body: stAndrew(true) }),
  'W.243a': () => railDist(3),
  'W.243b': () => railDist(2),
  'W.243c': () => railDist(1),

  'I.401': () => G(128, 128, 1, R(-90, -90, 180, 180, BLK, 8) + R(-84, -84, 168, 168, WHT, 5) + R(-62, -62, 124, 124, YEL), 45),
  'I.402': () => D['I.401']() + [-24, -8, 8, 24].map(o => S(`M${176 + o} ${80 + o}L${80 + o} ${176 + o}`, 6, BLK)).join(''),
  'I.405a': () => sq(R(100, 70, 56, 166, WHT) + R(140, 96, 70, 46, WHT) + R(192, 82, 26, 74, RED)),
  'I.405b': () => sq(R(100, 70, 56, 166, WHT) + R(46, 96, 70, 46, WHT) + R(38, 82, 26, 74, RED)),
  'I.405c': () => sq(R(100, 60, 56, 176, WHT) + R(66, 46, 124, 34, RED)),
  'I.407a': () => sq(arrow(128, 224, 128, 28, 40, WHT, 82)),
  'I.407b': () => ({ w: 320, h: 160, body: sq(arrow(30, 80, 292, 80, 40, WHT, 76), 320, 160) }),
  'I.407c': () => ({ w: 320, h: 160, body: sq(arrow(290, 80, 28, 80, 40, WHT, 76), 320, 160) }),
  'I.408': () => sq(T(128, 190, 180, 'P', WHT)),
  'I.409': () => sq(whiteBox(G(128, 132, 1.55, aU(BLK, 16)))),
  'I.423a': () => sq(P('M128 26L234 214H22Z', WHT) + at(person(), 1, 124, 152) + [56, 90, 124, 158, 192].map(x => P(`M${x} 196H${x + 18}L${x + 14} 210H${x - 4}Z`)).join('')),
  'I.423b': () => sq(P('M128 26L234 214H22Z', WHT) + mirrorAt(at(person(), 1, 124, 152)) + [56, 90, 124, 158, 192].map(x => P(`M${x} 196H${x + 18}L${x + 14} 210H${x - 4}Z`)).join('')),
  'I.425': () => sq(whiteBox(R(108, 62, 40, 132, BLUE) + R(62, 108, 132, 40, BLUE))),
  'I.427a': () => sq(whiteBox(G(128, 128, 1, R(-12, -34, 24, 100, BLK, 10) + C(0, -40, 34) + R(-11, -80, 22, 44, WHT), 45))),
  'I.428': () => sq(whiteBox(R(80, 70, 68, 122, BLK, 6) + R(90, 82, 48, 34, WHT) + R(68, 188, 92, 14) + S('M148 110H166V166Q166 178 176 178T186 166V100L164 76', 9))),
  'I.434a': () => sq(whiteBox(at(bus(), 1.6, 128, 130))),
  'I.436': () => sq(whiteBox(T(128, 152, 66, 'CSGT'))),

  'S.501': () => ({ w: 320, h: 128, body: plate(arrow(66, 106, 66, 22, 14, BLK, 30) + T(200, 90, 68, '200m'), 320, 128) }),
  'S.502': () => ({ w: 256, h: 128, body: plate(T(128, 90, 72, '100m'), 256, 128) }),
  'S.503a': () => ({ w: 128, h: 192, body: plate(arrow(64, 172, 64, 18, 22, BLK, 48), 128, 192) }),
  'S.503b': () => ({ w: 128, h: 192, body: plate(arrow(64, 20, 64, 174, 22, BLK, 48), 128, 192) }),
  'S.503c': () => ({ w: 128, h: 192, body: plate(arrow(64, 96, 64, 16, 20, BLK, 40) + arrow(64, 96, 64, 176, 20, BLK, 40), 128, 192) }),
  'S.503d': () => ({ w: 256, h: 128, body: plate(arrow(20, 64, 236, 64, 24, BLK, 56), 256, 128) }),
  'S.503e': () => ({ w: 256, h: 128, body: plate(arrow(236, 64, 20, 64, 24, BLK, 56), 256, 128) }),
  'S.503f': () => ({ w: 256, h: 128, body: plate(arrow(128, 64, 240, 64, 22, BLK, 48) + arrow(128, 64, 16, 64, 22, BLK, 48), 256, 128) }),
  'S.508a': () => ({ w: 320, h: 128, body: plate(T(160, 88, 62, '6h - 9h'), 320, 128) }),
};
function mirrorAt(inner) { return `<g transform="translate(248 0) scale(-1 1)">${inner}</g>`; }
function resident(end) {
  return { w: 320, h: 192, body: R(0, 0, 320, 192, BLK, 10) + R(6, 6, 308, 180, WHT, 6) +
    P('M26 162V102L52 80L78 102V162ZM86 162V44H134V162ZM142 162V88H188V70L206 56L224 70V162ZM232 162V60H258V34H268V60H294V162Z') +
    [96, 116].map(x => [56, 80, 104, 128].map(y => R(x, y, 10, 12, WHT)).join('')).join('') + [242, 270].map(x => [72, 98, 124].map(y => R(x, y, 12, 14, WHT)).join('')).join('') + R(18, 162, 284, 8) +
    (end ? S('M292 14L28 178', 16, RED) : '') };
}

export const DRAWABLE = Object.keys(D);
/** -> {w,h,svg} or null */
export function signArt(code, value) {
  const f = D[code]; if (!f) return null;
  const r = f(value != null ? Math.round(+value) || undefined : undefined);
  const a = typeof r === 'string' ? { w: 256, h: 256, body: r } : r;
  return { w: a.w, h: a.h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${a.w} ${a.h}" width="${a.w}" height="${a.h}">${a.body}</svg>` };
}

// R.411 lane-direction board, built per instance from "left|through|through;right"
export function laneBoardArt(text) {
  const lanes = String(text || 'through').split('|').slice(0, 6).map(s => s.split(';'));
  const lw = 150, w = lanes.length * lw + 20, h = 240;
  let body = R(0, 0, w, h, WHT, 14) + R(7, 7, w - 14, h - 14, BLUE, 10);
  lanes.forEach((dirs, i) => {
    const cx = 10 + lw * i + lw / 2, has = (d) => dirs.includes(d);
    const only = dirs.length === 1;
    let g = '';
    if (has('through')) g += arrow(0, 92, 0, -96, 18, WHT, 40);
    if (has('left')) g += only ? S('M20 92V0Q20-24-4-24H-10', 18, WHT) + P('M-56-24L-14-54V6Z', WHT) : S('M0 92V44Q0 24-20 24H-24', 18, WHT) + P('M-62 24L-24-4V52Z', WHT);
    if (has('right')) g += only ? S('M-20 92V0Q-20-24 4-24H10', 18, WHT) + P('M56-24L14-54V6Z', WHT) : S('M0 92V44Q0 24 20 24H24', 18, WHT) + P('M62 24L24-4V52Z', WHT);
    if (has('uturn')) g += S(only ? 'M24 92V-40C24-88-30-88-30-40V-8' : 'M0 92V10C0-22-40-22-40 10V22', 17, WHT) + P(only ? 'M-30 34L-58-10H-2Z' : 'M-40 62L-64 22H-16Z', WHT);
    body += G(cx, 120, 1, g);
    if (i) body += S(`M${10 + lw * i} 24V${h - 24}`, 5, WHT, 'stroke-dasharray="20 14"');
  });
  return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>` };
}
