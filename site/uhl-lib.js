/* Shared record book maths for the UHL site. Everything is worked out from history.json,
   so a new season's data updates every record automatically. */
(function () {
  const num = (v) => (v == null ? 0 : v);
  const slug = (name) => (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const order = (sid) => parseFloat(sid) + (String(sid).endsWith('AHL') ? 0.5 : 0);
  const short = (sid) => (sid === '8-AHL' ? 'S8 AHL' : 'S' + sid);
  const longL = (sid) => (sid === '8-AHL' ? 'Season 8 AHL' : 'Season ' + sid);
  const svp = (sa, ga) => (sa ? (1 - ga / sa) : 0);
  const fmtSv = (v) => v.toFixed(3).replace(/^0/, '');

  function prep(d) {
    if (d.__uhl) return d.__uhl;
    const P = d.players;
    const lines = [];
    Object.keys(P).forEach((k) => (P[k].st || []).forEach((r) => {
      if (r[3] === 'S') lines.push({ k, sid: r[0], ph: r[1], team: r[2], kind: 'S', gp: r[5], g: r[6], a: r[7], pts: r[8], pm: num(r[9]), pim: num(r[10]), sh: num(r[11]), hit: num(r[12]), w: r[13], l: r[14], otl: r[15], fow: num(r[16]) });
      else lines.push({ k, sid: r[0], ph: r[1], team: r[2], kind: 'G', gp: r[4], w: r[5], l: r[6], otl: num(r[7]), sa: num(r[8]), ga: num(r[9]), so: num(r[10]), toi: num(r[11]) });
    }));
    const gamesOf = {};
    d.seasons.forEach((s) => { gamesOf[s.id] = s.games || []; });
    const glines = [];
    Object.keys(P).forEach((k) => (P[k].gl || []).forEach((r) => {
      const g = gamesOf[r[0]][r[1]] || [];
      const team = r[2] === 0 ? g[2] : g[4], opp = r[2] === 0 ? g[4] : g[2];
      const base = { k, sid: r[0], gi: r[1], ph: g[1], date: g[0], team, opp, kind: r[3] };
      if (r[3] === 'S') glines.push(Object.assign(base, { g: r[5], a: r[6], pts: r[5] + r[6], pm: r[7], pim: r[8], sh: r[9], hit: r[10] }));
      else glines.push(Object.assign(base, { sa: r[4], ga: r[5], sv: r[4] - r[5], toi: r[6] }));
    }));
    // franchise index: every team name seen in rosters, standings or stats
    const teams = {};
    const T = (name) => { if (!name) return null; const id = slug(name); return teams[id] || (teams[id] = { id, name, seasons: {}, mgmt: [], awards: [] }); };
    d.seasons.forEach((s) => {
      s.teams.forEach((t) => { const f = T(t.name); const e = f.seasons[s.id] || (f.seasons[s.id] = {}); e.roster = t; e.folded = t.folded; e.league = s.league; t.mgmt.forEach((m) => f.mgmt.push({ sid: s.id, role: m[0], tag: m[1], k: m[2] })); });
      ['R', 'P'].forEach((ph) => ((s.stand || {})[ph] || []).forEach((r, i, arr) => { const f = T(r[0]); const e = f.seasons[s.id] || (f.seasons[s.id] = { league: s.league }); e[ph] = { rank: i + 1, of: arr.length, gp: r[1], w: r[2], l: r[3], otl: r[4], pts: r[5], gf: r[6], ga: r[7] }; }));
    });
    const awards = (d.awards || []).map((a) => ({ sid: a[0], award: a[1], kind: a[2], name: a[3], k: a[4], team: a[5], note: a[6] }));
    awards.forEach((a) => { if (a.kind === 'team') { const f = T(a.team); if (f) (f.awards = f.awards || []).push(a); } });
    const out = { P, lines, glines, teams, gamesOf, seasons: d.seasons, awards };
    d.__uhl = out;
    return out;
  }

  // sum lines by a key function, keeping the last team seen
  function sumBy(lines, keyFn) {
    const m = {};
    lines.forEach((x) => {
      const key = keyFn(x);
      const t = m[key] || (m[key] = { k: x.k, sid: x.sid, ph: x.ph, kind: x.kind, teams: [], gp: 0, g: 0, a: 0, pts: 0, pm: 0, pim: 0, sh: 0, hit: 0, fow: 0, w: 0, l: 0, otl: 0, sa: 0, ga: 0, so: 0, toi: 0, seasons: {} });
      ['gp', 'g', 'a', 'pts', 'pm', 'pim', 'sh', 'hit', 'fow', 'w', 'l', 'otl', 'sa', 'ga', 'so', 'toi'].forEach((f) => { t[f] += num(x[f]); });
      if (x.team && !t.teams.includes(x.team)) t.teams.push(x.team);
      t.seasons[x.sid] = 1;
    });
    return Object.values(m);
  }

  function board(U, rows, val, opts) {
    opts = opts || {};
    const n = opts.n || 10;
    const fmt = opts.fmt || ((v) => v);
    const list = rows.filter((r) => (!opts.min || opts.min(r)) && val(r) != null && !isNaN(val(r)) && (opts.allowZero || val(r) !== 0))
      .sort((a, b) => (opts.asc ? val(a) - val(b) : val(b) - val(a))).slice(0, n);
    let lastV = null, rank = 0;
    return list.map((r, i) => {
      const v = val(r);
      if (v !== lastV) { rank = i + 1; lastV = v; }
      const p = U.P[r.k];
      return { n: rank, name: p ? p.n : r.k, href: 'player.html#' + r.k, sub: opts.sub ? opts.sub(r) : '', v: fmt(v) };
    });
  }

  const ABBR = {"Anaheim Ducks": "ANA", "Arizona Coyotes": "ARI", "Boston Bruins": "BOS", "Buffalo Sabres": "BUF", "Calgary Flames": "CGY", "Carolina Hurricanes": "CAR", "Chicago Blackhawks": "CHI", "Colorado Avalanche": "COL", "Columbus Blue Jackets": "CBJ", "Dallas Stars": "DAL", "Detroit Red Wings": "DET", "Edmonton Oilers": "EDM", "Florida Panthers": "FLA", "Los Angeles Kings": "LAK", "Minnesota Wild": "MIN", "Montreal Canadiens": "MTL", "Nashville Predators": "NSH", "New Jersey Devils": "NJD", "New York Islanders": "NYI", "New York Rangers": "NYR", "Ottawa Senators": "OTT", "Philadelphia Flyers": "PHI", "Pittsburgh Penguins": "PIT", "San Jose Sharks": "SJS", "Seattle Kraken": "SEA", "St. Louis Blues": "STL", "Tampa Bay Lightning": "TBL", "Toronto Maple Leafs": "TOR", "Utah Mammoth": "UTA", "Vancouver Canucks": "VAN", "Vegas Golden Knights": "VGK", "Washington Capitals": "WSH", "Winnipeg Jets": "WPG", "Hershey Bears": "HER", "Grand Rapids Griffins": "GRG", "Hartford Wolf Pack": "HAR", "San Jose Barracuda": "SJB", "Utica Comets": "UTC", "Belleville Senators": "BEL"};
  const abbr = (name) => ABBR[name] || (name || '').split(' ').slice(-1)[0].slice(0, 3).toUpperCase();
  window.UHL = { abbr, prep, sumBy, board, slug, order, short, longL, svp, fmtSv, num };
})();
