/* Snowball fight, 2 or 3 players. Uses the game's own snowballs (patch apply_play_snowball_01: window.__SNOWPLAY hooks and window.__SNOWAPI).
   During a fight the throwing hand is always loaded (the inventory is never touched, so there is nothing to farm), villagers and the witch
   ignore your balls, and being hit by a friend costs no health. Hits are judged by the thrower (what you see is what you get);
   the inviting player keeps score and time. No rewards. */
import { session, hud, hudOff, endScreen, elsewhere } from './mg.js';
export default function init(N, ONL) {
  const W = window, ME = N.me, nice = N.nice;
  const cfg = { limit: 10, secs: 120, count: 3, immune: 1200 };
  let G = null;   /* {S, ph:'count'|'play', sc, left, t, sent, imm} */
  const r2 = (v) => Math.round(v * 100) / 100;
  const ses = session(N, 'snowball', {
    prefix: 'sb', title: 'SNOWBALL FIGHT', button: 'SNOWBALL FIGHT', label: 'Snowball fight',
    canStart: () => (!W.__SNOWAPI ? 'Snowball fights need the newest game. Reload the page.' : ONL.P.driving || ONL.P.glide ? 'Get out of the vehicle first.' : elsewhere() ? 'You cannot start a snowball fight from here.' : ''),
    onStart(S) {
      if (!W.__SNOWAPI) return ses.quit('Snowball fights need the newest game. Reload the page.');
      if (elsewhere()) return ses.quit('You cannot join a snowball fight from here.');
      G = { S, ph: 'count', sc: {}, left: cfg.count, t: performance.now(), sent: 0, imm: {} };
      for (const n of S.players) G.sc[n] = 0;
      W.__SNOWAPI.clear(); W.__SNOWPLAY = hooks;
      N.toast('Snowball fight! Left-click / R2 throws.');
    },
    onTick(S, t) {
      if (!G) return;
      if (S.host === ME) {
        const gone = (t - G.t) / 1000;
        if (G.ph === 'count') { G.left = cfg.count - gone; if (G.left <= 0) { G.ph = 'play'; G.t = t; G.left = cfg.secs; push(); } }
        else { G.left = cfg.secs - gone; if (G.left <= 0) return finish('Time is up'); }
        if (t - G.sent > 2000) push();
      } else G.left = Math.max(0, G.left - .1);
      hooks.armed = G.ph === 'play';
      const board = S.players.map((n) => (n === ME ? 'You' : nice(n)) + ' ' + (G.sc[n] || 0)).join('   ');
      const l = Math.max(0, Math.ceil(G.left));
      hud('SNOWBALL FIGHT', G.ph === 'count' ? 'Get ready... ' + l : board + '\n' + Math.floor(l / 60) + ':' + ('0' + (l % 60)).slice(-2) + '  ·  first to ' + cfg.limit, () => ses.quit());
    },
    onDrop(S, name) { if (G) delete G.sc[name]; },
    onLate(S, name) { if (G) { G.sc[name] = 0; push(); } },
    onEnd() { G = null; hooks.armed = false; if (W.__SNOWPLAY === hooks) W.__SNOWPLAY = null; hudOff(); },
  });
  const hooks = {
    armed: false,
    threw(x, y, z, vx, vy, vz) { if (G) N.send('sb_th', { id: G.S.id, p: [r2(x), r2(y), r2(z), r2(vx), r2(vy), r2(vz)] }); },
    mine(b) {   /* called for every sub-step of my own balls: no allocation */
      if (!G || G.ph !== 'play') return false;
      const L = G.S.players;
      for (let i = 0; i < L.length; i++) {
        if (L[i] === ME) continue; const r = N.avatar(L[i]); if (!r || r.v) continue;
        const dx = b.x - r.x, dz = b.z - r.z;
        if (dx * dx + dz * dz < .3025 && b.y > r.y - .1 && b.y < r.y + 2.05) { hit(L[i]); return true; }
      }
      return false;
    },
  };
  function hit(v) {
    W.__SNOWAPI.ding();
    if (G.S.host === ME) score(ME, v); else N.send('sb_hit', { id: G.S.id, v }, G.S.host);
  }
  function push(h) { if (!G) return; G.sent = performance.now(); N.send('sb_st', { id: G.S.id, ph: G.ph, sc: G.sc, left: r2(G.left), h }); }
  function score(by, v) {
    if (!G || G.ph !== 'play' || by === v || !G.S.players.includes(v)) return;
    const t = performance.now(); if (t - (G.imm[v] || 0) < cfg.immune) return; G.imm[v] = t;
    G.sc[by] = (G.sc[by] || 0) + 1; shown([by, v]); push([by, v]);
    if (G.sc[by] >= cfg.limit) finish(nice(by) + ' reached ' + cfg.limit);
  }
  function shown(h) {
    if (h[1] === ME) { W.__SNOWAPI.splat(); N.toast(nice(h[0]) + ' got you!'); }
    else if (h[0] === ME) N.toast('You hit ' + nice(h[1]) + '!');
  }
  function result(sc, why) {
    const rows = Object.keys(sc).sort((a, b) => sc[b] - sc[a]);
    const tie = rows.length > 1 && sc[rows[0]] === sc[rows[1]];
    const title = tie ? 'IT IS A DRAW' : rows[0] === ME ? 'YOU WIN' : nice(rows[0]).toUpperCase() + ' WINS';
    const hosted = ses.s && ses.s.host === ME, friend = rows.find((n) => n !== ME);
    ses.end('', true);
    endScreen(title, [why].concat(rows.map((n) => (n === ME ? 'You' : nice(n)) + '  ' + sc[n])), hosted ? () => ses.ask(friend) : null);
    api.last = { sc, why };
  }
  function finish(why) { if (!G) return; const sc = Object.assign({}, G.sc); N.send('sb_end', { id: G.S.id, sc, why }); result(sc, why); }
  N.on('sb_th', (d, from) => { if (ses.mine(d, from) && G && Array.isArray(d.p) && d.p.length === 6 && d.p.every(isFinite) && W.__SNOWAPI) { const p = d.p; W.__SNOWAPI.remote(p[0], p[1], p[2], p[3], p[4], p[5]); api.seen++; } });
  N.on('sb_hit', (d, from) => { if (ses.mine(d, from) && G && G.S.host === ME) score(from, d.v); });
  N.on('sb_st', (d, from) => {
    if (!ses.mine(d, from) || !G || from !== G.S.host) return;
    G.ph = d.ph; G.sc = d.sc; G.left = d.left; if (d.h) shown(d.h);
  });
  N.on('sb_end', (d, from) => { if (ses.mine(d, from) && G && from === G.S.host) result(d.sc, d.why); });
  const api = W.__PLAY_SNOWBALL = {
    cfg, seen: 0, last: null, ask: (n) => ses.ask(n), quit: () => ses.quit(),
    state: () => (G ? { on: true, ph: G.ph, sc: Object.assign({}, G.sc), left: G.left, host: G.S.host, players: G.S.players.slice() } : { on: false }),
  };
}
