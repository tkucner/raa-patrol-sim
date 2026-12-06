/* Patrol Unit Simulator: sensor views (what each sensor returns, seen from its platform).
   Shared by the classroom client and the single-file version. Needs window.SimCore.
   Each view is drawn procedurally: a scene in metres, rendered, reduced to the sensor's own resolution and scaled
   back up (blur), then sensor noise, weather and the detector's box. Thermal paints a temperature per part
   (white-hot): engine bay, exhaust and moving tyres are hot, the body near air temperature, glass reads cold. */
(function (root) {
'use strict';
var C = root.SimCore;
var CAPTION = { camera: 'Shape and colour, if there is light. Cannot see heat.', thermal: 'Heat only. Shows that something is warm, not what it is.',
  lidar: 'Exact shape and distance as points. No colour, no heat.', radar: 'Something is there, and whether it moves. Not what it is.',
  acoustic: 'A sound and roughly where it came from. No position, no shape.' };
var VIEWPOINT = { eye: 'eye level', mast: 'from the mast, about 10 m up', oblique: 'from the drone, low and angled', nadir: 'from the drone, high and looking down' };
function vrng(seed) { var a = seed >>> 0; return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
function viewMode(o) { if (o.platform === 'drone') return o.alt === 'low' ? 'oblique' : 'nadir'; if (o.platform === 'mast') return 'mast'; return 'eye'; }
function cl01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

/* ---------- paint: the same drawing code serves camera colours, thermal temperatures and the lidar mask ---------- */
var CAM = { sky: '#9fc4e3', sky2: '#e4edf3', far: '#4e5f3c', grass: '#7c8752', grass2: '#99945f', dirt: '#8f7d5f', road: '#85857f',
  treeD: '#3b4e2c', treeL: '#66804b', wall: '#8d837a', roof: '#6c6560', roof2: '#7f7871', field1: '#8e995b', field2: '#a99f6b',
  skin: '#b88b6b', hair: '#2a2119', torso: '#535e40', legs: '#3a3f42', shoe: '#1c1c1c', pack: '#474c36',
  body: '#5b6770', engine: '#5b6770', glass: '#1b242c', tyre: '#141414', rim: '#7c8083', light: '#e9e5d2', tail: '#8e1d1d', trim: '#1d1d1d', exhaust: '#2b2b2b',
  fur: '#8b5c36', belly: '#c9a87f', nose: '#1a1a1a', box: '#8b8d8f', vent: '#3c3e40', grille: '#5c5f62',
  rub1: '#8c8173', rub2: '#6e655b', rub3: '#a79b89', plank: '#7a5a3a', sheet: '#a8aeb3', sheet2: '#d8dde1' };
var CARS = ['#5b6770', '#8f928e', '#2d3943', '#6e5b44', '#bdbeb9', '#5b3c37', '#3f4a36'];
function temps(o) {
  var mv = !!o.moving, hot = o.weather === 'heat';
  return { sky: 0.03, sky2: 0.1, far: 0.24, grass: 0.28, grass2: 0.3, dirt: 0.33, road: 0.37, treeD: 0.21, treeL: 0.25, wall: 0.33, roof: 0.42, roof2: 0.45, field1: 0.29, field2: 0.32,
    skin: 0.97, hair: 0.6, torso: 0.7, legs: 0.64, shoe: 0.45, pack: 0.4,
    body: mv ? 0.37 : 0.33, engine: mv ? 0.93 : 0.55, glass: 0.13, tyre: mv ? 0.68 : 0.4, rim: mv ? 0.78 : 0.43, light: 0.48, tail: 0.48, trim: mv ? 0.55 : 0.38, exhaust: mv ? 1 : 0.6,
    fur: 0.58, belly: 0.68, nose: 0.85, box: 0.55, vent: 0.97, grille: 0.86,
    rub1: hot ? 0.7 : 0.34, rub2: hot ? 0.66 : 0.31, rub3: hot ? 0.72 : 0.36, plank: hot ? 0.6 : 0.33, sheet: hot ? 0.85 : 0.1, sheet2: hot ? 0.9 : 0.12 };
}
var TW = { clear: { bg: 0.28, gain: 1 }, night: { bg: 0.13, gain: 1.15 }, heat: { bg: 0.58, gain: 0.35 }, rain: { bg: 0.32, gain: 0.45 }, dust: { bg: 0.3, gain: 0.6 } };
function hexRgb(hx) { var n = parseInt(hx.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function painter(kind, o, r) {
  var f;
  if (kind === 'mask') f = function () { return '#fff'; };
  else if (kind === 'camera') {
    var pal = Object.assign({}, CAM), cache = {}; if (r) pal.body = pal.engine = CARS[Math.floor(r() * CARS.length)];
    f = function (name, j) { var c = cache[name] || (cache[name] = hexRgb(pal[name] || '#888888')), s = 1 + (j || 0) * 0.35; return 'rgb(' + (cl01(c[0] / 255 * s) * 255 | 0) + ',' + (cl01(c[1] / 255 * s) * 255 | 0) + ',' + (cl01(c[2] / 255 * s) * 255 | 0) + ')'; };
  } else {
    var T = temps(o), wt = TW[o.weather] || TW.clear;
    f = function (name, j) { var t = T[name] != null ? T[name] : 0.3; t = wt.bg + (t - 0.28) * wt.gain + (j || 0) * 0.04; var v = cl01(t) * 255 | 0; return 'rgb(' + v + ',' + v + ',' + v + ')'; };
  }
  f.kind = kind; return f;
}
function clear(c) { return c.indexOf('rgb(') === 0 ? c.replace('rgb(', 'rgba(').replace(')', ',0)') : 'rgba(255,255,255,0)'; }

/* ---------- drawing helpers (local metres, y up) ---------- */
function poly(g, p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath(); }
function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot || 0, 0, Math.PI * 2); }
function fP(g, col, n, p, j) { g.fillStyle = col(n, j); poly(g, p); g.fill(); }
function fE(g, col, n, x, y, rx, ry, rot, j) { g.fillStyle = col(n, j); ell(g, x, y, rx, ry, rot); g.fill(); }
function limb(g, col, n, p, wd, j) { g.strokeStyle = col(n, j); g.lineWidth = wd; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.stroke(); }
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }
function glow(g, col, n, x, y, rx, ry, a) { if (col.kind !== 'thermal') return; var c = col(n), gg = g.createRadialGradient(x, y, 0, x, y, rx); gg.addColorStop(0, c); gg.addColorStop(1, clear(c)); g.save(); g.globalAlpha = a; g.fillStyle = gg; g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore(); }

/* ---------- targets, side view: origin at the ground under the target, x forward ---------- */
function personSide(g, col) {
  limb(g, col, 'torso', [[0.01, 1.41], [0.13, 1.16], [0.21, 0.95]], 0.085, -0.15);
  fE(g, col, 'skin', 0.215, 0.93, 0.045, 0.05, 0, -0.1);
  limb(g, col, 'legs', [[-0.02, 0.9], [-0.08, 0.5], [-0.19, 0.12]], 0.13, -0.15);
  fE(g, col, 'shoe', -0.15, 0.06, 0.13, 0.05, 0.25);
  limb(g, col, 'legs', [[0.03, 0.9], [0.13, 0.5], [0.2, 0.1]], 0.14);
  fE(g, col, 'shoe', 0.27, 0.05, 0.13, 0.05);
  rrect(g, -0.29, 1.0, 0.18, 0.43, 0.05); g.fillStyle = col('pack'); g.fill();
  g.beginPath(); g.moveTo(-0.12, 0.88); g.bezierCurveTo(-0.17, 1.1, -0.16, 1.32, -0.1, 1.46); g.quadraticCurveTo(0, 1.53, 0.1, 1.46);
  g.bezierCurveTo(0.15, 1.3, 0.15, 1.06, 0.12, 0.88); g.closePath(); g.fillStyle = col('torso'); g.fill();
  fP(g, col, 'legs', [[-0.13, 0.86], [0.13, 0.86], [0.13, 0.92], [-0.13, 0.92]], -0.3);
  fP(g, col, 'skin', [[-0.035, 1.46], [0.045, 1.46], [0.045, 1.55], [-0.035, 1.55]], -0.1);
  fE(g, col, 'skin', 0.025, 1.645, 0.095, 0.115);
  g.beginPath(); g.ellipse(0.0, 1.67, 0.12, 0.1, 0, 0.15, Math.PI - 0.05); g.closePath(); g.fillStyle = col('hair'); g.fill();
  limb(g, col, 'torso', [[-0.03, 1.42], [-0.11, 1.14], [-0.06, 0.9]], 0.09);
  fE(g, col, 'skin', -0.055, 0.88, 0.045, 0.05);
}
function vehicleSide(g, col, o) {
  function arch(x0) { var p = [], r = 0.47; for (var a = Math.PI; a >= -1e-6; a -= Math.PI / 12) p.push([x0 + r * Math.cos(a), 0.34 + r * Math.sin(a)]); return p; }
  var body = [[2.3, 0.3], [2.37, 0.58], [2.27, 0.86], [1.0, 0.99], [0.42, 1.5], [-1.55, 1.54], [-2.08, 1.13], [-2.33, 1.02], [-2.36, 0.36], [-2.12, 0.3]].concat(arch(-1.45), arch(1.45));
  if (col.kind === 'thermal' && o.moving) glow(g, col, 'exhaust', -2.65, 0.35, 0.6, 0.25, 0.55);
  poly(g, body); g.fillStyle = col('body'); g.fill();
  g.save(); poly(g, body); g.clip();
  var eg = g.createRadialGradient(1.75, 0.74, 0.05, 1.7, 0.72, 1.1); eg.addColorStop(0, col('engine')); eg.addColorStop(1, col('body')); g.fillStyle = eg; g.fillRect(0.6, 0.2, 1.9, 0.9);
  g.fillStyle = col('body', -0.3); g.fillRect(-2.5, 0.26, 5, 0.17);
  if (col.kind === 'camera') { var sh = g.createLinearGradient(0, 1.55, 0, 0.3); sh.addColorStop(0, 'rgba(255,255,255,.2)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = sh; g.fillRect(-2.5, 0.2, 5, 1.4); }
  g.restore();
  fP(g, col, 'glass', [[0.86, 1.0], [0.4, 1.44], [-0.5, 1.47], [-0.5, 1.0]]);
  fP(g, col, 'glass', [[-0.62, 1.0], [-0.62, 1.47], [-1.5, 1.49], [-1.98, 1.07]]);
  if (col.kind === 'camera') { g.fillStyle = 'rgba(220,235,245,.25)'; poly(g, [[0.55, 1.0], [0.8, 1.0], [0.22, 1.45], [0.02, 1.46]]); g.fill(); poly(g, [[-0.95, 1.0], [-0.8, 1.0], [-1.12, 1.48], [-1.27, 1.48]]); g.fill(); }
  g.strokeStyle = col('trim'); g.lineWidth = 0.025; g.beginPath(); g.moveTo(0.9, 0.44); g.lineTo(0.88, 0.99); g.moveTo(-0.56, 0.44); g.lineTo(-0.56, 1.0); g.moveTo(-1.99, 0.62); g.lineTo(-1.99, 1.05); g.stroke();
  fP(g, col, 'trim', [[0.55, 0.85], [0.72, 0.85], [0.72, 0.81], [0.55, 0.81]]); fP(g, col, 'trim', [[-0.95, 0.85], [-0.78, 0.85], [-0.78, 0.81], [-0.95, 0.81]]);
  fP(g, col, 'light', [[2.12, 0.8], [2.3, 0.79], [2.33, 0.66], [2.14, 0.68]]);
  fP(g, col, 'tail', [[-2.35, 0.98], [-2.26, 0.98], [-2.26, 0.78], [-2.37, 0.78]]);
  fP(g, col, 'trim', [[1.98, 0.28], [2.4, 0.28], [2.39, 0.44], [1.98, 0.44]]); fP(g, col, 'trim', [[-2.4, 0.28], [-2.0, 0.28], [-2.0, 0.44], [-2.39, 0.44]]);
  fP(g, col, 'body', [[0.8, 1.01], [0.95, 1.13], [0.72, 1.15], [0.68, 1.03]], -0.25);
  [-1.45, 1.45].forEach(function (x0) {
    fE(g, col, 'tyre', x0, 0.34, 0.35, 0.35); fE(g, col, 'rim', x0, 0.34, 0.2, 0.2); fE(g, col, 'trim', x0, 0.34, 0.06, 0.06);
    if (col.kind === 'camera') { g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 0.03; for (var s = 0; s < 5; s++) { var a = s * 1.2566; g.beginPath(); g.moveTo(x0, 0.34); g.lineTo(x0 + Math.cos(a) * 0.19, 0.34 + Math.sin(a) * 0.19); g.stroke(); } }
  });
  fE(g, col, 'exhaust', -2.3, 0.27, 0.07, 0.035);
}
function animalSide(g, col) {
  [[[0.33, 0.56], [0.37, 0.28], [0.34, 0]], [[0.21, 0.56], [0.19, 0.28], [0.24, 0.01]], [[-0.3, 0.56], [-0.37, 0.3], [-0.31, 0]], [[-0.4, 0.56], [-0.43, 0.3], [-0.46, 0.02]]]
    .forEach(function (p, i) { limb(g, col, 'fur', p, 0.055, i % 2 ? -0.2 : 0); });
  fE(g, col, 'fur', 0, 0.67, 0.48, 0.19);
  fE(g, col, 'belly', 0.02, 0.57, 0.36, 0.08);
  fP(g, col, 'fur', [[0.28, 0.72], [0.46, 1.0], [0.57, 0.97], [0.46, 0.62]]);
  fE(g, col, 'fur', 0.61, 1.0, 0.13, 0.065, -0.35);
  fE(g, col, 'nose', 0.72, 0.955, 0.03, 0.025);
  fP(g, col, 'fur', [[0.52, 1.04], [0.49, 1.16], [0.56, 1.07]], -0.15);
  fE(g, col, 'belly', -0.49, 0.74, 0.05, 0.045);
}
function heatSide(g, col) {
  glow(g, col, 'vent', 0, 0.85, 0.5, 0.3, 0.6);
  fP(g, col, 'box', [[-0.5, 0], [0.5, 0], [0.5, 0.6], [-0.5, 0.6]]);
  g.strokeStyle = col('vent'); g.lineWidth = 0.035; for (var y = 0.1; y < 0.52; y += 0.07) { g.beginPath(); g.moveTo(-0.42, y); g.lineTo(0.42, y); g.stroke(); }
  fP(g, col, 'grille', [[-0.36, 0.6], [0.36, 0.6], [0.31, 0.7], [-0.31, 0.7]]);
  fP(g, col, 'trim', [[-0.06, 0], [0.06, 0], [0.06, -0.05], [-0.06, -0.05]]);
}
function debrisSide(g, col, o, r) {
  for (var i = 0; i < 10; i++) {
    var x = (r() - 0.5) * 1.8, y = r() * 0.3 * (1 - Math.abs(x)), s = 0.18 + r() * 0.3, n = 5 + (r() * 3 | 0), p = [];
    for (var a = 0; a < n; a++) { var an = a / n * 6.283, rad = s * (0.6 + r() * 0.5); p.push([x + Math.cos(an) * rad, Math.max(0, y + Math.sin(an) * rad * 0.7)]); }
    fP(g, col, ['rub1', 'rub2', 'rub3'][i % 3], p, (r() - 0.5) * 0.5);
  }
  limb(g, col, 'plank', [[-0.9, 0.18], [0.55, 0.52]], 0.07); limb(g, col, 'plank', [[0.1, 0.05], [0.95, 0.38]], 0.06, -0.2);
}
function metalSide(g, col) {
  var p = [[-2.6, 0], [2.6, 0], [2.1, 0.9], [-2.1, 0.9]]; fP(g, col, 'sheet', p);
  g.save(); poly(g, p); g.clip(); g.strokeStyle = col('sheet2'); g.lineWidth = 0.06;
  for (var x = -2.6; x <= 2.6; x += 0.2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x * 0.81, 0.9); g.stroke(); }
  if (col.kind === 'camera') { var hg = g.createLinearGradient(-2, 0, 2, 0.9); hg.addColorStop(0.35, 'rgba(255,255,255,0)'); hg.addColorStop(0.5, 'rgba(255,255,255,.8)'); hg.addColorStop(0.65, 'rgba(255,255,255,0)'); g.fillStyle = hg; g.fillRect(-3, 0, 6, 1); }
  g.restore();
}

/* ---------- targets seen from above: origin at the centre, x forward ---------- */
function personTop(g, col) {
  fP(g, col, 'pack', [[-0.22, -0.15], [-0.08, -0.15], [-0.08, 0.15], [-0.22, 0.15]]);
  fE(g, col, 'torso', 0, 0, 0.14, 0.26);
  fE(g, col, 'torso', 0.06, 0.27, 0.12, 0.05, 0.3, -0.15); fE(g, col, 'torso', -0.04, -0.27, 0.12, 0.05, 0.2, -0.15);
  fE(g, col, 'skin', 0.16, 0.31, 0.04, 0.04); fE(g, col, 'skin', -0.14, -0.3, 0.04, 0.04);
  fE(g, col, 'hair', 0.03, 0, 0.1, 0.09);
}
function vehicleTop(g, col, o) {
  if (col.kind === 'thermal' && o.moving) glow(g, col, 'exhaust', -2.7, 0.55, 0.7, 0.35, 0.5);
  [[-1.45, -0.93], [-1.45, 0.93], [1.45, -0.93], [1.45, 0.93]].forEach(function (t) { fP(g, col, 'tyre', [[t[0] - 0.33, t[1] - 0.08], [t[0] + 0.33, t[1] - 0.08], [t[0] + 0.33, t[1] + 0.08], [t[0] - 0.33, t[1] + 0.08]]); });
  rrect(g, -2.3, -0.92, 4.6, 1.84, 0.42); g.fillStyle = col('body'); g.fill();
  g.save(); rrect(g, -2.3, -0.92, 4.6, 1.84, 0.42); g.clip();
  var eg = g.createRadialGradient(1.65, 0, 0.05, 1.6, 0, 1.0); eg.addColorStop(0, col('engine')); eg.addColorStop(1, col('body')); g.fillStyle = eg; g.fillRect(0.6, -1, 1.8, 2);
  g.restore();
  fP(g, col, 'glass', [[0.98, -0.8], [0.98, 0.8], [0.36, 0.72], [0.36, -0.72]]);
  rrect(g, -1.5, -0.74, 1.86, 1.48, 0.15); g.fillStyle = col('body', 0.12); g.fill();
  fP(g, col, 'glass', [[-1.52, -0.72], [-1.52, 0.72], [-1.98, 0.66], [-1.98, -0.66]]);
  fP(g, col, 'body', [[0.85, -0.9], [0.95, -1.06], [0.72, -1.06], [0.7, -0.9]], -0.25); fP(g, col, 'body', [[0.85, 0.9], [0.95, 1.06], [0.72, 1.06], [0.7, 0.9]], -0.25);
  if (col.kind === 'camera') { g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 0.03; g.beginPath(); g.moveTo(2.1, -0.4); g.lineTo(1.0, -0.5); g.moveTo(2.1, 0.4); g.lineTo(1.0, 0.5); g.stroke(); g.fillStyle = 'rgba(220,235,245,.25)'; poly(g, [[0.9, -0.6], [0.9, -0.2], [0.45, -0.3], [0.45, -0.55]]); g.fill(); }
  fE(g, col, 'exhaust', -2.3, 0.55, 0.06, 0.05);
}
function animalTop(g, col) { fE(g, col, 'fur', 0, 0, 0.5, 0.17); fE(g, col, 'fur', 0.5, 0, 0.12, 0.07, 0, -0.1); fE(g, col, 'fur', 0.66, 0, 0.12, 0.06); fE(g, col, 'nose', 0.77, 0, 0.025, 0.025); }
function heatTop(g, col) {
  glow(g, col, 'vent', 0, 0, 0.8, 0.8, 0.5);
  fP(g, col, 'box', [[-0.55, -0.45], [0.55, -0.45], [0.55, 0.45], [-0.55, 0.45]]);
  fE(g, col, 'vent', 0, 0, 0.33, 0.33); g.strokeStyle = col('grille'); g.lineWidth = 0.03;
  for (var rr = 0.1; rr < 0.34; rr += 0.08) { g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(-0.33, 0); g.lineTo(0.33, 0); g.moveTo(0, -0.33); g.lineTo(0, 0.33); g.stroke();
}
function debrisTop(g, col, o, r) {
  for (var i = 0; i < 14; i++) {
    var x = (r() - 0.5) * 2.6, y = (r() - 0.5) * 1.8, s = 0.15 + r() * 0.35, n = 5 + (r() * 3 | 0), p = [];
    for (var a = 0; a < n; a++) { var an = a / n * 6.283, rad = s * (0.6 + r() * 0.5); p.push([x + Math.cos(an) * rad, y + Math.sin(an) * rad]); }
    fP(g, col, ['rub1', 'rub2', 'rub3'][i % 3], p, (r() - 0.5) * 0.5);
  }
  limb(g, col, 'plank', [[-1.1, -0.4], [0.7, 0.3]], 0.12);
}
function metalTop(g, col) {
  var p = [[-3, -2], [3, -2], [3, 2], [-3, 2]]; fP(g, col, 'sheet', p);
  g.save(); poly(g, p); g.clip(); g.strokeStyle = col('sheet2'); g.lineWidth = 0.07;
  for (var x = -3; x <= 3; x += 0.2) { g.beginPath(); g.moveTo(x, -2); g.lineTo(x, 2); g.stroke(); }
  if (col.kind === 'camera') { var hg = g.createLinearGradient(-3, -2, 3, 2); hg.addColorStop(0.4, 'rgba(255,255,255,0)'); hg.addColorStop(0.55, 'rgba(255,255,255,.85)'); hg.addColorStop(0.7, 'rgba(255,255,255,0)'); g.fillStyle = hg; g.fillRect(-3, -2, 6, 4); }
  g.restore();
}
var SIDE = { person: personSide, unclear: personSide, vehicle: vehicleSide, animal: animalSide, heat: heatSide, debris: debrisSide, metal: metalSide };
var TOP = { person: personTop, unclear: personTop, vehicle: vehicleTop, animal: animalTop, heat: heatTop, debris: debrisTop, metal: metalTop };
var SZ = { vehicle: 0.72, metal: 0.8, debris: 0.9, heat: 1.3, animal: 1.1, person: 1, unclear: 1 };
var HGT = { person: 1.2, unclear: 1.2, vehicle: 0.9, animal: 0.6, heat: 0.5, debris: 0.3, metal: 0.05 };

/* ---------- layout and scenes ---------- */
function layout(o, w, h, r) {
  var mode = viewMode(o), look = SIDE[o.look] ? o.look : 'unclear', L = { mode: mode, w: w, h: h, look: look, flip: r() < 0.5 ? -1 : 1, s: SZ[look] };
  L.side = mode === 'eye' || mode === 'mast' || (mode === 'oblique' && /person|vehicle|animal|unclear/.test(look));
  if (mode === 'eye') { L.hz = h * (0.36 + r() * 0.08); L.k = h / (3.4 + r() * 2.4); L.sq = 1; }
  else if (mode === 'mast') { L.hz = h * (0.1 + r() * 0.06); L.k = h / (6 + r() * 3); L.sq = 0.8; }
  else if (mode === 'oblique') { L.hz = -1; L.k = h / (5 + r() * 2.5); L.sq = 0.72; }
  else { L.hz = -1; L.k = h / (15 + r() * 8); L.sq = 1; }
  if (L.side && (look === 'heat' || look === 'metal')) L.s *= mode === 'eye' ? 0.4 : 0.6;
  L.cx = w * (0.3 + r() * 0.4);
  L.gy = L.hz > 0 ? L.hz + (h - L.hz) * (0.5 + r() * 0.25) : h * (0.5 + r() * 0.2);
  L.cy = L.side && (look === 'heat' || look === 'metal') ? L.gy - 2.8 * L.k * L.s * L.sq : L.gy;
  L.ang = (r() - 0.5) * 0.8 + (r() < 0.5 ? 0 : Math.PI / 2);
  return L;
}
function shadowCol(col, a) { return col.kind === 'camera' ? 'rgba(15,15,5,' + a + ')' : col.kind === 'thermal' ? 'rgba(0,0,0,' + a * 0.35 + ')' : 'rgba(0,0,0,0)'; }
function buildingSide(g, L, col) {
  var k = L.k * L.s, x0 = L.cx - 4 * k, x1 = L.cx + 4.5 * k, top = L.cy, bot = L.gy;
  g.fillStyle = col('wall'); g.fillRect(x0, top, x1 - x0, bot - top);
  g.fillStyle = col('wall', -0.35); for (var x = x0 + 0.8 * k; x < x1 - 1.2 * k; x += 2.2 * k) g.fillRect(x, top + (bot - top) * 0.3, 0.9 * k, (bot - top) * 0.35);
  g.fillStyle = col('roof'); g.fillRect(x0 - 0.2 * k, top - 0.15 * k, x1 - x0 + 0.4 * k, 0.25 * k);
}
function buildingTop(g, L, col) {
  var k = L.k * L.s; g.save(); g.translate(L.cx, L.cy); g.scale(1, L.sq); g.rotate(L.ang);
  g.fillStyle = shadowCol(col, 0.4); g.fillRect(-5 * k + 1.2 * k, -3.5 * k + 0.9 * k, 10 * k, 7 * k);
  g.fillStyle = col('roof'); g.fillRect(-5 * k, -3.5 * k, 10 * k, 7 * k); g.strokeStyle = col('roof2', 0.3); g.lineWidth = Math.max(1, 0.25 * k); g.strokeRect(-4.85 * k, -3.35 * k, 9.7 * k, 6.7 * k);
  g.restore();
}
function sceneSide(g, L, col, r) {
  var w = L.w, h = L.h, hz = L.hz, kk = h / 190;
  var sk = g.createLinearGradient(0, 0, 0, hz); sk.addColorStop(0, col('sky')); sk.addColorStop(1, col('sky2')); g.fillStyle = sk; g.fillRect(0, 0, w, hz + 1);
  g.fillStyle = col('far'); g.beginPath(); g.moveTo(0, hz + 1); for (var x = 0; x <= w + 6; x += 5) g.lineTo(x, hz - (5 + r() * 9 + Math.sin(x * 0.025) * 5) * kk); g.lineTo(w, hz + 1); g.closePath(); g.fill();
  var gr = g.createLinearGradient(0, hz, 0, h); gr.addColorStop(0, col('grass', -0.2)); gr.addColorStop(1, col('grass', 0.12)); g.fillStyle = gr; g.fillRect(0, hz, w, h - hz);
  var vx = w * (0.15 + r() * 0.7); g.fillStyle = col('dirt'); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(vx - 1.5, hz); g.lineTo(vx + 1.5, hz); g.lineTo(vx + w * 0.32, h); g.lineTo(vx - w * 0.14, h); g.closePath(); g.fill(); g.globalAlpha = 1;
  for (var i = 0; i < 1100; i++) {
    var y = hz + Math.pow(r(), 0.75) * (h - hz), d = (y - hz) / (h - hz), x2 = r() * w, len = (1 + d * 8) * kk;
    g.strokeStyle = col(r() < 0.5 ? 'grass' : 'grass2', (r() - 0.5) * 0.7); g.lineWidth = (0.5 + d * 1.2) * kk; g.beginPath(); g.moveTo(x2, y); g.lineTo(x2 + (r() - 0.5) * 2 * kk, y - len); g.stroke();
  }
  if (L.look === 'heat' || L.look === 'metal') buildingSide(g, L, col);
}
function sceneTop(g, L, col, r) {
  var w = L.w, h = L.h, k = L.k;
  g.fillStyle = col('grass'); g.fillRect(0, 0, w, h);
  for (var p = 0; p < 5; p++) {
    var fx = r() * w, fy = r() * h, fw = (25 + r() * 40) * k, fh = (15 + r() * 30) * k;
    g.save(); g.translate(fx, fy); g.rotate((r() - 0.5) * 0.6); g.fillStyle = col(r() < 0.5 ? 'field1' : 'field2', (r() - 0.5) * 0.3); g.fillRect(-fw / 2, -fh / 2, fw, fh);
    g.strokeStyle = col('field2', -0.35); g.globalAlpha = 0.25; g.lineWidth = Math.max(0.6, 0.15 * k); for (var s = -fw / 2; s < fw / 2; s += Math.max(2, 0.8 * k)) { g.beginPath(); g.moveTo(s, -fh / 2); g.lineTo(s, fh / 2); g.stroke(); }
    g.globalAlpha = 1; g.restore();
  }
  for (var i = 0; i < 1500; i++) { g.fillStyle = col(r() < 0.5 ? 'grass' : 'grass2', (r() - 0.5) * 0.7); var s2 = 1 + r() * Math.min(2.5, 0.06 * k); g.fillRect(r() * w, r() * h, s2, s2); }
  var veh = L.look === 'vehicle', rw = (veh ? 6 : 3.5) * k, off = veh ? 0 : (6 + r() * 6) * k * (r() < 0.5 ? -1 : 1);
  g.save(); g.translate(L.cx, L.cy); g.scale(1, L.sq); g.rotate(L.ang);
  g.fillStyle = col(veh ? 'road' : 'dirt'); g.fillRect(-w * 2, off - rw / 2, w * 4, rw);
  if (col.kind === 'camera') { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(-w * 2, off - rw * 0.3, w * 4, rw * 0.1); g.fillRect(-w * 2, off + rw * 0.2, w * 4, rw * 0.1); }
  g.restore();
  for (var t = 0; t < 10; t++) {
    var tx = r() * w, ty = r() * h, tr = (1.8 + r() * 2.2) * k; if (Math.hypot(tx - L.cx, (ty - L.cy) / L.sq) < 6 * k + tr) continue;
    g.fillStyle = shadowCol(col, 0.35); ell(g, tx + tr * 0.6, ty + tr * 0.45 * L.sq, tr, tr * L.sq); g.fill();
    var cg = g.createRadialGradient(tx - tr * 0.3, ty - tr * 0.35 * L.sq, tr * 0.1, tx, ty, tr); cg.addColorStop(0, col('treeL', 0.2)); cg.addColorStop(1, col('treeD', -0.1)); g.fillStyle = cg; ell(g, tx, ty, tr, tr * L.sq); g.fill();
  }
  if (L.look === 'heat' || L.look === 'metal') buildingTop(g, L, col);
}

/* ---------- target layer: target + shading + what partly hides it ---------- */
function drawTarget(g, L, col, o, r) {
  var k = L.k * L.s; g.save(); g.translate(L.cx, L.cy);
  if (L.side) { g.scale(k * L.flip, -k * L.sq); SIDE[L.look](g, col, o, r); }
  else { g.scale(1, L.sq); g.rotate(L.ang); g.scale(k, k); TOP[L.look](g, col, o, r); }
  g.restore();
}
function alphaBox(g, w, h) {
  var d = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1, y1];
}
function bushes(g, L, col, r, amount) {
  var k = L.k * L.s, n = 5 + (r() * 4 | 0), spread = L.look === 'vehicle' ? 4 : 1.4;
  for (var i = 0; i < n; i++) {
    var x = L.cx + (r() - 0.5) * spread * k, y = L.gy + r() * 0.15 * k, rad = (0.22 + r() * 0.3) * k * amount;
    var gg = g.createRadialGradient(x - rad * 0.3, y - rad * 0.6, rad * 0.1, x, y - rad * 0.3, rad); gg.addColorStop(0, col('treeL', 0.15)); gg.addColorStop(1, col('treeD', -0.1));
    g.fillStyle = gg; ell(g, x, y - rad * 0.35, rad, rad * 0.8 * L.sq); g.fill();
  }
}
function crownOver(g, L, col, r) { var k = L.k, tr = 2.6 * k, x = L.cx + (r() - 0.5) * 1.5 * k, y = L.cy + (r() - 0.5) * 1.2 * k; var cg = g.createRadialGradient(x - tr * 0.3, y - tr * 0.3, tr * 0.1, x, y, tr); cg.addColorStop(0, col('treeL', 0.2)); cg.addColorStop(1, col('treeD', -0.1)); g.fillStyle = cg; ell(g, x, y, tr, tr * L.sq); g.fill(); }
function targetLayer(w, h, L, col, o, seed) {
  var T = mk(w, h), g = T.getContext('2d'); drawTarget(g, L, col, o, vrng(seed));
  if (col.kind === 'camera') { g.globalCompositeOperation = 'source-atop'; var sg = g.createLinearGradient(L.cx - L.k, L.cy - 2 * L.k, L.cx + L.k, L.cy + 0.5 * L.k); sg.addColorStop(0, 'rgba(255,250,235,.14)'); sg.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = sg; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
  var box = alphaBox(g, w, h), ro = vrng(seed + 5);
  if (L.side && L.hz > 0 && (L.look === 'unclear' || (/person|vehicle|animal/.test(L.look) && ro() < 0.45))) bushes(g, L, col, ro, L.look === 'unclear' ? 1.8 : L.look === 'vehicle' ? 1.7 : 1);
  if (!L.side && L.look === 'unclear') crownOver(g, L, col, ro);
  return { T: T, box: box };
}
function castShadow(g, T, L, box, col) {
  if (!box || col.kind === 'mask') return;
  if (L.side) { if (L.look === 'heat' || L.look === 'metal') return; var bw = box[2] - box[0]; g.fillStyle = shadowCol(col, 0.38); ell(g, (box[0] + box[2]) / 2 + bw * 0.12, L.gy + 0.04 * L.k, bw * 0.58, Math.max(1.5, 0.13 * L.k * L.sq)); g.fill(); return; }
  var hg = HGT[L.look] || 0.5, dx = 0.8 * L.k * L.s * hg, dy = 0.55 * L.k * L.s * hg * L.sq, S = mk(L.w, L.h), sg = S.getContext('2d');
  sg.drawImage(T, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = shadowCol(col, 0.42); sg.fillRect(0, 0, L.w, L.h); g.drawImage(S, dx, dy);
}

/* ---------- sensor effects ---------- */
function degrade(dst, src, f, noise, r) {
  var w = dst.width, h = dst.height, lw = Math.max(16, Math.round(w * f)), lh = Math.max(8, Math.round(h * f)), lo = mk(lw, lh), lg = lo.getContext('2d');
  lg.imageSmoothingEnabled = true; lg.imageSmoothingQuality = 'high'; lg.drawImage(src, 0, 0, lw, lh);
  if (noise > 0) { var id = lg.getImageData(0, 0, lw, lh), d = id.data; for (var i = 0; i < d.length; i += 4) { var n = (r() - 0.5) * noise * 2; d[i] += n + (r() - 0.5) * noise * 0.4; d[i + 1] += n; d[i + 2] += n + (r() - 0.5) * noise * 0.4; } lg.putImageData(id, 0, 0); }
  var g = dst.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lo, 0, 0, w, h);
}
var LABEL = { camera: { person: 'person', vehicle: 'vehicle', animal: 'person', heat: 'object', debris: 'object', metal: 'vehicle', unclear: 'object' },
              thermal: { person: 'person', vehicle: 'vehicle', animal: 'person', heat: 'hot spot', debris: 'object', metal: 'object', unclear: 'warm object' },
              lidar: { person: 'person', vehicle: 'vehicle', animal: 'object', heat: 'object', debris: 'object', metal: 'object', unclear: 'object' } };
function detBox(g, box, text, color, kk) {
  if (!box) return; var w = g.canvas.width, pad = 3, x = box[0] - pad, y = box[1] - pad, bw = box[2] - box[0] + 2 * pad, bh = box[3] - box[1] + 2 * pad;
  g.strokeStyle = color; g.lineWidth = 1.6; g.strokeRect(x + 0.5, y + 0.5, bw, bh);
  g.font = 'bold ' + Math.round(10 * kk) + 'px Arial'; var tw = g.measureText(text).width + 8, lh = 14 * kk, ly = y - lh < 24 * kk ? y + bh + 1 : y - lh, lx = Math.min(Math.max(0, x), w - tw);
  g.fillStyle = color; g.fillRect(lx, ly, tw, lh); g.fillStyle = '#000'; g.fillText(text, lx + 4, ly + lh - 3.5 * kk);
}
function reticle(g, w, h) { g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1; var cx = w / 2, cy = h / 2 + 8, s = 10; g.beginPath(); g.moveTo(cx - s, cy); g.lineTo(cx - 3, cy); g.moveTo(cx + 3, cy); g.lineTo(cx + s, cy); g.moveTo(cx, cy - s); g.lineTo(cx, cy - 3); g.moveTo(cx, cy + 3); g.lineTo(cx, cy + s); g.stroke(); }

/* heavy rain: overcast light, a grey veil that thickens with distance (to the horizon in side views),
   dense slanted streaks in two layers, and water drops on the lens */
function rainVeil(g, w, h, L, near, far, rgb) {
  if (L.hz > 0) {
    var v = g.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(' + rgb + ',' + Math.min(0.97, far + 0.05) + ')'); v.addColorStop(Math.min(0.95, L.hz / h + 0.04), 'rgba(' + rgb + ',' + far + ')'); v.addColorStop(1, 'rgba(' + rgb + ',' + near + ')');
    g.fillStyle = v;
  } else g.fillStyle = 'rgba(' + rgb + ',' + ((near + far) / 2) + ')';
  g.fillRect(0, 0, w, h);
}
function rainCells(g, w, h, rw, a, rgb) {
  for (var c = 0; c < 6; c++) { var x = rw() * w, y = rw() * h, r = (0.25 + rw() * 0.35) * w, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
}
function rainStreaks(g, w, h, rw, kk, n, len, alpha, width) {
  g.lineWidth = width * kk; g.lineCap = 'round';
  for (var i = 0; i < n; i++) { var x = rw() * (w + 40) - 20, y = rw() * h, l = len * (0.6 + rw() * 0.8) * kk;
    g.strokeStyle = 'rgba(225,232,238,' + (alpha * (0.5 + rw())) + ')'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * 0.28, y + l); g.stroke(); }
}
function lensDrops(g, w, h, rw, kk, n) {
  for (var d = 0; d < n; d++) { var x = rw() * w, y = rw() * h, r = (3 + rw() * 11) * kk, lg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    lg.addColorStop(0, 'rgba(255,255,255,.4)'); lg.addColorStop(0.7, 'rgba(200,210,220,.18)'); lg.addColorStop(1, 'rgba(40,50,60,.25)'); g.fillStyle = lg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
function rainCamera(g, w, h, L, rw, kk) {
  g.fillStyle = 'rgba(30,36,44,.22)'; g.fillRect(0, 0, w, h);                       // overcast: less light
  rainVeil(g, w, h, L, 0.26, 0.88, '168,175,182');                                   // spray and rain hide the distance
  rainCells(g, w, h, rw, 0.18, '178,184,190');                                      // heavier bands of rain
  rainStreaks(g, w, h, rw, kk, Math.round(w * h / 220), 8, 0.3, 0.9);              // far streaks: fine, dense
  rainStreaks(g, w, h, rw, kk, Math.round(w * h / 1600), 24, 0.45, 1.6);            // near streaks: long, bright
  lensDrops(g, w, h, rw, kk, 9);
}
function rainThermal(g, w, h, L, rw, kk) {
  rainVeil(g, w, h, L, 0.18, 0.62, '92,92,92');                                     // wet surfaces and spray flatten the heat contrast
  rainCells(g, w, h, rw, 0.15, '96,96,96');
  rainStreaks(g, w, h, rw, kk, Math.round(w * h / 500), 10, 0.06, 1);
}
function renderImage(cv, o, L, seed, q, blind, kk) {
  var w = cv.width, h = cv.height, th = o.sensor === 'thermal', col = painter(th ? 'thermal' : 'camera', o, vrng(seed + 3)), rs = vrng(seed + 1), rw = vrng(seed + 7);
  var S = mk(w, h), g = S.getContext('2d');
  if (L.hz > 0) sceneSide(g, L, col, rs); else sceneTop(g, L, col, rs);
  var TL = targetLayer(w, h, L, col, o, seed + 2);
  castShadow(g, TL.T, L, TL.box, col);
  if (!th && o.moving) { var sx = L.side ? L.k * 0.1 * L.flip : 0; g.globalAlpha = 0.22; g.drawImage(TL.T, -sx, 0); g.drawImage(TL.T, -2 * sx, 0); g.globalAlpha = 1; }
  g.drawImage(TL.T, 0, 0);
  if (!th) {
    if (o.weather === 'rain') rainCamera(g, w, h, L, rw, kk);
    if (o.weather === 'dust') { var dg = g.createLinearGradient(0, 0, w, h); dg.addColorStop(0, 'rgba(176,144,100,.88)'); dg.addColorStop(1, 'rgba(150,120,82,.8)'); g.fillStyle = dg; g.fillRect(0, 0, w, h); }
    if (o.weather === 'night') { g.fillStyle = 'rgba(2,4,12,.9)'; g.fillRect(0, 0, w, h); }
    if (o.weather === 'heat') { g.fillStyle = 'rgba(255,248,230,.1)'; g.fillRect(0, 0, w, h); }
  } else {
    if (o.weather === 'rain') rainThermal(g, w, h, L, rw, kk);
    if (o.weather === 'dust') { g.fillStyle = 'rgba(120,120,120,.28)'; g.fillRect(0, 0, w, h); }
  }
  var f = (th ? 0.2 + 0.18 * q : (0.28 + 0.72 * q) * (L.look === 'unclear' ? 0.6 : 1)) * (o.weather === 'rain' ? (th ? 0.8 : 0.7) : 1), noise = th ? 8 + (1 - q) * 14 : 5 + (1 - q) * 18 + (o.weather === 'night' ? 55 : 0);
  degrade(cv, S, f, noise, rw);
  var cg = cv.getContext('2d');
  if (th) { var bl = mk(w * 0.06, h * 0.06); bl.getContext('2d').drawImage(S, 0, 0, bl.width, bl.height); cg.save(); cg.globalCompositeOperation = 'screen'; cg.globalAlpha = 0.22; cg.imageSmoothingEnabled = true; cg.drawImage(bl, 0, 0, w, h); cg.restore(); }
  var vg = cg.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); cg.fillStyle = vg; cg.fillRect(0, 0, w, h);
  if (L.mode === 'nadir' || L.mode === 'oblique') reticle(cg, w, h);
  if (!blind && o.conf != null) detBox(cg, TL.box, LABEL[th ? 'thermal' : 'camera'][L.look] + ' ' + (o.conf / 100).toFixed(2), th ? '#ffd23f' : '#3cff6e', kk);
  if (th) { cg.fillStyle = 'rgba(255,255,255,.75)'; cg.font = Math.round(9 * kk) + 'px Arial'; cg.fillText('WHITE HOT', w - 64 * kk, h - 8 * kk); var sb = cg.createLinearGradient(0, 0, 0, 60 * kk); sb.addColorStop(0, '#fff'); sb.addColorStop(1, '#000'); cg.fillStyle = sb; cg.fillRect(w - 12 * kk, 30 * kk, 6 * kk, 60 * kk); }
}
function turbo(v) { v = cl01(v); return 'hsl(' + Math.round((1 - v) * 240) + ',95%,' + Math.round(45 + 15 * v) + '%)'; }
function renderLidar(cv, o, L, seed, q, m, blind, kk) {
  var w = cv.width, h = cv.height, g = cv.getContext('2d'), r = vrng(seed + 9);
  g.fillStyle = '#03070b'; g.fillRect(0, 0, w, h);
  var mask = painter('mask'), M = targetLayer(w, h, L, mask, o, seed + 2), md = M.T.getContext('2d').getImageData(0, 0, w, h).data, bd = null;
  if (L.look === 'heat' || L.look === 'metal') { var B = mk(w, h), bg = B.getContext('2d'); if (L.side) buildingSide(bg, L, mask); else buildingTop(bg, L, mask); bd = bg.getImageData(0, 0, w, h).data; }
  var keep = blind ? 0.04 : 0.25 + 0.7 * Math.min(1, m), dx = Math.max(2, 3.4 - q * 1.4);
  function near(y) { return L.hz > 0 ? cl01((y - L.hz) / (h - L.hz)) : 0; }
  var rows = L.hz > 0 ? Math.round(18 + 12 * q) : Math.round(28 + 18 * q), sp = h / rows;
  for (var yy = sp / 2; yy < h; yy += sp) for (var xx = r() * dx; xx < w; xx += dx) {
    var y = L.hz > 0 ? yy : yy + Math.sin(xx * 0.02 + yy * 0.1) * 2, i = ((Math.round(y) * w) + Math.round(xx)) * 4, v = -1;
    if (y < 0 || y >= h) continue;
    if (md[i + 3] > 60) v = L.hz > 0 ? 0.42 + 0.55 * cl01((L.gy - y) / (1.9 * L.k * L.s * L.sq)) : 0.8 + r() * 0.1;
    else if (bd && bd[i + 3] > 60) v = L.hz > 0 ? 0.55 : 0.5;
    else if (L.hz > 0) { if (y > L.hz) v = 0.05 + 0.2 * near(y); else if (y > L.hz - 13 * kk && r() < 0.35) v = 0.3; }
    else v = 0.12 + r() * 0.05;
    if (v < 0 || r() > keep) continue;
    g.fillStyle = turbo(v); g.fillRect(xx, y + (r() - 0.5), 1.7, 1.7);
  }
  var noise = o.weather === 'rain' ? 320 : o.weather === 'dust' ? 950 : 20;
  for (var n = 0; n < noise; n++) { var nx = r() * w, ny = 22 * kk + r() * (h - 22 * kk); g.fillStyle = turbo(0.85 + r() * 0.15); g.fillRect(nx, ny, 1.7, 1.7); }
  if (!blind && o.conf != null && M.box) { g.setLineDash([4, 3]); detBox(g, M.box, LABEL.lidar[L.look] + ' ' + (o.conf / 100).toFixed(2), '#ff5ce0', kk); g.setLineDash([]); }
  g.fillStyle = 'rgba(255,255,255,.7)'; g.font = Math.round(9 * kk) + 'px Arial'; g.fillText('colour = height (blue ground, red high)', 8, h - 6 * kk);
}
/* Scanning FMCW radar in the style of a Navtech sensor: one 360° scan of NA bearings x NR range bins.
   Grey-scale, speckled; walls give bright edges with a radar shadow behind; vegetation gives diffuse speckle;
   strong reflectors smear along the beam and leave side-lobe arcs and multipath ghosts; rain adds near clutter.
   Left: the scan as a top-down picture (radar in the centre, north up). Right: the raw scan (range across, bearing down). */
function radarScan(o, seed, q, blind) {
  var r = vrng(seed + 3), NA = 200, NR = 160, RMAX = 120, dR = RMAX / NR, look = o.look, rain = o.weather === 'rain';
  var P = new Float32Array(NA * NR), shadow = new Float32Array(NA * NR), i, a, b;
  for (i = 0; i < shadow.length; i++) shadow[i] = 1;
  var tA = r() * 6.283, tR = 28 + r() * 70;
  /* walls: segments in metres around the radar; keep them off the target's bearing so it is not hidden */
  var walls = [], nW = 3 + Math.floor(r() * 4);
  for (var k = 0; k < nW; k++) {
    var wa = r() * 6.283; if (Math.abs(((wa - tA + 9.42) % 6.283) - 3.14) < 0.35) wa += 0.8;
    var wr = 30 + r() * 80, cx = Math.cos(wa) * wr, cy = Math.sin(wa) * wr, ori = r() * 3.14, len = 8 + r() * 22;
    walls.push([cx - Math.cos(ori) * len / 2, cy - Math.sin(ori) * len / 2, cx + Math.cos(ori) * len / 2, cy + Math.sin(ori) * len / 2, 0.5 + r() * 0.5]);
  }
  var veg = [], nV = 2 + Math.floor(r() * 3); for (k = 0; k < nV; k++) { var va = r() * 6.283, vr = 25 + r() * 85; veg.push([Math.cos(va) * vr, Math.sin(va) * vr, 7 + r() * 12]); }
  var poles = [], nP = 4 + Math.floor(r() * 5); for (k = 0; k < nP; k++) poles.push([Math.floor(r() * NA), 8 + Math.floor(r() * (NR - 10)), 0.5 + r() * 0.5]);
  function put(ai, ri, v) { ai = ((ai % NA) + NA) % NA; if (ri < 0 || ri >= NR) return; P[ai * NR + ri] += v; }
  function lobes(ai, ri, amp, wR) {     // main beam plus azimuth smear and side lobes, as a real antenna pattern does
    for (var da = -24; da <= 24; da++) { var m = Math.exp(-da * da / 2.2) + (Math.abs(da) > 2 ? 0.035 * Math.abs(Math.sin(da * 0.9)) / (1 + Math.abs(da) * 0.08) : 0);
      for (var dr = -wR; dr <= wR; dr++) put(ai + da, ri + dr, amp * m * Math.exp(-dr * dr / (0.6 + wR * 0.6))); }
  }
  for (a = 0; a < NA; a++) {
    var th = a / NA * 6.283, dx = Math.cos(th), dy = Math.sin(th), stripe = 0.8 + r() * 0.45, hit = 1e9, inc = 0, ws = 0;
    for (k = 0; k < walls.length; k++) {   // first wall along this bearing
      var W = walls[k], ex = W[2] - W[0], ey = W[3] - W[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue;
      var t = (W[0] * ey - W[1] * ex) / den, u = (W[0] * dy - W[1] * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < hit) { hit = t; inc = Math.abs(dx * ey - dy * ex) / Math.hypot(ex, ey); ws = W[4]; }
    }
    for (b = 0; b < NR; b++) {
      var rm = (b + 0.5) * dR, x = dx * rm, y = dy * rm, ray = -Math.log(1 - r() * 0.999), v;
      v = (0.03 + 0.55 * Math.exp(-b / 2) + 0.05 * Math.exp(-b / 10)) * stripe * ray;        // receiver noise, near-field ringing
      if (b === 14 || b === 15) v += 0.05 * ray;                                                  // constant ring artefact
      for (k = 0; k < veg.length; k++) { var dv = Math.hypot(x - veg[k][0], y - veg[k][1]); if (dv < veg[k][2]) v += 0.16 * (1 - dv / veg[k][2] * 0.6) * ray; }
      if (rain) v += 0.22 * Math.exp(-rm / 35) * ray;                                             // rain clutter near the radar
      if (rm > hit + 1) v *= 0.18;                                                                // radar shadow behind the wall
      P[a * NR + b] += v;
    }
    if (hit < RMAX) { var hb = Math.floor(hit / dR); put(a, hb, (0.35 + 0.9 * inc) * ws * (0.7 + r() * 0.6)); put(a, hb + 1, 0.3 * ws * inc); if (r() < 0.12) put(a, Math.floor(hb * 1.5), 0.12 * ws); }
  }
  poles.forEach(function (p) { lobes(p[0], p[1], p[2], 0); });
  /* the target: strength by what it is; a person barely clears the noise, a vehicle is a strong compact blob */
  var rcs = { vehicle: 1.5, metal: 1.4, person: 0.38, animal: 0.3, debris: 0.25, heat: 0.3, unclear: 0.33 }[look] || 0.3;
  var tAi = Math.round(tA / 6.283 * NA), tRi = Math.round(tR / dR), amp = blind ? 0.05 : rcs * (0.35 + 0.75 * q);
  if (o.moving) { lobes(tAi + 1, tRi + 1, amp * 0.55, rcs > 1 ? 2 : 1); }           // smeared across the scan while it moves
  lobes(tAi, tRi, amp, rcs > 1 ? 2 : 1);
  if (rcs > 1 && !blind) lobes(tAi, Math.round(tRi * 1.45), amp * 0.18, 1);          // multipath ghost further out
  if (rain) for (a = 0; a < NA; a++) for (b = 0; b < NR; b++) P[a * NR + b] *= Math.exp(-(b * dR) / 140);
  return { P: P, NA: NA, NR: NR, RMAX: RMAX, tA: tA, tR: tR, tAi: tAi, tRi: tRi };
}
function radarGrey(v) { v = v - 0.07; return v <= 0 ? 0 : Math.round(255 * Math.pow(cl01(Math.log(1 + 9 * v) / Math.log(10)), 1.35)); }
function renderRadar(cv, o, seed, q, blind, kk) {
  var g = cv.getContext('2d'), w = cv.width, h = cv.height, S = radarScan(o, seed, q, blind), NA = S.NA, NR = S.NR, P = S.P;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  var top = 24 * kk, side = Math.min(h - top - 4, w * 0.55), ox0 = 4, oy0 = top + (h - top - side) / 2, Rpx = side / 2, cx = ox0 + Rpx, cy = oy0 + Rpx;
  /* top-down picture from the polar scan */
  var n = Math.max(1, Math.floor(side)), img = g.createImageData(n, n), d = img.data;
  for (var py = 0; py < n; py++) for (var px = 0; px < n; px++) {
    var X = px - n / 2 + 0.5, Y = py - n / 2 + 0.5, rr = Math.hypot(X, Y) / (n / 2), idx = (py * n + px) * 4;
    if (rr >= 1) { d[idx] = d[idx + 1] = d[idx + 2] = 0; d[idx + 3] = 255; continue; }
    var ang = Math.atan2(Y, X); if (ang < 0) ang += 6.283;
    var gv = radarGrey(P[(Math.floor(ang / 6.283 * NA) % NA) * NR + Math.min(NR - 1, Math.floor(rr * NR))]);
    d[idx] = gv; d[idx + 1] = gv; d[idx + 2] = gv; d[idx + 3] = 255;
  }
  g.putImageData(img, Math.round(ox0), Math.round(oy0));
  g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.font = Math.round(8 * kk) + 'px Arial'; g.fillStyle = 'rgba(255,255,255,.45)';
  [40, 80, 120].forEach(function (m) { g.beginPath(); g.arc(cx, cy, Rpx * m / S.RMAX, 0, 7); g.stroke(); g.fillText(m + ' m', cx + 2, cy - Rpx * m / S.RMAX + 9 * kk); });
  g.fillText('N ↑', cx + Rpx * 0.55, oy0 + 10 * kk);
  /* the tracker's output on top: box around the contact, and its last positions if it moves */
  var tx = cx + Math.cos(S.tA) * Rpx * S.tR / S.RMAX, ty = cy + Math.sin(S.tA) * Rpx * S.tR / S.RMAX, bs = Math.max(6 * kk, Rpx * 0.06);
  if (!blind && o.conf != null) {
    if (o.moving) { g.fillStyle = 'rgba(80,220,255,.7)'; for (var t = 1; t <= 4; t++) { g.beginPath(); g.arc(tx - Math.cos(S.tA + 1.2) * t * 4 * kk, ty - Math.sin(S.tA + 1.2) * t * 4 * kk, 1.6 * kk, 0, 7); g.fill(); } }
    var lab = 'track ' + (o.conf / 100).toFixed(2); g.font = 'bold ' + Math.round(10 * kk) + 'px Arial'; var lw = g.measureText(lab).width + 6 * kk, lx = tx > cx ? tx - bs - lw : tx + bs, ly = Math.max(top + 2, ty - bs - 14 * kk);
    g.strokeStyle = '#50dcff'; g.lineWidth = 1.5; g.strokeRect(tx - bs, ty - bs, 2 * bs, 2 * bs); g.fillStyle = '#50dcff'; g.fillRect(lx, ly, lw, 13 * kk); g.fillStyle = '#001018'; g.fillText(lab, lx + 3 * kk, ly + 10 * kk);
  }
  /* raw scan: range across, bearing down */
  var sx = ox0 + side + 10 * kk, sw = w - sx - 6, sy = top + 12 * kk, sh = h - sy - 16 * kk;
  if (sw > 40) {
    var R = mk(NR, NA), rg = R.getContext('2d'), ri = rg.createImageData(NR, NA), rd = ri.data;
    for (var j = 0; j < NA; j++) { var src = ((j - NA / 4) % NA + NA) % NA; for (var c2 = 0; c2 < NR; c2++) { var gg = radarGrey(P[src * NR + c2]), o4 = (j * NR + c2) * 4; rd[o4] = gg; rd[o4 + 1] = gg; rd[o4 + 2] = gg; rd[o4 + 3] = 255; } }   // rows by compass bearing, north first
    rg.putImageData(ri, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(R, sx, sy, sw, sh); g.imageSmoothingEnabled = true;
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = Math.round(9 * kk) + 'px Arial';
    g.fillText('Raw scan: range 0–120 m →, bearing 0–360° ↓', sx, sy - 3 * kk);
    if (!blind && o.conf != null) { var my = sy + (((S.tAi + NA / 4) % NA + NA) % NA) / NA * sh, mx = sx + S.tRi / NR * sw; g.strokeStyle = '#50dcff'; g.lineWidth = 1; g.strokeRect(mx - 5 * kk, my - 5 * kk, 10 * kk, 10 * kk); }
    g.fillText('range ~' + Math.round(S.tR) + ' m · bearing ' + ((Math.round(S.tA * 57.3) + 90) % 360) + '° · ' + (o.moving ? 'moving' : 'still'), sx, h - 5 * kk);
  }
}
/* Fixed 4D imaging radar (single-chip mmWave, e.g. a TI AWR-series sensor) on the drone and the ground robot.
   No rotation: a field of view of about +-60 degrees. Each frame is a sparse point cloud; every point has range,
   bearing, height and Doppler (radial speed). Static points are grey (own motion removed), moving points are
   coloured by speed. Fewer points come back from far away, so from a high drone a person is one point or none. */
var R4 = { ground: { H: 0.6, look: 0, hmax: 6, name: '0.6 m up, forward' }, low: { H: 30, look: -25, hmax: 40, name: '30 m up, angled down' },
           high: { H: 100, look: -60, hmax: 110, name: '100 m up, looking down' } };
function radarCloud(o, seed, q, blind) {
  var r = vrng(seed + 5), G = R4[o.platform === 'drone' ? (o.alt === 'low' ? 'low' : 'high') : 'ground'], RMAX = 80, pts = [], rain = o.weather === 'rain';
  var dep = Math.min(89, -G.look + 20), minR = G.H > 2 ? G.H / Math.tan(dep * Math.PI / 180) : 0;
  function add(x, y, z, v, snr, kind) { var rr = Math.hypot(x, y); if (y <= 0 || rr > RMAX || rr < minR || Math.abs(Math.atan2(x, y)) > 1.05) return; pts.push({ x: x, y: y, z: z, v: v, s: cl01(snr), k: kind }); }
  function slantGain(x, y, z) { var sl = Math.hypot(Math.hypot(x, y), G.H - z); return Math.min(1, Math.pow(35 / Math.max(35, sl), 2)); }
  /* ground clutter that survives the detector's threshold, and a few strong static structures */
  var nG = (o.platform === 'drone' ? 45 : 30) + (rain ? 50 : 0);
  for (var i = 0; i < nG; i++) { var ga = (r() - 0.5) * 2.1, gr = (rain ? Math.pow(r(), 1.8) : r()) * RMAX; add(Math.sin(ga) * gr, Math.cos(ga) * gr, r() * 0.3, (r() - 0.5) * 0.15, 0.1 + r() * 0.25, 'ground'); }
  var nS = 2 + Math.floor(r() * 3);
  for (var s = 0; s < nS; s++) {
    var sa = (r() - 0.5) * 1.9, sr = 20 + r() * 55, sx = Math.sin(sa) * sr, sy = Math.cos(sa) * sr, ori = r() * 3.14, len = 6 + r() * 14, n = Math.round((6 + r() * 10) * (0.4 + slantGain(sx, sy, 2)));
    for (var k = 0; k < n; k++) { var t = r() - 0.5; add(sx + Math.cos(ori) * len * t, sy + Math.sin(ori) * len * t, r() * (3 + r() * 5), (r() - 0.5) * 0.15, 0.4 + r() * 0.5, 'struct'); }
  }
  var nGh = 3 + Math.floor(r() * 4);
  for (i = 0; i < nGh; i++) { var ha = (r() - 0.5) * 2, hr = 10 + r() * 70; add(Math.sin(ha) * hr, Math.cos(ha) * hr, r() * 4, (r() - 0.5) * 6, 0.1 + r() * 0.2, 'ghost'); }   // multipath ghosts, random speed
  /* the target: cluster size from its size and distance; speed from what it is; a walking person spreads in speed */
  var ta = (r() - 0.5) * 1.6, tr = Math.max(18, minR + 6) + r() * (70 - Math.max(18, minR + 6)), tx = Math.sin(ta) * tr, ty = Math.cos(ta) * tr, look = o.look;
  var base = { vehicle: 18, metal: 14, person: 5, animal: 4, debris: 3, heat: 3, unclear: 3 }[look] || 3, ext = { vehicle: 2.2, metal: 1.5, person: 0.4, animal: 0.5 }[look] || 0.6;
  var tz0 = look === 'heat' || look === 'metal' ? 4 : 0, th = { vehicle: 1.5, person: 1.8, animal: 0.8 }[look] || 0.5;
  var speed = o.moving ? ({ vehicle: 6, person: 1.4, animal: 2.2 }[look] || 1) : 0, hd = r() * 6.283, vr = speed * Math.cos(hd);
  var nT = blind ? 0 : Math.round(base * (0.35 + 0.65 * q) * slantGain(tx, ty, tz0) * (rain ? 0.85 : 1)); if (!blind && o.conf != null && nT < 1) nT = 1;
  for (i = 0; i < nT; i++) { var vv = vr + (look === 'person' && o.moving ? (r() - 0.5) * 2.2 : look === 'animal' && o.moving ? (r() - 0.5) * 1.5 : (r() - 0.5) * 0.3);
    add(tx + (r() - 0.5) * 2 * ext, ty + (r() - 0.5) * 2 * ext, tz0 + r() * th, vv, 0.4 + 0.5 * q * r() + (look === 'vehicle' || look === 'metal' ? 0.25 : 0), 'target'); }
  return { pts: pts, G: G, RMAX: RMAX, minR: minR, tx: tx, ty: ty, tr: tr, ta: ta, vr: vr, nT: nT, tz: tz0 + th / 2 };
}
function dopplerColour(v, s) {
  var a = 0.35 + 0.6 * s; if (Math.abs(v) < 0.3) return 'rgba(205,210,215,' + a + ')';
  var f = cl01(Math.abs(v) / 6); return v < 0 ? 'rgba(' + Math.round(70 - 40 * f) + ',' + Math.round(170 + 40 * f) + ',255,' + Math.min(1, a + 0.2) + ')' : 'rgba(255,' + Math.round(150 - 90 * f) + ',' + Math.round(70 - 40 * f) + ',' + Math.min(1, a + 0.2) + ')';
}
function renderRadar4D(cv, o, seed, q, blind, kk) {
  var g = cv.getContext('2d'), w = cv.width, h = cv.height, D = radarCloud(o, seed, q, blind), G = D.G, RM = D.RMAX;
  g.fillStyle = '#04070a'; g.fillRect(0, 0, w, h);
  var top = 24 * kk, bh = h - top - 6, bw = Math.min(w * 0.5, bh * 1.75), sc = Math.min(bh - 10 * kk, bw / 2 / Math.sin(1.05)) / RM, ox = 4 + bw / 2, oy = top + (bh + RM * sc) / 2 + 2 * kk;
  /* top-down fan: radar at the bottom, looking up the picture */
  g.fillStyle = '#0c141b'; g.beginPath(); g.moveTo(ox, oy); g.arc(ox, oy, RM * sc, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.font = Math.round(8 * kk) + 'px Arial'; g.fillStyle = 'rgba(255,255,255,.45)';
  if (D.minR > 1) { g.fillStyle = '#04070a'; g.beginPath(); g.moveTo(ox, oy); g.arc(ox, oy, D.minR * sc, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText('below the beam', ox - 28 * kk, oy - D.minR * sc / 2); g.fillStyle = 'rgba(255,255,255,.45)'; }
  [20, 40, 60, 80].forEach(function (m) { g.beginPath(); g.arc(ox, oy, m * sc, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.stroke(); g.fillText(m + ' m', ox + 2, oy - m * sc + 9 * kk); });
  [-1.05, -0.52, 0.52, 1.05].forEach(function (a) { g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.sin(a) * RM * sc, oy - Math.cos(a) * RM * sc); g.stroke(); });
  D.pts.slice().sort(function (a, b) { return a.s - b.s; }).forEach(function (p) {
    g.fillStyle = dopplerColour(p.v, p.s); g.beginPath(); g.arc(ox + p.x * sc, oy - p.y * sc, (1 + 2.2 * p.s) * kk, 0, 7); g.fill(); });
  if (!blind && o.conf != null) {
    var bx = ox + D.tx * sc, by = oy - D.ty * sc, bs = Math.max(7 * kk, 3.5 * sc), lab = 'track ' + (o.conf / 100).toFixed(2);
    g.font = 'bold ' + Math.round(10 * kk) + 'px Arial'; var lw = g.measureText(lab).width + 6 * kk, lx = bx > ox ? bx - bs - lw : bx + bs, ly = Math.max(top + 2, by - bs - 14 * kk);
    g.strokeStyle = '#ffe14d'; g.lineWidth = 1.5; g.strokeRect(bx - bs, by - bs, 2 * bs, 2 * bs); g.fillStyle = '#ffe14d'; g.fillRect(lx, ly, lw, 13 * kk); g.fillStyle = '#1a1400'; g.fillText(lab, lx + 3 * kk, ly + 10 * kk);
  }
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(ox, oy - 6 * kk); g.lineTo(ox - 4 * kk, oy); g.lineTo(ox + 4 * kk, oy); g.closePath(); g.fill();
  /* side view: height against distance, showing where the radar sits and where its beam reaches the ground */
  var sx = ox + bw / 2 + 12 * kk, sw = w - sx - 8, sy = top + 14 * kk, sh = h - sy - 50 * kk;
  if (sw > 60 && sh > 30) {
    var hx = sw / RM, hy = sh / G.hmax, gy = sy + sh;
    g.fillStyle = '#0c141b'; g.fillRect(sx, sy, sw, sh); g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(sx, gy); g.lineTo(sx + sw, gy); g.stroke();
    var rx = sx, ry = gy - G.H * hy;
    g.save(); g.beginPath(); g.rect(sx, sy, sw, sh); g.clip();
    g.fillStyle = 'rgba(255,225,77,.13)'; g.beginPath(); g.moveTo(rx, ry);
    [G.look + 15, G.look - 15].forEach(function (el, i2) { var e = el * Math.PI / 180, L = 400; g.lineTo(rx + Math.cos(e) * L * hx, ry - Math.sin(e) * L * hy); });
    g.closePath(); g.fill();
    D.pts.forEach(function (p) { var px = sx + Math.hypot(p.x, p.y) * hx, py = gy - p.z * hy; if (px > sx + sw) return; g.fillStyle = dopplerColour(p.v, p.s); g.beginPath(); g.arc(px, py, (0.8 + 1.6 * p.s) * kk, 0, 7); g.fill(); });
    g.fillStyle = '#fff'; g.beginPath(); g.arc(rx + 3 * kk, ry, 3 * kk, 0, 7); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = Math.round(9 * kk) + 'px Arial';
    g.fillText('Side view · radar ' + G.name, sx, sy - 4 * kk);
    /* speed legend */
    var ly2 = gy + 6 * kk, lw2 = Math.min(sw, 200 * kk);
    for (var xx = 0; xx < lw2; xx++) { var vv = (xx / lw2 - 0.5) * 12; g.fillStyle = dopplerColour(vv, 1); g.fillRect(sx + xx, ly2, 1, 6 * kk); }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('toward  ←  still (grey)  →  away', sx, h - 27 * kk);
    var sp = Math.abs(D.vr) < 0.3 ? 'still' : (D.vr < 0 ? 'toward ' : 'away ') + Math.abs(D.vr).toFixed(1) + ' m/s';
    g.fillText('range ~' + Math.round(D.tr) + ' m · bearing ' + (D.ta >= 0 ? '+' : '−') + Math.abs(Math.round(D.ta * 57.3)) + '°', sx, h - 15 * kk);
    g.fillText(sp + ' · ' + D.nT + ' point' + (D.nT === 1 ? '' : 's') + ' on the contact', sx, h - 4 * kk);
  }
}
function magma(v) { v = cl01(v); var rr = cl01(v * 1.5) * 255, gg = cl01((v - 0.4) * 1.7) * 255, bb = Math.min(255, cl01(v < 0.45 ? v * 1.3 : 1.05 - v) * 190 + cl01(v - 0.85) * 400); return 'rgb(' + (rr | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ')'; }
function renderAcoustic(cv, o, seed, q, blind, kk) {
  var g = cv.getContext('2d'), w = cv.width, h = cv.height, r = vrng(seed + 4), look = o.look;
  g.fillStyle = '#07060c'; g.fillRect(0, 0, w, h);
  var x0 = 26 * kk, y0 = 28 * kk, sw = w * 0.66 - x0, sh = h - y0 - 18 * kk, nx = 120, ny = 48, cw = sw / nx, ch = sh / ny;
  var floor = o.weather === 'rain' ? 0.42 : 0.15, sig = blind ? 0.05 : 0.3 + 0.7 * q, f0 = 3 + r() * 2, ph = r() * 6;
  for (var i = 0; i < nx; i++) for (var j = 0; j < ny; j++) {
    var fr = j / ny, v = floor * (0.4 + r() * 0.9) * (1 - fr * 0.5) + (o.weather === 'rain' ? r() * 0.2 : 0) + (o.weather === 'dust' && fr < 0.15 ? 0.25 * r() : 0), s = 0;
    if (look === 'vehicle') { for (var n = 1; n <= 7; n++) s += Math.exp(-Math.pow(j - (f0 + Math.sin(i * 0.05 + ph) * 0.5) * n, 2) / 0.8) * (1.1 - n * 0.12); if (fr < 0.15) s += 0.2; }
    else if (look === 'person' || look === 'unclear') { if ((i + Math.round(ph * 3)) % 11 < 1.5) s += 0.75 * (1 - fr * 0.5); if (Math.floor((i + 7) / 17) % 3 === 1) s += Math.exp(-Math.pow(j - 11, 2) / 10) * 0.55 + Math.exp(-Math.pow(j - 21, 2) / 9) * 0.3; }
    else if (look === 'animal') { if (r() < 0.07) s += 0.55 * (0.3 + fr); }
    else if (look === 'heat') s += Math.exp(-Math.pow(j - 4, 2) / 0.5) * 0.9 + Math.exp(-Math.pow(j - 8, 2) / 0.5) * 0.45;
    else if (r() < 0.02) s += 0.45;
    g.fillStyle = magma(v + s * sig); g.fillRect(x0 + i * cw, y0 + sh - (j + 1) * ch, cw + 0.6, ch + 0.6);
  }
  g.fillStyle = '#bbb'; g.font = Math.round(9 * kk) + 'px Arial'; g.fillText('2 kHz', 2, y0 + 8 * kk); g.fillText('0', x0 - 10 * kk, y0 + sh); g.fillText('time → (last 10 s)', x0, h - 5 * kk); g.fillText('pitch', 2, y0 + sh / 2);
  var px = w * 0.835, py = h * 0.56, rr = Math.min(h * 0.3, w * 0.13), br = r() * 6.283, wd = 0.22 + (1 - q) * 0.6;
  g.strokeStyle = '#666'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, rr, 0, 7); g.stroke();
  for (var t = 0; t < 12; t++) { var a = t * 0.5236; g.beginPath(); g.moveTo(px + Math.cos(a) * rr * 0.88, py + Math.sin(a) * rr * 0.88); g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); g.stroke(); }
  if (!blind) { g.fillStyle = 'rgba(255,211,77,.5)'; g.beginPath(); g.moveTo(px, py); g.arc(px, py, rr, br - wd, br + wd); g.closePath(); g.fill(); }
  g.fillStyle = '#ccc'; g.fillText('N', px - 3, py - rr - 3); g.fillText('direction ±' + Math.round(wd * 57) + '°', px - rr, py + rr + 13 * kk);
}

function sensorView(cvs, o) {
  var g = cvs.getContext('2d'), w = cvs.width, h = cvs.height, seed = (o.seed || 7) >>> 0, m = C.WEATHER[o.weather].m[o.sensor], blind = m < 0.3;
  var q = Math.max(0.08, Math.min(1, (o.conf || 60) / 100)), kk = h / 170, L = layout(o, w, h, vrng(seed));
  g.save(); g.clearRect(0, 0, w, h);
  if (o.sensor === 'camera' || o.sensor === 'thermal') renderImage(cvs, o, L, seed, q, blind, kk);
  else if (o.sensor === 'lidar') renderLidar(cvs, o, L, seed, q, m, blind, kk);
  else if (o.sensor === 'radar') { if (o.platform === 'mast' || !o.platform) renderRadar(cvs, o, seed, q, blind, kk); else renderRadar4D(cvs, o, seed, q, blind, kk); }
  else renderAcoustic(cvs, o, seed, q, blind, kk);
  if (blind) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h - 30 * kk, w, 30 * kk); g.fillStyle = '#fff'; g.font = 'bold ' + (13 * kk) + 'px Arial'; g.fillText('Blinded by ' + C.WEATHER[o.weather].label.toLowerCase(), 8, h - 10 * kk); }
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, w, 22 * kk); g.fillStyle = '#fff'; g.font = 'bold ' + (12 * kk) + 'px Arial';
  var who = o.platform ? C.ASSETS[o.platform].name + (o.platform === 'drone' ? (o.alt === 'low' ? ' (low)' : ' (high)') : '') + ' · ' : '';
  g.fillText(who + C.SENSORS[o.sensor].name + ' · ' + C.WEATHER[o.weather].label + (o.conf != null ? ' · ' + o.conf + '%' : ''), 8, 15 * kk);
  g.restore();
}
var PREVIEW_T = [['person', 'Person'], ['vehicle', 'Vehicle'], ['heat', 'Hot roof vent (false)'], ['animal', 'Animal (false)'], ['debris', 'Debris pile (false)'], ['metal', 'Metal roof (false)']];
function previewConf(sensor, look, w) { var real = look === 'person' || look === 'vehicle', b = real ? C.DET[sensor][look] : C.CLUT[look][sensor]; return Math.round(100 * Math.min(0.95, (real ? 0.3 : 0.2) + 0.6 * b * C.WEATHER[w].m[sensor])); }
function caption(sensor, platform, alt) {
  var mode = viewMode({ platform: platform, alt: alt });
  if (sensor === 'radar') return CAPTION.radar + (platform === 'mast' ? ' Rotating 360° scanner on the mast.' : ' Fixed 4D radar chip: a few points with height and speed' + (platform === 'drone' ? (alt === 'low' ? '; more points when low.' : '; very few points from high up.') : '.'));
  return CAPTION[sensor] + (sensor === 'camera' || sensor === 'thermal' || sensor === 'lidar' ? ' Seen ' + VIEWPOINT[mode] + '.' : '');
}
root.SimViews = { sensorView: sensorView, CAPTION: CAPTION, caption: caption, PREVIEW_T: PREVIEW_T, previewConf: previewConf, viewMode: viewMode };
})(typeof window !== 'undefined' ? window : globalThis);
