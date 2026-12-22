/* SAVE JULIUS - the run (one list, pacing tuned here, not in game.js). Map pixels: 1 px = 1 m, x east, y south (julius/map.png).
   Step kinds:
   {say:'id'} or {say:['id','id']}           Julius speaks (voice/<id>.m4a if recorded, else subtitle + static)
   {level:1, name:'THE SHACK', drones:2}     level card, ambient drones, heat reset
   {cp:true}                                 checkpoint (getting SPOTTED jumps back here)
   {walk:'place'}                            Julius walks there along the real streets
   {fx:'reddots'|'fake'|'unfake'|'jingle'|'squeal'|'cozy'|'safehouse'|'pins'}
   {call:{...}}                              a vote (see below)
   {race:true} {finaldash:true} {stats:true}
   call: id, kind 'choice'|'signal'|'split'|'jam'|'practice', ask (line id), q (short TV text), w (seconds), hot, nc,
         opts:[{c:'N', label:'...', go:'place', risk:0|1|2, react:'line', good:true}], target:'SAFE', ok/fail (line ids), dbl (double sip),
         nodrink (no drinking on this call), hawk (letters that earn a Hawk Eye point) */
window.PLACES = {
  shack: [530, 598], shackFront: [541, 575], shackBack: [524, 640],
  hookTop: [524, 676], hookJ: [622, 783], school: [607, 860], mainS: [609, 511], mainN: [595, 446], e39: [690, 379],
  churchE: [469, 507], church: [380, 492], coopJ: [291, 407], coop: [249, 441], coopBack: [228, 418], riverS: [271, 422],
  torget: [414, 606], hotell: [360, 520], oldSafe: [460, 688], oldSafeDoor: [470, 678], radhusS: [524, 676], radhus: [540, 573], radhusN: [529, 490],
  riverN: [300, 273], bibl: [308, 243], diag: [409, 238], diagE: [498, 184], bowlS: [479, 128], bowl: [475, 100], bowlDoor: [482, 96], rema: [553, 25],
};
window.START = 'shack';
window.SCRIPT = [
  /* ---------- cold open + practice (about 2 min) ---------- */
  /* (the satellite hack, the zoom, 'Who's there?' and the name race run before this, from the lobby) */
  { fx: 'jingle' },
  { say: 'jj_sat' },
  { fx: 'music_on' },
  { say: 'jj_music' },
  { say: 'jj_open3' }, { fx: 'reddots' }, { say: 'jj_open4' },
  { say: ['jj_rule1', 'jj_rule2', 'jj_rule3', 'jj_rule4'] },
  { call: { id: 'p1', kind: 'practice', ask: 'jj_prac1', q: 'PRACTICE: send E', target: 'E', w: 15 } },
  { call: { id: 'p2', kind: 'practice', ask: 'jj_prac2', q: 'PRACTICE: send T', target: 'T', w: 15 } },
  { call: { id: 'p3', kind: 'practice', ask: 'jj_prac_s', q: 'PRACTICE: send S', target: 'S', w: 15 } },
  { call: { id: 'p4', kind: 'practice', ask: 'jj_prac_o', q: 'PRACTICE: send O', target: 'O', w: 15 } },
  { say: 'jj_prac3' },

  /* ---------- level 1: the shack (about 4 min) ---------- */
  { level: 1, name: 'THE SHACK', drones: 2 },
  { cp: true },
  { say: 'jj_l1_start' },
  { call: { id: 'l1pack', kind: 'signal', ask: 'jj_l1_pack', q: 'T for TOASTER', target: 'T', w: 15, ok: 'jj_l1_toaster', fail: 'jj_l1_toaster' } },
  { call: { id: 'l1door', kind: 'choice', nc: true, ask: 'jj_l1_door', q: 'One drone out front', w: 15,
      opts: [{ c: 'D', label: 'front door', go: 'shackFront', risk: 1, react: 'jj_near4' }, { c: 'W', label: 'back window', go: 'shackBack', good: true, react: 'jj_dir_any' }] } },
  { walk: 'hookTop' },
  { call: { id: 'l1search', kind: 'choice', ask: 'jj_l1_search', q: 'SEARCHLIGHT!', w: 8, hot: true, nc: true,
      opts: [{ c: 'H', label: 'hide', good: true, react: 'jj_dir_hide', hide: true }, { c: 'G', label: 'go', risk: 1, react: 'jj_near1' }] } },
  { say: 'jj_gertrud' },
  { cp: true },
  { walk: 'hookJ' },
  { call: { id: 'l1r1', kind: 'choice', ask: null, q: 'Which way into town?', w: 15, text: 'Which way? Into town, or round by the school?',
      opts: [{ c: 'N', label: 'up the main road', go: 'mainS', good: true, react: 'jj_dir_n' }, { c: 'S', label: 'round by the school', go: 'school', risk: 1, react: 'jj_dir_s', then: 'mainS' }] } },
  { walk: 'mainN' },
  { call: { id: 'l1r2', kind: 'choice', ask: null, q: 'Church: which way?', w: 15, text: 'The church. West along the road, or east under the big road?',
      opts: [{ c: 'W', label: 'west to the church', go: 'churchE', good: true, react: 'jj_dir_w' }, { c: 'E', label: 'under the big road', go: 'e39', risk: 1, react: 'jj_dir_e', then: 'churchE' }] } },
  { walk: 'church' },

  /* ---------- level 2: through town + the twist (about 6 min) ---------- */
  { level: 2, name: 'THROUGH TOWN', drones: 4 },
  { cp: true },
  { say: 'jj_l2_start' },
  { call: { id: 'l2r1', kind: 'choice', nc: true, ask: null, q: 'To the Coop', w: 20, text: 'The Coop. Along the river road, or up and over?',
      opts: [{ c: 'R', label: 'river road', go: 'riverS', good: true, react: 'jj_dir_w' }, { c: 'U', label: 'up and over', go: 'coopJ', risk: 1, react: 'jj_dir_n' }] } },
  { walk: 'coop' },
  { call: { id: 'l2split', kind: 'split', ask: 'jj_split_code', q: 'Two codes at once!', w: 20, codes: ['GO', 'UP'] } },
  { walk: 'coopBack' },
  { say: ['jj_lykta1', 'jj_lykta2', 'jj_lykta3', 'jj_lykta4'], quiet: true },
  { say: 'jj_lykta5' },
  { cp: true },
  { walk: 'church' },
  { call: { id: 'l2decoy', kind: 'choice', ask: 'jj_decoy_alarm', q: 'NEW DRONE?', w: 12, nodrink: true, decoy: true, hawk: ['G'],
      opts: [{ c: 'H', label: 'hide', react: 'jj_decoy_hide', hide: true }, { c: 'G', label: 'go', good: true, react: 'jj_decoy_go' }] } },
  { walk: 'hotell' },
  { walk: 'oldSafe' },
  { say: 'jj_twist1' }, { fx: 'jingle_wrong' }, { say: 'jj_twist2' }, { fx: 'reddots_safe' }, { say: 'jj_twist3' },
  { fx: 'fake' },
  { call: { id: 'l2fake', kind: 'choice', ask: 'jj_fake_ask', fake: true, q: '"Citizens..."', w: 20, hawk: ['I'],
      opts: [{ c: 'RAD', label: 'send RAD', risk: 2, react: 'jj_fake_fell' }, { c: 'I', label: 'IGNORE', good: true, heal: 1, react: 'jj_fake_good' }] } },
  { fx: 'unfake' },
  { cp: true },
  { call: { id: 'l2route', kind: 'choice', nc: true, ask: 'jj_l2_route', q: 'To Bowlinghallen', w: 15,
      opts: [{ c: 'L', label: 'the long way', go: 'radhusS', good: true, react: 'jj_l2_long', then: 'radhus' }, { c: 'S', label: 'short, past Radhuset', go: 'radhus', risk: 1, react: 'jj_l2_short' }] } },
  { walk: 'radhus' },

  /* ---------- level 3: radio silence (about 5 min) ---------- */
  { level: 3, name: 'RADIO SILENCE', drones: 6, gap: 1200 },
  { cp: true },
  { say: ['jj_l3_start', 'jj_l3_silent'] },
  { walk: 'radhusN' },
  { call: { id: 'l3r1', kind: 'choice', nc: true, ask: 'jj_l3_whisper1', q: 'Which way?', w: 12,
      opts: [{ c: 'W', label: 'past the church', go: 'church', good: true, react: null }, { c: 'N', label: 'over the field', go: 'mainN', risk: 1, react: null, then: 'church' }] } },
  { walk: 'coopJ' },
  { call: { id: 'l3sq', kind: 'jam', ask: 'jj_squeal', q: 'SQUEAL! Everybody send E', target: 'E', w: 6, fx: 'squeal', ok: null, fail: 'jj_jam_miss' } },
  { walk: 'riverN' },
  { call: { id: 'l3hot', kind: 'choice', ask: 'jj_l3_whisper2', q: 'It is right above him', w: 8, hot: true, nc: true,
      opts: [{ c: 'H', label: 'hide', good: true, react: 'jj_near2', hide: true }, { c: 'G', label: 'go', risk: 1, react: 'jj_near3' }] } },
  { cp: true },
  { walk: 'bibl' },
  { call: { id: 'l3r2', kind: 'choice', nc: true, ask: 'jj_l3_whisper3', q: 'Nearly there', w: 20,
      opts: [{ c: 'RUN', label: 'run the main road', go: 'bowlS', risk: 1, react: null }, { c: 'HID', label: 'sneak the back way', go: 'diagE', good: true, react: null, then: 'bowlS' }] } },
  { walk: 'bowlS' },
  { call: { id: 'l3jam1', kind: 'jam', ask: 'jj_jam_call', q: 'JAM IT: all three, same letter', w: 6, ok: 'jj_jam_ok', fail: 'jj_jam_miss' } },
  { call: { id: 'l3jam2', kind: 'jam', ask: null, text: 'Again! Same letter, all three!', q: 'JAM IT AGAIN', w: 6, ok: 'jj_jam_ok', fail: 'jj_jam_miss' } },
  { cp: true },
  { call: { id: 'final', kind: 'signal', ask: 'jj_final_call', q: 'EVERYBODY SEND', target: 'SAFE', w: 25, dbl: true } },
  { finaldash: true },
  { say: 'jj_door' },

  /* ---------- finale: back on air ---------- */
  { fx: 'cozy' },
  { fx: 'pins' },
  { say: ['jj_fin1', 'jj_fin2', 'jj_fin3', 'jj_fin4'] },
  { say: 'jj_fin_last', everybody: true },
  { stats: true },
];
/* Marius 22 Dec: shack = a shed behind Radhuset, he takes the toaster (for breakfast), Bowlinghallen is the new hideout. Nothing here may hint at day 23/24. */
window.OPTIONS = { toaster: true };
