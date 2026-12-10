// CLAUDE-OWNED (game-sim/viewer). Isometric replay of ONE simulated game from the SIM-1 engine's event log.
// Original art: parchment-and-ink court, block-built players. A visual replay, not a forecast or a pick.
'use strict';

// ---------- small utilities ----------
const $ = (id) => document.getElementById(id);
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => clamp(Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1)), 0, 255)); return `rgb(${c[0]},${c[1]},${c[2]})`; }
const fmtClock = (c) => { const m = Math.floor(c / 60), s = c - m * 60; return c >= 60 ? `${m}:${String(Math.floor(s)).padStart(2, '0')}` : s.toFixed(1); };
const qName = (p) => (p <= 4 ? ['1st', '2nd', '3rd', '4th'][p - 1] : (p === 5 ? 'OT' : `${p - 4}OT`));
const last = (n) => { const p = n.split(' '); return p.length > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(p[p.length - 1]) ? p[p.length - 2] : p[p.length - 1]; };

// ---------- court geometry (feet): X 0..94 along the length, Y 0..50 across, Z up ----------
const BX = [5.25, 88.75];           // basket X at left / right end
const RIM_Z = 10, HAND_Z = 4.2;

// ---------- canvas + isometric projection ----------
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, SC = 8, OX = 0, OY = 0, DPR = 1;
// Court area (screen px) and camera: on phones the court is drawn larger than the screen and the camera follows the ball.
let AX0 = 0, AY0 = 64, AW = 0, AH = 0, CAMX = 0, CAMT = 0, LAYW = 0, PHONE = false;
function resize() {
  DPR = window.devicePixelRatio || 1; W = window.innerWidth; H = window.innerHeight;
  cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  PHONE = W < 760;
  const hudB = $('hud').getBoundingClientRect().bottom;
  const SHORT = !PHONE && H < 520;  // phone held sideways: narrow play-by-play column, no gap above the court
  if (PHONE) { AX0 = 0; AY0 = hudB + 4; AW = W; AH = Math.max(120, $('feed').getBoundingClientRect().top - 4 - AY0); }
  else if (SHORT) { AX0 = 0; AY0 = hudB + 2; AW = W - 246; AH = H - AY0 - 44; }
  else { AX0 = 0; AY0 = hudB + 26; AW = W - 330; AH = H - AY0 - 60; }
  const c = 0.8660254;
  // court bounding box in iso units: x from -50*c to 94*c, y from 0 to 72 (plus heights)
  SC = PHONE ? Math.min(AH / 80, (AW * 1.8) / 132) : SHORT ? Math.min(AH / 80, (AW * 1.5) / 132) : Math.min(AW / 132, AH / 86);
  LAYW = Math.max(AW, 132 * SC);                       // width of the drawn court layer
  OX = AX0 + 14 + (LAYW - (144 * c) * SC) / 2 + 50 * c * SC;
  OY = AY0 + (AH - 74 * SC) / 2 + 8 * SC;
  CAMX = CAMT = Math.min(0, (AW - LAYW) / 2);
  buildCourtLayer();
}
function P(X, Y, Z = 0) { return [CAMX + OX + (X - Y) * 0.8660254 * SC, OY + (X + Y) * 0.5 * SC - Z * SC * 0.92]; }
function camFollow(bp, dt) {
  if (LAYW <= AW) { CAMX = 0; return; }
  const bx = OX + (bp[0] - bp[1]) * 0.8660254 * SC;   // ball x on the layer
  CAMT = clamp(AX0 + AW / 2 - bx, AW - LAYW, 0);
  CAMX += (CAMT - CAMX) * Math.min(1, dt * 3);
}

// ---------- static court layer (drawn once per resize) ----------
let courtLayer = null;
function buildCourtLayer() {
  const keepCam = CAMX; CAMX = 0;  // the layer is drawn without the camera shift; draw() offsets it
  courtLayer = document.createElement('canvas'); courtLayer.width = Math.ceil(LAYW + AX0) * DPR; courtLayer.height = H * DPR;
  const g = courtLayer.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const poly = (pts, fill, stroke, lw = 1) => { g.beginPath(); pts.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z || 0); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const line = (pts, stroke, lw = 1.6, close = false) => { g.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = P(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); if (close) g.closePath(); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); };
  const arc = (cx, cy, r, a0, a1, n = 48) => { const pts = []; for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return pts; };
  // surround (stone/earth) and apron
  poly([[-9, -9], [103, -9], [103, 59], [-9, 59]], '#2a2118');
  poly([[-6, -7], [100, -7], [100, 57], [-6, 57]], '#b59a71', '#6b5438', 1.2);
  // floor: parchment-wood
  poly([[0, 0], [94, 0], [94, 50], [0, 50]], '#e2d2ad');
  // planks (faint ink lines along the length) and paper speckle
  g.save(); g.beginPath(); [[0, 0], [94, 0], [94, 50], [0, 50]].forEach(([x, y], i) => { const [a, b] = P(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.clip();
  for (let y = 2.5; y < 50; y += 2.5) line([[0, y], [94, y]], 'rgba(90,64,38,0.10)', 1);
  const r = rng(77);
  for (let k = 0; k < 2600; k++) { const [a, b] = P(r() * 94, r() * 50); g.fillStyle = `rgba(80,55,30,${0.04 + r() * 0.08})`; g.fillRect(a, b, 1.2, 1.2); }
  g.restore();
  const ink = '#5a4329', inkW = Math.max(1.2, SC * 0.16);
  // paint (keys) tinted, centre circle fill
  for (const side of [0, 1]) {
    const x0 = side ? 94 - 19 : 0, x1 = side ? 94 : 19;
    poly([[x0, 17], [x1, 17], [x1, 33], [x0, 33]], 'rgba(150,80,50,0.20)');
  }
  poly(arc(47, 25, 6, 0, Math.PI * 2).map(([x, y]) => [x, y]), 'rgba(150,80,50,0.18)');
  // lines
  line([[0, 0], [94, 0], [94, 50], [0, 50]], ink, inkW, true);
  line([[47, 0], [47, 50]], ink, inkW);
  line(arc(47, 25, 6, 0, Math.PI * 2), ink, inkW);
  line(arc(47, 25, 2, 0, Math.PI * 2), ink, inkW * 0.8);
  for (const side of [0, 1]) {
    const s = side ? -1 : 1, base = side ? 94 : 0, bx = BX[side];
    line([[base, 17], [base + s * 19, 17], [base + s * 19, 33], [base, 33]], ink, inkW);
    line(arc(base + s * 19, 25, 6, -Math.PI / 2, Math.PI / 2).map(([x, y]) => [base + s * 19 + (x - base - s * 19) * s, y]), ink, inkW);
    // three-point line: corners at Y=3/47 to where the 23.75 arc meets them
    const cornerLen = 14;
    const a0 = Math.asin(22 / 23.75);
    const arcPts = arc(0, 0, 23.75, -a0, a0, 60).map(([x, y]) => [bx + s * x, 25 + y]);
    line([[base, 3], [bx + s * 23.75 * Math.cos(a0), 3]], ink, inkW);
    line([[base, 47], [bx + s * 23.75 * Math.cos(a0), 47]], ink, inkW);
    line(arcPts, ink, inkW);
    line(arc(0, 0, 4, -Math.PI / 2, Math.PI / 2, 24).map(([x, y]) => [bx + s * x, 25 + y]), ink, inkW * 0.8);
    void cornerLen;
  }
  // benches and scorer's table on the Y<0 side
  for (const t of [0, 1]) { const x0 = t === 0 ? 27 : 53; poly([[x0, -5.6], [x0 + 14, -5.6], [x0 + 14, -3.8], [x0, -3.8]], '#6f5236', '#3a2a1b'); }
  poly([[43, -6], [51, -6], [51, -3.6], [43, -3.6]], '#4a3725', '#2a1d12');
  // midcourt mark: small original emblem
  g.save(); const [mx, my] = P(47, 25); g.font = `${Math.max(9, SC * 1.5)}px Georgia`; g.fillStyle = 'rgba(70,50,30,0.55)'; g.textAlign = 'center';
  g.fillText('SIM', mx, my + SC * 0.5); g.restore();
  CAMX = keepCam;
}

// ---------- drawing primitives ----------
function isoBox(X, Y, Z, w, d, h, top, left, right) {
  const x0 = X - w / 2, x1 = X + w / 2, y0 = Y - d / 2, y1 = Y + d / 2;
  const q = (pts, c) => { ctx.beginPath(); pts.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 0.7; ctx.stroke(); };
  q([[x0, y1, Z], [x1, y1, Z], [x1, y1, Z + h], [x0, y1, Z + h]], left);    // face toward +Y (left on screen)
  q([[x1, y0, Z], [x1, y1, Z], [x1, y1, Z + h], [x1, y0, Z + h]], right);   // face toward +X (right on screen)
  q([[x0, y0, Z + h], [x1, y0, Z + h], [x1, y1, Z + h], [x0, y1, Z + h]], top);
}
function shadow(X, Y, r, a = 0.28) { const [x, y] = P(X, Y); ctx.beginPath(); ctx.ellipse(x, y, r * SC * 0.95, r * SC * 0.5, 0, 0, Math.PI * 2); ctx.fillStyle = `rgba(30,18,8,${a})`; ctx.fill(); }

function drawPlayer(pl, X, Y, Z, moving, phase, team, label, hot, seated) {
  const col = team.color, trim = team.trim;
  shadow(X, Y, 1.25, seated ? 0.18 : 0.3);
  const legH = seated ? 1.2 : 2.9, bodyH = 2.7, headS = 1.05, w = 1.45, d = 1.05;
  const bob = moving ? Math.abs(Math.sin(phase)) * 0.25 : 0;
  const s1 = moving ? Math.sin(phase) * 0.35 : 0;
  // legs
  isoBox(X - 0.35 + s1 * 0.4, Y - s1 * 0.4, Z, 0.55, 0.55, legH, shade(trim, 0.75), shade(trim, 0.6), shade(trim, 0.5));
  isoBox(X + 0.35 - s1 * 0.4, Y + s1 * 0.4, Z, 0.55, 0.55, legH, shade(trim, 0.75), shade(trim, 0.6), shade(trim, 0.5));
  // torso (jersey) with trim stripe
  isoBox(X, Y, Z + legH + bob, w, d, bodyH, shade(col, 1.25), shade(col, 0.9), shade(col, 0.72));
  isoBox(X, Y, Z + legH + bob + bodyH * 0.55, w + 0.02, d + 0.02, 0.28, shade(trim, 1.05), shade(trim, 0.85), shade(trim, 0.7));
  // head token
  isoBox(X, Y, Z + legH + bodyH + bob + 0.1, headS, headS, headS, '#d8c39a', '#b89f74', '#9f875f');
  if (label) LABELS.push({ xy: P(X, Y, Z + legH + bodyH + headS + 1.4), text: label, hot });
}
let LABELS = [];
function drawLabels() {
  const fs = Math.max(9, Math.min(13, SC * 1.0)); const placed = [];
  LABELS.sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0));
  for (const L of LABELS) {
    ctx.font = `${L.hot ? 'bold ' : ''}${fs}px Georgia`; const tw = ctx.measureText(L.text).width + 6; const [lx, ly] = L.xy;
    const r = [lx - tw / 2, ly - fs, tw, fs + 3];
    if (!L.hot && placed.some((q) => r[0] < q[0] + q[2] && q[0] < r[0] + r[2] && r[1] < q[1] + q[3] && q[1] < r[1] + r[3])) continue;
    placed.push(r); ctx.textAlign = 'center';
    ctx.fillStyle = L.hot ? 'rgba(181,69,47,0.92)' : 'rgba(234,223,198,0.78)'; ctx.fillRect(r[0], r[1], r[2], r[3]);
    ctx.fillStyle = L.hot ? '#f7ecd5' : '#3e2f20'; ctx.fillText(L.text, lx, ly);
  }
  LABELS = [];
}

function drawHoop(side, flash) {
  const s = side ? -1 : 1, base = side ? 94 : 0, bx = BX[side];
  // stanchion behind the baseline, arm, backboard, rim, net
  isoBox(base - s * 3.2, 25, 0, 1.4, 3.2, 0.9, '#5a4732', '#46372a', '#3a2d22');
  isoBox(base - s * 3.2, 25, 0, 0.6, 0.6, 12.6, '#6d5a44', '#55452f', '#4a3c29');
  const armPts = [[base - s * 3.2, 25, 12.4], [base + s * 4, 25, 12.4]];
  ctx.beginPath(); armPts.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.strokeStyle = '#4a3c29'; ctx.lineWidth = Math.max(2, SC * 0.35); ctx.stroke();
  // backboard: thin plane at X = base + s*4
  const bxp = base + s * 4;
  const bb = [[bxp, 22, 9], [bxp, 28, 9], [bxp, 28, 12.5], [bxp, 22, 12.5]];
  ctx.beginPath(); bb.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath();
  ctx.fillStyle = 'rgba(240,232,212,0.78)'; ctx.fill(); ctx.strokeStyle = '#3e2f20'; ctx.lineWidth = 1.4; ctx.stroke();
  const sq = [[bxp, 24, 10], [bxp, 26, 10], [bxp, 26, 11.5], [bxp, 24, 11.5]];
  ctx.beginPath(); sq.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); ctx.strokeStyle = '#8a3b2a'; ctx.lineWidth = 1.1; ctx.stroke();
  // net (lines from rim to a smaller ring below)
  ctx.strokeStyle = flash ? 'rgba(255,250,235,0.95)' : 'rgba(245,240,228,0.7)'; ctx.lineWidth = 0.8;
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; const [x1, y1] = P(bx + 0.75 * Math.cos(a), 25 + 0.75 * Math.sin(a), RIM_Z); const [x2, y2] = P(bx + 0.42 * Math.cos(a + 0.3), 25 + 0.42 * Math.sin(a + 0.3), RIM_Z - (flash ? 2.2 : 1.6)); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  // rim
  ctx.beginPath(); for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2; const [x, y] = P(bx + 0.75 * Math.cos(a), 25 + 0.75 * Math.sin(a), RIM_Z); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.strokeStyle = flash ? '#ffb347' : '#c9572c'; ctx.lineWidth = Math.max(1.8, SC * 0.28); ctx.stroke();
}

function drawBall(X, Y, Z) {
  shadow(X, Y, 0.55, 0.22 + 0.18 / (1 + Z * 0.3));
  const [x, y] = P(X, Y, Z + 0.45); const r = Math.max(3, SC * 0.5);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#c8682f'; ctx.fill(); ctx.strokeStyle = '#3b1f10'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.strokeStyle = 'rgba(59,31,16,0.7)'; ctx.lineWidth = 0.7; ctx.stroke();
}

// ---------- replay model ----------
let G = null;          // game json
let beats = [];        // precomputed presentation beats
let total = 0;         // presentation seconds at 1x
let FRAME_DT = 0.016;
let T = 0, speed = 2, playing = true, showNames = true, lastFeed = -1;

const key = (t, i) => `${t}:${i}`;
const dirOf = (team, period) => { const right = (team === 0) === (period <= 2); return right ? 1 : 0; }; // index into BX
const benchPos = (team, slot) => [(team === 0 ? 28 : 54) + (slot % 9) * 1.5, -4.7];

function spots(bxIdx) {
  const bx = BX[bxIdx], d = bxIdx === 1 ? 1 : -1; // d: direction of attack (+X for right basket)
  const at = (dx, y) => [bx - d * dx, y];
  return { top: at(25, 25), wingL: at(19, 7), wingR: at(19, 43), cornL: at(1.2, 3.2), cornR: at(1.2, 46.8), postL: at(6, 19.5), postR: at(6, 30.5), elbL: at(14, 18), elbR: at(14, 32) };
}
const PREF = { G: ['top', 'wingL', 'wingR', 'cornR', 'cornL', 'elbL'], F: ['wingR', 'cornL', 'cornR', 'wingL', 'elbR', 'postL'], C: ['postR', 'postL', 'elbL', 'elbR', 'top'] };
function formation(team, lineup, bxIdx) {
  const S = spots(bxIdx), used = new Set(), out = {};
  const order = [...lineup].sort((a, b) => 'GFC'.indexOf(G.teams[team].players[a].group) - 'GFC'.indexOf(G.teams[team].players[b].group));
  for (const i of order) { const g = G.teams[team].players[i].group || 'F'; const s = PREF[g].find((k) => !used.has(k)) || Object.keys(S).find((k) => !used.has(k)); used.add(s); out[i] = S[s]; }
  return { pos: out, order };
}
function defense(offTeam, offPos, offOrder, defTeam, defLineup, bxIdx) {
  const bx = BX[bxIdx], out = {}; const dl = [...defLineup].sort((a, b) => 'GFC'.indexOf(G.teams[defTeam].players[a].group) - 'GFC'.indexOf(G.teams[defTeam].players[b].group));
  dl.forEach((j, k) => { const o = offPos[offOrder[k % offOrder.length]]; out[j] = [lerp(o[0], bx, 0.3), lerp(o[1], 25, 0.3) + 0.8]; });
  return out;
}

function buildBeats() {
  beats = []; const R = rng(G.meta.seed || 1);
  const on = [new Set(G.teams[0].starters), new Set(G.teams[1].starters)];
  const pos = {}; // current end positions
  for (const t of [0, 1]) G.teams[t].players.forEach((p, i) => { pos[key(t, i)] = benchPos(t, i); });
  let offense = 0, handler = null, period = 1, score = [0, 0], prevT = 0, clock = 720;
  const pg = (t) => { const l = [...on[t]]; return l.find((i) => G.teams[t].players[i].group === 'G') ?? l[0]; };
  const nameOf = (t, i) => (i == null ? G.teams[t].abbr : G.teams[t].players[i].name);
  const evs = G.events;

  function place(targets, extra = {}) { // targets for all on-floor players; off-floor go to bench
    const tg = {};
    for (const t of [0, 1]) G.teams[t].players.forEach((p, i) => { const k = key(t, i); tg[k] = on[t].has(i) ? (targets[k] || pos[k]) : benchPos(t, i); });
    return Object.assign(tg, extra);
  }
  function setPlay(off) { // half-court formation for offense team `off`
    const bxI = dirOf(off, period); const F = formation(off, [...on[off]], bxI); const D = defense(off, F.pos, F.order, 1 - off, [...on[1 - off]], bxI);
    const tg = {}; for (const i in F.pos) tg[key(off, +i)] = F.pos[i]; for (const j in D) tg[key(1 - off, +j)] = D[j];
    return { tg, bxI };
  }
  function push(b) {
    b.start = beats.length ? beats[beats.length - 1].start + beats[beats.length - 1].dur : 0;
    b.from = Object.assign({}, pos); b.to = b.to || place({});
    b.onFloor = [new Set(on[0]), new Set(on[1])]; b.period = period; b.scoreBefore = [...score];
    beats.push(b); Object.assign(pos, b.to);
  }
  function shotSpot(zone, bxI) {
    const bx = BX[bxI], d = bxI === 1 ? 1 : -1; let r, th = (R() * 2 - 1) * 1.35;
    if (zone === 'rim') r = 1 + R() * 2.2; else if (zone === 'short2') r = 6 + R() * 7; else if (zone === 'long2') r = 15 + R() * 6; else { r = Math.abs(th) > 1.2 ? 22.4 : 24.4 + R() * 1.5; }
    if (zone === 'three' && Math.abs(th) > 1.2) { th = Math.sign(th) * 1.4; }
    return [clamp(bx - d * r * Math.cos(th), 1, 93), clamp(25 + r * Math.sin(th), 2, 48)];
  }

  for (let k = 0; k < evs.length; k++) {
    const e = evs[k]; const gameDt = Math.max(0, e.t - prevT); const c0 = clock; clock = e.c; period = e.p;
    const base = { clock0: c0, clock1: e.c, ev: e, texts: [], jumps: {}, ballSeg: [], hold: null, feed: null, scoreAt: null, flash: null, banner: null };
    if (e.type === 'period_start') {
      offense = e.p === 1 ? offense : offense; clock = e.p <= 4 ? 720 : 300;
      push(Object.assign(base, { dur: 1.4, clock0: clock, clock1: clock, banner: `${qName(e.p)} ${e.p <= 4 ? 'Quarter' : ''}`.trim(), to: place(setPlay(offense).tg), feed: `Start of ${qName(e.p)}${e.p <= 4 ? ' quarter' : ''}` }));
    } else if (e.type === 'jumpball') {
      offense = e.team; const cx = 47;
      const tg = {}; let a = 0;
      for (const t of [0, 1]) for (const i of on[t]) { tg[key(t, i)] = [cx + Math.cos(a) * 9, 25 + Math.sin(a) * 9]; a += Math.PI / 4; }
      let jW = e.winner, jL = e.loser;
      if (jW == null) { jW = pg(e.team); jL = pg(1 - e.team); }
      tg[key(e.team, jW)] = [cx + (dirOf(e.team, period) ? -0.9 : 0.9), 25]; tg[key(1 - e.team, jL)] = [cx + (dirOf(e.team, period) ? 0.9 : -0.9), 25];
      const recv = [...on[e.team]].find((i) => i !== jW) ?? jW; tg[key(e.team, recv)] = [cx + (dirOf(e.team, period) ? 5 : -5), 22];
      const b = Object.assign(base, { dur: 2.6, to: place(tg), feed: `Jump ball: ${last(nameOf(e.team, jW))} vs ${last(nameOf(1 - e.team, jL))}, ${G.teams[e.team].abbr} gains possession` });
      b.jumps[key(e.team, jW)] = [1.25, 1.85, 3.2]; b.jumps[key(1 - e.team, jL)] = [1.25, 1.85, 3.0];
      b.ballSeg.push({ t0: 0.6, t1: 1.6, from: [cx, 25, 6], to: [cx, 25, 15], apex: 0 }, { t0: 1.6, t1: 2.2, from: [cx, 25, 15], to: ['P', key(e.team, recv)], apex: 1.5 });
      b.hold0 = null; b.hold = key(e.team, recv); handler = [e.team, recv];
      push(b);
    } else if (e.type === 'shot') {
      const t = e.team, i = e.player; offense = t; const S = setPlay(t); const bxI = S.bxI; const bx = BX[bxI];
      const spot = shotSpot(e.fouled ? (e.zone === 'three' ? 'three' : 'rim') : e.zone, bxI); S.tg[key(t, i)] = spot;
      // nearest defender closes out
      const defs = [...on[1 - t]]; let nd = defs[0], best = 1e9; for (const j of defs) { const p = S.tg[key(1 - t, j)]; const dd = (p[0] - spot[0]) ** 2 + (p[1] - spot[1]) ** 2; if (dd < best) { best = dd; nd = j; } }
      S.tg[key(1 - t, nd)] = [lerp(spot[0], bx, 0.14), spot[1] + 0.9];
      const dur = Math.max(2.6, gameDt / 4); const rel = dur - 1.6;
      const b = Object.assign(base, { dur, to: place(S.tg), moveT: rel - 0.1 });
      const startHolder = handler && handler[0] === t && on[t].has(handler[1]) ? handler[1] : pg(t);
      const passer = e.ast != null ? e.ast : (startHolder !== i ? startHolder : null);
      b.hold0 = key(t, passer != null ? passer : i);
      if (passer != null && passer !== i) b.ballSeg.push({ t0: rel - 0.55, t1: rel - 0.2, from: ['P', key(t, passer)], to: ['P', key(t, i)], apex: 1.2 });
      b.jumps[key(t, i)] = [rel - 0.1, rel + 0.45, e.zone === 'rim' ? 2.4 : 1.6];
      const rim = [bx, 25, RIM_Z + 0.4]; const dist = Math.hypot(spot[0] - bx, spot[1] - 25);
      if (e.blk != null && !e.made) {
        b.jumps[key(1 - t, e.blk)] = [rel, rel + 0.55, 2.6]; S.tg[key(1 - t, e.blk)] = [lerp(spot[0], bx, 0.12), spot[1] - 0.8]; b.to = place(S.tg);
        b.ballSeg.push({ t0: rel + 0.1, t1: rel + 0.35, from: ['P', key(t, i), 2.5], to: [lerp(spot[0], bx, 0.25), spot[1] + 1, 9], apex: 0.5 },
                       { t0: rel + 0.35, t1: dur, from: [lerp(spot[0], bx, 0.25), spot[1] + 1, 9], to: [lerp(spot[0], bx, 0.5), spot[1] + (R() * 10 - 5), 1], apex: 1 });
        b.texts.push({ t: rel + 0.3, text: 'BLOCK', at: key(1 - t, e.blk), col: '#3e2f20' });
        b.feed = `${last(nameOf(t, i))} ${e.zone === 'three' ? '3-pt' : e.zone === 'rim' ? 'layup' : 'jumper'} blocked by ${last(nameOf(1 - t, e.blk))}`;
      } else {
        b.ballSeg.push({ t0: rel + 0.15, t1: rel + 0.75, from: ['P', key(t, i), 3.6], to: rim, apex: 4 + dist * 0.22 });
        const land = rel + 0.75;
        if (e.made) {
          b.ballSeg.push({ t0: land, t1: land + 0.35, from: rim, to: [bx, 25, 0.6], apex: 0 }, { t0: land + 0.35, t1: dur, from: [bx, 25, 0.6], to: [bx - (bxI ? 1.5 : -1.5), 25, 0], apex: 1.2 });
          score[t] += e.pts; b.scoreAt = [land, [...score]]; b.flash = [bxI, land, land + 0.5];
          b.texts.push({ t: land, text: `+${e.pts}`, at: key(t, i), col: '#b5452f' });
          b.feed = `${last(nameOf(t, i))} makes ${e.zone === 'three' ? '3-pt shot' : e.zone === 'rim' ? 'layup' : e.zone === 'short2' ? 'short jumper' : 'mid-range jumper'}${e.ast != null ? ` (${last(nameOf(t, e.ast))} assist)` : ''}`;
          handler = [1 - t, null];
        } else if (e.fouled) {
          b.ballSeg.push({ t0: land, t1: dur, from: rim, to: [lerp(bx, spot[0], 0.3), 25 + (R() * 6 - 3), 0.5], apex: 2 });
          b.feed = `${last(nameOf(t, i))} fouled on the shot`;
        } else {
          const away = [lerp(bx, spot[0], 0.25) + (R() * 4 - 2), 25 + (R() * 10 - 5), RIM_Z + 2.5];
          b.ballSeg.push({ t0: land, t1: dur, from: rim, to: away, apex: 1.5 });
          b.feed = `${last(nameOf(t, i))} misses ${e.zone === 'three' ? '3-pt shot' : e.zone === 'rim' ? 'layup' : 'jumper'}`;
          b.missAt = away;
        }
      }
      b.hot = [key(t, i)]; push(b);
      handler = e.made ? [1 - t, null] : handler;
    } else if (e.type === 'oreb' || e.type === 'dreb') {
      const t = e.team, i = e.player; const prev = beats[beats.length - 1]; const bxI = dirOf(e.type === 'oreb' ? t : 1 - t, period); const bx = BX[bxI];
      const from = (prev && prev.missAt) || (prev && prev.ftMissAt) || [bx, 25, RIM_Z + 1];
      const spot = [lerp(bx, 47, 0.07) + (R() * 4 - 2), 25 + (R() * 10 - 5)];
      const tg = Object.assign({}, prev ? prev.to : {}); tg[key(t, i)] = spot;
      const b = Object.assign(base, { dur: 1.1, to: place(tg), moveT: 0.6 });
      b.jumps[key(t, i)] = [0.45, 0.95, 2.4];
      b.ballSeg.push({ t0: 0, t1: 0.75, from, to: ['P', key(t, i), 3.6], apex: 1.5 });
      b.hold = key(t, i); b.feed = `${last(nameOf(t, i))} ${e.type === 'oreb' ? 'offensive' : 'defensive'} rebound`; b.hot = [key(t, i)];
      handler = [t, i]; offense = t; push(b);
    } else if (e.type === 'teamreb') {
      const prev = beats[beats.length - 1]; const from = (prev && (prev.missAt || prev.ftMissAt)) || [47, 25, 5];
      const b = Object.assign(base, { dur: 0.9, to: prev ? Object.assign({}, prev.to) : place({}) });
      b.ballSeg.push({ t0: 0, t1: 0.8, from, to: [from[0], -1.5, 0.5], apex: 2 }); b.feed = `${G.teams[e.team].abbr} team rebound`;
      handler = [e.team, null]; offense = e.team; push(b);
    } else if (e.type === 'turnover') {
      const t = e.team; offense = t; const S = setPlay(t); const dur = Math.max(1.8, gameDt / 4);
      const i = e.player != null ? e.player : (handler && handler[0] === t && handler[1] != null ? handler[1] : pg(t));
      const b = Object.assign(base, { dur, to: place(S.tg), moveT: dur - 0.7 }); b.hold0 = key(t, i);
      if (e.kind === 'steal' && e.stealer != null) {
        b.ballSeg.push({ t0: dur - 0.6, t1: dur - 0.25, from: ['P', key(t, i)], to: ['P', key(1 - t, e.stealer)], apex: 0.4 });
        b.texts.push({ t: dur - 0.3, text: 'STEAL', at: key(1 - t, e.stealer), col: '#3e2f20' }); b.hold = key(1 - t, e.stealer);
        b.feed = `${last(nameOf(1 - t, e.stealer))} steals from ${last(nameOf(t, i))}`; handler = [1 - t, e.stealer]; b.hot = [key(1 - t, e.stealer)];
      } else {
        const lab = e.kind === 'offensive_foul' ? 'OFFENSIVE FOUL' : e.kind === 'team' ? 'SHOT CLOCK' : 'TURNOVER';
        b.ballSeg.push({ t0: dur - 0.55, t1: dur, from: ['P', key(t, i)], to: [lerp(47, 94, R()), R() < 0.5 ? -1 : 51, 0.5], apex: 1.2 });
        b.texts.push({ t: dur - 0.5, text: lab, at: key(t, i), col: '#b5452f' });
        b.feed = e.kind === 'offensive_foul' ? `Offensive foul on ${last(nameOf(t, i))}` : e.kind === 'team' ? `${G.teams[t].abbr} shot-clock violation` : `${last(nameOf(t, i))} turnover`;
        handler = [1 - t, null];
      }
      push(b); offense = 1 - t;
    } else if (e.type === 'foul') {
      const t = e.team, i = e.player; const prev = beats[beats.length - 1];
      const b = Object.assign(base, { dur: 1.0, to: prev ? Object.assign({}, prev.to) : place({}) });
      b.texts.push({ t: 0.05, text: `FOUL ${e.count}`, at: key(t, i), col: '#b5452f' });
      b.feed = `${e.kind === 'shooting' ? 'Shooting foul' : e.kind === 'intentional' ? 'Intentional foul' : 'Foul'} on ${last(nameOf(t, i))} (${e.count})`; b.hot = [key(t, i)];
      b.whistle = true; push(b);
    } else if (e.type === 'ft') {
      const t = e.team, i = e.player; const bxI = dirOf(t, period); const bx = BX[bxI], d = bxI ? 1 : -1;
      const tg = {}; tg[key(t, i)] = [bx - d * 13.75, 25];
      const laneD = [...on[1 - t]], laneO = [...on[t]].filter((x) => x !== i); const slots = [[2.2, 16.2], [2.2, 33.8], [5.2, 16.2], [5.2, 33.8], [8.2, 16.2], [8.2, 33.8]];
      laneD.slice(0, 2).forEach((j, n) => { const s = slots[n]; tg[key(1 - t, j)] = [bx - d * s[0], s[1]]; });
      laneO.slice(0, 2).forEach((j, n) => { const s = slots[2 + n]; tg[key(t, j)] = [bx - d * s[0], s[1]]; });
      laneD.slice(2).forEach((j, n) => { tg[key(1 - t, j)] = [bx - d * (20 + n * 3), 12 + n * 12]; });
      laneO.slice(2).forEach((j, n) => { tg[key(t, j)] = [bx - d * (27 + n * 2), 18 + n * 14]; });
      const b = Object.assign(base, { dur: 1.7, to: place(tg), moveT: 0.7 }); b.hold0 = key(t, i);
      b.ballSeg.push({ t0: 0.95, t1: 1.45, from: ['P', key(t, i), 3.4], to: [bx, 25, RIM_Z + 0.4], apex: 4 });
      if (e.made) {
        b.ballSeg.push({ t0: 1.45, t1: 1.7, from: [bx, 25, RIM_Z + 0.4], to: [bx, 25, 0.6], apex: 0 });
        score[t] += 1; b.scoreAt = [1.45, [...score]]; b.flash = [bxI, 1.45, 1.75]; b.texts.push({ t: 1.45, text: '+1', at: key(t, i), col: '#b5452f' });
      } else { const away = [bx - d * 3, 25 + (R() * 6 - 3), RIM_Z + 1.8]; b.ballSeg.push({ t0: 1.45, t1: 1.7, from: [bx, 25, RIM_Z + 0.4], to: away, apex: 1 }); b.ftMissAt = away; }
      b.feed = `${last(nameOf(t, i))} ${e.made ? 'makes' : 'misses'} free throw ${e.k} of ${e.n}`; b.hot = [key(t, i)];
      if (e.made && e.k === e.n) handler = [1 - t, null];
      push(b);
    } else if (e.type === 'sub' || e.type === 'foulout') {
      if (e.type === 'foulout') { const prev = beats[beats.length - 1]; const b = Object.assign(base, { dur: 1.2, to: prev ? Object.assign({}, prev.to) : place({}) }); b.texts.push({ t: 0.05, text: 'FOULED OUT', at: key(e.team, e.player), col: '#b5452f' }); b.feed = `${last(nameOf(e.team, e.player))} fouls out`; push(b); continue; }
      on[e.team] = new Set(e.lineup);
      // group consecutive subs at the same moment into one beat
      let names = e.inn != null ? [`${G.teams[e.team].abbr}: ${last(nameOf(e.team, e.inn))} in for ${last(nameOf(e.team, e.out))}`] : [];
      while (k + 1 < evs.length && evs[k + 1].type === 'sub' && evs[k + 1].t === e.t) { k++; const x = evs[k]; on[x.team] = new Set(x.lineup); if (x.inn != null) names.push(`${G.teams[x.team].abbr}: ${last(nameOf(x.team, x.inn))} in for ${last(nameOf(x.team, x.out))}`); }
      const prev = beats[beats.length - 1]; const base2 = prev ? Object.assign({}, prev.to) : {};
      const S = setPlay(offense); Object.assign(base2, S.tg);
      const b = Object.assign(base, { dur: names.length ? 1.3 : 0.6, to: place(base2), moveT: 1.1 });
      if (names.length) { b.feed = `Sub — ${names.join('; ')}`; b.texts.push({ t: 0.05, text: 'SUB', at: null, col: '#3e2f20', xy: [47, -2] }); }
      push(b);
    } else if (e.type === 'timeout') {
      const tg = {}; for (const t of [0, 1]) [...on[t]].forEach((i, n) => { tg[key(t, i)] = [(t === 0 ? 31 : 57) + (n % 3) * 2, 1.5 + Math.floor(n / 3) * 2]; });
      const b = Object.assign(base, { dur: 2.6, to: place(tg), moveT: 1.6, banner: e.team === -1 ? 'TV Timeout' : `Timeout ${G.teams[e.team].abbr}` });
      b.feed = e.team === -1 ? 'TV timeout' : `${G.teams[e.team].abbr} timeout`; push(b);
    } else if (e.type === 'period_end') {
      const b = Object.assign(base, { dur: 1.8, banner: `End of ${qName(e.p)}  ${G.teams[1].abbr} ${e.score[1]} – ${G.teams[0].abbr} ${e.score[0]}`, to: beats.length ? Object.assign({}, beats[beats.length - 1].to) : place({}) });
      b.feed = `End of ${qName(e.p)}: ${G.teams[1].abbr} ${e.score[1]}, ${G.teams[0].abbr} ${e.score[0]}`; score = [...e.score]; push(b);
    } else if (e.type === 'game_end') {
      const tg = {}; for (const t of [0, 1]) [...on[t]].forEach((i) => { tg[key(t, i)] = benchPos(t, i); });
      const w = e.score[0] > e.score[1] ? 0 : 1;
      const b = Object.assign(base, { dur: 4, to: place(tg), moveT: 3, banner: `Final  ${G.teams[1].abbr} ${e.score[1]} – ${G.teams[0].abbr} ${e.score[0]}`, final: true });
      b.feed = `Final: ${G.teams[w].abbr} win ${Math.max(...e.score)}–${Math.min(...e.score)}`; push(b);
    }
    prevT = e.t;
  }
  total = beats.length ? beats[beats.length - 1].start + beats[beats.length - 1].dur : 0;
}

// ---------- per-frame evaluation ----------
function beatAt(t) { let lo = 0, hi = beats.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (beats[m].start <= t) lo = m; else hi = m - 1; } return lo; }
function playerPos(b, k, u) {
  const a = b.from[k], z = b.to[k]; if (!a || !z) return z || a;
  const mt = b.moveT || b.dur * 0.8; const v = ease(clamp(u / mt, 0, 1)); return [lerp(a[0], z[0], v), lerp(a[1], z[1], v)];
}
function jumpZ(b, k, u) { const j = b.jumps[k]; if (!j || u < j[0] || u > j[1]) return 0; const v = (u - j[0]) / (j[1] - j[0]); return 4 * j[2] * v * (1 - v); }
function resolvePt(b, p, u) {
  if (p[0] === 'P') { const xy = playerPos(b, p[1], u); return [xy[0] + 0.7, xy[1] - 0.2, (p[2] || HAND_Z) + jumpZ(b, p[1], u)]; }
  return p;
}
function ballPos(b, u) {
  for (const s of b.ballSeg) if (u >= s.t0 && u <= s.t1) { const v = (u - s.t0) / Math.max(1e-6, s.t1 - s.t0); const a = resolvePt(b, s.from, u), c = resolvePt(b, s.to, u); return [lerp(a[0], c[0], v), lerp(a[1], c[1], v), lerp(a[2], c[2], v) + 4 * s.apex * v * (1 - v)]; }
  // outside segments: held (dribbling) or resting where the last segment ended
  const done = b.ballSeg.filter((s) => u > s.t1); const before = b.ballSeg.filter((s) => u < s.t0);
  if (done.length) { const s = done[done.length - 1]; if (s.to[0] === 'P') { const p = resolvePt(b, s.to, u); return dribble(p, u, b.hold === s.to[1]); } if (b.hold) return dribble(resolvePt(b, ['P', b.hold], u), u, true); return resolvePt(b, s.to, u); }
  const h = b.hold0 || b.hold; if (h) return dribble(resolvePt(b, ['P', h], u), u, before.length > 0 || true);
  const prev = beats[beats.indexOf(b) - 1]; if (prev) return ballPos(prev, prev.dur);
  return [47, 25, 0.4];
}
function dribble(p, u, on) { if (!on) return p; return [p[0], p[1], 0.4 + Math.abs(Math.sin(u * 9)) * 2.6]; }

// ---------- render ----------
function draw() {
  ctx.clearRect(0, 0, W, H);
  if (!beats.length) { if (courtLayer) ctx.drawImage(courtLayer, CAMX, 0, courtLayer.width / DPR, H); return; }
  const bi = beatAt(T), b = beats[bi], u = T - b.start;
  const bp = ballPos(b, u); camFollow(bp, FRAME_DT);
  if (courtLayer) ctx.drawImage(courtLayer, CAMX, 0, courtLayer.width / DPR, H);
  // HUD
  const sc = b.scoreAt && u >= b.scoreAt[0] ? b.scoreAt[1] : b.scoreBefore;
  $('s0').textContent = sc[0]; $('s1').textContent = sc[1];
  const clk = lerp(b.clock0, b.clock1, clamp(u / b.dur, 0, 1));
  $('clock').textContent = b.final ? 'Final' : `${qName(b.period)} ${fmtClock(clk)}`;
  if (bi !== lastFeed) feedTo(bi);
  // drawables sorted by depth
  const items = [];
  for (const t of [0, 1]) G.teams[t].players.forEach((p, i) => {
    const k = key(t, i); const xy = playerPos(b, k, u); if (!xy) return;
    const a = b.from[k] || xy; const moving = Math.hypot(xy[0] - b.to[k][0], xy[1] - b.to[k][1]) > 0.3 && Math.hypot(a[0] - b.to[k][0], a[1] - b.to[k][1]) > 0.5;
    const seated = !b.onFloor[t].has(i) && Math.abs(xy[1] - benchPos(t, i)[1]) < 0.6;
    items.push({ d: xy[0] + xy[1], f: () => drawPlayer(p, xy[0], xy[1], jumpZ(b, k, u), moving, T * 11 + i, G.teams[t], showNames && b.onFloor[t].has(i) ? last(p.name) : null, (b.hot || []).includes(k), seated) });
  });
  const flash = (side) => b.flash && b.flash[0] === side && u >= b.flash[1] && u <= b.flash[2];
  items.push({ d: 0 + 25 - 3, f: () => drawHoop(0, flash(0)) }, { d: 94 + 25 + 3, f: () => drawHoop(1, flash(1)) });
  items.push({ d: bp[0] + bp[1] + 0.01, f: () => drawBall(bp[0], bp[1], bp[2]) });
  LABELS = []; items.sort((a, c) => a.d - c.d).forEach((x) => x.f());
  drawLabels();
  if (bp[2] > 5) drawBall(bp[0], bp[1], bp[2]);  // ball in the air always reads on top of name tags
  // floating texts
  for (const tx of b.texts) {
    const age = u - tx.t; if (age < 0 || age > 1.3) continue;
    let X, Y; if (tx.xy) [X, Y] = tx.xy; else { const xy = playerPos(b, tx.at, u); if (!xy) continue; [X, Y] = xy; }
    const [x, y] = P(X, Y, 9 + age * 3); ctx.globalAlpha = clamp(1.3 - age, 0, 1);
    ctx.font = `bold ${Math.max(13, SC * 1.8)}px Georgia`; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(234,223,198,0.95)'; ctx.strokeText(tx.text, x, y); ctx.fillStyle = tx.col; ctx.fillText(tx.text, x, y); ctx.globalAlpha = 1;
  }
  if (b.whistle && u < 0.8) { const [x, y] = P(47, -9); ctx.font = `bold ${Math.max(12, SC * 1.5)}px Georgia`; ctx.fillStyle = '#e9d9b6'; ctx.textAlign = 'center'; ctx.fillText('— whistle —', x, y); }
  if (b.banner) {
    const a = clamp(Math.min(u / 0.3, (b.dur - u) / 0.3), 0, 1); ctx.globalAlpha = a;
    const w = Math.min(560, AW * (PHONE ? 0.8 : 0.5)), x = AX0 + AW / 2 - w / 2 + 6, y = AY0 + (PHONE ? 6 : 0);
    ctx.fillStyle = '#eadfc6'; ctx.fillRect(x, y, w, 46); ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, 46);
    ctx.fillStyle = '#3e2f20'; ctx.font = 'small-caps bold 22px Georgia'; ctx.textAlign = 'center'; ctx.fillText(b.banner, x + w / 2, y + 31); ctx.globalAlpha = 1;
  }
  $('seek').value = Math.round((T / total) * 1000);
}

function feedTo(bi) {
  const ol = $('pbp'); const lines = [];
  for (let j = bi; j >= 0 && lines.length < 22; j--) { const b = beats[j]; if (!b.feed) continue; const t = b.ev.team; const col = (t === 0 || t === 1) ? G.teams[t].color : '#8a6a44'; lines.push(`<li><span class="tm" style="background:${col}"></span><b>${qName(b.period)} ${fmtClock(b.clock1)}</b> ${b.feed}</li>`); }
  ol.innerHTML = lines.join(''); lastFeed = bi;
}

function boxScore() {
  const box = $('box'); let h = `<p style="margin:0 0 8px;font-size:13px">Box score of this one simulated game (seed ${G.meta.seed}). A replay, not a forecast.</p>`;
  for (const t of [1, 0]) {
    const tm = G.teams[t]; h += `<table><caption>${tm.abbr} — ${G.finalScore[t]}</caption><tr><th>Player</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>3PM</th><th>FG</th><th>FT</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th></tr>`;
    tm.players.map((p, i) => [p, tm.box[i]]).filter(([, b]) => b.min > 0).sort((a, c) => c[1].min - a[1].min)
      .forEach(([p, b]) => { h += `<tr><td>${p.name}</td><td>${b.min}</td><td>${b.pts}</td><td>${b.reb}</td><td>${b.ast}</td><td>${b.tpm}</td><td>${b.fgm}-${b.fga}</td><td>${b.ftm}-${b.fta}</td><td>${b.stl}</td><td>${b.blk}</td><td>${b.tov}</td><td>${b.pf}</td></tr>`; });
    h += '</table>';
  }
  box.innerHTML = h;
}

// ---------- loading + controls ----------
async function loadGame(name, data) {
  if (data) G = data; else if (window.CUSTOM && window.CUSTOM[name]) G = window.CUSTOM[name]; else if (window.EMBED) G = window.EMBED; else { const r = await fetch(`games/${name}`); G = await r.json(); } T = 0; lastFeed = -1; buildBeats(); boxScore();
  for (const t of [0, 1]) { $(`a${t}`).textContent = G.teams[t].abbr; $(`c${t}`).style.background = G.teams[t].color; }
  $('note').textContent = `${G.teams[1].abbr} at ${G.teams[0].abbr}, ${G.meta.date}. One random simulated game from the SIM-1 engine (seed ${G.meta.seed}), replayed. Not a forecast or a pick.`;
  const qs = []; for (const b of beats) if (b.ev.type === 'period_start') qs.push(b.start / total);
  $('qmark').textContent = `${beats.length} plays`;
}
async function init() {
  window.addEventListener('resize', resize); resize();
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => resize()); ro.observe($('hud')); ro.observe($('feed')); }
  let list = []; if (window.EMBED) list = ['this game']; else { try { list = await (await fetch('games/index.json')).json(); } catch (e) { list = []; } }
  const pick = $('pick'); list.slice().reverse().forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n.replace('.json', ''); pick.appendChild(o); });
  pick.onchange = () => loadGame(pick.value);
  document.querySelectorAll('button[data-s]').forEach((b) => b.onclick = () => { speed = +b.dataset.s; document.querySelectorAll('button[data-s]').forEach((x) => x.classList.toggle('on', x === b)); });
  $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
  $('restart').onclick = () => { T = 0; lastFeed = -1; };
  $('names').onclick = () => { showNames = !showNames; $('names').classList.toggle('on', showNames); };
  $('boxbtn').onclick = () => { const b = $('box'); b.style.display = b.style.display === 'block' ? 'none' : 'block'; };
  $('seek').oninput = (e) => { T = (e.target.value / 1000) * total; lastFeed = -1; };
  window.addEventListener('keydown', (e) => { if (e.code === 'Space') { $('play').click(); e.preventDefault(); } if (e.key === 'b') $('boxbtn').click(); });
  if (list.length) await loadGame(pick.value);
  resize();
  let prev = performance.now();
  const loop = (now) => { const dt = Math.min(0.1, (now - prev) / 1000); prev = now; FRAME_DT = dt; if (playing && G) T = Math.min(total, T + dt * speed); draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
init();
