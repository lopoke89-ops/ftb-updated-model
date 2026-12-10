// CLAUDE-OWNED (game-sim/viewer). Matchup builder: pick any two teams, sit players out, simulate one game.
// Local: talks to sim_server.py. Website (window.SIM_WEB): runs the same Python engine in the browser via Pyodide.
// Absent from standalone replay files.
'use strict';
(async function () {
  if (window.EMBED) return;
  const el = (id) => document.getElementById(id);
  let T = null;
  const WEB = !!window.SIM_WEB;  // static website: run the same Python engine in the browser via Pyodide
  try {
    const r = await fetch(WEB ? 'teams.json' : 'api/teams'); if (!r.ok) return; T = await r.json();
    if (WEB) { window.__TEAMS_RAW = JSON.stringify(T); T = { through: T.through, teams: T.teams }; }
  } catch (e) { return; }
  let py = null;
  async function pyReady(say) {
    if (py) return py;
    say('Loading the sim engine (first time only, a few seconds)…');
    if (!window.loadPyodide) await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js'; s.onload = ok; s.onerror = () => bad(new Error('could not load Pyodide')); document.head.appendChild(s); });
    const p = await loadPyodide();
    const bundle = await (await fetch('engine_bundle.json')).json();
    for (const f of Object.keys(bundle)) p.FS.writeFile(f, bundle[f]);
    p.globals.set('TEAMS_RAW', window.__TEAMS_RAW); p.runPython('import websim; websim.init(TEAMS_RAW)');
    py = p; return py;
  }
  async function simulate(q, say) {
    if (!WEB) { const r = await fetch('api/sim?' + new URLSearchParams(q).toString()); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); return { file: j.file }; }
    const p = await pyReady(say); say('Simulating…');
    const seed = /^\d+$/.test(q.seed) ? +q.seed : 1 + Math.floor(Math.random() * 999999999);
    p.globals.set('ARGS', JSON.stringify({ home: q.home, away: q.away, out: q.out ? q.out.split(',') : [], add: q.add ? q.add.split(',') : [], start: q.start ? q.start.split(',') : [], seed }));
    const data = JSON.parse(p.runPython('import json; a = json.loads(ARGS); websim.simulate(a["home"], a["away"], a["out"], a["add"], a["start"], a["seed"])'));
    const file = `custom-${q.away}-at-${q.home}-s${seed}`; (window.CUSTOM = window.CUSTOM || {})[file] = data; return { file, data };
  }
  const mk = el('mk'); mk.style.display = 'inline-block';
  const pane = el('builder'), status = el('bstatus');
  const st = {};  // team -> {plays:Set, starts:Set}
  const teams = Object.keys(T.teams).sort();
  el('bsub').textContent += ` Rosters come from games through ${T.through}; a player is listed with the team he last played for.`;
  function fresh(t) {
    const p = T.teams[t].players;
    st[t] = { plays: new Set(p.filter((x) => x.playing).map((x) => x.pid)), starts: new Set(p.filter((x) => x.starter).map((x) => x.pid)) };
  }
  function table(side) {
    const t = el('b' + side).value; if (!st[t]) fresh(t); const S = st[t];
    const rows = T.teams[t].players.map((p) => {
      const on = S.plays.has(p.pid);
      return `<tr class="${on ? '' : 'off'}"><td class="keep"><input type="checkbox" data-k="plays" data-t="${t}" data-p="${p.pid}" ${on ? 'checked' : ''}></td>` +
        `<td class="keep"><input type="checkbox" data-k="starts" data-t="${t}" data-p="${p.pid}" ${S.starts.has(p.pid) ? 'checked' : ''} ${on ? '' : 'disabled'}></td>` +
        `<td>${p.name}</td><td class="n">${p.mpg.toFixed(1)}</td><td class="n">${p.lastPlayed.slice(5)}</td></tr>`;
    }).join('');
    const n = [...S.plays].length, ns = [...S.starts].filter((x) => S.plays.has(x)).length;
    el('t' + side).innerHTML = `<table><tr><th>Plays</th><th>Starts</th><th>Player</th><th class="n">Min (last 10)</th><th class="n">Last game</th></tr>${rows}</table>` +
      `<p class="sub" style="margin-top:6px">${n} available, ${ns}/5 starters chosen${ns < 5 ? ' (rest auto-filled)' : ''}. <a href="#" data-reset="${t}">Reset</a></p>`;
  }
  for (const side of ['away', 'home']) {
    const s = el('b' + side); teams.forEach((t) => { const o = document.createElement('option'); o.value = t; o.textContent = t; s.appendChild(o); });
    s.onchange = () => table(side);
  }
  const cur = (typeof G !== 'undefined' && G && G.meta) ? G.meta : null;
  el('baway').value = (cur && T.teams[cur.away]) ? cur.away : teams[0];
  el('bhome').value = (cur && T.teams[cur.home]) ? cur.home : teams[1];
  pane.addEventListener('change', (e) => {
    const c = e.target; if (!c.dataset || !c.dataset.k) return; const S = st[c.dataset.t], p = c.dataset.p;
    if (c.dataset.k === 'plays') { if (c.checked) S.plays.add(p); else { S.plays.delete(p); S.starts.delete(p); } }
    else if (c.checked) { if ([...S.starts].filter((x) => S.plays.has(x)).length >= 5) { c.checked = false; status.textContent = 'Five starters already chosen. Untick one first.'; return; } S.starts.add(p); }
    else S.starts.delete(p);
    status.textContent = ''; table('away'); table('home');
  });
  pane.addEventListener('click', (e) => { const r = e.target.dataset && e.target.dataset.reset; if (r) { e.preventDefault(); fresh(r); table('away'); table('home'); } });
  let opened = false;
  mk.onclick = () => {
    if (!opened) { opened = true; const m = (typeof G !== 'undefined' && G && G.meta) ? G.meta : null; if (m && T.teams[m.away] && T.teams[m.home]) { el('baway').value = m.away; el('bhome').value = m.home; } }
    pane.style.display = pane.style.display === 'block' ? 'none' : 'block'; table('away'); table('home'); };
  el('bclose').onclick = () => { pane.style.display = 'none'; };
  el('bswap').onclick = () => { const a = el('baway').value; el('baway').value = el('bhome').value; el('bhome').value = a; table('away'); table('home'); };
  el('bgo').onclick = async () => {
    const away = el('baway').value, home = el('bhome').value;
    if (away === home) { status.textContent = 'Pick two different teams.'; return; }
    const out = [], add = [], start = [];
    for (const t of [away, home]) {
      const S = st[t] || (fresh(t), st[t]);
      for (const p of T.teams[t].players) {
        if (p.playing && !S.plays.has(p.pid)) out.push(p.pid);
        if (!p.playing && S.plays.has(p.pid)) add.push(p.pid);
        if (S.plays.has(p.pid) && S.starts.has(p.pid)) start.push(p.pid);
      }
      if (S.plays.size < 5) { status.textContent = `${t} needs at least 5 players.`; return; }
    }
    const seed = el('bseed').value.trim();
    status.textContent = 'Simulating…'; el('bgo').disabled = true; await new Promise((r) => setTimeout(r, 30));
    try {
      const j = await simulate({ home, away, out: out.join(','), add: add.join(','), start: start.join(','), seed }, (m) => { status.textContent = m; });
      const pick = el('pick'); const o = document.createElement('option'); o.value = j.file; o.textContent = j.file.replace('.json', '');
      pick.insertBefore(o, pick.firstChild); pick.value = j.file;
      await loadGame(j.file, j.data); T_reset(); pane.style.display = 'none'; status.textContent = '';
    } catch (e) { status.textContent = 'Failed: ' + (e.message || e); } finally { el('bgo').disabled = false; }
  };
  function T_reset() { playing = true; el('play').textContent = 'Pause'; }
})();
