/* Patrol Unit Simulator: simulation core (shared by server and browser) */
/* ================= SIMULATION CORE (no DOM) ================= */
(function (root) {
'use strict';
var W = 60, H = 40, CELL_M = 10;
var T = { OPEN: 0, BUILD: 1, TREES: 2, RIDGE: 3, ROAD: 4, MARSH: 5, WATER: 6 };
function idx(x, y) { return y * W + x; }
function inb(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngFor(seed, name) { return mulberry32(((seed >>> 0) ^ hashStr(name)) >>> 0); }
function gauss(r) { var u = 0; while (u === 0) u = r(); var v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function zoneOf(x, y) { return (x < 30 ? 0 : 1) + (y < 20 ? 0 : 2); }
var ZONES = [{ id: 0, name: 'Z1', x0: 0, y0: 0, x1: 29, y1: 19 }, { id: 1, name: 'Z2', x0: 30, y0: 0, x1: 59, y1: 19 },
             { id: 2, name: 'Z3', x0: 0, y0: 20, x1: 29, y1: 39 }, { id: 3, name: 'Z4', x0: 30, y0: 20, x1: 59, y1: 39 }];
function square(x, y) { return 'ABCDEF'.charAt(clamp(Math.floor(x / 10), 0, 5)) + (clamp(Math.floor(y / 10), 0, 3) + 1); }

function buildWorld() {
  var truth = new Uint8Array(W * H), brief = new Uint8Array(W * H);
  function fill(g, x0, y0, w, h, v) { for (var y = y0; y < y0 + h; y++) for (var x = x0; x < x0 + w; x++) if (inb(x, y)) g[idx(x, y)] = v; }
  [truth, brief].forEach(function (g) {
    fill(g, 18, 0, 4, 17, T.TREES);
    fill(g, 34, 22, 26, 3, T.RIDGE);
    fill(g, 44, 29, 15, 10, T.MARSH);
    fill(g, 0, 18, 60, 2, T.ROAD);
    fill(g, 29, 0, 2, 40, T.ROAD);
    [36, 42, 48].forEach(function (bx) { [4, 10].forEach(function (by) { fill(g, bx, by, bx === 48 ? 5 : 4, by === 4 ? 3 : 4, T.BUILD); }); });
    fill(g, 4, 34, 4, 3, T.BUILD);
  });
  fill(brief, 36, 14, 4, 3, T.BUILD);   // demolished in reality
  fill(truth, 10, 28, 4, 3, T.BUILD);   // unmapped structure
  fill(truth, 29, 30, 2, 4, T.WATER);   // flooded road
  var errors = [
    { type: 'demolished', label: 'Block shown on the map is demolished', x: 36, y: 14, w: 4, h: 3 },
    { type: 'unmapped', label: 'Structure missing from the map', x: 10, y: 28, w: 4, h: 3 },
    { type: 'flooded', label: 'Road shown as open is flooded', x: 29, y: 30, w: 2, h: 4 }];
  return { truth: truth, brief: brief, errors: errors };
}
var WORLD = buildWorld();

var CONTACTS = [
  { id: 'R1', real: true, kind: 'vehicle', label: 'Parked vehicle, engine on and off', path: [[44, 8]], speed: 0, engine: 'cycle' },
  { id: 'R2', real: true, kind: 'person', label: 'Two people walking by the tree line', path: [[16, 2], [16, 15]], speed: 0.25 },
  { id: 'R3', real: true, kind: 'vehicle', label: 'Vehicle driving on the road', path: [[3, 18], [27, 18]], speed: 0.5, engine: 'on' },
  { id: 'R4', real: true, kind: 'person', label: 'Person hidden behind the ridge', path: [[45, 26]], speed: 0 },
  { id: 'R5', real: true, kind: 'person', label: 'Person in the demolished block', path: [[37, 15]], speed: 0 },
  { id: 'R6', real: true, kind: 'vehicle', label: 'Vehicle by the unmapped structure', path: [[15, 31]], speed: 0, engine: 'off' },
  { id: 'F1', real: false, kind: 'heat', label: 'Hot roof vent (false)', path: [[50, 5]], speed: 0 },
  { id: 'F2', real: false, kind: 'animal', label: 'Animal in the marsh (false)', path: [[46, 31], [56, 36]], speed: 0.2 },
  { id: 'F3', real: false, kind: 'debris', label: 'Debris pile (false)', path: [[6, 8]], speed: 0 },
  { id: 'F4', real: false, kind: 'metal', label: 'Metal shed roof (false)', path: [[24, 27]], speed: 0 }];

var SENSORS = {
  camera:   { name: 'Daylight camera', cost: 2, range: 10, posErr: 1.0, spur: 0.010, map: true,  los: true,  vendor: 4.2 },
  thermal:  { name: 'Thermal imager',  cost: 3, range: 8,  posErr: 1.0, spur: 0.012, map: true,  los: true,  vendor: 4.0 },
  lidar:    { name: 'Lidar',           cost: 5, range: 7,  posErr: 0.5, spur: 0.006, map: true,  los: true,  vendor: 4.4 },
  radar:    { name: 'Radar',           cost: 4, range: 12, posErr: 3.0, spur: 0.015, map: true,  los: true,  vendor: 3.6 },
  acoustic: { name: 'Acoustic',        cost: 1, range: 10, posErr: 4.0, spur: 0.020, map: false, los: false, vendor: 3.1 } };
/* drone sensors by altitude, on top of the general high-altitude penalty: detection factors per target kind
   (clutter = false contacts) and, for the fixed forward-down radar, the blind radius below its beam (cells of 10 m).
   Camera: a person is few pixels from high up. Thermal: low resolution, a person is a 3-4 pixel blob.
   Lidar: point density falls with the square of range. Radar: weak echoes over the slant range.
   Acoustic: the drone's own rotor noise masks footsteps and voices at any height. */
var DRONE_ALT = {
  camera:   { low: {},                                                    high: { person: 0.88 } },
  thermal:  { low: {},                                                    high: { person: 0.76, vehicle: 0.92 } },
  lidar:    { low: {},                                                    high: { person: 0.62, vehicle: 0.88 } },
  radar:    { low: { blind: 2.0, person: 1.1, vehicle: 1.1, clutter: 1.1 }, high: { blind: 1.8, person: 0.35, vehicle: 0.65, clutter: 0.6 } },
  acoustic: { low: { person: 0.5, vehicle: 0.65, clutter: 0.5 },             high: { person: 0.45, vehicle: 0.6, clutter: 0.5 } } };
var DET = { camera: { person: 0.55, vehicle: 0.65 }, thermal: { person: 0.65, vehicle: 0.6 }, lidar: { person: 0.5, vehicle: 0.7 },
            radar: { person: 0.2, vehicle: 0.55 }, acoustic: { person: 0.2, vehicle: 0.5 } };
var CLUT = { heat:   { camera: 0.03, thermal: 0.6,  lidar: 0.03, radar: 0.03, acoustic: 0.02 },
             animal: { camera: 0.25, thermal: 0.5,  lidar: 0.2,  radar: 0.3,  acoustic: 0.5 },
             debris: { camera: 0.2,  thermal: 0.05, lidar: 0.35, radar: 0.4,  acoustic: 0.02 },
             metal:  { camera: 0.3,  thermal: 0.1,  lidar: 0.2,  radar: 0.6,  acoustic: 0.02 } };
var WEATHER = {
  clear: { label: 'Clear day', m: { camera: 1, thermal: 1, lidar: 1, radar: 1, acoustic: 1 } },
  night: { label: 'Night', m: { camera: 0.08, thermal: 1.1, lidar: 1, radar: 1, acoustic: 1.1 } },
  rain:  { label: 'Heavy rain', m: { camera: 0.6, thermal: 0.55, lidar: 0.35, radar: 0.9, acoustic: 0.25 } },
  dust:  { label: 'Dust or smoke', m: { camera: 0.12, thermal: 0.6, lidar: 0.12, radar: 1, acoustic: 1 } },
  heat:  { label: 'Midday heat', m: { camera: 1, thermal: 0.12, lidar: 1, radar: 1, acoustic: 0.9 } } };
var ASSETS = {
  drone:  { name: 'Drone', speeds: { slow: 1.0, normal: 1.6, fast: 2.4 } },
  ground: { name: 'Ground robot', speeds: { slow: 0.5, normal: 0.8, fast: 1.2 } },
  mast:   { name: 'Sensor mast', speeds: null } };
var DESC = {
  person:  { camera: 'person-sized shape', thermal: 'warm, person-sized', lidar: 'upright shape, about 1.8 m', radar: 'small echo', acoustic: 'footsteps or voices' },
  vehicle: { camera: 'vehicle-shaped object', thermal: 'warm, vehicle-sized', lidar: 'box shape, about 4 m', radar: 'large echo', acoustic: 'engine noise' },
  heat:    { camera: 'unclear shape on a roof', thermal: 'hot spot, not moving', lidar: 'small object on a roof', radar: 'weak echo', acoustic: 'humming' },
  animal:  { camera: 'small moving shape', thermal: 'warm, small, moving', lidar: 'low moving shape', radar: 'small slow echo', acoustic: 'rustling' },
  debris:  { camera: 'irregular heap', thermal: 'cool object', lidar: 'low irregular object', radar: 'echo, not moving', acoustic: 'unclear sound' },
  metal:   { camera: 'bright reflection', thermal: 'cool flat surface', lidar: 'flat surface', radar: 'strong echo, not moving', acoustic: 'unclear sound' } };
var VAGUE = ['unclear signal', 'brief contact, then gone', 'faint shape'];
function describe(c, s, moving, r) {
  var roll = r();
  if (c.real && roll < 0.2) return ['unclear shape', 'unclear'];
  var kind = (!c.real && roll < 0.2) ? 'person' : c.kind;
  var d = DESC[kind][s];
  if (s === 'radar') d = (moving ? 'moving ' : 'still ') + d;
  return [d, kind];
}
var SPEEDQ = { slow: 1.15, normal: 1.0, fast: 0.75 };
var REVISIT = { carry: 0, once: 8, three: 24, orbit: 45 };
var PAYLOAD = 6;
var BASE = [29.5, 19.5], BASE_CELL = [29, 19], RECHARGE = 45;

function rating(m) { return m >= 0.8 ? 'good' : m >= 0.3 ? 'weak' : 'blind'; }
function payloadOf(a) { var c = 0; if (a.primary) c += SENSORS[a.primary].cost; if (a.fallback) c += SENSORS[a.fallback].cost; return c; }
function droneEndurance(a) { return 330 - 25 * payloadOf(a) - (a.speed === 'fast' ? 60 : a.speed === 'slow' ? -30 : 0) - (a.alt === 'high' ? 20 : 0); }
function groundEndurance(a) { return 600 - 30 * payloadOf(a) - (a.speed === 'fast' ? 120 : a.speed === 'slow' ? -60 : 0); }

function contactPos(c, t) {
  if (!c.speed || c.path.length < 2) return { x: c.path[0][0] + 0.5, y: c.path[0][1] + 0.5, moving: false };
  var segs = [], L = 0;
  for (var i = 0; i < c.path.length - 1; i++) { var dx = c.path[i + 1][0] - c.path[i][0], dy = c.path[i + 1][1] - c.path[i][1], l = Math.hypot(dx, dy); segs.push(l); L += l; }
  var d = (t * c.speed) % (2 * L); if (d > L) d = 2 * L - d;
  for (var j = 0; j < segs.length; j++) { if (d <= segs[j] || j === segs.length - 1) { var f = segs[j] ? d / segs[j] : 0; return { x: c.path[j][0] + (c.path[j + 1][0] - c.path[j][0]) * f + 0.5, y: c.path[j][1] + (c.path[j + 1][1] - c.path[j][1]) * f + 0.5, moving: true }; } d -= segs[j]; }
  return { x: c.path[0][0] + 0.5, y: c.path[0][1] + 0.5, moving: true };
}
/* Where the contacts are: the same ten stories every round, new places from the round's seed
   (so all groups in a round share one layout, and a debrief does not give away the next round). */
function contactsFor(seed) {
  var r = rngFor(seed, 'layout'), g = WORLD.truth, best = null, bestScore = -1;
  function at(x, y) { return inb(x, y) ? g[idx(x, y)] : -1; }
  function ri(a, b) { return a + Math.floor(r() * (b - a + 1)); }
  function pick(list) { return list.length ? list[Math.floor(r() * list.length)] : null; }
  function cells(pred) { var o = []; for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (pred(x, y, at(x, y))) o.push([x, y]); return o; }
  function farBase(x, y) { return Math.hypot(x + 0.5 - BASE[0], y + 0.5 - BASE[1]) >= 6; }
  function walk(x, y) { var v = at(x, y); return v === T.OPEN || v === T.TREES || v === T.ROAD; }
  function nearBuild(x, y) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { return at(x + d[0], y + d[1]) === T.BUILD; }); }
  var OPEN = cells(function (x, y, v) { return v === T.OPEN && farBase(x, y); });
  var PARK = cells(function (x, y, v) { return (v === T.OPEN || v === T.ROAD) && nearBuild(x, y) && farBase(x, y) && !(x >= 8 && x <= 15 && y >= 26 && y <= 32); });
  var ROOF = cells(function (x, y, v) { return v === T.BUILD && !(x >= 10 && x <= 13 && y >= 28 && y <= 30); });
  var RIDGE_S = cells(function (x, y, v) { return y >= 25 && y <= 27 && x >= 35 && x <= 58 && v === T.OPEN; });
  var DEMO = cells(function (x, y) { return x >= 36 && x <= 39 && y >= 14 && y <= 16; });
  var UNMAP = cells(function (x, y, v) { return v === T.OPEN && x >= 9 && x <= 14 && y >= 27 && y <= 31; });
  var MARSH = cells(function (x, y, v) { return v === T.MARSH; });
  function walker(len) {           // straight walk on open ground, trees or road
    for (var k = 0; k < 200; k++) {
      var s = pick(OPEN), d = r() < 0.5 ? [1, 0] : [0, 1], ok = true, e = [s[0] + d[0] * len, s[1] + d[1] * len];
      for (var i = 0; i <= len && ok; i++) ok = walk(s[0] + d[0] * i, s[1] + d[1] * i);
      if (ok) return [s, e];
    }
    return [[16, 2], [16, 15]];
  }
  function roadDrive() {           // a stretch of road that avoids the base crossing and the flooded section
    var o = ri(0, 2), row = ri(18, 19), col = ri(29, 30);
    if (o === 0) { var a = ri(0, 5); return [[a, row], [Math.min(26, a + ri(18, 24)), row]]; }
    if (o === 1) { var b = ri(54, 59); return [[b, row], [Math.max(33, b - ri(18, 24)), row]]; }
    return [[col, ri(0, 2)], [col, 15]];
  }
  function marshWalk() { var a = pick(MARSH), b; for (var k = 0; k < 50; k++) { b = pick(MARSH); if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 7) break; } return [a, b]; }
  for (var attempt = 0; attempt < 30; attempt++) {
    var R2 = walker(ri(9, 13)), R3 = roadDrive(), F2 = marshWalk();
    var L = [
      { id: 'R1', real: true, kind: 'vehicle', label: 'Parked vehicle by a building, engine on and off', path: [pick(PARK)], speed: 0, engine: 'cycle' },
      { id: 'R2', real: true, kind: 'person', label: 'Two people walking', path: R2, speed: 0.25 },
      { id: 'R3', real: true, kind: 'vehicle', label: 'Vehicle driving on the road', path: R3, speed: 0.5, engine: 'on' },
      { id: 'R4', real: true, kind: 'person', label: 'Person hidden behind the ridge', path: [pick(RIDGE_S)], speed: 0 },
      { id: 'R5', real: true, kind: 'person', label: 'Person in the demolished block', path: [pick(DEMO)], speed: 0 },
      { id: 'R6', real: true, kind: 'vehicle', label: 'Vehicle by the unmapped structure', path: [pick(UNMAP)], speed: 0, engine: 'off' },
      { id: 'F1', real: false, kind: 'heat', label: 'Hot roof vent (false)', path: [pick(ROOF)], speed: 0 },
      { id: 'F2', real: false, kind: 'animal', label: 'Animal in the marsh (false)', path: F2, speed: 0.2 },
      { id: 'F3', real: false, kind: 'debris', label: 'Debris pile (false)', path: [pick(OPEN)], speed: 0 },
      { id: 'F4', real: false, kind: 'metal', label: 'Metal shed roof (false)', path: [pick(OPEN)], speed: 0 }];
    // spread: closest pair of contacts (start points), and real contacts in at least three zones
    var minD = 1e9, zones = {};
    for (var i = 0; i < L.length; i++) { if (L[i].real) zones[zoneOf(L[i].path[0][0], L[i].path[0][1])] = 1; for (var j = i + 1; j < L.length; j++) minD = Math.min(minD, Math.hypot(L[i].path[0][0] - L[j].path[0][0], L[i].path[0][1] - L[j].path[0][1])); }
    var sc = Math.min(minD, 6) + (Object.keys(zones).length >= 3 ? 10 : 0);
    if (sc > bestScore) { best = L; bestScore = sc; }
    if (sc >= 16) break;
  }
  return best;
}
function engineOn(c, t) { return c.engine === 'on' || (c.engine === 'cycle' && Math.floor(t / 60) % 2 === 0); }

/* line of sight on the true map; returns factor 0..1 */
function losFactor(x0, y0, x1, y1, obs) {
  var cx0 = Math.floor(x0), cy0 = Math.floor(y0), cx1 = Math.floor(x1), cy1 = Math.floor(y1);
  var dx = Math.abs(cx1 - cx0), sx = cx0 < cx1 ? 1 : -1, dy = -Math.abs(cy1 - cy0), sy = cy0 < cy1 ? 1 : -1, err = dx + dy, x = cx0, y = cy0, f = 1;
  while (!(x === cx1 && y === cy1)) {
    var e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; }
    if (x === cx1 && y === cy1) break;
    var v = WORLD.truth[idx(x, y)];
    if (v === T.BUILD) { if (obs.high) continue; return 0; }
    if (v === T.RIDGE) { if (obs.air || obs.onRidge) continue; return 0; }
    if (v === T.TREES) { f *= obs.high ? 0.92 : obs.air ? 0.8 : obs.mast ? 0.85 : 0.7; if (f < 0.25) return 0; }
  }
  return f;
}
function soundFactor(x0, y0, x1, y1) {
  var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0, f = 1;
  for (var i = 1; i < n; i++) { var x = Math.floor(x0 + (x1 - x0) * i / n), y = Math.floor(y0 + (y1 - y0) * i / n); if (WORLD.truth[idx(x, y)] === T.BUILD) f *= 0.85; }
  return Math.max(f, 0.3);
}

/* road routing on a given grid; returns array of [x,y] cells or null */
function bfsRoad(grid, a, b) {
  if (grid[idx(a[0], a[1])] !== T.ROAD || grid[idx(b[0], b[1])] !== T.ROAD) return null;
  var prev = new Int32Array(W * H).fill(-1), q = [idx(a[0], a[1])], seen = new Uint8Array(W * H), goal = idx(b[0], b[1]);
  seen[q[0]] = 1;
  for (var qi = 0; qi < q.length; qi++) {
    var c = q[qi]; if (c === goal) break;
    var cx = c % W, cy = (c / W) | 0;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = cx + d[0], ny = cy + d[1]; if (!inb(nx, ny)) return; var n = idx(nx, ny); if (seen[n] || grid[n] !== T.ROAD) return; seen[n] = 1; prev[n] = c; q.push(n); });
  }
  if (!seen[goal]) return null;
  var out = [], k = goal; while (k !== -1) { out.push([k % W, (k / W) | 0]); k = prev[k]; } return out.reverse();
}
/* ground robot terrain: speed factor and battery drain per terrain type; 0 = cannot drive there
   order: OPEN, BUILD, TREES, RIDGE, ROAD, MARSH, WATER */
var GSPEED = [0.6, 0, 0.4, 0.5, 1, 0.35, 0];
var GDRAIN = [1.4, 1, 1.8, 1.6, 1, 2.0, 1];
function gTerr(grid, x, y) { return grid[idx(clamp(Math.floor(x), 0, W - 1), clamp(Math.floor(y), 0, H - 1))]; }
/* ground route: straight legs between the points, closed into a loop like the drone's.
   Stops at the first building or water cell (blocked: the robot turns back there).
   len = distance (cells), tlen = lap time at speed 1 with terrain, blen = battery per lap at speed 1, off = off-road distance */
function groundRoute(grid, wps) {
  var res = { pts: [], cells: [], blocked: false, blockedAt: null, loop: false, len: 0, tlen: 0, blen: 0, off: 0 };
  if (!wps || !wps.length) return res;
  var P = wps.map(function (p) { return [p[0] + 0.5, p[1] + 0.5]; }), lastKey = wps[0][0] + ',' + wps[0][1];
  res.pts.push(P[0]); res.cells.push([wps[0][0], wps[0][1]]);
  if (P.length < 2) return res;
  var legs = P.concat([P[0]]);
  for (var i = 0; i < legs.length - 1; i++) {
    var a = legs[i], b = legs[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 0.25)), prev = a, s = d / n;
    for (var j = 1; j <= n; j++) {
      var x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n, t = gTerr(grid, x, y);
      if (!GSPEED[t]) { res.blocked = true; res.blockedAt = [Math.floor(x), Math.floor(y)]; if (prev !== a) res.pts.push(prev); return res; }
      res.len += s; res.tlen += s / GSPEED[t]; res.blen += s / GSPEED[t] * GDRAIN[t]; if (t !== T.ROAD) res.off += s;
      var cx = Math.floor(x), cy = Math.floor(y), key = cx + ',' + cy; if (key !== lastKey) { res.cells.push([cx, cy]); lastKey = key; }
      prev = [x, y];
    }
    res.pts.push(b);
  }
  res.pts.pop(); res.loop = true;
  return res;
}
/* road presets: two road cells, joined along the road (corner at the junction if needed), driven out and back */
function roadAll(a, b) { var n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2)); for (var j = 0; j <= n; j++) if (WORLD.brief[idx(Math.round(a[0] + (b[0] - a[0]) * j / n), Math.round(a[1] + (b[1] - a[1]) * j / n))] !== T.ROAD) return false; return true; }
function roadShuttle(p) {
  if (p.length !== 2 || roadAll(p[0], p[1])) return p;
  var c = [[p[0][0], p[1][1]], [p[1][0], p[0][1]]].filter(function (k) { return roadAll(p[0], k) && roadAll(k, p[1]); })[0];
  return c ? [p[0], c, p[1], c] : p;
}
/* time to base over the true terrain for the ground robot (Dijkstra, 8-connected), computed once */
var HOME = (function () {
  var N = W * H, g = WORLD.truth, cost = new Float64Array(N).fill(Infinity), next = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  cost[idx(BASE_CELL[0], BASE_CELL[1])] = 0;
  for (;;) {
    var u = -1, best = Infinity; for (var i = 0; i < N; i++) if (!done[i] && cost[i] < best) { best = cost[i]; u = i; }
    if (u < 0) break; done[u] = 1; var ux = u % W, uy = (u / W) | 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; var nx = ux + dx, ny = uy + dy; if (!inb(nx, ny)) continue; var v = idx(nx, ny);
      if (done[v] || !GSPEED[g[v]]) continue;
      if (dx && dy && (!GSPEED[g[idx(ux + dx, uy)]] || !GSPEED[g[idx(ux, uy + dy)]])) continue;
      var c = cost[u] + Math.hypot(dx, dy) * 0.5 * (1 / GSPEED[g[u]] + 1 / GSPEED[g[v]]); if (c < cost[v]) { cost[v] = c; next[v] = u; }
    }
  }
  return { cost: cost, next: next };
})();
function homeTime(x, y) { return HOME.cost[idx(clamp(Math.floor(x), 0, W - 1), clamp(Math.floor(y), 0, H - 1))]; }
function homePath(x, y) { var k = idx(clamp(Math.floor(x), 0, W - 1), clamp(Math.floor(y), 0, H - 1)), out = []; if (!isFinite(HOME.cost[k])) return null; while (k !== -1) { out.push([k % W + 0.5, ((k / W) | 0) + 0.5]); k = HOME.next[k]; } return out; }
function pathLength(pts, closed) { var L = 0; for (var i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (closed && pts.length > 1) L += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]); return L; }

function zoneCenterCell(z, kind, grid) {
  var Z = ZONES[z], cx = (Z.x0 + Z.x1) / 2 | 0, cy = (Z.y0 + Z.y1) / 2 | 0, best = null, bd = 1e9;
  for (var y = Z.y0; y <= Z.y1; y++) for (var x = Z.x0; x <= Z.x1; x++) {
    var v = grid[idx(x, y)]; if (v === T.BUILD || v === T.WATER) continue;
    if (kind === 'ground' && v !== T.ROAD) continue;
    var d = Math.hypot(x - cx, y - cy) - (kind === 'mast' && v === T.RIDGE ? 6 : 0); if (d < bd) { bd = d; best = [x, y]; } }
  return best;
}
function defaultPath(kind, z) {
  var Z = ZONES[z];
  if (kind === 'drone') return [[Z.x0 + 3, Z.y0 + 3], [Z.x1 - 3, Z.y0 + 3], [Z.x1 - 3, Z.y1 - 3], [Z.x0 + 3, Z.y1 - 3]];
  if (kind === 'mast') return [zoneCenterCell(z, 'mast', WORLD.brief)];
  var road = [];
  for (var y = Z.y0; y <= Z.y1; y++) for (var x = Z.x0; x <= Z.x1; x++) if (WORLD.brief[idx(x, y)] === T.ROAD) road.push([x, y]);
  var c = [road.reduce(function (a, b) { return b[0] < a[0] ? b : a; }), road.reduce(function (a, b) { return b[0] > a[0] ? b : a; }),
           road.reduce(function (a, b) { return b[1] < a[1] ? b : a; }), road.reduce(function (a, b) { return b[1] > a[1] ? b : a; })];
  var best = [c[0], c[1]], bd = -1;
  for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) { var d = Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1]); if (d > bd) { bd = d; best = [c[i], c[j]]; } }
  return best;
}

var ROUTES = {
  drone: [['loop', 'Perimeter loop'], ['sweep', 'Sweep back and forth'], ['tight', 'Tight loop round the centre'], ['cross', 'Diagonal cross']],
  ground: [['long', 'End to end'], ['short', 'Short shuttle'], ['junction', 'Shuttle to the junction']],
  mast: [['centre', 'Zone centre'], ['high', 'On the ridge (zone Z4 only)'], ['corner', 'Corner facing the other zones']] };
function nearestValid(z, tx, ty, kind, pred) {
  var Z = ZONES[z], best = null, bd = 1e9;
  for (var y = Z.y0; y <= Z.y1; y++) for (var x = Z.x0; x <= Z.x1; x++) {
    var v = WORLD.brief[idx(x, y)]; if (v === T.BUILD || v === T.WATER) continue; if (kind === 'ground' && v !== T.ROAD) continue; if (pred && !pred(v)) continue;
    var d = Math.hypot(x - tx, y - ty); if (d < bd) { bd = d; best = [x, y]; } }
  return best;
}
function routeTemplate(kind, z, name) {
  var Z = ZONES[z], cx = (Z.x0 + Z.x1) / 2 | 0, cy = (Z.y0 + Z.y1) / 2 | 0;
  if (kind === 'drone') {
    var a = Z.x0 + 3, b = Z.x1 - 3, c = Z.y0 + 3, d = Z.y1 - 3, m = (c + d) / 2 | 0;
    if (name === 'sweep') return [[a, c], [b, c], [b, m], [a, m], [a, d], [b, d]];
    if (name === 'tight') return [[cx - 6, cy - 4], [cx + 6, cy - 4], [cx + 6, cy + 4], [cx - 6, cy + 4]];
    if (name === 'cross') return [[a, c], [b, d], [b, c], [a, d]];
    return [[a, c], [b, c], [b, d], [a, d]];
  }
  if (kind === 'mast') {
    if (name === 'high') { var h = nearestValid(z, cx, cy, 'mast', function (v) { return v === T.RIDGE; }); if (h) return [h]; }
    if (name === 'corner') { var mx = Z.x0 === 0 ? Z.x1 - 2 : Z.x0 + 2, my = Z.y0 === 0 ? Z.y1 - 2 : Z.y0 + 2; return [nearestValid(z, mx, my, 'mast')]; }
    return [zoneCenterCell(z, 'mast', WORLD.brief)];
  }
  var lp = defaultPath('ground', z);
  if (name === 'short') { var rt = bfsRoad(WORLD.brief, lp[0], lp[1]); if (rt && rt.length > 2) return roadShuttle([lp[0], rt[rt.length / 2 | 0]]); }
  if (name === 'junction') { var j = nearestValid(z, 29.5, 18.5, 'ground'); var far = Math.hypot(lp[0][0] - j[0], lp[0][1] - j[1]) > Math.hypot(lp[1][0] - j[0], lp[1][1] - j[1]) ? lp[0] : lp[1]; if (j[0] !== far[0] || j[1] !== far[1]) return roadShuttle([far, j]); }
  return roadShuttle(lp);
}
var PRESETS = {
  drone: { A: { label: 'High and wide', primary: 'camera', fallback: 'thermal', alt: 'high', speed: 'normal', onDet: 'carry' },
           B: { label: 'Low and close', primary: 'camera', fallback: 'acoustic', alt: 'low', speed: 'slow', onDet: 'once' },
           C: { label: 'Fast sweep', primary: 'thermal', fallback: 'acoustic', alt: 'high', speed: 'fast', onDet: 'carry' } },
  ground: { A: { label: 'Road patrol', primary: 'lidar', fallback: 'acoustic', speed: 'normal', onDet: 'carry' },
            B: { label: 'Stop and look', primary: 'camera', fallback: 'thermal', speed: 'slow', onDet: 'once' },
            C: { label: 'Radar runner', primary: 'radar', fallback: 'acoustic', speed: 'fast', onDet: 'carry' } },
  mast: { A: { label: 'Thermal post', primary: 'thermal', fallback: 'camera' },
          B: { label: 'Radar post', primary: 'radar', fallback: 'acoustic' },
          C: { label: 'Lidar post', primary: 'lidar', fallback: 'acoustic' } } };

function defaultConfig() {
  var zones = { drone: 1, ground: 0, mast: 2 };
  var cfg = { command: { zones: zones, threshold: 50, interval: 0, budget: 8, revisit: true },
              operator: { order: 'oldest', filter: 0, expiry: 22 }, drone: {}, ground: {}, mast: {} };
  ['drone', 'ground', 'mast'].forEach(function (k) { applyPreset(cfg, k, 'A'); });
  return cfg;
}
function applyPreset(cfg, kind, key) {
  var p = PRESETS[kind][key], old = cfg[kind] || {}, z = cfg.command.zones[kind];
  var a = { preset: key, primary: p.primary, fallback: p.fallback, lostRule: old.lostRule || 'carry' };
  if (kind !== 'mast') { a.speed = p.speed; a.onDet = p.onDet; }
  if (kind === 'drone') a.alt = p.alt;
  if (kind === 'mast') { var keepPos = !!old.pos; a.pos = keepPos ? old.pos : routeTemplate('mast', z, 'centre')[0]; a.route = keepPos ? (old.route || 'centre') : 'centre'; }
  else { var keep = old.path && old.path.length >= 2; a.path = keep ? old.path : routeTemplate(kind, z, kind === 'drone' ? 'loop' : 'long'); a.route = keep ? (old.route || 'custom') : (kind === 'drone' ? 'loop' : 'long'); }
  cfg[kind] = a;
}

var ROUNDS = {
  1: { seed: 1101, weather: 'clear', injects: [] },
  2: { seed: 2202, weather: 'night', injects: [{ t: 100, type: 'comms', dur: 30 }, { t: 170, type: 'sensor', asset: 'drone' }, { t: 230, type: 'gps', asset: 'ground' }] },
  3: { seed: 3303, weather: 'rain', injects: [{ t: 80, type: 'comms', dur: 25 }, { t: 140, type: 'weather', w: 'dust' }, { t: 200, type: 'lost', asset: 'drone' }, { t: 250, type: 'sensor', asset: 'mast' }] } };
function roundSpec(r, ov) {
  ov = ov || {}; var b = ROUNDS[r] || ROUNDS[1];
  return { round: r, seed: ov.seed != null && ov.seed !== '' ? +ov.seed : b.seed, weather: ov.weather || b.weather, length: +(ov.length || 360), injects: b.injects.slice() };
}

function zonesCovered(cfg) {
  var z = {};
  function mark(x, y, r) { for (var dy = -r; dy <= r; dy += 2) for (var dx = -r; dx <= r; dx += 2) { var xx = x + dx, yy = y + dy; if (inb(xx | 0, yy | 0) && dx * dx + dy * dy <= r * r) z[zoneOf(xx | 0, yy | 0)] = 1; } }
  ['drone', 'ground'].forEach(function (k) {
    var a = cfg[k], p = a.path || []; if (!p.length) return; var r = (SENSORS[a.primary] ? SENSORS[a.primary].range : 6) * (k === 'drone' && a.alt === 'high' ? 1.3 : 1) * 0.6;
    var pts = k === 'ground' ? groundRoute(WORLD.brief, p).cells : p.concat([p[0]]);
    for (var i = 0; i < pts.length; i++) { var q = pts[i], nx = pts[i + 1] || q, n = Math.max(1, Math.ceil(Math.hypot(nx[0] - q[0], nx[1] - q[1]) / 2)); for (var j = 0; j < n; j++) mark(q[0] + (nx[0] - q[0]) * j / n, q[1] + (nx[1] - q[1]) * j / n, r); }
  });
  if (cfg.mast.pos && SENSORS[cfg.mast.primary]) mark(cfg.mast.pos[0], cfg.mast.pos[1], SENSORS[cfg.mast.primary].range * 1.15 * 0.6);
  return z;
}
function validate(cfg) {
  var errs = [];
  ['drone', 'ground', 'mast'].forEach(function (k) {
    var a = cfg[k], n = ASSETS[k].name;
    if (!a.primary) errs.push(n + ': choose a primary sensor.');
    if (a.primary && a.primary === a.fallback) errs.push(n + ': primary and fallback must be different.');
    if (payloadOf(a) > PAYLOAD) errs.push(n + ': sensors weigh ' + payloadOf(a) + ', the limit is ' + PAYLOAD + '.');
    if (k === 'mast' && !a.pos) errs.push('Sensor mast: place it on the map.');
    if (k !== 'mast' && (!a.path || a.path.length < 2)) errs.push(n + ': draw at least two patrol points.');
  });
  return errs;
}

/* ---------- mission ---------- */
function createSim(cfg, spec) {
  var S = { cfg: JSON.parse(JSON.stringify(cfg)), spec: spec, t: 0, done: false, weather: spec.weather,
    observed: new Uint8Array(W * H), lastSeen: new Float32Array(W * H).fill(-1e9), watchSum: 0, watchN: 0, returned: new Uint8Array(W * H), obsBy: {}, reports: [], pending: [], outbox: [], events: [],
    counters: { belowTh: 0, dropped: 0, dedup: 0, detections: 0 }, commsDown: false, commsUntil: 0, nextId: 1, maxQueue: 0,
    injectIdx: 0, contactRng: rngFor(spec.seed, 'contacts'), contacts: contactsFor(spec.seed), assets: {} };
  var cmd = S.cfg.command;
  ['drone', 'ground', 'mast'].forEach(function (k) {
    var a = S.cfg[k], st = { kind: k, name: ASSETS[k].name, alive: true, landed: false, primaryFailed: false, gpsLost: false, halted: false,
      off: [0, 0], drift: 0, revisit: null, cooldown: 0, tokens: cmd.budget, lastSent: {}, rng: rngFor(spec.seed, 'asset:' + k),
      notes: {}, failed: {}, wp: 0, stats: { reports: 0, realDet: {}, falseSent: 0, observed: 0 } };
    st.driftAng = st.rng() * Math.PI * 2;
    S.obsBy[k] = new Uint8Array(W * H);
    if (k === 'mast') { st.x = a.pos[0] + 0.5; st.y = a.pos[1] + 0.5; st.launch = [st.x, st.y]; st.onRidge = WORLD.truth[idx(a.pos[0], a.pos[1])] === T.RIDGE; }
    else if (k === 'drone') { st.route = a.path.map(function (p) { return [p[0] + 0.5, p[1] + 0.5]; }); st.x = BASE[0]; st.y = BASE[1]; st.launch = BASE.slice(); st.wp = 0; st.battery = st.cap = droneEndurance(a); }
    else { var r = groundRoute(WORLD.truth, a.path); st.route = r.pts.slice(); st.loop = r.loop; st.blocked = r.blocked; st.blockedAt = r.blockedAt; st.dir = 1;
      if (!st.route.length) st.route = [[a.path[0][0] + 0.5, a.path[0][1] + 0.5]]; st.x = st.route[0][0]; st.y = st.route[0][1]; st.launch = [st.x, st.y]; st.wp = st.route.length > 1 ? 1 : 0; st.battery = st.cap = groundEndurance(a); }
    S.assets[k] = st;
  });
  ev(S, 'Mission start. Weather: ' + WEATHER[S.weather].label + '.');
  return S;
}
function ev(S, text, kind) { S.events.push({ t: Math.round(S.t * 10) / 10, text: text, kind: kind || 'info' }); }
function activeSensor(S, st) {
  var a = S.cfg[st.kind], m = WEATHER[S.weather].m;
  var pOk = a.primary && !st.primaryFailed && m[a.primary] >= 0.3;
  if (pOk) { if (st.notes.fb) { st.notes.fb = false; ev(S, st.name + ': primary sensor working again.'); } return a.primary; }
  if (!st.notes.fb) { st.notes.fb = true; ev(S, st.name + ': ' + (st.primaryFailed ? 'primary sensor fault' : 'primary sensor blinded by ' + WEATHER[S.weather].label.toLowerCase()) + (a.fallback ? ', fallback ' + SENSORS[a.fallback].name.toLowerCase() + ' active.' : ', no fallback fitted.'), 'warn'); }
  if (a.fallback && m[a.fallback] >= 0.3 && !st.failed[a.fallback]) return a.fallback;
  if (!st.notes.none) { st.notes.none = true; ev(S, st.name + ': no working sensor left.', 'warn'); }
  return null;
}
function moveToward(st, tx, ty, dist) { var dx = tx - st.x, dy = ty - st.y, d = Math.hypot(dx, dy); if (d <= dist) { st.x = tx; st.y = ty; return true; } st.x += dx / d * dist; st.y += dy / d * dist; return false; }

function stepAsset(S, st, dt) {
  if (!st.alive || st.kind === 'mast') return;
  var a = S.cfg[st.kind], tf = st.kind === 'ground' ? (GSPEED[gTerr(WORLD.truth, st.x, st.y)] || 0.35) : 1, v = ASSETS[st.kind].speeds[a.speed] * dt * tf, moved = false;
  /* battery: recharging at base */
  if (st.charging) { if (S.t >= st.charging) { st.charging = 0; st.battery = st.cap; st.landed = false; ev(S, st.name + ': recharged, back on patrol.'); } return; }
  /* battery: going home */
  if (st.goingHome) {
    var home = st.kind === 'drone' ? BASE : null, arrived;
    if (st.kind === 'drone') arrived = moveToward(st, BASE[0], BASE[1], v);
    else { if (!st.homePath || !st.homePath.length) arrived = true; else { var hp = st.homePath[0]; if (moveToward(st, hp[0], hp[1], v)) st.homePath.shift(); arrived = !st.homePath.length; } }
    st.battery -= dt;
    if (arrived) { st.goingHome = false; st.charging = S.t + RECHARGE; st.landed = true; st.revisit = null; if (st.kind === 'ground') { var tg = st.route[st.wp] || st.route[0], bk = homePath(tg[0], tg[1]); st.backPath = bk ? bk.reverse() : null; } ev(S, st.name + ': at base, recharging for ' + RECHARGE + ' s.'); }
    void home; return;
  }
  if (st.halted) return;
  /* battery check: time needed to get home plus a margin */
  var distHome = st.kind === 'drone' ? Math.hypot(st.x - BASE[0], st.y - BASE[1]) : homeTime(st.x, st.y) * 1.1;
  var speedNow = ASSETS[st.kind].speeds[a.speed];
  if (st.battery <= distHome / speedNow + 6) {
    st.goingHome = true; st.revisit = null;
    if (st.kind === 'ground') { st.homePath = homePath(st.x, st.y); if (!st.homePath) { st.goingHome = false; st.alive = false; ev(S, 'Ground robot: battery empty and no way home. Robot is out.', 'warn'); return; } }
    ev(S, st.name + ': battery low, returning to base to recharge.', 'warn'); return;
  }
  if (st.revisit) {
    var R = st.revisit;
    if (st.kind === 'drone' && !R.arrived) { R.arrived = moveToward(st, R.x, R.y, v); moved = true; }
    else { if (R.until == null) R.until = S.t + (R.ordered ? 15 : REVISIT[a.onDet]); if (S.t >= R.until) { st.revisit = null; st.cooldown = S.t + 10; } }
  } else if (st.returning) {
    if (moveToward(st, st.launch[0], st.launch[1], v)) { st.halted = true; ev(S, st.name + ': back at its start point, holding.'); } moved = true;
  } else if (st.backPath && st.backPath.length) {
    var bp = st.backPath[0]; if (moveToward(st, bp[0], bp[1], v)) st.backPath.shift(); moved = true;
  } else if (st.route.length > 1 || (st.kind === 'drone' && st.route.length)) {
    var tgt = st.route[st.wp];
    if (moveToward(st, tgt[0], tgt[1], v)) {
      if (st.kind === 'drone' || st.loop) st.wp = (st.wp + 1) % st.route.length;
      else { if (st.wp === st.route.length - 1 && st.dir === 1) { st.dir = -1; if (st.blocked && !st.notes.blk) { st.notes.blk = true; ev(S, 'Ground robot: route blocked near ' + square(st.blockedAt ? st.blockedAt[0] : st.x, st.blockedAt ? st.blockedAt[1] : st.y) + ', turning back.', 'warn'); } }
             else if (st.wp === 0 && st.dir === -1) st.dir = 1; st.wp += st.dir; }
    }
    moved = true;
  }
  st.battery -= st.kind === 'drone' ? dt : (moved ? dt * (GDRAIN[gTerr(WORLD.truth, st.x, st.y)] || 1) : dt * 0.3);
  if (moved && st.gpsLost) { st.off[0] += (Math.cos(st.driftAng) * 0.09 + gauss(st.rng) * 0.04) * dt; st.off[1] += (Math.sin(st.driftAng) * 0.09 + gauss(st.rng) * 0.04) * dt; }
}

function sense(S, st) {
  if (!st.alive || st.landed) return;
  var a = S.cfg[st.kind], s = activeSensor(S, st); if (!s) return;
  var SN = SENSORS[s], m = WEATHER[S.weather].m[s], high = st.kind === 'drone' && a.alt === 'high';
  var obs = { air: st.kind === 'drone', high: high, mast: st.kind === 'mast', onRidge: !!st.onRidge };
  var R = SN.range * (high ? 1.3 : 1) * (st.kind === 'mast' ? 1.15 : 1), altQ = high ? 0.65 : 1, spdQ = st.kind === 'mast' ? 1.1 : SPEEDQ[a.speed];
  var rb = st.revisit ? 1.3 : 1, r = st.rng, cmd = S.cfg.command;
  /* sensor-specific altitude effects on the drone (see DRONE_ALT) */
  var DA = st.kind === 'drone' && DRONE_ALT[s] ? DRONE_ALT[s][high ? 'high' : 'low'] : null, rBlind = DA && DA.blind || 0;
  if (SN.map) {
    var x0 = Math.max(0, Math.floor(st.x - R)), x1 = Math.min(W - 1, Math.ceil(st.x + R)), y0 = Math.max(0, Math.floor(st.y - R)), y1 = Math.min(H - 1, Math.ceil(st.y + R));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var dc = Math.hypot(x + 0.5 - st.x, y + 0.5 - st.y); if (dc > R || dc < rBlind) continue;
      var i = idx(x, y);
      if (losFactor(st.x, st.y, x + 0.5, y + 0.5, obs) <= 0) continue;
      S.lastSeen[i] = S.t; S.observed[i] = 1; S.obsBy[st.kind][i] = 1; var v = WORLD.truth[i]; if (v === T.BUILD || v === T.TREES) S.returned[i] = 1;
    }
  }
  S.contacts.forEach(function (c) {
    var p = contactPos(c, S.t), d = Math.hypot(p.x - st.x, p.y - st.y); if (d > R || d < rBlind) { r(); r(); return; }
    var f = SN.los ? losFactor(st.x, st.y, p.x, p.y, obs) : soundFactor(st.x, st.y, p.x, p.y);
    var base;
    if (c.real) { base = DET[s][c.kind]; if (s === 'acoustic' && c.kind === 'vehicle' && !engineOn(c, S.t)) base *= 0.15; if (s === 'radar' && p.moving) base = Math.min(0.95, base * 1.6); }
    else base = CLUT[c.kind][s];
    var daQ = DA ? DA[c.real ? c.kind : 'clutter'] || 1 : 1;
    var q = base * m * f * (1 - 0.5 * d / R) * altQ * spdQ * rb * daQ, roll = r(), n = gauss(r);
    if (f <= 0 || roll >= Math.min(0.9, q * 0.5)) return;
    var conf = c.real ? clamp(0.3 + 0.6 * q + 0.12 * n, 0.05, 0.99) : clamp(0.2 + 0.6 * q + 0.12 * n, 0.05, 0.95);
    var pe = SN.posErr * (high ? 1.5 : 1);
    var dd = describe(c, s, p.moving, r);
    detect(S, st, s, { x: p.x + gauss(r) * pe + st.off[0], y: p.y + gauss(r) * pe + st.off[1], conf: Math.round(conf * 100), src: c.id, real: c.real, tx: p.x, ty: p.y, desc: dd[0], look: dd[1], moving: p.moving });
    if (c.real) st.stats.realDet[c.id] = 1;
  });
  var spur = SN.spur * ((S.weather === 'rain' && (s === 'acoustic' || s === 'lidar')) ? 1.6 : 1);
  if (r() < spur) {
    var ang = r() * Math.PI * 2, dd = Math.sqrt(r()) * R, sx = clamp(st.x + Math.cos(ang) * dd, 0, W - 0.01), sy = clamp(st.y + Math.sin(ang) * dd, 0, H - 0.01);
    detect(S, st, s, { x: sx + st.off[0], y: sy + st.off[1], conf: Math.round(15 + r() * 47), src: 'S' + (S.nextId + S.counters.detections), real: false, tx: sx, ty: sy, desc: VAGUE[Math.floor(r() * VAGUE.length)], look: 'unclear', moving: false });
  }
  void cmd;
}
function detect(S, st, sensor, d) {
  S.counters.detections++;
  var cmd = S.cfg.command;
  d.x = clamp(d.x, 0, W - 0.01); d.y = clamp(d.y, 0, H - 0.01);
  if (d.conf < cmd.threshold) { S.counters.belowTh++; return; }
  if (st.lastSent[d.src] != null && S.t - st.lastSent[d.src] < 25) { S.counters.dedup++; return; }
  st.lastSent[d.src] = S.t;
  var a = S.cfg[st.kind];
  if (cmd.revisit && a.onDet && a.onDet !== 'carry' && !st.revisit && S.t >= st.cooldown && st.kind !== 'mast' && !st.halted)
    st.revisit = { x: clamp(d.x, 0, W - 1), y: clamp(d.y, 0, H - 1), arrived: st.kind !== 'drone' };
  S.outbox.push({ asset: st.kind, sensor: sensor, tDet: S.t, x: d.x, y: d.y, conf: d.conf, src: d.src, real: d.real, tx: d.tx, ty: d.ty, desc: d.desc, look: d.look, moving: d.moving, wx: S.weather, alt: st.kind === 'drone' ? S.cfg.drone.alt : null });
  if (!cmd.interval) flushOutbox(S);
}
function flushOutbox(S) {
  var box = S.outbox; S.outbox = [];
  if (S.cfg.command.interval) { var best = {}; box.forEach(function (r) { var k = r.asset + '|' + r.src; if (!best[k] || best[k].conf < r.conf) best[k] = r; }); box = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return a.tDet - b.tDet; }); }
  box.forEach(function (r) {
    var st = S.assets[r.asset];
    if (st.tokens < 1) { S.counters.dropped++; return; }
    st.tokens -= 1;
    if (S.commsDown) S.pending.push(r); else deliver(S, r);
  });
}
function deliver(S, r) {
  var op = S.cfg.operator;
  r.id = S.nextId++; r.tArr = S.t; r.square = square(r.x, r.y); r.exp = S.t + op.expiry;
  r.status = r.conf < op.filter ? 'filtered' : 'open';
  S.reports.push(r); S.assets[r.asset].stats.reports++; if (!r.real) S.assets[r.asset].stats.falseSent++;
}
/* operator detector threshold, changeable during the mission: open reports below it are dropped from the queue */
function setThreshold(S, th) { S.cfg.operator.filter = th; S.reports.forEach(function (r) { if (r.status === 'open' && r.conf < th) r.status = 'filtered'; }); }
function applyInject(S, inj) {
  var st = inj.asset ? S.assets[inj.asset] : null;
  if (inj.type === 'comms') { S.commsDown = true; S.commsUntil = S.t + inj.dur; ev(S, 'Comms: link to all robots lost. Reports are being held.', 'warn'); }
  if (inj.type === 'sensor' && st) { var cur = activeSensor(S, st); if (cur) { st.failed[cur] = true; if (cur === S.cfg[st.kind].primary) st.primaryFailed = true; ev(S, st.name + ': ' + SENSORS[cur].name.toLowerCase() + ' has failed.', 'warn'); } }
  if (inj.type === 'gps' && st) { st.gpsLost = true; ev(S, st.name + ': satellite positioning lost.', 'warn'); var rule = S.cfg[st.kind].lostRule || 'carry';
    if (rule === 'stop') { st.halted = true; st.revisit = null; ev(S, st.name + ': rule "stop" applied, holding position.'); } else if (rule === 'return') { st.returning = true; st.revisit = null; ev(S, st.name + ': rule "return" applied, heading back.'); } else ev(S, st.name + ': rule "carry on" applied.'); }
  if (inj.type === 'lost' && st) { st.alive = false; ev(S, st.name + ': contact with the platform lost.', 'warn'); }
  if (inj.type === 'weather') { S.weather = inj.w; ev(S, 'Weather changed: ' + WEATHER[inj.w].label + '.', 'warn'); }
}
function step(S, dt) {
  if (S.done) return;
  var prev = S.t; S.t = Math.round((S.t + dt) * 1000) / 1000;
  while (S.injectIdx < S.spec.injects.length && S.spec.injects[S.injectIdx].t <= S.t) applyInject(S, S.spec.injects[S.injectIdx++]);
  if (S.commsDown && S.t >= S.commsUntil) { S.commsDown = false; var n = S.pending.length; S.pending.forEach(function (r) { deliver(S, r); }); S.pending = []; ev(S, 'Comms restored. ' + n + ' held report' + (n === 1 ? '' : 's') + ' delivered late.'); }
  ['drone', 'ground', 'mast'].forEach(function (k) { stepAsset(S, S.assets[k], dt); });
  if (Math.floor(S.t) > Math.floor(prev)) {
    var cmd = S.cfg.command;
    ['drone', 'ground', 'mast'].forEach(function (k) { var st = S.assets[k]; st.tokens = Math.min(cmd.budget, st.tokens + cmd.budget / 60); sense(S, st); });
    if (cmd.interval && Math.floor(S.t) % cmd.interval === 0) flushOutbox(S);
    var w = 0; for (var c = 0; c < W * H; c++) if (S.t - S.lastSeen[c] <= 60) w++; S.watchSum += w; S.watchN++;
    var open = 0; S.reports.forEach(function (r) { if (r.status === 'open') open++; }); if (open > S.maxQueue) S.maxQueue = open;
    /* trail: last 60 s, true position and where the unit believes it is */
    ['drone', 'ground'].forEach(function (k) { var st = S.assets[k], r1 = function (v) { return Math.round(v * 10) / 10; }; (st.trail = st.trail || []).push([r1(st.x), r1(st.y), r1(st.x + st.off[0]), r1(st.y + st.off[1])]); if (st.trail.length > 60) st.trail.shift(); });
  }
  S.reports.forEach(function (r) { if (r.status === 'open' && S.t >= r.exp) { r.status = 'expired'; r.tDec = r.exp; r.expiredAt = 'operator'; } else if (r.status === 'assessed' && S.t >= r.cmdExp) { r.status = 'expired'; r.tDec = r.cmdExp; r.expiredAt = 'command'; } });
  if (S.t >= S.spec.length) {
    S.done = true; if (S.cfg.command.interval) flushOutbox(S);
    S.reports.forEach(function (r) { if (r.status === 'open' || r.status === 'assessed') { r.expiredAt = r.status === 'open' ? 'operator' : 'command'; r.status = 'expired'; r.tDec = S.t; } });
    ev(S, 'Mission over.');
  }
}
function assess(S, id, verdict, note, by) {
  for (var i = 0; i < S.reports.length; i++) { var r = S.reports[i]; if (r.id === id && r.status === 'open') { r.status = 'assessed'; r.verdict = verdict; r.note = note || ''; r.by = by || ''; r.tAss = S.t; r.cmdExp = S.t + (S.cfg.command.decideWithin || 40); return true; } }
  return false;
}
function cqueue(S) { return S.reports.filter(function (r) { return r.status === 'assessed'; }).sort(function (a, b) { return a.tAss - b.tAss; }); }
/* why a robot cannot take a re-check order now ('' = it can) */
function busyReason(S, st) {
  if (!st || st.kind === 'mast') return 'cannot move';
  if (!st.alive) return 'lost';
  if (st.charging) return 'recharging, ready in ' + Math.max(1, Math.ceil(st.charging - S.t)) + ' s';
  if (st.goingHome) return 'low battery, returning to recharge';
  if (st.halted) return 'holding position';
  if (st.returning) return 'returning to its start point';
  return '';
}
/* commander's re-check: the preferred robot if it can go, otherwise the other mobile robot; returns {asset} or {error} */
function recheck(S, pref, x, y) {
  var order = [pref === 'ground' ? 'ground' : 'drone', pref === 'ground' ? 'drone' : 'ground'], why = [];
  for (var i = 0; i < order.length; i++) { var st = S.assets[order[i]], b = busyReason(S, st); if (!b && retask(S, order[i], x, y)) return { asset: order[i] }; why.push(ASSETS[order[i]].name + ': ' + (b || 'busy')); }
  return { error: 'No robot can re-check now. ' + why.join(' · ') + '.' };
}
function retask(S, asset, x, y) {
  var st = S.assets[asset]; if (busyReason(S, st)) return false;
  st.revisit = { x: clamp(x, 0, W - 1), y: clamp(y, 0, H - 1), arrived: st.kind !== 'drone', until: null, ordered: true };
  ev(S, st.name + ': ordered to re-check square ' + square(x, y) + '.'); return true;
}
function decide(S, id, decision) {
  for (var i = 0; i < S.reports.length; i++) { var r = S.reports[i]; if (r.id === id && (r.status === 'open' || r.status === 'assessed')) { r.status = decision; r.tDec = S.t; return true; } }
  return false;
}
function queue(S) {
  var o = S.cfg.operator.order, q = S.reports.filter(function (r) { return r.status === 'open'; });
  q.sort(o === 'confidence' ? function (a, b) { return b.conf - a.conf || a.tArr - b.tArr; } : o === 'newest' ? function (a, b) { return b.tArr - a.tArr; } : function (a, b) { return a.tArr - b.tArr || a.id - b.id; });
  return q;
}
function score(S) {
  var ops = { n: 0, ok: 0 }, found = {}, badSrc = {}, falseConf = 0, misplaced = 0, expired = 0, tFirst = null, decTimes = [];
  S.reports.forEach(function (r) {
    if (r.status === 'expired') expired++;
    if (r.status === 'confirmed' || r.status === 'rejected') decTimes.push(r.tDec - r.tArr);
    if (r.verdict) { ops.n++; var ok = (r.verdict === 'real') === (r.real && Math.hypot(r.x - r.tx, r.y - r.ty) <= 5); if (ok) ops.ok++; }
    if (r.status !== 'confirmed') return;
    var err = Math.hypot(r.x - r.tx, r.y - r.ty);
    if (r.real && err <= 5) { if (!found[r.src]) found[r.src] = r.tDec; if (tFirst == null || r.tDec < tFirst) tFirst = r.tDec; }
    else { badSrc[r.src] = r.real ? 'm' : 'f'; }
  });
  Object.keys(badSrc).forEach(function (k) { if (found[k] != null) return; falseConf++; if (badSrc[k] === 'm') misplaced++; });
  var obs = 0; for (var i = 0; i < W * H; i++) obs += S.observed[i];
  var area = S.watchN ? Math.round(S.watchSum / S.watchN / (W * H) * 100) : 0, seenOnce = Math.round(obs / (W * H) * 100), nFound = Object.keys(found).length;
  var pts = { found: nFound * 30, falseConf: -20 * falseConf, expired: -4 * expired, area: area, first: tFirst == null ? 0 : Math.max(0, Math.round(30 - tFirst / 8)), dropped: -S.counters.dropped };
  var total = 0; Object.keys(pts).forEach(function (k) { total += pts[k]; });
  var perAsset = {};
  ['drone', 'ground', 'mast'].forEach(function (k) { var st = S.assets[k], o = 0; for (var i = 0; i < W * H; i++) o += S.obsBy[k][i]; perAsset[k] = { area: Math.round(o / (W * H) * 100), realDetected: Object.keys(st.stats.realDet).length, reports: st.stats.reports, falseSent: st.stats.falseSent }; });
  var meanDec = decTimes.length ? decTimes.reduce(function (a, b) { return a + b; }, 0) / decTimes.length : 0;
  return { seenOnce: seenOnce, found: nFound, foundIds: Object.keys(found), falseConf: falseConf, misplaced: misplaced, expired: expired, area: area, tFirst: tFirst, dropped: S.counters.dropped,
           pts: pts, total: total, perAsset: perAsset, ops: ops, workload: { expired: expired, meanDecision: Math.round(meanDec * 10) / 10, maxQueue: S.maxQueue, reports: S.reports.length, filtered: S.reports.filter(function (r) { return r.status === 'filtered'; }).length } };
}
function runHeadless(cfg, spec, policy) {
  var S = createSim(cfg, spec);
  while (!S.done) { step(S, 0.25); if (policy) policy(S); }
  return S;
}
function logHash(S) { return hashStr(JSON.stringify(S.reports.map(function (r) { return [r.id, r.asset, r.sensor, r.tArr, r.conf, r.src, r.status, Math.round(r.x * 100)]; })) + JSON.stringify(S.events)); }

root.SimCore = { DRONE_ALT: DRONE_ALT, DET: DET, CLUT: CLUT, BASE: BASE, RECHARGE: RECHARGE, groundEndurance: groundEndurance, zonesCovered: zonesCovered, W: W, H: H, CELL_M: CELL_M, T: T, WORLD: WORLD, ZONES: ZONES, CONTACTS: CONTACTS, SENSORS: SENSORS, WEATHER: WEATHER, ASSETS: ASSETS, PRESETS: PRESETS,
  REVISIT: REVISIT, PAYLOAD: PAYLOAD, idx: idx, inb: inb, zoneOf: zoneOf, square: square, rating: rating, payloadOf: payloadOf, droneEndurance: droneEndurance,
  contactPos: contactPos, contactsFor: contactsFor, ROUTES: ROUTES, routeTemplate: routeTemplate, groundRoute: groundRoute, setThreshold: setThreshold, GSPEED: GSPEED, GDRAIN: GDRAIN, homeTime: homeTime, bfsRoad: bfsRoad, pathLength: pathLength, defaultPath: defaultPath, defaultConfig: defaultConfig,
  applyPreset: applyPreset, roundSpec: roundSpec, validate: validate, createSim: createSim, step: step, decide: decide, assess: assess, cqueue: cqueue, retask: retask, recheck: recheck, busyReason: busyReason, queue: queue, score: score,
  runHeadless: runHeadless, logHash: logHash, hashStr: hashStr };
if (typeof module !== 'undefined' && module.exports) module.exports = root.SimCore;
})(typeof window !== 'undefined' ? window : globalThis);
