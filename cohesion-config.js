/* COHESION — shared label-group definitions
 *
 * Custom label groups let you tag events with extra, filterable detail
 * beyond what the XML carried (e.g. which leg a shot was struck with).
 * They are defined here in ONE place and read by both the dashboard
 * (quick-tag beside Assign Player) and Code Room (dropdown controls).
 *
 * TO ADD A GROUP: copy a block below and change the fields.
 *   name      — the label group name (shows on events + becomes a filter)
 *   options   — the allowed values (dropdown choices)
 *   appliesTo — a RegExp tested against the event CODE; null = every event.
 *
 * NOTE: this is the single-team seed. Per-team, self-service definitions
 * stored in the database arrive with the multi-team phase; until then,
 * edit this file (or ask an admin) to add a group for the whole team.
 */
window.COHESION_LABEL_GROUPS = [
  { name: 'Shot Attempts', options: ['1 Point Attempt', '2 Point Attempt', 'Goal Attempt'], appliesTo: /SHOT (OPEN|DEAD)/ },
  { name: 'Deadball Shot Type', options: ['FREE KICK', 'PENALTY', 'MARK', "'45", 'SIDELINE'], appliesTo: /SHOT DEAD ?BALL/ },
  { name: 'Shooting Leg', options: ['Right Leg', 'Left Leg', 'No Leg (Hand Pass Score)'], appliesTo: /SHOT (OPEN|DEAD)/ },
  { name: 'Shot Side',    options: ['Left Side', 'Centre', 'Right Side'], appliesTo: /SHOT (OPEN|DEAD)/ },
  { name: 'Shot Pressure', options: ['Low Pressure', 'Medium Pressure', 'High Pressure'], appliesTo: /SHOT (OPEN|DEAD)/ },
  // players:true — options are the shooting team's players (filled per game by
  // each page), not a fixed list. The shooter himself is left out.
  { name: 'Assist', options: [], players: true, appliesTo: /SHOT (OPEN|DEAD)/ },
  { name: 'Turnover Locations', options: ['DEFENSIVE THIRD', 'MIDDLE THIRD', 'ATTACKING THIRD'], appliesTo: /\bTOS?\b|TURNOVER/ },
  { name: 'Score Source Score Outcomes', options: ['1 POINT', '2 POINT', 'GOAL'], appliesTo: /SCORE SOURCE/ },
  { name: 'Kickout Locations', options: ['KO SHORT', 'KO MEDIUM', 'KO LONG'], appliesTo: /\bKO\b|KICKOUT/ },
  // (order = the order of the boxes in Code Room: Kickout Taken By, Kickout Target, Kickout Won By)
  // players:true + playersTeam:'own' — the player who TOOK the kickout (the
  // goalkeeper, or an outfield player taking one). Always a player of the
  // kicking team (the row's team); nobody is left out of the list. Same rows as
  // Kickout Won By. Code Room fills it from the game's goalkeepers
  // (meta.keepers — see cohesionKeeperAt) when a kickout is tagged.
  { name: 'Kickout Taken By', options: [], players: true, playersTeam: 'own',
    appliesTo: /^(?!.*(\bTOS?\b|TURNOVER|SOURCE|ASSIST)).*(\bKO\b|KICKOUT)/ },
  // players:true + playersTeam:'own' — the player the kickout was AIMED AT: always a player of the kicking team (the
  // row's team), whatever the outcome, and independent of Kickout Won By (the target is not always the winner; neither
  // fills the other). The same 'Kickout Target' label the Gaelic Insights conversion writes for a lost kickout's
  // intended receiver (cohesion-gi.js) and Analysis › Players reads. Optional. Same rows as the other two.
  // ('own' rather than no playersTeam: the list is the same team, and nobody — not the row's player — is left out.)
  { name: 'Kickout Target', options: [], players: true, playersTeam: 'own',
    appliesTo: /^(?!.*(\bTOS?\b|TURNOVER|SOURCE|ASSIST)).*(\bKO\b|KICKOUT)/ },
  // players:true + playersTeam:'koWinner' — the player who WON the kickout. He
  // belongs to the kicking team (the row's team) when 'Kickout Outcomes' says
  // WON, to the opposition when it says LOST; with no outcome yet both teams'
  // players are offered (see cohesionPlayersTeam). Left blank for a kickout
  // nobody won (a free / sideline). Kickout rows only: the same test as
  // Kickout Locations, minus turnover rows (TOs · KICKOUT LOST) and the
  // score/shot SOURCE and ASSIST rows, whatever their code is called.
  { name: 'Kickout Won By', options: [], players: true, playersTeam: 'koWinner',
    appliesTo: /^(?!.*(\bTOS?\b|TURNOVER|SOURCE|ASSIST)).*(\bKO\b|KICKOUT)/ },
  // players:true + playersTeam:'own' + sub — a SUBSTITUTION's two players, both of the row's team: the player
  // going OFF, then the player coming ON (the Sportscode template's order). SUB rows only: a code ending in
  // SUB / SUBS / SUBSTITUTION / BLOOD SUB. Read through cohSubInOut (cohesion-labels.js), which also understands
  // a row's two player labels and the Tracker's 'Sub Detail'; the pick lists offer the players on the pitch
  // (Player Out) / on the bench (Player In) at that moment first (cohSubState).
  { name: 'Player Out', options: [], players: true, playersTeam: 'own', sub: 'out', appliesTo: /(^|\s)(SUBS?|SUBSTITUTIONS?)\s*$/ },
  { name: 'Player In',  options: [], players: true, playersTeam: 'own', sub: 'in',  appliesTo: /(^|\s)(SUBS?|SUBSTITUTIONS?)\s*$/ },
  // AN ATTACK (Dec 2026, Barry): how it was carried forward and on which side. One type only. Its players: Player 1 —
  // the carrier or the passer — is the row's OWN player (his team's Player Labels, like a shooter on a shot);
  // 'Attack Player 2' is the player who received a hand pass or kick pass (optional). ATTACKS / ATTACK rows only.
  { name: 'Attack Type', options: ['Carry', 'Hand Pass', 'Kick Pass', 'Free Won', 'TO Won'], appliesTo: /(^|\s)ATTACKS?\s*$/ },
  { name: 'Attack Side', options: ['Left Side', 'Centre', 'Right Side'], appliesTo: /(^|\s)ATTACKS?\s*$/ },
  { name: 'Attack Player 2', options: [], players: true, playersTeam: 'own', appliesTo: /(^|\s)ATTACKS?\s*$/ },
  { name: 'Foul Areas', options: ['DEFENSIVE THIRD', 'MIDDLE THIRD', 'ATTACKING THIRD'], appliesTo: /\bFOULS?\b/ },
  { name: 'Foul Outcomes', options: ['DISSENT', '50M FREE', 'BREACH'], appliesTo: /\bFOULS?\b/ },
  { name: 'Card Outcomes', options: ['YELLOW CARD', 'BLACK CARD', 'RED CARD'], appliesTo: /\bCARDS?\b/ },
];

/* THE GAME'S OWN TEMPLATE. A game imported from Sportscode already has its own
 * spelling of a group ("Turnover Location") and of its values ("'45 SHOT").
 * A page that edits a game sets
 *     window.cohesionGameEvents = () => <the game's events>
 * and the definitions handed out below then carry THAT group name and offer
 * the game's values next to the configured ones (cohesion-labels.js
 * cohGroupResolve / cohValueOptions), so an edit goes into the group the game
 * already uses instead of creating a twin. `baseName` keeps the configured
 * name. Player groups (players:true) are COHESION's own and keep their name.
 * The game is read at most once per render pass (40 ms). */
let cohesionTplMemo = null;
window.cohesionTemplate = function(){
  if(typeof window.cohesionGameEvents !== 'function' || typeof cohGroupIndex !== 'function') return null;
  let ev = null; try{ ev = window.cohesionGameEvents(); }catch(_){ ev = null; }
  if(!Array.isArray(ev) || !ev.length) return null;
  const now = Date.now(), m = cohesionTplMemo;
  if(m && m.events === ev && m.n === ev.length && now - m.at < 40) return m;   // one render pass reads the game once
  cohesionTplMemo = { events: ev, n: ev.length, at: now, idx: cohGroupIndex(ev), defs: new Map() };
  return cohesionTplMemo;
};
window.cohesionTemplateReset = function(){ cohesionTplMemo = null; };
// a group / link definition in the game's own spelling: {…def, name|group, options, baseName}
window.cohesionResolveDef = function(def, key){
  const T = window.cohesionTemplate(); key = key || 'name';
  if(!T || !def || def.players) return def;
  if(T.defs.has(def)) return T.defs.get(def);
  const name = cohGroupResolve(T.idx, def[key]);
  const options = (def.options && def.options.length) ? cohValueOptions(T.events, def[key], def.options) : def.options;
  const same = name === def[key] && options.length === def.options.length && options.every((o, i) => o === def.options[i]);
  const out = same ? def : Object.assign({}, def, { [key]: name, options, baseName: def[key] });
  T.defs.set(def, out);
  return out;
};
// The game's spelling of a configured group name (for code that names a group itself).
window.cohesionGroupName = function(name){ const T = window.cohesionTemplate(); return T ? cohGroupResolve(T.idx, name) : name; };

// Return the label groups that apply to a given event code.
window.cohesionGroupsFor = function(code){
  const c = (code || '').toUpperCase();
  return (window.COHESION_LABEL_GROUPS || []).filter(g => !g.appliesTo || g.appliesTo.test(c)).map(g => window.cohesionResolveDef(g, 'name'));
};

// Which team's players a players:true group offers for an event:
//   'own'  — the event's own team (Assist: the shooter's team-mates)
//   'opp'  — the opposition
//   'both' — either team (not known yet)
// labels = the event's labels (group → value); outcome = its denormalised
// outcome field, used when the labels carry no 'Kickout Outcomes'.
window.cohesionPlayersTeam = function(group, labels, outcome){
  if(!group || group.playersTeam !== 'koWinner') return 'own';
  const L = labels || {};
  const k = Object.keys(L).find(x => x.toLowerCase() === 'kickout outcomes');
  const v = String((k != null && L[k]) || outcome || '').toUpperCase();
  return /\bWON\b/.test(v) ? 'own' : /\bLOST\b/.test(v) ? 'opp' : 'both';
};
// A players:true group leaves the event's own player (the shooter) out of its
// list — except a group whose player may be anyone (Kickout Won By).
window.cohesionPlayersExcludeSelf = function(group){ return !(group && group.playersTeam); };

/* GOALKEEPERS — who was in goal, per game and per team, as "spells".
 *
 *   meta.keepers = { home: [ {from: 0, player: 'A'}, {from: 2710, player: 'B'} ], away: [...] }
 *
 * from = seconds on the game's Main video (the same reference as an event's
 * driveT); the first spell is the starting keeper (from 0). A later spell is a
 * change of keeper (a substitution, a black card).
 *
 *   cohesionKeeperSpells(meta, side) -> the side's usable spells, oldest first
 *                                       (entries with no player are dropped)
 *   cohesionKeeperAt(meta, side, t)  -> the player of the LAST spell with
 *                                       from <= t, '' when none has begun
 *   cohesionEventEnd(e)              -> where the event's clip ends on the Main
 *                                       video (driveT + its length)
 *
 * A KICKOUT is given to the keeper at the END of its clip: a clip starts a few
 * seconds before the kick, so a change marked at the restart itself still
 * gives that kickout to the new keeper.
 */
window.cohesionKeeperSpells = function(meta, side){
  const K = meta && meta.keepers, list = K && typeof K === 'object' ? K[side] : null;
  if(!Array.isArray(list)) return [];
  return list.map((s, i) => ({ from: Math.max(0, +(s && s.from) || 0), player: String((s && s.player) || '').replace(/\s+/g, ' ').trim(), i }))
    .filter(s => s.player).sort((a, b) => a.from - b.from || a.i - b.i).map(s => ({ from: s.from, player: s.player }));
};
window.cohesionKeeperAt = function(meta, side, t){
  let who = '';
  window.cohesionKeeperSpells(meta, side).forEach(s => { if(s.from <= (+t || 0)) who = s.player; });
  return who;
};
window.cohesionEventEnd = function(e){
  const d = (e && e.end != null && e.start != null) ? Math.max(0, e.end - e.start) : 0;
  return ((e && e.driveT) || 0) + d;
};

/* EVENT LINKS — the "tag, then qualify" follow-up.
 *
 * When you code certain events (a shot, a kickout…) the very next thing you
 * know is how it turned out. An event link makes Code Room pop a quick
 * outcome prompt straight after you tag a matching event, so you record it in
 * the same beat instead of going back in Edit mode.
 *
 *   appliesTo — RegExp tested against the (uppercased) event CODE.
 *   group     — the label group the chosen outcome is written to. Use the
 *               EXACT DB group name so it flows through the parser, the
 *               dashboard filters, and Edit mode's outcome derivation.
 *   prompt    — heading shown on the prompt.
 *   options   — the outcome choices (also 1..N keyboard shortcuts).
 *
 * The first matching link wins. Values below mirror the real data.
 */
window.COHESION_EVENT_LINKS = [
  { appliesTo: /SCORE SOURCE/,     group: 'Score Source Outcomes', prompt: 'Score source',
    options: ['OWN KICKOUT','OPP KICKOUT','FORCED TURNOVER','UNFORCED TURNOVER','BALL RECOVERED','THROW-IN','FREE WON'] },
  { appliesTo: /SHOT SOURCE/,      group: 'Shot Source Outcomes', prompt: 'Shot source',
    options: ['OWN KICKOUT','OPP KICKOUT','FORCED TURNOVER','UNFORCED TURNOVER','BALL RECOVERED','THROW-IN','FREE WON'] },
  // The Sportscode template logs an assist as its own row: SCORE ASSIST for a
  // shot that scored, SHOT ASSIST for one that did not (the assister is the
  // row's player). Their type is the row's outcome.
  { appliesTo: /SCORE ASSIST/,     group: 'Score Assist Outcomes', prompt: 'Score assist',
    options: ['Hand Pass','Kick Pass','Free Won',"'45 Won"] },
  { appliesTo: /SHOT ASSIST/,      group: 'Shot Assist Outcomes', prompt: 'Shot assist',
    options: ['Hand Pass','Kick Pass','Free Won',"'45 Won",'Shot'] },
  // NOTE: keep the specific *SOURCE / *ASSIST links ABOVE the generic /SHOT/ one —
  // the first match wins, and /SHOT/ would otherwise swallow SHOT SOURCE.
  { appliesTo: /SHOT/,             group: 'Shot Outcomes',    prompt: 'Shot outcome',
    options: ['1 POINT','2 POINT','GOAL','WIDE','SHORT','SAVE','BLOCKED','WOODWORK',"'45"] },
  { appliesTo: /\bKO\b|KICKOUT/,   group: 'Kickout Outcomes', prompt: 'Kickout outcome',
    options: ['KO WON CLEAN','KO BREAK WON','KO BREAK LOST','KO LOST CLEAN','KO FREE WON','KO FREE LOST','KO SIDELINE WON','KO SIDELINE LOST'] },
  { appliesTo: /\bTOS?\b|TURNOVER/,group: 'Turnover Outcomes',prompt: 'Turnover outcome',
    options: ['FORCED TURNOVER','UNFORCED TURNOVER','KICKOUT LOST','HANDLING','FREE AGAINST','SHOT ATTEMPT'] },
  // multi:true (Dec 2026, Barry) — a tackle can hold MORE THAN ONE outcome (a contact tackle that also gave away a
  // free). The first two are positive, the last two negative: a tackle with any negative outcome is a NEGATIVE tackle
  // and is not counted in the player's tackles (cohesion-labels.js cohTackleNeg). FOUL CONCEDED also stands for the
  // older TACKLE FREE CONCEDED. A page that asks for one outcome only (an iPad in a live session) still works.
  { appliesTo: /TACKLE/,           group: 'Tackle Outcomes',  prompt: 'Tackle outcome', multi: true,
    options: ['CONTACT','CHANGE OF DIRECTION','FOUL CONCEDED','MISSED TACKLE'] },
];

/* TURNOVERS IN TWO STEPS (Dec 2026, Barry) — the TYPE, then the REASON.
 *
 *   'Turnover Type'    FORCED | UNFORCED
 *   'Turnover Reason'  one of the type's reasons below (optional)
 *   'Turnover Outcomes' stays what it always was — ONE OF THE SIX the Sportscode template, the exports and every reader
 *                      know (FORCED TURNOVER, UNFORCED TURNOVER, KICKOUT LOST, HANDLING, FREE AGAINST, SHOT ATTEMPT). It is
 *                      worked out from the two above (cohesionToOutcome): a reason that IS one of the six is written as
 *                      itself; any other reason, or none, is written as FORCED TURNOVER / UNFORCED TURNOVER.
 * A row tagged before this (or brought in by a file) has only 'Turnover Outcomes': cohesionToTypeOf reads its type from it.
 */
window.COHESION_TO_TYPE_GROUP = 'Turnover Type';
window.COHESION_TO_REASON_GROUP = 'Turnover Reason';
window.COHESION_TO_REASONS = {
  FORCED:   ['TACKLE','INTERCEPTION','BLOCK','KICKOUT LOST','FREE AGAINST'],   // FREE AGAINST is under both (Barry, 3 Dec 2026): a free can be forced
  UNFORCED: ['HANDLING','KICK PASS ASTRAY','HAND PASS ASTRAY','OVERCARRY','SHOT ATTEMPT','FREE AGAINST']
};
window.COHESION_TO_SIX = ['FORCED TURNOVER','UNFORCED TURNOVER','KICKOUT LOST','HANDLING','FREE AGAINST','SHOT ATTEMPT'];
// the type a reason belongs to ('' when it is not a known reason). A reason under BOTH types (FREE AGAINST) reads as
// UNFORCED when nothing else says — what every free against tagged before 3 Dec 2026 was; a row tagged FORCED says so
// itself in its 'Turnover Type' label (cohesionToTypeOf reads that first).
window.cohesionToReasonType = function(reason){
  const r = String(reason || '').toUpperCase().trim();
  return window.COHESION_TO_REASONS.UNFORCED.includes(r) ? 'UNFORCED' : window.COHESION_TO_REASONS.FORCED.includes(r) ? 'FORCED' : '';
};
// is this reason one of that type's?
window.cohesionToReasonOk = function(type, reason){
  return (window.COHESION_TO_REASONS[String(type || '').toUpperCase().trim()] || []).includes(String(reason || '').toUpperCase().trim());
};
// (type, reason) -> the 'Turnover Outcomes' value to store and export ('' when there is neither)
window.cohesionToOutcome = function(type, reason){
  const r = String(reason || '').toUpperCase().trim(), t = String(type || '').toUpperCase().trim() || window.cohesionToReasonType(r);
  if(r && window.COHESION_TO_SIX.includes(r)) return r;
  return t === 'FORCED' ? 'FORCED TURNOVER' : t === 'UNFORCED' ? 'UNFORCED TURNOVER' : '';
};
// a row's type: its 'Turnover Type' label, else read from its reason, else from the six ('' when nothing says)
window.cohesionToTypeOf = function(labels, outcome){
  const L = labels || {}, t = String(L['Turnover Type'] || '').toUpperCase().trim();
  if(t === 'FORCED' || t === 'UNFORCED') return t;
  const o = String(L['Turnover Reason'] || L['Turnover Outcomes'] || outcome || '').toUpperCase().trim();
  if(/^UNFORCED/.test(o)) return 'UNFORCED'; if(/^FORCED/.test(o)) return 'FORCED';
  return window.cohesionToReasonType(o);
};

// Return the first event link whose appliesTo matches the code, or null.
window.cohesionLinkFor = function(code){
  const c = (code || '').toUpperCase();
  const l = (window.COHESION_EVENT_LINKS || []).find(l => l.appliesTo && l.appliesTo.test(c)) || null;
  return l ? window.cohesionResolveDef(l, 'group') : null;
};
