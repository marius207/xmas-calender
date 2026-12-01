/* Laser tag against each other, 2 or 3 players, in the game's own Banken Arena (window.__LASER, which already relays moves, shots and tags;
   patch apply_play_lasertag_01 makes teams / spawns / match end agree between the players and brings you back to where you stood).
   This file only does the invite, takes everybody inside, starts the match and cleans up. 2 players = one against one, 3 = free for all.
   No rewards, no health. */
import { session, hud, hudOff, elsewhere } from './mg.js';
export default function init(N, ONL) {
  const W = window, P = ONL.P, ME = N.me, nice = N.nice;
  let G = null;   /* {S, t, went, wasIn, started, tryT} */
  const LT = () => W.__LASER;
  function why() {
    if (!LT() || !LT().play) return 'Laser tag needs the newest game. Reload the page.';
    if (P.driving || P.glide) return 'Get out of the vehicle first.';
    if (!LT().in && P.fly) return 'Land first.';
    if (elsewhere(!!LT().in)) return 'Leave this place first.';   /* bunker, cave, backrooms...: the arena trip would trap you */
    return '';
  }
  function leaveSoon(tries) {
    const L = LT(); if (!L || ses.s) return;
    if (L.in && !L.busy) return void L.leave();
    if ((L.in || L.busy) && tries > 0) setTimeout(() => leaveSoon(tries - 1), 400);
  }
  const ses = session(N, 'lasertag', {
    prefix: 'lt', title: 'LASER TAG', button: 'LASER TAG', label: 'Laser tag in Banken Arena', hostless: true, canStart: why,
    onStart(S) {
      const no = why(); if (no) return ses.quit(no);
      const L = LT();
      if (!L.in) L.back = { x: P.x, y: P.y, z: P.z, yaw: P.yaw };
      G = { S, t: performance.now(), went: !!L.in, wasIn: !!L.in, started: false, tryT: 0 };
    },
    onTick(S, t) {
      const L = LT(); if (!G || !L) return;
      if (!G.went) {
        const no = L.in || L.busy ? '' : why();
        if (no) return ses.quit(no);
        if (L.in) G.went = true;
        else if (!L.busy && t - G.tryT > 600) { G.tryT = t; L.enter(); }
        if (t - G.t > 12000 && !L.in) return ses.quit('Could not get into the arena.');
        return hud('LASER TAG', 'Going to Banken Arena...', () => ses.quit());
      }
      if (L.in) G.wasIn = true;
      else if (!L.busy && G.wasIn) return ses.quit('You left the arena.');
      if (!L.in) return;
      const st = L.state(), m = st.match.state;
      if (m === 'count' || m === 'play' || m === 'sudden') G.started = true;
      if (G.started) return hudOff();
      const missing = S.players.filter((n) => n !== ME && !st.rem.includes(n));
      hud('LASER TAG', missing.length ? 'Waiting for ' + missing.map(nice).join(' and ') + '...' : 'Starting...', () => ses.quit());
      if (S.host === ME && (!missing.length || t - G.t > 20000) && st.rem.length && !L.busy && (m === 'lobby' || m === 'over') && t - G.t > 1500) { L.start(); G.started = true; }
    },
    onEnd() {
      const L = LT(), ran = !!G; G = null; hudOff(); if (!L) return;
      if (!ran && !L.back) return;   /* declined / never started: do not throw somebody out who walked into the arena on their own */
      if (L.in || L.busy) setTimeout(() => leaveSoon(10), 2500); else L.back = null;
    },
  });
  W.__PLAY_LASERTAG = {
    ask: (n) => ses.ask(n), quit: () => ses.quit(),
    state: () => (G ? { on: true, host: G.S.host, players: G.S.players.slice(), went: G.went, started: G.started } : { on: false }),
  };
}
