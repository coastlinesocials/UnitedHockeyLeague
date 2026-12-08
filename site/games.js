/* UHL games: public Schedule, Standings, Stats and Game center pages, the Manager hub Games tab,
   and the staff Schedule creator and Game results tools. Times show in the viewer's own time zone;
   staff tools work in Eastern, the league's time. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var ET = 'America/New_York';
  var SUPPORT = ['lead', 'founder', 'commish', 'staff'], LEAD = ['lead', 'founder', 'commish'];
  var isStaff = function () { return SUPPORT.indexOf(U.role) >= 0; };
  var LG = function () { return window.UHLLeague; };
  var logo = function (name, px) { return window.UHLLogo && name ? '<span class="lg-logo" aria-hidden="true">' + window.UHLLogo(name, px || 28) + '</span>' : ''; };
  var nhlLogo = logo;
  // Pro League crest: uploaded logo, else the team's abbreviation on a gold tile
  function proCrest(t, px) {
    t = t || {}; px = px || 28;
    var inner = t.logo_path ? '<img class="plg-crest" src="' + esc(sb.storage.from('plg-logos').getPublicUrl(t.logo_path).data.publicUrl) + '" alt="" loading="lazy">' : '<div class="plg-crest plg-placeholder">' + esc(t.abbr || 'PL') + '</div>';
    return '<span class="lg-logo plg-lg" style="--px:' + px + 'px" aria-hidden="true">' + inner + '</span>';
  }
  window.UHLProCrest = proCrest;
  function proGame(x) {
    var fin = !!x.finalized_at && x.home_score != null;
    return { id: x.id, event_id: x.event_id, kind: x.kind || 'regular', week: x.round, starts_at: x.starts_at, home_id: x.home_id, away_id: x.away_id, status: x.voided ? 'cancelled' : fin ? 'final' : 'scheduled',
      home_score: fin ? x.home_score : null, away_score: fin ? x.away_score : null, decided: x.overtime ? 'ot' : 'reg', forfeit: false, confirmed: fin, locked: fin, reported_at: x.finalized_at, reported_team: null, visible: x.visible };
  }
  window.UHLProGame = proGame;
  var DAYS = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];

  // ---------- time ----------
  var T = window.UHLTime;
  var ZONES = [['auto', 'My time']].concat(Object.keys(T.TZ).map(function (k) { return [k, T.TZ[k][2]]; }), [['UK', 'UK']]);
  function zoneKey() { var z = null; try { z = localStorage.getItem('uhl-tz'); } catch (e) {} return z && (z === 'auto' || z === 'UK' || T.TZ[z]) ? z : ''; }
  function code() { var k = zoneKey(); return k && k !== 'auto' && k !== 'UK' ? k : T.code(); }
  function zone() { return zoneKey() === 'UK' ? 'Europe/London' : T.zone(code()); }
  function dayKey(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: zone() }); }
  function dayLabel(d) { return new Date(d).toLocaleDateString(undefined, { timeZone: zone(), weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
  function timeLabel(d) { if (zoneKey() === 'UK') return new Date(d).toLocaleTimeString(undefined, { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); return T.time(d, code()); }
  function etDate(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: ET }); }
  function etTime(d) { var p = new Date(d).toLocaleTimeString('en-GB', { timeZone: ET, hour: '2-digit', minute: '2-digit', hour12: false }); return p.replace(/^24/, '00'); }
  function etLabel(d) { return new Date(d).toLocaleString('en-US', { timeZone: ET, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; }
  function etDay(d) { return new Date(d).toLocaleDateString('en-US', { timeZone: ET, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); }
  function t12(t) { var p = String(t).split(':'), h = Number(p[0]); return (h % 12 || 12) + ':' + p[1] + (h < 12 ? ' AM' : ' PM'); }
  function nightsText(s) {
    var n = (s.game_nights || []).map(function (d) { return DAYS[d] || d; }), t = (s.game_times || []).slice().sort().map(t12);
    var list = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
    return n.length && t.length ? list(n) + ' at ' + list(t.map(function (x) { return x.replace(/ (AM|PM)$/, ''); })) + ' ' + (t[t.length - 1].slice(-2)) + ' ET' : '';
  }

  async function fetchAll(mk) {
    var out = [], from = 0;
    for (;;) { var r = await mk().range(from, from + 999); if (r.error) { console.error(r.error); return out; } out = out.concat(r.data || []); if (!r.data || r.data.length < 1000) return out; from += 1000; }
  }

  // ---------- shared data ----------
  var G = { sid: null, games: [], teams: {}, tlist: [] };
  async function loadGames(sid) {
    var dp=window.UHLDemoPreview;if(dp&&dp.id(sid)){var d=await dp.get(dp.id(sid),'sixes');G.sid=sid;G.games=dp.games(d);G.tlist=dp.teams(d);G.teams={};G.tlist.forEach(function(t){G.teams[t.id]=t;});G.series=[];return;}
    var res = await Promise.all([
      fetchAll(function () { return sb.from('games').select('*').eq('season_id', sid).order('starts_at').order('id'); }),
      sb.from('teams').select('id, name, abbr, conference, division, active').eq('season_id', sid).order('name')
    ]);
    G.sid = sid; G.games = res[0]; G.tlist = res[1].data || []; G.teams = {};
    G.tlist.forEach(function (t) { G.teams[t.id] = t; });
    var ps = await sb.from('playoff_series').select('*').eq('season_id', sid).order('round').order('slot');
    G.series = ps.data || [];
  }
  // ---------- Playoff bracket ----------
  function roundName(r, total) { var left = total - r; return left === 0 ? 'Final' : left === 1 ? 'Semifinals' : left === 2 ? 'Quarterfinals' : 'Round ' + r; }
  function bracket(series, tm) {
    if (!series || !series.length) return '';
    var r1 = series.filter(function (x) { return x.round === 1; }).length || 1, total = Math.max(1, Math.round(Math.log(r1 * 2) / Math.LN2));
    var champ = series.filter(function (x) { return x.round === total && x.winner_id; })[0];
    var row = function (id, seed, wins, win, lose) { var t = tm[id] || {}; return '<div class="br-t' + (win ? ' win' : lose ? ' out' : '') + '"><i>' + (seed || '') + '</i>' + (id ? logo(t.name, 22) + '<span class="br-nm">' + esc(t.abbr || t.name || '') + '</span>' : '<span class="tbd">To be decided</span>') + '<b>' + (id ? wins : '') + '</b></div>'; };
    var cols = '';
    for (var r = 1; r <= total; r++) {
      var n = Math.max(1, r1 / Math.pow(2, r - 1)), boxes = '';
      for (var sl = 0; sl < n; sl++) {
        var x = series.filter(function (y) { return y.round === r && y.slot === sl; })[0];
        if (!x) { boxes += '<div class="br-s">' + row(null) + row(null) + '<small>Waiting on round ' + (r - 1) + '</small></div>'; continue; }
        var hw = x.high_wins, lw = x.low_wins, bo = x.wins_needed * 2 - 1, hi = tm[x.high_id] || {}, lo = tm[x.low_id] || {};
        var st = x.winner_id ? esc((tm[x.winner_id] || {}).abbr || '') + ' wins ' + Math.max(hw, lw) + '–' + Math.min(hw, lw) : hw || lw ? (hw === lw ? 'Tied ' + hw + '–' + lw : esc((hw > lw ? hi : lo).abbr || '') + ' leads ' + Math.max(hw, lw) + '–' + Math.min(hw, lw)) : 'Best of ' + bo;
        boxes += '<div class="br-s' + (x.winner_id ? ' done' : '') + '">' + row(x.high_id, x.high_seed, hw, x.winner_id && x.winner_id === x.high_id, x.winner_id && x.winner_id !== x.high_id) + row(x.low_id, x.low_seed, lw, x.winner_id && x.winner_id === x.low_id, x.winner_id && x.winner_id !== x.low_id) + '<small>' + st + '</small></div>';
      }
      cols += '<div class="br-col"><span class="ua-lbl">' + roundName(r, total).toUpperCase() + '</span><div class="br-list">' + boxes + '</div></div>';
    }
    return (champ ? '<div class="br-champ">' + logo((tm[champ.winner_id] || {}).name, 40) + '<span><small>CHAMPIONS</small><b>' + esc((tm[champ.winner_id] || {}).name || '') + '</b></span></div>' : '') + '<div class="gm-scroll"><div class="br">' + cols + '</div></div>';
  }
  function status(g) {
    if (g.status === 'final') return 'FINAL' + (g.forfeit ? ' / FORFEIT' : g.decided === 'ot' ? ' / OT' : g.decided === 'so' ? ' / SO' : '');
    if (g.status === 'postponed') return 'POSTPONED';
    if (g.status === 'cancelled') return 'CANCELLED';
    return Date.now() > new Date(g.starts_at).getTime() + 15 * 60000 ? 'AWAITING RESULT' : '';
  }
  function header(kick, title, sub, tools) {
    return '<div class="rc-top"><span class="rc-tl"><span class="rc-k">' + kick + '</span><h1>' + title + '</h1>' + (sub ? '<span class="rc-sub">' + sub + '</span>' : '') + '</span>' + (tools ? '<span class="rc-tools">' + tools + '</span>' : '') + '</div>';
  }
  function pick(id, label, opts, val) {
    return '<label class="gm-pick"><span>' + label + '</span><select id="' + id + '" aria-label="' + esc(label) + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(val) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function zonePick() { return pick('gm-tz', 'Time zone', ZONES, zoneKey() || 'auto'); }
  function wireZone(rerender) { var z = $('gm-tz'); if (z) z.onchange = function () { try { localStorage.setItem('uhl-tz', z.value); } catch (e) {} rerender(); }; }
  async function begin() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var lg = LG(); if (!lg) return null;
    if (!lg.L.sid) await lg.loadSeasons();
    var s = lg.season();
    if (s && G.sid !== s.id) await loadGames(s.id);
    return { host: host, lg: lg, s: s };
  }
  function comingCard(s, what) {
    return '<section class="ua-card"><span class="ua-badge off" style="align-self:flex-start">COMING SOON</span><h2>' + esc(what) + ' show up once the schedule is out</h2>' +
      '<p class="ua-sub">' + esc((s && s.name) || 'Season 9') + ' games are ' + esc(nightsText(s || {}) || 'Wednesday, Thursday and Friday at 9:00, 9:30 and 10:00 PM ET') + ', ' + (s && s.start_date ? 'starting ' + new Date(s.start_date + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : 'with the start date to be announced') + '. The schedule is posted after the draft.</p>' +
      '<div class="ua-actions"><a class="ua-btn ghost" href="timeline.html">Season timeline</a><a class="ua-btn ghost" href="rosters.html">Rosters</a></div></section>';
  }
  function draftBanner(s) {
    if (!s || s.schedule_published || !G.games.length) return '';
    return '<div class="lg-test"><b>DRAFT</b><span>This schedule isn\'t published yet. Only staff and team management can see it.' + (LEAD.indexOf(U.role) >= 0 ? ' Publish it in the Schedule creator.' : '') + '</span></div>';
  }

  // ---------- Schedule page ----------
  var S = { team: null, view: 'all', week: '', scrolled: false };
  function gameRow(g) {
    var h = G.teams[g.home_id] || {}, a = G.teams[g.away_id] || {}, fin = g.status === 'final';
    var aw = fin && g.away_score > g.home_score, hw = fin && g.home_score > g.away_score, st = status(g);
    var mid = fin ? '<b class="gm-score">' + g.away_score + '<i>–</i>' + g.home_score + '</b>' : '<b class="gm-at">' + (g.status === 'scheduled' ? 'AT' : '') + '</b>';
    return '<a class="gm-row' + (g.status === 'cancelled' ? ' off' : '') + '" href="game.html?id=' + g.id + '">' +
      '<span class="gm-time">' + esc(timeLabel(g.starts_at)) + (g.kind === 'playoff' ? '<small class="gm-po">' + esc(g.note && g.note !== 'Not needed' ? g.note.toUpperCase() : 'PLAYOFFS') + '</small>' : g.kind === 'preseason' ? '<small class="gm-po pre">PRESEASON</small>' : '') + '</span>' +
      '<span class="gm-side a' + (aw ? ' win' : '') + '">' + logo(a.name, 30) + '<span class="gm-nm"><span class="full">' + esc(a.name || '') + '</span><span class="ab">' + esc(a.abbr || '') + '</span></span></span>' +
      '<span class="gm-mid">' + mid + (st ? '<small class="' + (st === 'AWAITING RESULT' || st === 'POSTPONED' ? 'warn' : '') + '">' + st + '</small>' : '') + '</span>' +
      '<span class="gm-side h' + (hw ? ' win' : '') + '"><span class="gm-nm"><span class="full">' + esc(h.name || '') + '</span><span class="ab">' + esc(h.abbr || '') + '</span></span>' + logo(h.name, 30) + '</span>' +
      '<span class="gm-go">' + (fin ? 'Box score' : 'Preview') + '</span></a>';
  }
  async function schedulePage() {
    var c = await begin(); if (!c) return;
    var host = c.host, s = c.s, lg = c.lg;
    if (S.team === null) S.team = new URLSearchParams(location.search).get('team') || '';
    var tools = s ? pick('gm-team', 'Team', [['', 'All teams']].concat(G.tlist.map(function (t) { return [t.id, t.name]; })), S.team) +
      pick('gm-view', 'Games', [['all', 'All games'], ['up', 'Upcoming'], ['res', 'Results']], S.view) +
      pick('gm-week', 'Week', [['', 'All weeks']].concat(Array.from(new Set(G.games.map(function (g) { return g.week; }).filter(Boolean))).sort(function (a, b) { return a - b; }).map(function (w) { return [w, 'Week ' + w]; })), S.week) + zonePick() : '';
    var top = (lg.L.seasons.length ? lg.seasonBar(function () { G.sid = null; schedulePage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : ''), 'Schedule and scores', 'Every game, by night, in your time zone. Finals link to the box score.', tools);
    if (!s) { host.innerHTML = top; var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Schedules'); }
    if (!G.games.length) { host.innerHTML = top + comingCard(s, 'Games and scores'); wireSched(); return; }
    var list = G.games.filter(function (g) {
      return (!S.team || String(g.home_id) === String(S.team) || String(g.away_id) === String(S.team)) && (!S.week || String(g.week) === String(S.week)) &&
        (S.view === 'all' || (S.view === 'up' ? g.status === 'scheduled' || g.status === 'postponed' : g.status === 'final'));
    });
    if (S.view === 'res') list = list.slice().reverse();
    var days = [], by = {};
    list.forEach(function (g) { var k = dayKey(g.starts_at); if (!by[k]) { by[k] = []; days.push(k); } by[k].push(g); });
    var fin = G.games.filter(function (g) { return g.status === 'final'; }).length;
    host.innerHTML = top + draftBanner(s) +
      '<p class="gm-count">' + list.length + ' game' + (list.length === 1 ? '' : 's') + ' shown · ' + fin + ' of ' + G.games.filter(function (g) { return g.status !== 'cancelled'; }).length + ' played' + (S.team && G.teams[S.team] ? ' · <a class="ua-link" href="team.html?id=' + esc(S.team) + '">' + esc(G.teams[S.team].name) + ' team page</a>' : '') + '</p>' +
      (days.length ? days.map(function (k) {
        var gs = by[k], done = gs.every(function (g) { return g.status === 'final' || g.status === 'cancelled'; });
        return '<section class="gm-day" id="d-' + k + '"><div class="gm-dh"><span>' + esc(dayLabel(gs[0].starts_at).toUpperCase()) + '</span><span>' + gs.length + ' game' + (gs.length === 1 ? '' : 's') + (done ? ' · final' : '') + '</span></div>' + gs.map(gameRow).join('') + '</section>';
      }).join('') : '<section class="ua-card"><p class="ua-sub" style="margin:0">No games match those filters.</p></section>');
    wireSched();
    if (!S.scrolled && S.view === 'all' && !S.week) {
      S.scrolled = true; var today = dayKey(Date.now()), first = days.filter(function (k) { return k >= today; })[0];
      if (first && first !== days[0]) { var el = document.getElementById('d-' + first); if (el) el.scrollIntoView({ block: 'start' }); }
    }
  }
  function wireSched() {
    var t = $('gm-team'); if (t) t.onchange = function () { S.team = t.value; try { history.replaceState(null, '', S.team ? '?team=' + S.team : location.pathname); } catch (e) {} schedulePage(); };
    var v = $('gm-view'); if (v) v.onchange = function () { S.view = v.value; schedulePage(); };
    var w = $('gm-week'); if (w) w.onchange = function () { S.week = w.value; schedulePage(); };
    wireZone(schedulePage);
  }

  // ---------- Standings ----------
  function table(games, teams, kind) {
    var T = {};
    teams.forEach(function (t) { T[t.id] = { t: t, gp: 0, w: 0, l: 0, otl: 0, pts: 0, rw: 0, gf: 0, ga: 0, hw: 0, hl: 0, ho: 0, aw: 0, al: 0, ao: 0, res: [], left: 0 }; });
    games.forEach(function (g) {
      if (g.kind !== (kind || 'regular')) return;
      var H = T[g.home_id], A = T[g.away_id]; if (!H || !A) return;
      if (g.status !== 'final') { if (g.status !== 'cancelled') { H.left++; A.left++; } return; }
      [[H, g.home_score, g.away_score, true], [A, g.away_score, g.home_score, false]].forEach(function (x) {
        var r = x[0], f = x[1], a = x[2], home = x[3], ot = g.decided && g.decided !== 'reg';
        r.gp++; r.gf += f; r.ga += a;
        if (f > a) { r.w++; r.pts += 2; if (!ot) r.rw++; if (home) r.hw++; else r.aw++; r.res.push('W'); }
        else if (ot) { r.otl++; r.pts++; if (home) r.ho++; else r.ao++; r.res.push('O'); }
        else { r.l++; if (home) r.hl++; else r.al++; r.res.push('L'); }
      });
    });
    return Object.keys(T).map(function (k) { return T[k]; }).filter(function (r) { return r.t.active !== false || r.gp; }).sort(function (a, b) {
      return b.pts - a.pts || b.rw - a.rw || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.t.name.localeCompare(b.t.name);
    });
  }
  function l10(r) { var x = r.res.slice(-10); return x.filter(function (v) { return v === 'W'; }).length + '-' + x.filter(function (v) { return v === 'L'; }).length + '-' + x.filter(function (v) { return v === 'O'; }).length; }
  function streak(r) { if (!r.res.length) return ''; var last = r.res[r.res.length - 1], n = 0; for (var i = r.res.length - 1; i >= 0 && r.res[i] === last; i--) n++; return (last === 'O' ? 'OT' : last) + n; }
  var ST = { group: location.hash === '#playoffs' ? 'po' : location.hash === '#preseason' ? 'pre' : 'league' };
  async function standingsPage() {
    var c = await begin(); if (!c) return;
    var host = c.host, s = c.s, lg = c.lg;
    var top = (lg.L.seasons.length ? lg.seasonBar(function () { G.sid = null; standingsPage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : ''), 'Standings', 'Two points for a win, one for an overtime or shootout loss.');
    if (!s) { host.innerHTML = top; var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Standings'); }
    var rows = table(G.games, G.tlist), played = G.games.filter(function (g) { return g.kind === 'regular' && g.status === 'final'; }).length, total = G.games.filter(function (g) { return g.kind === 'regular' && g.status !== 'cancelled'; }).length;
    if (!rows.length) { host.innerHTML = top + '<section class="ua-card"><h2>Standings</h2><p class="ua-sub">Standings appear once teams are added to this season.</p></section>'; return; }
    var hasConf = G.tlist.some(function (t) { return t.conference; }), hasDiv = G.tlist.some(function (t) { return t.division; }), hasPre = G.games.some(function (g) { return g.kind === 'preseason' && g.status !== 'cancelled'; });
    if (ST.group === 'pre' && !hasPre) ST.group = 'league';
    var tile = function (k, v, sub) { return '<div class="gm-tile"><span>' + k + '</span><b>' + v + '</b><small>' + sub + '</small></div>'; };
    var best = function (fn) { return rows.filter(function (r) { return r.gp; }).sort(fn)[0]; };
    var off = best(function (a, b) { return b.gf - a.gf; }), def = best(function (a, b) { return a.ga / a.gp - b.ga / b.gp; });
    var tiles = '<div class="gm-tiles">' + tile('FIRST PLACE', rows[0] && rows[0].gp ? esc(rows[0].t.name) : 'To be decided', rows[0] && rows[0].gp ? rows[0].pts + ' pts' + (rows[1] ? ' · ' + (rows[0].pts - rows[1].pts) + ' clear of ' + esc(rows[1].t.abbr) : '') : 'No games yet') +
      tile('BEST OFFENSE', off ? esc(off.t.name) : 'No games yet', off ? off.gf + ' goals for' : '') + tile('BEST DEFENSE', def ? esc(def.t.name) : 'No games yet', def ? def.ga + ' goals against' : '') +
      tile('SEASON PROGRESS', played + ' of ' + total + ' games', (s.weeks ? s.weeks + ' weeks · ' : '') + (s.game_nights || []).length + ' nights a week') + '</div>';
    var cut = Number(s.playoff_teams || 0);
    var tbl = function (list, title, showCut) {
      return '<section class="ua-card gm-st"><div class="ua-status"><h2>' + esc(title) + '</h2>' + (showCut && cut && list.length > cut ? '<span class="ua-fine" style="margin-left:auto">Line under ' + cut + ': playoff spots</span>' : '') + '</div><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Team</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th class="hi">PTS</th><th>P%</th><th>RW</th><th>GF</th><th>GA</th><th>DIFF</th><th>HOME</th><th>AWAY</th><th>L10</th><th>STRK</th><th>LEFT</th></tr></thead><tbody>' +
        list.map(function (r, i) { var d = r.gf - r.ga;
          return '<tr' + (showCut && cut && i === cut - 1 && list.length > cut ? ' class="cut"' : '') + '><td>' + (i + 1) + '</td><td class="l"><a class="gm-tl" href="team.html?id=' + r.t.id + '">' + logo(r.t.name, 26) + '<span>' + esc(r.t.name) + '</span></a></td><td>' + r.gp + '</td><td>' + r.w + '</td><td>' + r.l + '</td><td>' + r.otl + '</td><td class="hi">' + r.pts + '</td><td>' + (r.gp ? (r.pts / (r.gp * 2)).toFixed(3).replace(/^0/, '') : '.000') + '</td><td>' + r.rw + '</td><td>' + r.gf + '</td><td>' + r.ga + '</td><td class="' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '+' : '') + d + '</td><td>' + r.hw + '-' + r.hl + '-' + r.ho + '</td><td>' + r.aw + '-' + r.al + '-' + r.ao + '</td><td>' + l10(r) + '</td><td class="' + (/^W/.test(streak(r)) ? 'up' : streak(r) ? 'down' : '') + '">' + streak(r) + '</td><td>' + r.left + '</td></tr>';
        }).join('') + '</tbody></table></div></section>';
    };
    var body = '';
    if (ST.group === 'conf' && hasConf) { var cs = Array.from(new Set(G.tlist.map(function (t) { return t.conference || 'Other'; }))); body = cs.map(function (cn) { return tbl(rows.filter(function (r) { return (r.t.conference || 'Other') === cn; }), cn + ' Conference', false); }).join(''); }
    else if (ST.group === 'div' && hasDiv) { var ds = Array.from(new Set(G.tlist.map(function (t) { return t.division || 'Other'; }))); body = ds.map(function (dn) { return tbl(rows.filter(function (r) { return (r.t.division || 'Other') === dn; }), dn + ' Division', false); }).join(''); }
    else if (ST.group === 'pre' && hasPre) body = '<p class="ua-sub" style="margin:0">Preseason results are kept separate: they don\'t count toward the regular season standings, stats or playoff seeding.</p>' + tbl(table(G.games, G.tlist, 'preseason'), 'Preseason standings', false);
    else if (ST.group === 'po' && (G.series || []).length) body = '<section class="ua-card"><div class="ua-status"><h2>Playoff bracket</h2>' + (s.playoffs_published === false && isStaff() ? '<span class="ua-badge off" style="margin-left:auto">NOT PUBLISHED</span>' : '') + '</div>' + bracket(G.series, G.teams) + '<p class="ua-fine" style="margin:0">Higher seed has home ice. Playoff games are on the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>';
    else body = tbl(rows, 'League standings', true);
    var groups = [['league', 'League']].concat(hasConf ? [['conf', 'Conference']] : [], hasDiv ? [['div', 'Division']] : [], (G.series || []).length ? [['po', 'Playoffs']] : [], hasPre ? [['pre', 'Preseason']] : []);
    host.innerHTML = top + draftBanner(s) + (groups.length > 1 ? '<nav class="mg-tabs" role="tablist">' + groups.map(function (g) { return '<button type="button" role="tab" data-stg="' + g[0] + '" aria-selected="' + (ST.group === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</nav>' : '') + (ST.group === 'po' || ST.group === 'pre' ? '' : tiles) + body +
      '<p class="gm-legend">P% points percentage · RW regulation wins · L10 last 10 games · LEFT games left · Ties go to points, then regulation wins, then goal difference</p>';
    host.querySelectorAll('[data-stg]').forEach(function (b) { b.onclick = function () { ST.group = b.getAttribute('data-stg'); try { history.replaceState(null, '', ST.group === 'po' ? '#playoffs' : ST.group === 'pre' ? '#preseason' : location.pathname); } catch (e) {} standingsPage(); }; });
  }

  // ---------- Stats ----------
  var SX = { tab: 'sk', kind: 'regular', grp: '', sort: null, dir: -1, all: false, rows: [], key: '' };
  var SKC = [['gp', 'GP'], ['g', 'G'], ['a', 'A'], ['pts', 'P'], ['pm', '+/-'], ['pim', 'PIM'], ['sog', 'SOG'], ['shp', 'SH%'], ['hits', 'HITS'], ['ppg', 'P/GP']];
  var GLC = [['gp', 'GP'], ['w', 'W'], ['l', 'L'], ['otl', 'OTL'], ['sa', 'SA'], ['ga', 'GA'], ['svp', 'SV%'], ['gaa', 'GA/GP'], ['so', 'SO']];
  function val(r, k) {
    if (k === 'shp') return r.sog ? r.g / r.sog * 100 : -1;
    if (k === 'ppg') return r.gp ? r.pts / r.gp : 0;
    if (k === 'svp') return r.sa ? (r.sa - r.ga) / r.sa : -1;
    if (k === 'gaa') return r.gp ? r.ga / r.gp : 99;
    return r[k] || 0;
  }
  function show(r, k) {
    var v = val(r, k);
    if (k === 'shp') return v < 0 ? '–' : v.toFixed(1);
    if (k === 'ppg' || k === 'gaa') return v.toFixed(2);
    if (k === 'svp') return v < 0 ? '–' : v.toFixed(3).replace(/^0/, '');
    if (k === 'pm') return (v > 0 ? '+' : '') + v;
    return v;
  }
  async function statsPage() {
    var c = await begin(); if (!c) return;
    var host = c.host, s = c.s, lg = c.lg;
    var top = (lg.L.seasons.length ? lg.seasonBar(function () { G.sid = null; SX.key = ''; statsPage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : '') + ' · ' + (SX.kind === 'playoff' ? 'PLAYOFFS' : SX.kind === 'preseason' ? 'PRESEASON' : 'REGULAR SEASON'), 'League stats', 'Skater and goalie leaders from every reported box score.',
      '<span class="rc-seg wide" role="group" aria-label="Season part">' + [['regular', 'Regular season'], ['playoff', 'Playoffs']].concat(G.games.some(function (g) { return g.kind === 'preseason'; }) ? [['preseason', 'Preseason']] : []).map(function (x) { return '<button type="button" data-sk="' + x[0] + '" aria-pressed="' + (SX.kind === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</span>');
    if (!s) { host.innerHTML = top; var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Stats'); }
    if (!G.games.length) { host.innerHTML = top + comingCard(s, 'Stats'); wireStats(host); return; }
    var key = s.id + '|' + SX.kind;
    if (SX.key !== key) { var dp=window.UHLDemoPreview;var r=s.is_demo?{data:SX.kind==='regular'?dp.stats(await dp.get(dp.id(s.id),'sixes')):[]}:await sb.rpc('player_stats', { sid: s.id, k: SX.kind }); SX.rows = r.data || []; SX.key = key; await lg.loadCareers(SX.rows.map(function (x) { return x.user_id; })); }
    var gl = SX.tab === 'gl', cols = gl ? GLC : SKC, sort = SX.sort || (gl ? 'w' : 'pts');
    var GRP = { F: ['C', 'LW', 'RW'], D: ['LD', 'RD'] };
    var rows = SX.rows.filter(function (x) { return x.goalie === gl && (!SX.grp || gl || GRP[SX.grp].indexOf(x.pos) >= 0); });
    var asc = SX.sort ? SX.dir : -1;
    rows.sort(function (a, b) { return (val(a, sort) - val(b, sort)) * asc || (gl ? 0 : b.pts - a.pts) || b.gp - a.gp; });
    var lead = function (k, label, fn, list) { var best = (list || rows).slice().sort(fn)[0]; return '<div class="gm-lead"><span class="gm-bar"></span><span class="gm-lk"><small>' + label + '</small><b>' + (best ? esc(window.UHLLive.displayName(best,best.user_id||best.id,false)) : '–') + '</b><em>' + (best ? esc(best.team_abbr || '') : '') + '</em></span><strong>' + (best ? show(best, k) : '') + '</strong></div>'; };
    var all = SX.rows.filter(function (x) { return x.goalie === gl; }), maxgp = all.reduce(function (m, x) { return Math.max(m, x.gp); }, 0), qual = all.filter(function (x) { return x.gp >= Math.max(1, Math.floor(maxgp * 0.3)); });
    var leaders = '<div class="gm-tiles">' + (gl ? lead('w', 'WINS', function (a, b) { return b.w - a.w; }, all) + lead('svp', 'SAVE %', function (a, b) { return val(b, 'svp') - val(a, 'svp'); }, qual) + lead('gaa', 'GOALS AGAINST / GP', function (a, b) { return val(a, 'gaa') - val(b, 'gaa'); }, qual) + lead('so', 'SHUTOUTS', function (a, b) { return b.so - a.so; }, all)
      : lead('pts', 'POINTS', function (a, b) { return b.pts - a.pts || b.g - a.g; }, all) + lead('g', 'GOALS', function (a, b) { return b.g - a.g; }, all) + lead('a', 'ASSISTS', function (a, b) { return b.a - a.a; }, all) + lead('pm', 'PLUS/MINUS', function (a, b) { return b.pm - a.pm; }, all)) + '</div>';
    var shown = SX.all ? rows : rows.slice(0, 25);
    host.innerHTML = top + draftBanner(s) +
      '<nav class="mg-tabs" role="tablist">' + [['sk', 'Skaters'], ['gl', 'Goalies']].map(function (x) { return '<button type="button" role="tab" data-stab="' + x[0] + '" aria-selected="' + (SX.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</nav>' +
      (rows.length || all.length ? leaders : '') +
      '<section class="ua-card gm-st">' + (gl ? '' : '<div class="gm-chips">' + [['', 'All skaters'], ['F', 'Forwards'], ['D', 'Defense']].map(function (x) { return '<button type="button" class="ua-btn small' + (SX.grp === x[0] ? '' : ' ghost') + '" data-sgrp="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>') +
      (rows.length ? '<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Player</th><th class="l">Team</th>' + (gl ? '' : '<th>POS</th>') + cols.map(function (x) { return '<th class="srt' + (x[0] === sort ? ' hi' : '') + '"><button type="button" data-scol="' + x[0] + '">' + x[1] + (x[0] === sort ? (asc > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; }).join('') + '</tr></thead><tbody>' +
        shown.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td class="l"><a class="lg-who" href="' + lg.playerHref(x.user_id) + '">' + (x.avatar_url ? '<img src="' + esc(x.avatar_url) + '" alt="">' : '<i>' + esc((x.gamertag || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span>' + esc(window.UHLLive.displayName(x,x.user_id||x.id,false)) + '</span></a></td><td class="l"><a class="ua-link" href="team.html?id=' + x.team_id + '">' + esc(x.team_abbr || '') + '</a></td>' + (gl ? '' : '<td>' + esc(x.pos || '') + '</td>') + cols.map(function (k) { return '<td' + (k[0] === sort ? ' class="hi"' : '') + '>' + show(x, k[0]) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div>' + (rows.length > 25 && !SX.all ? '<div class="ua-actions" style="justify-content:center"><button class="ua-btn ghost" type="button" id="gm-sall">Show all ' + rows.length + '</button></div>' : '')
        : '<p class="ua-sub" style="margin:0">No ' + (gl ? 'goalie' : 'skater') + ' stats yet. They show up as teams report box scores.</p>') + '</section>';
    wireStats(host);
  }
  function wireStats(host) {
    host.querySelectorAll('[data-sk]').forEach(function (b) { b.onclick = function () { SX.kind = b.getAttribute('data-sk'); statsPage(); }; });
    host.querySelectorAll('[data-stab]').forEach(function (b) { b.onclick = function () { SX.tab = b.getAttribute('data-stab'); SX.sort = null; SX.dir = -1; SX.all = false; statsPage(); }; });
    host.querySelectorAll('[data-sgrp]').forEach(function (b) { b.onclick = function () { SX.grp = b.getAttribute('data-sgrp'); statsPage(); }; });
    host.querySelectorAll('[data-scol]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-scol'), cur = SX.sort || (SX.tab === 'gl' ? 'w' : 'pts'); if (k === cur) SX.dir = -SX.dir; else { SX.sort = k; SX.dir = k === 'gaa' ? 1 : -1; } statsPage(); }; });
    var a = $('gm-sall'); if (a) a.onclick = function () { SX.all = true; statsPage(); };
  }

  // ---------- Game center: preview before the game, recap and box score after ----------
  function ics(g, a, h) {
    var f = function (d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
    var body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UHL//Game//EN', 'BEGIN:VEVENT', 'UID:uhl-game-' + g.id + '@unitedhockeyleague.net', 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(g.starts_at), 'DTEND:' + f(new Date(g.starts_at).getTime() + 30 * 60000),
      'SUMMARY:UHL: ' + (a.name || '') + ' at ' + (h.name || ''), 'URL:https://unitedhockeyleague.net/game.html?id=' + g.id, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body);
  }
  function until(d) {
    var ms = new Date(d).getTime() - Date.now(); if (ms <= 0) return '';
    var m = Math.round(ms / 60000), dd = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
    return dd >= 2 ? 'Starts in ' + dd + ' days' : dd === 1 ? 'Starts in 1 day ' + hh + 'h' : hh ? 'Starts in ' + hh + 'h ' + mm + 'm' : 'Starts in ' + mm + ' min';
  }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  // Team colors for the comparison bars: each team's own color, but never two that look alike or vanish on white
  function pairColors(a,h){
    var accent=window.UHLTeamAccent||function(t){return window.UHLTeam?window.UHLTeam(t.name||t.abbr||'Team')[2]:'#2266B0';};
    return [accent(a),accent(h)];
  }

  // ---------- Game day: private code and server selection ----------
  async function gdPanel(g, host, pro) {
    var box = host.querySelector('#gd-panel');
    if (!box || !U.user) return;
    var response = pro ? await sb.rpc('plg_gd_get',{p_game:g.id}) : await sb.rpc('gd_get',{gid:g.id});
    if (!box.isConnected) return;
    if (response.error) { box.innerHTML='<section class="ua-card"><h2>Game day information</h2><p class="ua-sub">Game day service unavailable. '+esc(response.error.message)+'</p></section>'; return; }
    var d = response.data;
    if (!d) { box.remove(); return; }
    var servers=d.servers||[], eligible=servers.filter(function(s){return s.server_id!==d.veto_id;});
    var recommended=eligible.find(function(s){return s.overall_km!=null;});
    var fmt=function(v){return v==null?'—':Number(v).toLocaleString()+' km';};
    var options=function(list){return list.map(function(s){return '<option value="'+esc(String(s.server_id))+'">'+esc(s.name)+'</option>';}).join('');};
    var phase={'not open':'Selection not open','away veto':'Awaiting away veto','home selection':'Awaiting home selection','finalized':'Server finalized','closed':'Game closed'}[d.phase]||d.phase;

    var openDetails=Array.from(box.querySelectorAll('details[data-gd-details][open]')).map(function(x){return x.dataset.gdDetails;});
    var opened=function(k){return openDetails.indexOf(k)>=0?' open':'';};
    var field=function(label,value){return '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:7px 0;border-top:1px solid var(--line)"><span class="ua-fine">'+label+'</span><b style="font-size:13px;text-align:right;overflow-wrap:anywhere">'+esc(value)+'</b></div>';};
    var detailStyle='style="border-top:1px solid var(--line);padding-top:8px"';
    var summaryStyle='style="cursor:pointer;font-size:12px;font-weight:700;color:var(--accent)"';
    box.innerHTML='<section class="ua-card" style="padding:15px;gap:8px;min-width:0"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="font-size:20px;margin:0">Game day</h2><button type="button" class="ua-btn ghost small" style="min-height:26px;padding:3px 8px;font-size:11px" data-gd-refresh aria-label="Refresh game day information" title="Refresh game day information">Refresh</button></div>'+
      '<span class="ua-fine">'+esc(phase)+'</span>'+
      (d.code?'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--surface2);border-radius:9px;padding:9px 10px"><div><span class="ua-lbl" style="font-size:10px">PRIVATE MATCH CODE</span><div style="font-size:21px;font-weight:800;letter-spacing:.05em">'+esc(d.code)+'</div></div><button type="button" class="ua-btn ghost small" style="padding:4px 9px;font-size:11px" data-gd-copy>Copy</button></div>':'')+
      '<div>'+field('Vetoed server',d.veto_name||(d.phase==='home selection'||d.chosen_id?'None':'Pending'))+field('Chosen server',d.chosen_name||'Pending')+'</div>'+
      (d.can_veto||d.can_choose?'<div style="display:flex;flex-direction:column;gap:6px"><label class="gm-pick"><span>'+(d.can_veto?'Away veto':'Home selection')+'</span><select data-gd-select style="width:100%">'+options(d.can_veto?servers:eligible)+'</select></label><button type="button" class="ua-btn small" data-gd-action="'+(d.can_veto?'veto':'choose')+'">'+(d.can_veto?'Confirm veto':'Confirm server')+'</button></div>':'')+
      '<details data-gd-details="servers"'+opened('servers')+' '+detailStyle+'><summary '+summaryStyle+'>Server recommendations'+(recommended?' · '+esc(recommended.name):'')+'</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">'+
      '<p class="ua-fine" style="margin:0">Approximate distances, not measured ping. Averages require configured coordinates and at least three located players per side.</p>'+
      servers.map(function(s){return '<div style="background:var(--surface2);border-radius:8px;padding:9px"><div style="font-size:12px;font-weight:700">'+esc(s.name)+(s.server_id===d.veto_id?' · Vetoed':s.server_id===d.chosen_id?' · Chosen':'')+'</div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:7px">'+[['Away',s.away_km],['Home',s.home_km],['Overall',s.overall_km]].map(function(v){return '<div><span class="ua-fine" style="font-size:10px">'+v[0]+'</span><div style="font-size:11px;font-weight:700">'+fmt(v[1])+'</div></div>';}).join('')+'</div><div class="ua-fine" style="font-size:10px;margin-top:5px">Located: '+(s.away_count==null?'—':esc(String(s.away_count))+' away / '+esc(String(s.home_count))+' home')+'</div></div>';}).join('')+'</div></details>'+
      '<details data-gd-details="deadlines"'+opened('deadlines')+' '+detailStyle+'><summary '+summaryStyle+'>Selection deadlines</summary><div style="margin-top:8px">'+field('Opens',new Date(d.opens_at).toLocaleString())+field('Away veto',new Date(d.veto_at).toLocaleString())+field('Home choice',new Date(d.choice_at).toLocaleString())+'</div></details>'+
      (d.staff?'<details data-gd-details="staff"'+opened('staff')+' '+detailStyle+'><summary '+summaryStyle+'>Staff controls</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:10px"><label class="gm-pick"><span>Override server</span><select data-gd-override style="width:100%">'+options(servers)+'</select></label><button type="button" class="ua-btn ghost small" data-gd-action="override">Override server</button><button type="button" class="ua-btn ghost small" data-gd-action="reset">Reset selection</button><details data-gd-details="audit"'+opened('audit')+'><summary '+summaryStyle+'>Selection audit history</summary>'+((d.audit||[]).map(function(a){return '<p class="ua-fine">'+esc(new Date(a.at).toLocaleString())+' · '+esc(a.action)+(a.server?' · '+esc(a.server):'')+'</p>';}).join('')||'<p class="ua-fine">No changes yet.</p>')+'</details></div></details>':'')+
      '<p class="ua-fine" role="status" data-gd-message style="margin:0" hidden></p></section>';
    var gdStatus=box.querySelector('[data-gd-message]');
    new MutationObserver(function(){gdStatus.hidden=!gdStatus.textContent;}).observe(gdStatus,{childList:true,characterData:true,subtree:true});
    var refresh=function(){return gdPanel(g,host,pro);};
    var msg=box.querySelector('[data-gd-message]');
    var copy=box.querySelector('[data-gd-copy]'); if(copy)copy.onclick=async function(){try{await navigator.clipboard.writeText(d.code);msg.textContent='Game code copied.';}catch(e){msg.textContent='Select and copy the code manually.';}};
    box.querySelector('[data-gd-refresh]').onclick=refresh;
    box.querySelectorAll('[data-gd-action]').forEach(function(btn){btn.onclick=async function(){
      var action=btn.dataset.gdAction, select=box.querySelector(action==='override'?'[data-gd-override]':'[data-gd-select]');
      if(action!=='reset'&&(!select||!select.value))return;
      if(!window.confirm(action==='reset'?'Reset the game server selection?':'Confirm '+action+' of '+select.options[select.selectedIndex].text+'?'))return;
      btn.disabled=true;
      var server=action==='reset'?null:Number(select.value);
      var r=pro?await sb.rpc('plg_gd_action',{p_game:g.id,p_action:action,p_server:server}):await sb.rpc('gd_action',{gid:g.id,action:action,server:server});
      if(r.error){msg.textContent=r.error.message;btn.disabled=false;}else await refresh();
    };});
  }
  async function gdSettings(el) {
    el.innerHTML='<section class="ua-card"><h2>Game day settings</h2><p>Loading settings…</p></section>';
    var r=await sb.rpc('gd_config'); if(!el.isConnected)return;
    if(r.error){el.innerHTML='<section class="ua-card"><h2>Game day settings</h2><p class="ua-sub">'+esc(r.error.message)+'</p></section>';return;}
    var c=r.data.settings, list=r.data.servers||[];
    var inp=function(label,key,value,type){return '<label class="gm-pick"><span>'+label+'</span><input type="'+(type||'number')+'" data-gd-key="'+key+'" value="'+esc(value==null?'':String(value))+'" '+(type==='text'?'':'step="any"')+'></label>';};
    var serverForm=function(s){return '<div data-gd-server="'+(s.id||'')+'" style="display:flex;flex-wrap:wrap;gap:10px;align-items:end;border-top:1px solid var(--line);padding:12px 0">'+inp('Server name','label',s.name,'text')+inp('Latitude','lat',s.lat)+inp('Longitude','lon',s.lon)+inp('Fallback priority','priority',s.priority==null?100:s.priority)+'<label><input type="checkbox" data-gd-key="enabled" '+(s.enabled!==false?'checked':'')+'> Enabled</label><button class="ua-btn ghost small" type="button" data-gd-save-server>'+(s.id?'Save':'Add server')+'</button></div>';};
    el.innerHTML='<section class="ua-card"><h2>Game day settings</h2><p class="ua-sub">These settings apply across seasons. Configure verified EA server coordinates before enabling geographic recommendations. Lower priority numbers win when distances are unavailable. Keep at least two servers enabled.</p><h3>Deadlines (minutes before puck drop)</h3><div data-gd-times style="display:flex;flex-wrap:wrap;gap:12px;align-items:end">'+inp('Selection opens','open',c.open_minutes)+inp('Away veto deadline','veto',c.veto_minutes)+inp('Home choice deadline','choice',c.choice_minutes)+'<button type="button" class="ua-btn" data-gd-save-times>Save deadlines</button></div><h3>Server catalog</h3>'+list.map(serverForm).join('')+serverForm({})+'<p role="status" class="ua-fine" data-gd-settings-msg></p><p class="ua-fine">Discord game day notifications are deferred.</p></section>';
    var val=function(b,k){return b.querySelector('[data-gd-key="'+k+'"]').value;};
    var number=function(v){return v.trim()===''?null:Number(v);};
    var save=async function(btn,fn,args){btn.disabled=true;var z=await sb.rpc(fn,args);if(z.error){el.querySelector('[data-gd-settings-msg]').textContent=z.error.message;btn.disabled=false;}else await gdSettings(el);};
    el.querySelector('[data-gd-save-times]').onclick=function(){var b=el.querySelector('[data-gd-times]');save(this,'gd_config_times',{p_open:number(val(b,'open')),p_veto:number(val(b,'veto')),p_choice:number(val(b,'choice'))});};
    el.querySelectorAll('[data-gd-save-server]').forEach(function(btn){btn.onclick=function(){var b=btn.closest('[data-gd-server]');save(btn,'gd_config_server',{sid:number(b.dataset.gdServer),label:val(b,'label').trim(),p_lat:number(val(b,'lat')),p_lon:number(val(b,'lon')),p_priority:number(val(b,'priority')),p_enabled:b.querySelector('[data-gd-key="enabled"]').checked});};});
  }

  async function gamePage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var rawId=new URLSearchParams(location.search).get('id'),dp=window.UHLDemoPreview,parsed=dp&&dp.object(rawId),demo=!!parsed,demoKind=new URLSearchParams(location.search).get('league')==='pro'?'plg':'sixes',d=null;
    var pro=!demo&&demoKind==='plg',C=null,logo=nhlLogo;
    if(demo){
      try{d=await dp.get(parsed.id,demoKind);}catch(e){host.innerHTML='<section class="ua-card"><h2>Demo unavailable</h2><p class="ua-sub">Staff access required.</p></section>';return;}
      var all=dp.games(d),g=all.find(function(x){return x.id===rawId;}),dg=d.data.games.find(function(x){return x.id===parsed.local;});
      if(!g||!dg){host.innerHTML='<section class="ua-card"><h2>Demo game not found</h2></section>';return;}
      var id=rawId,sid='demo-'+d.id,A=g.away_id,H=g.home_id,tl=dp.teams(d),tm={};tl.forEach(function(t){tm[t.id]=t;});
      var s={id:sid,name:d.name,is_test:true,is_demo:true},box=dp.box(d,dg),lus=dp.lines(d,dg),ps=dp.stats(d),tbox=d.data.games.filter(function(x){return x.home_score!=null;}).flatMap(function(x){return dp.box(d,x);}),reportSummary=[];
      g.confirmed=true;g.locked=g.status==='final';g.reported_at=g.starts_at;
      if(g.status==='final'){var split=function(n){return [Math.floor(n/3)+(n%3>0?1:0),Math.floor(n/3)+(n%3>1?1:0),Math.floor(n/3)];},av=split(g.away_score),hv=split(g.home_score);reportSummary=[{verified:true,period_scores:av.map(function(n,i){return {period:'P'+(i+1),away:n,home:hv[i]};})}];}
    }else if(pro){
      var id=Number(rawId),cr=id?await sb.rpc('plg_game_center',{p_game:id}):{data:null};C=cr.data;
      if(!C){host.innerHTML=header('UHL · PRO LEAGUE','Game center','')+'<section class="ua-card"><h2>'+(id?'Game not found':'No game picked')+'</h2><p class="ua-sub">Pick a game from the <a class="ua-link" href="proleague.html?view=schedule">Pro League schedule</a>.</p></section>';return;}
      var g=proGame(C.game),sid='pro-'+C.event.id,A=g.away_id,H=g.home_id,tl=C.teams.map(function(t){return Object.assign({active:true},t);}),tm={};tl.forEach(function(t){tm[t.id]=t;});
      var s={id:sid,name:C.event.name},box=C.box||[],lus=C.lineups||[],all=(C.games||[]).map(proGame),ps=C.stats||[],tbox=C.team_box||[],reportSummary=[];
      var byName={};tl.forEach(function(t){byName[t.name]=t;});logo=function(name,px){return proCrest(byName[name]||{abbr:String(name||'').slice(0,3).toUpperCase()},px);};
    }else{
    var id = Number(rawId);
    var nf = function (msg) { host.innerHTML = header('UHL · NHL', 'Game center', '') + '<section class="ua-card"><h2>' + msg + '</h2><p class="ua-sub">Pick a game from the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>'; };
    if (!id) return nf('No game picked');
    var r = await sb.from('games').select('*').eq('id', id).maybeSingle(), g = r.data;
    if (!g) return nf('Game not found');
    var sid = g.season_id, A = g.away_id, H = g.home_id;
    var res = await Promise.all([
      sb.from('teams').select('id, name, abbr, active').eq('season_id', sid),
      sb.from('seasons').select('*').eq('id', sid).maybeSingle(),
      sb.from('game_players').select('*, profiles(id, gamertag, avatar_url, jersey, discord_name)').eq('game_id', id),
      sb.from('game_lineups').select('*, profiles!game_lineups_user_id_fkey(id, gamertag, jersey, discord_name)').eq('game_id', id),
      fetchAll(function () { return sb.from('games').select('id, kind, week, starts_at, home_id, away_id, status, home_score, away_score, decided, forfeit').eq('season_id', sid).order('starts_at').order('id'); }),
      sb.rpc('player_stats', { sid: sid, k: g.kind || 'regular' }),
      fetchAll(function () { return sb.from('game_players').select('team_id, game_id, sog, hits, pim, g, games!inner(season_id, status, kind)').eq('games.season_id', sid).eq('games.status', 'final').eq('games.kind', g.kind === 'preseason' ? 'preseason' : 'regular').in('team_id', [A, H]); })
    ]);
    var tl = res[0].data || [], tm = {}; tl.forEach(function (t) { tm[t.id] = t; });
    var s = res[1].data || {}, box = res[2].data || [], lus = res[3].data || [], all = res[4], ps = res[5].data || [], tbox = res[6];
    var reportSummary=[];try{var rs=await sb.rpc('uhl_public_report_summary',{gid:id});if(!rs.error&&Array.isArray(rs.data))reportSummary=rs.data;}catch(e){}
    }
    var h = tm[H] || {}, a = tm[A] || {}, fin = g.status === 'final', started = Date.now() >= new Date(g.starts_at).getTime();
    host.classList.toggle('gc-results-wide',fin);
    var pc = pairColors(a, h), ca = pc[0], ch = pc[1];
    var lg = LG(); if (lg&&!demo&&!pro) await lg.loadCareers(box.map(function (x) { return x.user_id; }).concat(lus.map(function (x) { return x.user_id; }), ps.map(function (x) { return x.user_id; })));
    var href = function (uid) { return demo||pro?'profile.html'+(demoKind==='plg'?'?league=pro':'')+'#'+encodeURIComponent(uid):lg?lg.playerHref(uid):'profile.html#'+uid; };
    var mine = false, managingTeams=[]; if (pro) { managingTeams=C.mine||[]; mine=managingTeams.length>0; } else if (U.user&&!demo) { var ms = await sb.from('team_staff').select('team_id').eq('user_id', U.user.id).in('team_id', [H, A]); managingTeams=(ms.data||[]).map(function(x){return x.team_id;});mine=managingTeams.length>0; }
    var staff = pro ? !!C.staff : !demo&&isStaff();
    // records and standings
    var rows = table(all, tl, g.kind === 'preseason' ? 'preseason' : 'regular'), rank = {}, rec = {}; rows.forEach(function (x, i) { rank[x.t.id] = i + 1; rec[x.t.id] = x.w + '-' + x.l + '-' + x.otl; });
    var recLine = function (tid) { return g.kind === 'playoff' ? '' : (rec[tid] || '0-0-0') + (rank[tid] ? ' · ' + ord(rank[tid]) : ''); };
    var gameNo = all.filter(function (x) { return x.kind === g.kind; }).map(function (x) { return x.id; }).indexOf(g.id) + 1;
    // season series between these two teams
    var series = all.filter(function (x) { return ((x.kind === 'preseason') === (g.kind === 'preseason')) && ((x.home_id === H && x.away_id === A) || (x.home_id === A && x.away_id === H)); });
    var sw = {}; sw[A] = 0; sw[H] = 0; series.forEach(function (x) { if (x.status === 'final') sw[x.home_score > x.away_score ? x.home_id : x.away_id]++; });
    var seriesChip = sw[A] === sw[H] ? (sw[A] ? 'Season series tied ' + sw[A] + '–' + sw[H] : 'First meeting this season') : 'Season series: ' + esc((sw[A] > sw[H] ? a : h).abbr || '') + ' leads ' + Math.max(sw[A], sw[H]) + '–' + Math.min(sw[A], sw[H]);
    if (series.filter(function (x) { return x.status === 'final'; }).length === 0 && series.length > 1) seriesChip = series.length + ' meetings this season';
    // per team season numbers
    var T = {}; [A, H].forEach(function (tid) { var r0 = rows.filter(function (x) { return x.t.id === tid; })[0] || { gp: 0, gf: 0, ga: 0 }, bx = tbox.filter(function (x) { return x.team_id === tid; }), bg = {}; bx.forEach(function (x) { bg[x.game_id] = 1; }); var n = Object.keys(bg).length;
      T[tid] = { gp: r0.gp, gf: r0.gp ? r0.gf / r0.gp : null, ga: r0.gp ? r0.ga / r0.gp : null, sog: n ? bx.reduce(function (m, x) { return m + x.sog; }, 0) / n : null, hits: n ? bx.reduce(function (m, x) { return m + x.hits; }, 0) / n : null, pim: n ? bx.reduce(function (m, x) { return m + x.pim; }, 0) / n : null }; });
    var bar = function (label, av, hv, fmt, lowGood) {
      if (av == null && hv == null) return '';
      av = av || 0; hv = hv || 0; var tot = av + hv || 1, pa = Math.round(av / tot * 100);
      return '<div class="gc-bar"><div class="gc-bt"><b>' + fmt(av) + '</b><span>' + label + '</span><b>' + fmt(hv) + '</b></div><div class="gc-bb"><i style="width:' + pa + '%;background:' + ca + '"></i><i style="width:' + (100 - pa) + '%;background:' + ch + '"></i></div></div>';
    };
    var f2 = function (v) { return v.toFixed(2); }, f1 = function (v) { return v.toFixed(1); }, f0 = function (v) { return String(Math.round(v)); };
    var duo = function (title, body) { return '<section class="ua-card"><h2>' + title + '</h2><div class="gc-duo"><span style="color:' + ca + '">' + esc(a.abbr || '') + '</span><span style="color:' + ch + '">' + esc(h.abbr || '') + '</span></div>' + body + '</section>'; };
    var me = series.map(function (x) { return x.id; }).indexOf(g.id), shown = g.kind === 'playoff' ? series : series.filter(function (x, i) { return x.id === g.id || (x.status === 'final' && i < me && i >= me - 4) || (i > me && i <= me + 2 && x.status !== 'final') || (x.status === 'final' && i > me && i <= me + 2); });
    var seriesCard = series.length ? '<section class="ua-card"><div class="ua-status"><h2>' + (g.kind === 'playoff' ? 'Series' : 'Season series') + '</h2>' + (shown.length < series.length ? '<a class="ua-link" style="margin-left:auto" href="schedule.html?team=' + A + '">All ' + series.length + ' meetings</a>' : '') + '</div>' + shown.map(function (x) {
      var txt = x.status === 'final' ? (function () { var hw = x.home_score > x.away_score, w = tm[hw ? x.home_id : x.away_id] || {}, l = tm[hw ? x.away_id : x.home_id] || {}; return esc(w.abbr) + ' ' + Math.max(x.home_score, x.away_score) + ', ' + esc(l.abbr) + ' ' + Math.min(x.home_score, x.away_score); })() : x.status === 'cancelled' ? 'Cancelled' : x.status === 'postponed' ? 'Postponed' : 'Scheduled';
      var tag = x.status === 'final' ? esc((tm[x.home_score > x.away_score ? x.home_id : x.away_id] || {}).abbr || '') + ' ' + (x.forfeit ? 'FF' : x.decided === 'ot' ? 'OTW' : x.decided === 'so' ? 'SOW' : 'W') : x.id === g.id ? 'THIS GAME' : 'UPCOMING';
      return '<a class="gc-ser' + (x.id === g.id ? ' me' : '') + '" href="game.html?id=' + x.id + '"><span>' + esc(new Date(x.starts_at).toLocaleDateString(undefined, { timeZone: zone(), month: 'short', day: 'numeric' })) + '</span><b>' + txt + '</b><em class="' + (x.status === 'final' ? 'w' : '') + '">' + tag + '</em></a>';
    }).join('') + '</section>' : '';
    var avatar=function(p,uid,size){p=p||{};var name=window.UHLLive.displayName(p,p.id||uid,false),n=Array.from(String(uid||name)).reduce(function(v,c){return v+c.charCodeAt(0);},0),color=['#355E85','#287E6B','#8758A0','#A06A37','#546E8A'][n%5];return p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="" style="width:'+size+'px;height:'+size+'px;object-fit:cover;border-radius:50%;flex:none">':'<span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:'+size+'px;height:'+size+'px;flex:none;border-radius:50%;background:'+color+';color:white;font-size:'+Math.max(10,Math.floor(size*.36))+'px;font-weight:800">'+esc(name.slice(0,2).toUpperCase())+'</span>';};
    var who=function(uid,p,extra){p=p||{};return '<a class="lg-who" style="display:inline-flex;align-items:center;gap:7px;white-space:nowrap" href="'+href(uid)+'">'+avatar(p,uid,27)+'<span>'+esc(window.UHLLive.displayName(p,p.id||uid,false))+'</span></a>'+(extra||'');};
    // ----- hero
    var st = status(g);
    var dateLine = new Date(g.starts_at).toLocaleDateString(undefined, { timeZone: zone(), weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase() + ' · ' + timeLabel(g.starts_at).toUpperCase();
    var side = function (t, tid, home) { return '<a class="gc-side' + (home ? ' h' : '') + (fin && ((home && g.home_score > g.away_score) || (!home && g.away_score > g.home_score)) ? ' win' : fin ? ' lose' : '') + '" href="team.html?id=' + tid + '">' + logo(t.name, 76) + '<span><small>' + (home ? 'HOME' : 'AWAY') + '</small><b>' + esc(t.name || '') + '</b><em>' + recLine(tid) + '</em></span></a>'; };
    var reportLine = fin ? (demo?'Fictional demo result':pro?'Final · entered by Pro League staff':g.forfeit ? 'Forfeit recorded' : g.disputed ? 'Disputed · staff are reviewing it' : g.locked && !g.reported_team ? 'Set by staff' : g.confirmed ? 'Confirmed by both teams' : 'Reported by ' + esc((tm[g.reported_team] || {}).abbr || 'staff') + (g.reported_at ? ' · ' + esc(timeLabel(g.reported_at)) : '')) : '';
    var mid = fin ? '<div class="gc-score"><b>' + g.away_score + '</b><span>' + (g.forfeit ? 'FORFEIT' : g.decided === 'ot' ? 'FINAL/OT' : g.decided === 'so' ? 'FINAL/SO' : 'FINAL') + '</span><b>' + g.home_score + '</b></div><small class="gc-rep">' + reportLine + '</small>'
      : '<div class="gc-time">' + esc(new Date(g.starts_at).toLocaleTimeString(undefined, { timeZone: zone(), hour: 'numeric', minute: '2-digit' })) + '</div><span class="gc-pill">' + (g.status === 'postponed' ? 'Postponed' : g.status === 'cancelled' ? 'Cancelled' : started ? 'Awaiting the result' : until(g.starts_at)) + '</span>';
    var hero = '<section class="gc-hero2"><div class="gc-in"><div class="gc-top"><span>'+ (demoKind==='plg'?'UHL PRO LEAGUE':'UHL · NHL') +' · ' + esc((s.name || '').toUpperCase()) + (g.kind === 'preseason' ? ' · PRESEASON' : g.week ? ' · ' + (g.kind === 'playoff' || pro ? 'ROUND ' : 'WEEK ') + g.week : '') + (gameNo ? ' · GAME ' + gameNo : '') + '</span><span>' + esc(dateLine) + '</span></div>' +
      '<div class="gc-row2">' + side(a, A, false) + '<div class="gc-mid2">' + mid + '</div>' + side(h, H, true) + '</div>' +
      '<div class="gc-acts">' + (!fin && !started && g.status === 'scheduled' ? '<a class="gc-b" href="' + ics(g, a, h) + '" download="uhl-game-' + g.id + '.ics">Add to calendar</a>' : '') + '<span class="gc-b ghost">' + seriesChip + '</span>' + (g.note && g.note !== 'Not needed' ? '<span class="gc-b ghost">' + esc(g.note) + '</span>' : '') + '</div></div></section>';
    var reportAllowed=g.status!=='cancelled'&&g.status!=='postponed'&&!g.forfeit&&Date.now()>=Date.parse(g.starts_at)-600000&&windowOpen(g);
    var mgHref=function(tid,tab){return 'manager.html?season='+encodeURIComponent(sid)+'&team='+encodeURIComponent(tid)+'&game='+encodeURIComponent(g.id)+'#'+tab;};
    var reportTeams=staff?[A,H]:managingTeams;
    var proBase=pro?'proleague.html?event='+encodeURIComponent(C.event.id)+'&view=':'';
    var mgmt = pro?(mine||staff?'<div class="gc-mgmt"><span><b>MANAGEMENT</b>'+(fin?'Final. Pro League staff enter results and box scores.':g.status==='cancelled'?'This game was voided.':started?'Lineups are locked. Pro League staff enter the result after the game.':'Set your lineup before puck drop. Pro League staff enter the result after the game.')+'</span><span>'+
      (!fin&&!started&&g.status==='scheduled'?(staff?[A,H]:managingTeams).map(function(tid){return '<a class="ua-btn small" href="'+esc(proBase+'lineups&team='+tid+'&game='+g.id)+'#manage">Edit lineup'+(staff?' · '+esc((tm[tid]||{}).abbr||''):'')+'</a>';}).join(''):'')+
      (staff?'<a class="ua-btn ghost small" href="proleague-staff.html?tool=games&event='+encodeURIComponent(C.event.id)+'">Staff: Game results</a>':'')+'</span></div>':''):demo?(demoKind==='sixes'&&!fin&&isStaff()?'<div class="gc-mgmt"><span><b>DEMO MANAGEMENT</b>Set both fictional lineups for this game.</span><span>'+[A,H].map(function(tid){return '<a class="ua-btn small" href="'+esc(mgHref(tid,'lineups'))+'">Edit lineup · '+esc((tm[tid]||{}).abbr||'')+'</a>';}).join('')+'</span></div>':''):mine || staff ? '<div class="gc-mgmt"><span><b>MANAGEMENT</b>'+(g.forfeit?'Forfeit recorded. No player statistics.':reportAllowed?'Submit the score and player box score for your team.':g.status==='cancelled'?'Cancelled game.':g.status==='postponed'?'Reporting opens after the game is rescheduled.':!windowOpen(g)?'Reporting is locked. Contact staff to make corrections.':'Reporting opens 10 minutes before the scheduled start.')+'</span><span>'+
      (mine&&!started&&g.status==='scheduled'?'<a class="ua-btn ghost small" href="'+esc(mgHref(managingTeams[0],'lineups'))+'">Edit lineup</a>':'')+
      (reportAllowed?reportTeams.map(function(tid){return '<a class="ua-btn small" href="'+esc(mgHref(tid,'games'))+'">'+(fin?'Review / submit result':'Report score & stats')+(staff?' · '+esc((tm[tid]||{}).abbr||''):'')+'</a>';}).join(''):'')+
      (mine&&fin&&!g.disputed?'<a class="ua-btn ghost small" href="'+esc(mgHref(managingTeams[0],'games').replace('#games','&dispute=1#games'))+'">Flag a dispute</a>':'')+
      (staff?'<a class="ua-btn ghost small" href="admin.html?tool=games">Staff: Game results</a>':'')+'</span></div>':'';
    // ----- pregame
    var body = '';
    if(!fin) {
      var pubAt = new Date(new Date(g.starts_at).getTime() - 86400000);
      var byPos = {}; lus.forEach(function (l) { byPos[l.team_id + ':' + l.pos] = l; });
      // Totals entering the matchup, across all teams in the same season and competition.
      var wanted=Array.from(new Set(lus.map(function(l){return l.user_id;})));
      var statOf={}, statsFailed=false;
      if(wanted.length&&pro){
        (C.prior||[]).forEach(function(x){if(wanted.indexOf(x.user_id)<0)return;statOf[x.user_id+(x.goalie?':g':'')]={gp:x.gp,g:x.g,a:x.a,w:x.w,l:x.l,otl:x.otl,sa:x.sa,ga:x.ga};});
      }else if(wanted.length&&demo){
        all.filter(function(x){return x.status==='final'&&x.starts_at<g.starts_at;}).forEach(function(x){var source=d.data.games.find(function(y){return 'demo-'+d.id+'-'+y.id===x.id;});if(!source)return;dp.box(d,source).forEach(function(b){if(!wanted.includes(b.user_id))return;var goalie=b.pos==='G',key=b.user_id+(goalie?':g':''),t=statOf[key]||(statOf[key]={gp:0,g:0,a:0,w:0,l:0,otl:0,sa:0,ga:0});t.gp++;t.g+=b.g;t.a+=b.a;t.sa+=b.sa;t.ga+=b.ga;if(goalie){if((b.team_id===x.home_id?x.home_score>x.away_score:x.away_score>x.home_score))t.w++;else t.l++;}});});
      }else if(wanted.length){
        try {
          for(var off=0;;off+=1000){
            var prior=await sb.from('game_players').select('user_id,team_id,pos,g,a,sa,ga,game_id,games!inner(season_id,kind,status,forfeit,starts_at,home_id,away_id,home_score,away_score,decided)').in('user_id',wanted).eq('games.season_id',sid).eq('games.kind',g.kind).eq('games.status','final').eq('games.forfeit',false).lt('games.starts_at',g.starts_at).order('game_id').order('user_id').range(off,off+999);
            if(prior.error)throw prior.error;
            (prior.data||[]).forEach(function(x){var goalie=x.pos==='G',key=x.user_id+(goalie?':g':''),t=statOf[key]||(statOf[key]={gp:0,g:0,a:0,w:0,l:0,otl:0,sa:0,ga:0}),gm=x.games;
              t.gp++;t.g+=Number(x.g||0);t.a+=Number(x.a||0);t.sa+=Number(x.sa||0);t.ga+=Number(x.ga||0);
              if(goalie && gm){var win=x.team_id===gm.home_id?gm.home_score>gm.away_score:gm.away_score>gm.home_score;if(win)t.w++;else if(gm.decided&&gm.decided!=='reg')t.otl++;else t.l++;}
            });
            if(!prior.data||prior.data.length<1000)break;
          }
        }catch(e){statsFailed=true;}
      }
      var sline=function(l,pos){if(!l)return '';if(statsFailed)return 'Stats unavailable';var x=statOf[l.user_id+(pos==='G'?':g':'')]||{gp:0,g:0,a:0,w:0,l:0,otl:0,sa:0,ga:0};return pos==='G'?x.gp+' GP · '+x.w+'-'+x.l+'-'+x.otl+' · '+(x.sa?((x.sa-x.ga)/x.sa).toFixed(3).replace(/^0/,''):'–')+' SV% · '+(x.gp?(x.ga/x.gp).toFixed(2):'–')+' GAA':x.gp+' GP · '+x.g+' G · '+x.a+' A · '+(x.g+x.a)+' P';};
      var pr=function(pos){var la=byPos[A+':'+pos],lh=byPos[H+':'+pos],pa=(la||{}).profiles||{},ph=(lh||{}).profiles||{};
        var cell=function(l,p,right){return '<div style="min-width:0;display:flex;flex-direction:column;gap:3px;align-items:'+(right?'flex-end':'flex-start')+';text-align:'+(right?'right':'left')+'">'+(l?'<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;max-width:100%;overflow-wrap:anywhere">'+who(l.user_id,p)+(p.jersey!=null?'<small style="color:var(--uhl-muted);font-size:10px">#'+esc(String(p.jersey))+'</small>':'')+'</div><small style="font-size:11px;color:var(--uhl-muted);line-height:1.4;overflow-wrap:anywhere">'+esc(sline(l,pos))+'</small>':'<i>Open</i>')+'</div>';};
        return '<div class="gc-lr" style="grid-template-columns:minmax(0,1fr) 32px minmax(0,1fr);gap:7px;padding:8px 12px">'+cell(la,pa,false)+'<b>'+pos+'</b>'+cell(lh,ph,true)+'</div>';};
      var sub = function (tid) { var ls = lus.filter(function (l) { return l.team_id === tid; }); if (!ls.length) return '<em class="no">NOT SUBMITTED</em>'; var at = ls.reduce(function (m, l) { return l.set_at > m ? l.set_at : m; }, ls[0].set_at); return '<em class="ok">SUBMITTED ' + esc(timeLabel(at).toUpperCase()) + '</em>'; };
      var visible = demo || lus.length || Date.now() >= pubAt.getTime() || mine || staff;
      var lineups = g.status === 'cancelled' ? '' : '<section class="ua-card"><div class="ua-status"><h2>Lineups</h2><span class="ua-fine" style="margin-left:auto">' + (Date.now() >= pubAt.getTime() ? 'Public since ' + esc(pubAt.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', hour: 'numeric', minute: '2-digit' })) + ' · lock at puck drop' : 'Posted 24 hours before puck drop') + '</span></div>' +
        (visible && (demo || lus.length || Date.now() >= pubAt.getTime()) ? '<div class="gc-lu"><div class="gc-lh"><span>' + logo(a.name, 28) + '<span><b>' + esc(a.name || '') + '</b>' + sub(A) + '</span></span><span class="r"><span><b>' + esc(h.name || '') + '</b>' + sub(H) + '</span>' + logo(h.name, 28) + '</span></div>' +
            '<div class="gc-lg">FORWARDS</div>' + ['LW', 'C', 'RW'].map(pr).join('') + '<div class="gc-lg">DEFENSE</div>' + ['LD', 'RD'].map(pr).join('') + '<div class="gc-lg">GOALIE</div>' + pr('G') + '</div>' +
            (Date.now() < pubAt.getTime() ? '<p class="ua-fine" style="margin:0">Only your team sees your lines until ' + esc(pubAt.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '.</p>' : '')
          : '<div class="gc-lock"><span aria-hidden="true">🔒</span><div><b>Both lineups go public ' + esc(pubAt.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</b><p>That\'s 24 hours before puck drop. Until then each team only sees its own lines, so nobody can game plan off the other side\'s lineup.</p></div></div>') + '</section>';
      if (!fin) {
      var tape = duo('Tale of the tape', bar('Goals per game', T[A].gf, T[H].gf, f2) + bar('Goals against per game', T[A].ga, T[H].ga, f2) + bar('Shots per game', T[A].sog, T[H].sog, f1) + bar('Hits per game', T[A].hits, T[H].hits, f1) + bar('Penalty minutes per game', T[A].pim, T[H].pim, f1) + (T[A].gp || T[H].gp ? '' : '<p class="ua-fine" style="margin:0">Numbers fill in once these teams have played.</p>'));
      var watch = [A, H].map(function (tid) { var best = ps.filter(function (x) { return x.team_id === tid && !x.goalie; }).sort(function (p, q) { return q.pts - p.pts || q.g - p.g; })[0]; if (!best || !best.pts) return ''; var topG = ps.filter(function (x) { return !x.goalie; }).sort(function (p, q) { return q.g - p.g; })[0];
        return '<div class="gc-watch"><i style="background:' + (tid === A ? ca : ch) + '"></i><span><a class="ua-link" href="' + href(best.user_id) + '"><b>' + esc(window.UHLLive.displayName(best,best.user_id||best.id,false)) + '</b></a><small>' + esc((tm[tid] || {}).abbr || '') + ' · ' + (topG && topG.user_id === best.user_id ? 'leads the league in goals' : 'leads the team in points') + '</small></span><strong>' + best.pts + ' P</strong></div>'; }).join('');
      body = '<div class="gc-cols"><div class="gc-main">' + lineups + '</div><aside class="gc-side2">' + tape + (watch ? '<section class="ua-card"><h2>Players to watch</h2>' + watch + '</section>' : '') + seriesCard + '</aside></div>';
      }
    }
    if (fin) {
      // ----- postgame
      var bt = function (tid) { return box.filter(function (x) { return x.team_id === tid; }); };
      var sum = function (tid, k) { return bt(tid).filter(function (x) { return x.pos !== 'G'; }).reduce(function (m, x) { return m + (x[k] || 0); }, 0); };
      var won = function (tid) { return (tid === H && g.home_score > g.away_score) || (tid === A && g.away_score > g.home_score); };
      var score = function (x) { if (x.pos === 'G') { var sv = x.sa - x.ga; return sv / 6 + (x.ga === 0 && x.sa ? 4 : 0) + (won(x.team_id) ? 1.5 : 0) - x.ga * 0.4; } return x.g * 3 + x.a * 2 + x.pm * 0.5 + x.sog * 0.15 + x.hits * 0.1 + (won(x.team_id) ? 0.5 : 0); };
      var stars = box.slice().sort(function (p, q) { return score(q) - score(p); }).slice(0, 3);
      var starLine = function (x) { var t0 = tm[x.team_id] || {}; return esc(t0.abbr || '') + ' · ' + (x.pos === 'G' ? (x.sa - x.ga) + ' saves on ' + x.sa + (x.ga === 0 ? ', shutout' : '') : [x.g ? x.g + ' G' : '', x.a ? x.a + ' A' : '', x.pm ? (x.pm > 0 ? '+' : '') + x.pm : '', x.sog ? x.sog + ' SOG' : '', !x.g && !x.a && x.hits ? x.hits + ' hits' : ''].filter(Boolean).join(', ')); };
      var starsCard = stars.length ? '<section class="ua-card"><h2>Three stars</h2><div class="gc-stars">' + stars.map(function (x, i) { var p = x.profiles || {}; return '<a class="gc-star' + (i === 0 ? ' first' : '') + '" href="' + href(x.user_id) + '"><b>' + (i + 1) + '</b>'+avatar(p,x.user_id,42)+'<span><strong>' + esc(window.UHLLive.displayName(p,p.user_id||p.id,false)) + '</strong><small>' + starLine(x) + '</small></span></a>'; }).join('') + '</div></section>' : '';
      var gsv = function (tid) { return bt(tid).filter(function (x) { return x.pos === 'G'; }).reduce(function (m, x) { return m + x.sa - x.ga; }, 0); };
      var hasBox = bt(A).length || bt(H).length;
      var tstats = hasBox ? duo('Team stats', bar('Shots', sum(A, 'sog'), sum(H, 'sog'), f0) + bar('Hits', sum(A, 'hits'), sum(H, 'hits'), f0) + bar('Saves', gsv(A), gsv(H), f0) + bar('Penalty minutes', sum(A, 'pim'), sum(H, 'pim'), f0) + bar('Goals', g.away_score, g.home_score, f0)) : '';
      var winH = g.reported_at ? Math.max(0, Math.ceil((new Date(g.reported_at).getTime() + 12 * 3600000 - Date.now()) / 3600000)) : 0;
      var recCard = pro ? '<section class="ua-card"><h2>Game record</h2><div class="gc-kv"><span>Source</span><b>Entered by Pro League staff</b></div>' + (g.reported_at ? '<div class="gc-kv"><span>Final saved</span><b>' + esc(new Date(g.reported_at).toLocaleString(undefined, { timeZone: zone(), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</b></div>' : '') + '<div class="gc-kv"><span>Box scores</span><b>' + [[A, a], [H, h]].map(function (p) { return esc(p[1].abbr || '') + (bt(p[0]).length ? ' in' : ' missing'); }).join(' · ') + '</b></div></section>' : '<section class="ua-card"><h2>Game record</h2><div class="gc-kv"><span>Source</span><b>' + (demo?'Fictional demo data':g.forfeit ? 'Forfeit recorded' : g.reported_team ? 'Reported by ' + esc((tm[g.reported_team] || {}).abbr || '') + ' management' : 'Entered by staff') + '</b></div>' +
        (g.reported_at ? '<div class="gc-kv"><span>Reported</span><b>' + esc(new Date(g.reported_at).toLocaleString(undefined, { timeZone: zone(), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</b></div>' : '') +
        '<div class="gc-kv"><span>Status</span><b>' + (g.disputed ? 'Disputed' : g.confirmed ? 'Confirmed by both teams' : g.locked ? 'Locked by staff' : 'Waiting on the other team') + '</b></div>' +
        '<div class="gc-kv"><span>Edit window</span><b>' + (g.locked ? 'Locked' : winH ? 'Closes in ' + winH + 'h' : 'Closed') + '</b></div>' +
        '<div class="gc-kv"><span>Box scores</span><b>' + [[A, a], [H, h]].map(function (p) { return esc(p[1].abbr || '') + (bt(p[0]).length ? ' in' : ' missing'); }).join(' · ') + '</b></div></section>';
      var num=function(v){return v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);};
      var extra=function(x,k){return num((x.ea_stats||{})[k]);};
      var fmt=function(v){return v==null?'—':esc(v);};
      var pct=function(a,b){return a==null||b==null||!b?null:(100*a/b).toFixed(1)+'%';};
      var toi=function(v){if(v==null)return null;v=Math.round(v);return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
      var base=function(k){return function(x){return num(x[k]);};},ex=function(k){return function(x){return extra(x,k);};};
      var skcols=[['G',base('g'),'Goals'],['A',base('a'),'Assists'],['P',function(x){return num(x.g)==null||num(x.a)==null?null:Number(x.g)+Number(x.a);},'Points'],['+/-',function(x){var v=num(x.pm);return v>0?'+'+v:v;},'Plus/minus'],['SOG',base('sog'),'Shots on goal'],['SH%',function(x){return pct(num(x.g),num(x.sog));},'Shooting percentage'],['HITS',base('hits'),'Hits'],['PIM',base('pim'),'Penalty minutes'],['GIVE',ex('giveaways'),'Giveaways'],['TAKE',ex('takeaways'),'Takeaways'],['INT',ex('interceptions'),'Interceptions'],['BLK',ex('blocked_shots'),'Blocked shots'],['TOI',function(x){return toi(extra(x,'toi_seconds'));},'Raw time on ice']];
      var glcols=[['SA',base('sa'),'Shots against'],['SV',function(x){return num(x.sa)==null||num(x.ga)==null?null:Number(x.sa)-Number(x.ga);},'Saves'],['GA',base('ga'),'Goals against'],['SV%',function(x){var sa=num(x.sa),ga=num(x.ga);return sa==null||ga==null?null:pct(sa-ga,sa);},'Save percentage'],['GAA',function(x){var ga=num(x.ga);return ga==null?null:ga.toFixed(2);},'Goals against average (one official game; same per-game convention as UHL season stats)'],['BRK SV',ex('breakaway_saves'),'Breakaway saves'],['BRK SA',ex('breakaway_shots_against'),'Breakaway shots against'],['PS SV',ex('penalty_shot_saves'),'Penalty shot saves'],['PS SA',ex('penalty_shots_against'),'Penalty shots against'],['POKE',ex('goalie_poke_checks'),'Goalie poke checks'],['PK CLR',ex('goalie_pk_clears'),'Penalty kill clears'],['TOI',function(x){return toi(extra(x,'toi_seconds'));},'Raw time on ice']];
      var morecols=[['PASS',ex('passes_completed'),'Completed passes'],['PASS ATT',ex('passes_attempted'),'Pass attempts'],['PASS%',function(x){return pct(extra(x,'passes_completed'),extra(x,'passes_attempted'));},'Passing percentage'],['FOW',ex('faceoff_wins'),'Faceoffs won'],['FOL',ex('faceoff_losses'),'Faceoffs lost'],['FO%',function(x){var w=extra(x,'faceoff_wins'),l=extra(x,'faceoff_losses');return w==null||l==null?null:pct(w,w+l);},'Faceoff percentage'],['SHOT ATT',ex('shot_attempts'),'Shot attempts'],['PEN DRAWN',ex('penalties_drawn'),'Penalties drawn'],['PPG',ex('power_play_goals'),'Power play goals'],['SHG',ex('short_handed_goals'),'Shorthanded goals'],['GWG',ex('game_winning_goals'),'Game winning goals'],['SAUCER',ex('saucer_passes'),'Saucer passes'],['DEFLECT',ex('deflections'),'Deflections'],['PK CLR',ex('penalty_kill_clears'),'Penalty kill clears']];
      function statsTable(label,rs,cs,positions,result,tid){
        if(!rs.length)return '';
        return '<div class="gm-scroll gc-stat-scroll" tabindex="0" role="region" aria-label="'+esc(label+' statistics for '+(tm[tid]||{}).name)+'"><table class="gm-tbl"><thead><tr><th class="l">'+label+'</th>'+(positions?'<th>POS</th>':'')+cs.map(function(c){return '<th title="'+esc(c[2]||c[0])+'">'+esc(c[0])+'</th>';}).join('')+(result?'<th>RESULT</th>':'')+'</tr></thead><tbody>'+rs.map(function(x){return '<tr><td class="l">'+who(x.user_id,x.profiles)+'</td>'+(positions?'<td class="pos">'+esc(x.pos)+'</td>':'')+cs.map(function(c){return '<td'+(c[0]==='P'?' class="hi"':'')+'>'+fmt(c[1](x))+'</td>';}).join('')+(result?'<td>'+(won(tid)?'W':g.decided!=='reg'?'OTL':'L')+'</td>':'')+'</tr>';}).join('')+'</tbody></table></div>';
      }
      var teamBox=function(t,tid){
        var rs=bt(tid),sk=rs.filter(function(x){return x.pos!=='G';}).sort(function(p,q){return POS.indexOf(p.pos)-POS.indexOf(q.pos);}),gl=rs.filter(function(x){return x.pos==='G';});
        return '<section class="ua-card gc-team-result"><div class="gc-tn">'+logo(t.name,36)+'<i style="background:'+(tid===A?ca:ch)+'"></i><b>'+esc(t.name||'')+'</b></div>'+(rs.length?statsTable('Skater',sk,pro?skcols.slice(0,8):skcols.concat(morecols),true,false,tid)+statsTable('Goalie',gl,pro?glcols.slice(0,5):glcols,false,true,tid):'<p class="ua-sub">'+(g.forfeit?'Forfeit. No player statistics.':'Box score not reported yet.')+'</p>')+'</section>';
      };
      var verified=reportSummary.find(function(x){return x.verified&&Array.isArray(x.period_scores);});
      var scoring=verified?'<section class="ua-card"><h2>Scoring by period</h2><p class="ua-fine">'+(demo?'Illustrative period breakdown for this fictional demo.':'Management entered the period breakdown; the final score was checked against EA records.')+'</p><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Team</th>'+verified.period_scores.map(function(p){return '<th>'+esc(p.period)+'</th>';}).join('')+'<th>Final</th></tr></thead><tbody>'+[[a,g.away_score,'away'],[h,g.home_score,'home']].map(function(t){return '<tr><td>'+esc(t[0].abbr||'')+'</td>'+verified.period_scores.map(function(p){return '<td>'+esc(p[t[2]])+'</td>';}).join('')+'<td>'+esc(t[1])+'</td></tr>';}).join('')+'</tbody></table></div></section>':'';
      var resultNote='<p class="ua-fine" style="margin:0 0 12px">'+(pro?'Pro League box scores are entered by staff after each game.':'')+(pro?'':demo?'Illustrative detailed statistics for this demo.':'A dash indicates a statistic was not provided. Raw time on ice may be distorted by lagouts.')+(pro?'':' Scroll horizontally to see all columns. GIVE = giveaways, TAKE = takeaways, INT = interceptions.')+'</p>';
      // Left rail holds team context; the main column is entirely player performance.
      var totals=function(tid,k){var rs=bt(tid).filter(function(x){return x.pos!=='G';});if(!rs.length||rs.some(function(x){return extra(x,k)==null;}))return null;return rs.reduce(function(n,x){return n+extra(x,k);},0);};
      var cmp=function(label,k){var av=totals(A,k),hv=totals(H,k);return av==null||hv==null?'':bar(label,av,hv,f0);};
      var rate=function(tid,a,b){var v=totals(tid,a),w=totals(tid,b);return v==null||w==null||!w?null:100*v/w;};
      var pcA=rate(A,'passes_completed','passes_attempted'),pcH=rate(H,'passes_completed','passes_attempted');
      var extraTeam=duo('Detailed team comparison',cmp('Giveaways','giveaways')+cmp('Takeaways','takeaways')+cmp('Interceptions','interceptions')+cmp('Blocks','blocked_shots')+cmp('Faceoff wins','faceoff_wins')+cmp('Shot attempts','shot_attempts')+(pcA!=null&&pcH!=null?bar('Passing accuracy',pcA,pcH,function(v){return v.toFixed(1)+'%';}):''));
      var hasExtra=['giveaways','takeaways','interceptions','blocked_shots','faceoff_wins','shot_attempts'].some(function(k){return totals(A,k)!=null&&totals(H,k)!=null;})||(pcA!=null&&pcH!=null);
      body='<div class="gc-result-layout"><aside class="gc-result-rail" style="min-width:0;display:flex;flex-direction:column;gap:12px">'+scoring+tstats+(hasExtra?extraTeam:'')+seriesCard+recCard+'</aside><div class="gc-result-main" style="min-width:0;display:flex;flex-direction:column;gap:12px">'+starsCard+'<div class="rc-top"><span class="rc-tl"><span class="rc-k">FINAL GAME STATISTICS</span><h1>Box score</h1></span></div>'+resultNote+teamBox(a,A)+teamBox(h,H)+'</div></div><style> #uhl-app.gc-results-wide{width:100%;max-width:1920px;box-sizing:border-box;padding-left:clamp(16px,2.2vw,40px);padding-right:clamp(16px,2.2vw,40px)} .gc-result-layout{display:grid;grid-template-columns:minmax(320px,clamp(320px,24vw,410px)) minmax(0,1fr);gap:24px;align-items:start;min-width:0} .gc-result-rail>.ua-card{padding:20px;gap:15px} .gc-result-rail .gc-bt{gap:12px;font-size:13px} .gc-result-rail .gc-bt>span{text-align:center;flex:1} .gc-result-rail .gc-bt>b{min-width:34px} .gc-result-rail .gc-bt>b:last-child{text-align:right} .gc-result-rail .gc-bb{height:6px} .gc-result-rail .gc-kv{line-height:1.45} .gc-result-main .gc-stars{gap:12px} .gc-result-main .gc-star{padding:14px;gap:10px} .gc-result-main .gc-team-result{padding:18px;gap:14px;min-width:0} .gc-result-main .gc-stat-scroll{max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:auto;scrollbar-color:var(--uhl-muted) var(--uhl-soft);padding-bottom:8px;margin:0;border:1px solid var(--uhl-line);border-radius:9px} .gc-stat-scroll::-webkit-scrollbar{height:11px} .gc-stat-scroll::-webkit-scrollbar-track{background:var(--uhl-soft)} .gc-stat-scroll::-webkit-scrollbar-thumb{background:var(--uhl-muted);border:2px solid var(--uhl-soft);border-radius:8px} .gc-stat-scroll:focus-visible{outline:2px solid var(--uhl-accent);outline-offset:3px} .gc-result-main .gc-stat-scroll table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .gc-result-main .gc-stat-scroll td,.gc-result-main .gc-stat-scroll th{padding:10px 12px;white-space:nowrap} .gc-result-main .gc-stat-scroll th{background:var(--uhl-soft)} .gc-result-main .gc-stat-scroll th:first-child,.gc-result-main .gc-stat-scroll td:first-child{position:sticky;left:0;z-index:1;background:var(--uhl-menu);box-shadow:1px 0 var(--uhl-line);min-width:155px} .gc-result-main .gc-stat-scroll th:first-child{background:var(--uhl-soft)} .gc-result-main .gc-stat-scroll tbody tr:nth-child(even) td{background:var(--uhl-soft)} @media(max-width:1050px){.gc-result-layout{grid-template-columns:minmax(0,1fr)}.gc-result-main{grid-row:1}.gc-result-rail{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px!important}} @media(max-width:600px){#uhl-app.gc-results-wide{padding-left:12px;padding-right:12px}.gc-result-main .gc-team-result,.gc-result-rail>.ua-card{padding:14px}.gc-result-main .gc-stat-scroll td,.gc-result-main .gc-stat-scroll th{padding:9px}.gc-result-main .gc-stat-scroll th:first-child,.gc-result-main .gc-stat-scroll td:first-child{min-width:125px}} </style>';

    }
    if(demo&&!fin&&demoKind==='sixes'){
      var sample='<section class="ua-card" style="padding:15px;gap:8px;min-width:0"><h2 style="font-size:20px;margin:0">Game day</h2><span class="ua-fine">Server finalized · fictional example</span><div style="background:var(--surface2);border-radius:9px;padding:9px 10px"><span class="ua-lbl">PRIVATE MATCH CODE</span><div style="font-size:21px;font-weight:800">UHL'+String(1000+parsed.local).padStart(4,'0')+'</div></div><div class="gc-kv"><span>Vetoed server</span><b>NA East</b></div><div class="gc-kv"><span>Chosen server</span><b>NA Central</b></div><details><summary>Server recommendations</summary><p class="ua-fine">Sample recommendations only. No real player location or server data.</p></details></section>';
      body=body.replace('<aside class="gc-side2">','<aside class="gc-side2">'+sample);
    }
    host.innerHTML = (demo?dp.notice():s.is_test ? '<div class="lg-test"><b>TEST</b><span>Staff preview of a test season.</span></div>' : '') + hero + mgmt + body;
    if(demo&&demoKind==='plg'){host.querySelectorAll('a[href^="game.html?id="]').forEach(function(a){a.href=a.getAttribute('href').replace('game.html?id=','game.html?league=pro&id=');});host.querySelectorAll('a[href^="team.html?id="]').forEach(function(a){a.href='proleague.html?view=rosters&event='+encodeURIComponent(sid);});host.querySelectorAll('a[href^="schedule.html"]').forEach(function(a){a.href='proleague.html?view=schedule&event='+encodeURIComponent(sid);});}
    if(pro){
      host.querySelectorAll('a[href^="game.html?id="]').forEach(function(x){x.href=x.getAttribute('href').replace('game.html?id=','game.html?league=pro&id=');});
      host.querySelectorAll('a[href^="team.html?id="]').forEach(function(x){x.href=proBase+'team&team='+encodeURIComponent(x.getAttribute('href').split('=')[1]);});
      host.querySelectorAll('a[href^="schedule.html"]').forEach(function(x){var q=x.getAttribute('href').split('team=')[1];x.href=proBase+'schedule'+(q?'&team='+q:'');});
    }
    if (U.user&&!demo&&!fin) {
      var gdSide=host.querySelector('.gc-side2');
      if (gdSide) { var gdBox=document.createElement('div');gdBox.id='gd-panel';gdBox.style.minWidth='0';gdSide.prepend(gdBox);await gdPanel(g,host,pro); }
    }
  }

  // ---------- Manager hub: Games tab ----------
  var MG = { games: [], box: {}, roster: [], open: null, dis: null };
  async function mgLoad(M) {
    var tid = M.team;
    var r = await sb.from('games').select('*').eq('season_id', M.season.id).or('home_id.eq.' + tid + ',away_id.eq.' + tid).order('starts_at');
    MG.games = r.data || [];
    var query=new URLSearchParams(location.search),target=Number(query.get('game'));if(target&&MG.games.some(function(g){return g.id===target;})){var chosen=MG.games.find(function(g){return g.id===target;});if(query.get('dispute')==='1'){MG.dis=target;MG.open=null;}else if(!chosen.forfeit&&chosen.status!=='cancelled'&&chosen.status!=='postponed'&&Date.now()>=Date.parse(chosen.starts_at)-600000&&windowOpen(chosen)){MG.open=target;MG.dis=null;}try{history.replaceState(null,'',location.pathname+'#games');}catch(e){}}
    var ids = MG.games.filter(function (g) { return g.status === 'final'; }).map(function (g) { return g.id; });
    MG.box = {};
    for (var i = 0; i < ids.length; i += 100) {
      var b = await sb.from('game_players').select('*').eq('team_id', tid).in('game_id', ids.slice(i, i + 100));
      (b.data || []).forEach(function (x) { (MG.box[x.game_id] = MG.box[x.game_id] || []).push(x); });
    }
    MG.lu = {};
    var lids = MG.games.filter(function (g) { return g.status !== 'cancelled' && new Date(g.starts_at).getTime() <= Date.now() + 600000 && !MG.box[g.id]; }).map(function (g) { return g.id; });
    if (lids.length) { var lq = await sb.from('game_lineups').select('game_id, pos, user_id').eq('team_id', tid).in('game_id', lids.slice(-60)); (lq.data || []).forEach(function (x) { (MG.lu[x.game_id] = MG.lu[x.game_id] || {})[x.user_id] = x.pos; }); }
    var rs = await sb.from('roster_spots').select('user_id, status, profiles(id, gamertag, primary_pos, avatar_url, discord_name)').eq('team_id', tid).in('status', ['active', 'camp']);
    MG.roster = (rs.data || []).sort(function (a, b) { return POS.indexOf((a.profiles || {}).primary_pos) - POS.indexOf((b.profiles || {}).primary_pos) || (window.UHLLive.displayName(a.profiles,a.user_id,false)).localeCompare(window.UHLLive.displayName(b.profiles,b.user_id,false)); });
  }
  function windowOpen(g) { return !g.locked && (!g.reported_at || Date.now() < new Date(g.reported_at).getTime() + 12 * 3600000); }
  function chip(g, M) {
    if (g.status === 'cancelled') return '<span class="ua-badge off">CANCELLED</span>';
    if (g.status === 'postponed') return '<span class="ua-badge off">POSTPONED</span>';
    if (g.status !== 'final') return '';
    if (g.disputed) return '<span class="ua-badge warn">DISPUTED</span>';
    if (g.locked || !windowOpen(g)) return '<span class="ua-badge off">LOCKED</span>';
    if (g.confirmed) return '<span class="ua-badge">CONFIRMED</span>';
    return '<span class="ua-badge">' + (g.reported_team === M.team ? 'WAITING ON THEM' : 'CHECK IT') + '</span>';
  }
  function mgLine(g, M) {
    var h = M.by[g.home_id] || {}, a = M.by[g.away_id] || {}, fin = g.status === 'final';
    return '<span class="mg-gl">' + logo(a.name, 22) + '<b>' + esc(a.abbr || '') + '</b>' + (fin ? '<em>' + g.away_score + '</em>' : '') + '<i>at</i>' + logo(h.name, 22) + '<b>' + esc(h.abbr || '') + '</b>' + (fin ? '<em>' + g.home_score + '</em>' + (g.decided && g.decided !== 'reg' ? '<small>' + g.decided.toUpperCase() + '</small>' : '') : '') + '</span>';
  }

  var GI={method:'manual',segments:[],ocr:null};
  function giPanel(g){return '<section class="ua-card"><h2>Reporting method</h2><div class="ua-actions"><button type="button" class="ua-btn small" data-gi-mode="ea">EA API (default)</button><button type="button" class="ua-btn ghost small" data-gi-mode="manual">Manual entry</button><button type="button" class="ua-btn ghost small" data-gi-mode="screenshot">Screenshot import</button></div><div id="gi-ea"><p class="ua-sub">Select the EA match or combine multiple lagout records. Review the periods, scores and players before submitting.</p><button class="ua-btn small" type="button" id="gi-load">Load EA games</button><div id="gi-matches" aria-live="polite"></div></div><div id="gi-ocr" hidden><p class="ua-sub">Read your team’s box score screenshots in your browser. Recognition may be incomplete; correct the text and verify every statistic.</p><input type="file" id="gi-files" accept="image/png,image/jpeg,image/webp" multiple><div class="ua-actions"><button type="button" class="ua-btn small" id="gi-read">Read screenshots</button></div><p id="gi-ocr-status" class="ua-fine" aria-live="polite"></p><label>Recognized / corrected player rows<textarea id="gi-text" rows="8" placeholder="ExamplePlayer C 1 2 1 4 3 0 0 0"></textarea></label><p class="ua-fine">One player per line: gamertag, POS, G, A, +/-, SOG, HITS, PIM, SA, GA. Use zero for non-goalie SA/GA. Enter team scores separately. The image recognizer cannot reliably identify every layout.</p><button type="button" class="ua-btn small" id="gi-parse">Review player rows</button><div id="gi-ocr-rows"></div></div><p id="gi-source" class="ua-fine" aria-live="polite">No import selected yet. Manual entry remains available.</p>'+(g.status==='scheduled'&&Date.now()>=Date.parse(g.starts_at)?'<button class="ua-btn ghost small" type="button" data-gi-forfeit="'+g.id+'">Win via forfeit (1–0)</button>':'')+'</section>';}
  function giNorm(x){return String(x||'').trim().toLowerCase();}
  function giNum(x){if(x==null||String(x).trim()==='')return null;var n=Number(x);return Number.isInteger(n)&&Number.isFinite(n)?n:null;}
  function giPos(x){var p=String(x||'').toUpperCase().replace(/[\s_-]/g,'');return POS.includes(p)?p:({CENTER:'C',CENTRE:'C',LEFTWING:'LW',RIGHTWING:'RW',LEFTDEFENSE:'LD',RIGHTDEFENSE:'RD',GOALIE:'G',GOALTENDER:'G'})[p]||'';}
  var giKeys=['g','a','pm','sog','hits','pim','sa','ga'];
  function giReview(form,where,rows,applied){
    if(!rows.length){where.textContent='No readable player rows. Correct the text or use manual entry.';return;}
    where.innerHTML='<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Imported name</th><th>Roster player</th><th>POS</th>'+giKeys.map(function(k){return '<th>'+k.toUpperCase()+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){var match=MG.roster.filter(function(p){var x=p.profiles||{};return [x.gamertag,x.ea_id,x.xbox_gt,x.psn_id].filter(Boolean).some(function(n){return giNorm(n)===giNorm(r.name);});});return '<tr data-gi-row><td>'+esc(r.name)+'</td><td><select data-gi-player><option value="">Select player</option>'+MG.roster.map(function(p){return '<option value="'+esc(p.user_id)+'"'+(match.length===1&&match[0].user_id===p.user_id?' selected':'')+'>'+esc(U.displayName(p.profiles,p.user_id,false))+'</option>';}).join('')+'</select></td><td><select data-gi-position><option value="">Select</option>'+POS.map(function(p){return '<option'+(p===r.pos?' selected':'')+'>'+p+'</option>';}).join('')+'</select></td>'+giKeys.map(function(k){return '<td><input inputmode="numeric" style="width:60px" data-gi-stat="'+k+'" value="'+esc(r.stats[k]==null?'':r.stats[k])+'"></td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div><p class="ua-fine">Match each player and position. Blank values are unknown, not zero. Verify the original box score.</p><button class="ua-btn small" type="button" data-gi-apply>Apply to box score</button><p data-gi-message aria-live="polite" class="ua-fine"></p>';
    where.querySelector('[data-gi-apply]').onclick=function(){try{
      var seen={},clean=Array.from(where.querySelectorAll('[data-gi-row]')).map(function(tr){var uid=tr.querySelector('[data-gi-player]').value,pos=tr.querySelector('[data-gi-position]').value,stats={};if(!uid||!pos||seen[uid])throw Error('Select a unique roster player and position for every row.');seen[uid]=true;tr.querySelectorAll('[data-gi-stat]').forEach(function(i){var k=i.dataset.giStat,n=pos!=='G'&&['sa','ga'].includes(k)?0:giNum(i.value);if(n===null||(k!=='pm'&&n<0))throw Error('Fill all applicable statistics with valid whole numbers.');stats[k]=n;});return {uid:uid,pos:pos,stats:stats};});
      var trs=Array.from(form.querySelectorAll('tr[data-pl]'));if(clean.some(function(x){return !trs.some(function(t){return t.dataset.pl===x.uid;});}))throw Error('A roster player is missing.');
      trs.forEach(function(t){t.querySelector('[data-on]').checked=false;t.querySelectorAll('[data-k]').forEach(function(i){i.value='';});});
      clean.forEach(function(x){var t=trs.find(function(r){return r.dataset.pl===x.uid;}),p=t.querySelector('[data-pos]');p.value=x.pos;p.dispatchEvent(new Event('change'));t.querySelector('[data-on]').checked=true;t.querySelectorAll('[data-k]').forEach(function(i){if(!i.disabled)i.value=String(x.stats[i.dataset.k]);});});
      applied();where.querySelector('[data-gi-message]').textContent='Applied. Review the official score, end type and player statistics below.';
    }catch(e){where.querySelector('[data-gi-message]').textContent=e.message;}};
  }
  async function verifiedRequest(payload){
    var session=await sb.auth.getSession(),token=session.data&&session.data.session&&session.data.session.access_token;
    if(!token)throw Error('Sign in again.');
    var res=await fetch('/api/ea/report',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+token},body:JSON.stringify(payload)}),data=await res.json();
    if(!res.ok||data.error)throw Error(data.error||'EA verification unavailable.');return data;
  }
  function giBind(host,M,ctx){
    var form=host.querySelector('[data-gform]');if(!form)return;var gid=Number(form.dataset.gform),g=MG.games.find(function(x){return x.id===gid;});if(!g)return;
    GI.method='manual';GI.segments=[];
    var manual=form.querySelector('[data-gi-box]'),ea=form.querySelector('#gi-ea'),ocr=form.querySelector('#gi-ocr'),src=form.querySelector('#gi-source'),out=form.querySelector('#gi-matches');
    function choose(v){ea.hidden=v!=='ea';ocr.hidden=v!=='screenshot';manual.hidden=v!=='manual';GI.method=v==='ea'?'ea':v;GI.segments=[];if(v==='ea'){out.innerHTML='';var load=form.querySelector('#gi-load');if(load.onclick&&!load.disabled)load.click();}form.querySelectorAll('[data-gi-mode]').forEach(function(b){b.classList.toggle('ghost',b.dataset.giMode!==v);});src.textContent=v==='ea'?'Choose EA records to verify.':v==='manual'?'Manual submission requires staff review.':'Screenshot submission requires staff review.';}
    form.querySelectorAll('[data-gi-mode]').forEach(function(b){b.onclick=function(){choose(b.dataset.giMode);};});choose('ea');
    form.querySelector('#gi-load').onclick=async function(){var button=this;button.disabled=true;out.textContent='Looking up EA club games…';try{
      var r=await sb.from('teams').select('id,ea_club_id,ea_verified_club_id').in('id',[g.home_id,g.away_id]);if(r.error)throw Error(r.error.message);
      var h=r.data.find(function(t){return t.id===g.home_id;}),a=r.data.find(function(t){return t.id===g.away_id;}),hc=String(h&&h.ea_verified_club_id===h.ea_club_id&&h.ea_verified_club_id||''),ac=String(a&&a.ea_verified_club_id===a.ea_club_id&&a.ea_verified_club_id||'');
      if(!hc||!ac||hc===ac)throw Error('Both teams need distinct EA club IDs verified by a league lead. Set them in Management / EA club, or use a staff-reviewed fallback.');
      var response=await fetch('/api/ea?'+new URLSearchParams({kind:'matches',club:M.team===g.home_id?hc:ac,platform:'common-gen5',matchType:'club_private'})),j=await response.json();if(!response.ok||j.status!==200)throw Error('EA API unavailable (upstream '+(j.status||'no response')+'). Manual entry and screenshots are available.');
      var raw=JSON.parse(j.body),games=(Array.isArray(raw)?raw:Object.values(raw||{})).filter(function(x){return x&&x.matchId!=null&&x.clubs&&Object.keys(x.clubs).length===2&&x.clubs[hc]&&x.clubs[ac]&&x.players&&Number(x.timestamp)*1000>=Date.parse(g.starts_at)-600000&&Number(x.timestamp)*1000<=Date.parse(g.starts_at)+43200000&&Number(x.timestamp)*1000<=Date.now()+60000;});if(!games.length)throw Error('No recent matches between these exact EA clubs.');
      var ps=['P1','P2','P3','OT1','OT2','OT3','OT4'],score=function(m,c){var x=m.clubs[c];return giNum(x.score!=null?x.score:x.goals);};
      out.innerHTML='<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Select</th><th>EA match / time</th><th>Away – Home</th><th>Periods</th></tr></thead><tbody>'+games.map(function(m,i){return '<tr data-gi-match="'+i+'"><td><input type="checkbox" data-gi-select></td><td>'+esc(m.matchId)+'<small> '+esc(m.timestamp?new Date(Number(m.timestamp)*1000).toLocaleString():'Unknown time')+'</small></td><td>'+esc(score(m,ac))+' – '+esc(score(m,hc))+'</td><td>'+ps.map(function(p){return '<label style="display:inline-flex;gap:3px;margin-right:8px"><input type="checkbox" data-gi-period value="'+p+'"'+(p[0]==='P'?' checked':'')+'>'+p+'</label>';}).join('')+'</td></tr>';}).join('')+'</tbody></table></div><p class="ua-fine">Only choose records belonging to this official game. Overlapping periods are allowed for lagouts; stats from each selected record are added in full.</p><button type="button" class="ua-btn small" id="gi-merge">Review selected games</button><div id="gi-preview"></div>';
      out.querySelector('#gi-merge').onclick=async function(){
        var preview=out.querySelector('#gi-preview'),button=this;button.disabled=true;
        try{
          var selected=Array.from(out.querySelectorAll('[data-gi-match]')).filter(function(t){return t.querySelector('[data-gi-select]').checked;});
          var segments=selected.map(function(t){return {match_id:String(games[Number(t.dataset.giMatch)].matchId),platform:'common-gen5',periods:Array.from(t.querySelectorAll('[data-gi-period]:checked')).map(function(i){return i.value;})};});
          if(!segments.length)throw Error('Select EA records first.');
          var result=await verifiedRequest({action:'preview',gid:g.id,tid:M.team,segments:segments});
          GI.method='ea';GI.segments=segments;manual.hidden=true;
          var names={g:'G',a:'A',pm:'+/-',sog:'SOG',hits:'HITS',pim:'PIM',sa:'SA',ga:'GA (goalie)',giveaways:'Giveaways',takeaways:'Takeaways',interceptions:'INT',blocked_shots:'Blocks',shot_attempts:'Shot attempts',passes_completed:'Passes',passes_attempted:'Pass attempts',faceoff_wins:'FOW',faceoff_losses:'FOL',toi_seconds:'TOI (s)',penalties_drawn:'Penalties drawn',power_play_goals:'PPG',short_handed_goals:'SHG',game_winning_goals:'GWG',saves:'Saves',breakaway_saves:'Breakaway saves',saucer_passes:'Saucer passes',deflections:'Deflections',penalty_kill_clears:'PK clears',breakaway_shots_against:'Breakaway shots against',penalty_shot_saves:'Penalty shot saves',penalty_shots_against:'Penalty shots against',goalie_poke_checks:'Goalie poke checks',goalie_pk_clears:'Goalie PK clears'};
          var keys=Object.keys(names);
          preview.innerHTML='<h3>Combined EA score: '+esc(result.aws)+' – '+esc(result.hs)+'</h3><p class="ua-fine">One official UHL game · '+segments.length+' EA records. Player statistics below are read-only and will be retrieved again by the server when submitted. A dash means EA did not provide a value. Lagout totals may distort time-based metrics.</p><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Player</th><th>POS</th>'+keys.map(function(k){return '<th>'+esc(names[k])+'</th>';}).join('')+'</tr></thead><tbody>'+result.players.map(function(p){return '<tr><td>'+esc(p.name)+'</td><td>'+esc(p.pos)+'</td>'+keys.map(function(k){var v=p.ea_stats[k];return '<td>'+esc(v==null?'—':v)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div><h3>Period scoring</h3><p class="ua-sub">Enter goals scored in each period, not cumulative totals. Include both teams. Totals must match EA.</p><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Period</th><th>Away</th><th>Home</th></tr></thead><tbody>'+result.periods.map(function(p){return '<tr data-gi-score="'+esc(p)+'"><td>'+esc(p)+'</td><td><input type="number" min="0" max="99" step="1" aria-label="'+esc(p)+' away goals" data-gi-away></td><td><input type="number" min="0" max="99" step="1" aria-label="'+esc(p)+' home goals" data-gi-home></td></tr>';}).join('')+'</tbody></table></div><div class="ua-actions"><button type="button" class="ua-btn" id="gi-submit-verified">Submit verified result</button></div><p id="gi-submit-status" aria-live="polite" class="ua-fine"></p>';
          src.textContent='EA verified preview · player statistics cannot be edited.';
          preview.querySelector('#gi-submit-verified').onclick=async function(){
            var btn=this,msg=preview.querySelector('#gi-submit-status');btn.disabled=true;
            try{
              if(GI.method!=='ea')throw Error('Select EA reporting again.');
              var scores=Array.from(preview.querySelectorAll('[data-gi-score]')).map(function(row){
                var h=row.querySelector('[data-gi-home]').value,a=row.querySelector('[data-gi-away]').value;
                if(h===''||a===''||!/^\d{1,2}$/.test(h)||!/^\d{1,2}$/.test(a))throw Error('Enter both teams’ goals for every period, including zero.');
                return {period:row.dataset.giScore,home:Number(h),away:Number(a)};
              });
              var result=await verifiedRequest({action:'submit',gid:g.id,tid:M.team,segments:segments,period_scores:scores});
              MG.open=null;M.msg=result.result==='disputed'?'Verified result differs from the other team; staff will review.':'Verified EA result saved.';await ctx.reload();
            }catch(e){msg.textContent=e.message;btn.disabled=false;}
          };
        }catch(e){preview.textContent=e.message;GI.method='manual';GI.segments=[];}finally{button.disabled=false;}
      };
      out.addEventListener('change',function(e){if(e.target.matches('[data-gi-select],[data-gi-period]')){var p=out.querySelector('#gi-preview');if(p)p.textContent='Selection changed. Review selected games again.';GI.segments=[];}});
      if(games.length===1){out.querySelector('[data-gi-select]').checked=true;out.querySelector('#gi-merge').click();}

    }catch(e){out.textContent=e.message;}finally{button.disabled=false;}};
    form.querySelector('#gi-read').onclick=async function(){var btn=this,files=Array.from(form.querySelector('#gi-files').files),status=form.querySelector('#gi-ocr-status'),worker=null;if(!files.length){status.textContent='Choose at least one screenshot.';return;}if(files.length>8||files.some(function(f){return f.size>12000000;})){status.textContent='Choose up to eight images, each under 12 MB.';return;}btn.disabled=true;try{
      if(!window.Tesseract){if(!GI.ocr)GI.ocr=new Promise(function(resolve,reject){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=resolve;s.onerror=function(){GI.ocr=null;s.remove();reject(Error('Recognition library could not load.'));};document.head.appendChild(s);});await GI.ocr;}
      worker=await window.Tesseract.createWorker('eng',1,{logger:function(m){status.textContent=m.status+(m.progress!=null?' '+Math.round(m.progress*100)+'%':'');}});var text=[];for(var file of files){var result=await worker.recognize(file);text.push(result.data.text);}form.querySelector('#gi-text').value=text.join('\n');status.textContent='Recognition complete. Correct the extracted text and review each row.';
    }catch(e){status.textContent='Recognition unavailable: '+e.message+'. You can still paste or type rows.';}finally{if(worker)await worker.terminate();btn.disabled=false;}};
    form.querySelector('#gi-parse').onclick=function(){var rows=[],skipped=0;form.querySelector('#gi-text').value.split(/\r?\n/).forEach(function(l){if(!l.trim())return;var p=l.trim().split(/\s+/),n=p.length;if(n<10||!giPos(p[n-9])){skipped++;return;}var vals=p.slice(-8).map(giNum);if(vals.some(function(x){return x===null;})){skipped++;return;}var stats={};giKeys.forEach(function(k,i){stats[k]=vals[i];});rows.push({name:p.slice(0,n-9).join(' '),pos:giPos(p[n-9]),stats:stats});});form.querySelector('#gi-ocr-status').textContent=rows.length+' readable row(s), '+skipped+' skipped. Check all screenshots for missing players.';giReview(form,form.querySelector('#gi-ocr-rows'),rows,function(){GI.method='screenshot';GI.segments=[];manual.hidden=false;src.textContent='Screenshot import applied. Enter the score and confirm every player.';});};
    form.querySelector('#gi-load').click();
    form.querySelectorAll('[data-gi-forfeit]').forEach(function(b){b.onclick=async function(){if(!confirm('Record your team as a 1–0 forfeit winner? No player statistics will count. Staff must correct any mistake.'))return;b.disabled=true;var r=await sb.rpc('uhl_report_forfeit',{gid:gid,tid:M.team});if(r.error){src.textContent=r.error.message;b.disabled=false;return;}MG.open=null;M.msg='Forfeit recorded, 1–0. No player stats.';await ctx.reload();};});
  }

  function mgForm(g, M) {
    var h = M.by[g.home_id] || {}, a = M.by[g.away_id] || {}, fin = g.status === 'final', prev = {}, lu = (!MG.box[g.id] && MG.lu && MG.lu[g.id]) || {};
    (MG.box[g.id] || []).forEach(function (x) { prev[x.user_id] = x; });
    var num = function (uid, k, dis) { var p = prev[uid]; return '<input type="text" inputmode="numeric" data-k="' + k + '" value="' + (p && p[k] ? p[k] : '') + '" aria-label="' + k + '"' + (dis ? ' disabled' : '') + '>'; };
    var theirs = fin && g.reported_team && g.reported_team !== M.team;
    return '<div class="mg-gform" data-gform="' + g.id + '">' + giPanel(g) + '<div data-gi-box>' +
      (theirs ? '<p class="ua-fine" style="margin:0">' + esc((M.by[g.reported_team] || {}).abbr || 'They') + ' reported ' + esc(a.abbr) + ' ' + g.away_score + ', ' + esc(h.abbr) + ' ' + g.home_score + (g.decided !== 'reg' ? ' (' + g.decided.toUpperCase() + ')' : '') + '. If that\'s right, leave the score and add your box score. A different score goes to staff as a dispute.</p>' : '') +
      '<div class="mg-gscore"><label>' + logo(a.name, 26) + '<span>' + esc(a.abbr || '') + '</span><input type="text" inputmode="numeric" id="gf-as" value="' + (fin ? g.away_score : '') + '" aria-label="' + esc(a.abbr) + ' score"></label>' +
      '<label>' + logo(h.name, 26) + '<span>' + esc(h.abbr || '') + '</span><input type="text" inputmode="numeric" id="gf-hs" value="' + (fin ? g.home_score : '') + '" aria-label="' + esc(h.abbr) + ' score"></label>' +
      '<label class="mg-gdec"><span>Ended in</span><select id="gf-dec"><option value="reg"' + (g.decided === 'reg' ? ' selected' : '') + '>Regulation</option><option value="ot"' + (g.decided === 'ot' ? ' selected' : '') + '>Overtime</option><option value="so"' + (g.decided === 'so' ? ' selected' : '') + '>Shootout</option></select></label></div>' +
      '<p class="ua-fine" style="margin:0">Tick everyone who played for you and copy their numbers from the EA box score. The other team adds their own players. Skater goals have to add up to your score (a shootout winner counts one extra).</p>' +
      '<div class="gm-scroll"><table class="gm-tbl mg-btbl"><thead><tr><th></th><th class="l">Player</th><th>POS</th><th>G</th><th>A</th><th>+/-</th><th>SOG</th><th>HITS</th><th>PIM</th><th>SA</th><th>GA</th></tr></thead><tbody>' +
      MG.roster.map(function (x) { var p = x.profiles || {}, was = prev[x.user_id] || (lu[x.user_id] ? { pos: lu[x.user_id] } : null), pos = was ? was.pos : p.primary_pos || 'C', isG = pos === 'G';
        return '<tr data-pl="' + x.user_id + '"><td><input type="checkbox" data-on' + (was ? ' checked' : '') + ' aria-label="Played: ' + esc(p.gamertag || '') + '"></td><td class="l">' + esc(window.UHLLive.displayName(p,p.user_id||p.id,false)) + (x.status === 'camp' ? ' <small>TC</small>' : '') + '</td>' +
          '<td><select data-pos aria-label="Position">' + POS.map(function (o) { return '<option' + (o === pos ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></td>' +
          ['g', 'a', 'pm', 'sog', 'hits', 'pim'].map(function (k) { return '<td>' + num(x.user_id, k, false) + '</td>'; }).join('') + '<td>' + num(x.user_id, 'sa', !isG) + '</td><td>' + num(x.user_id, 'ga', !isG) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<label class="ua-field">Evidence for staff review<textarea id="gf-evidence" maxlength="2000" placeholder="Link to the original box score screenshot, clip or relevant support ticket" required></textarea></label><div id="gf-msg" aria-live="polite"></div><div class="ua-actions"><button class="ua-btn" type="button" data-gsave="' + g.id + '">' + (fin ? 'Save' : 'Submit for staff review') + '</button><button class="ua-btn ghost" type="button" data-gclose>Cancel</button></div></div></div>';
  }
  function mgView(M) {
    var now = Date.now(), soon = now + 10 * 60000;
    var started = MG.games.filter(function (g) { return g.status !== 'cancelled' && new Date(g.starts_at).getTime() <= soon; });
    var due = started.filter(function (g) { return !g.forfeit&&g.status!=='postponed'&&(g.status !== 'final' || (windowOpen(g) && !MG.box[g.id])); });
    var recent = started.filter(function (g) { return g.status === 'final' && due.indexOf(g) < 0; }).slice(-12).reverse();
    var selected=started.find(function(g){return g.id===MG.open||g.id===MG.dis;});if(selected&&due.indexOf(selected)<0&&recent.indexOf(selected)<0)recent.unshift(selected);
    var up = MG.games.filter(function (g) { return (g.status === 'scheduled' || g.status === 'postponed') && new Date(g.starts_at).getTime() > soon; }).slice(0, 9);
    if (!MG.games.length) return '<section class="ua-card"><h2>No games yet</h2><p class="ua-sub" style="margin:0">Your games show here once staff publish the schedule. You\'ll report scores and your box score here after each game.</p></section>';
    var row = function (g, btn) {
      return '<div class="mg-grow"><span class="mg-gt">' + esc(dayLabel(g.starts_at)) + '<small>' + esc(timeLabel(g.starts_at)) + '</small></span>' + mgLine(g, M) + '<span class="mg-gact">' + chip(g, M) + btn + '<a class="ua-link" href="game.html?id=' + g.id + '">Game</a></span></div>' +
        (MG.open === g.id ? mgForm(g, M) : '') +
        (MG.dis === g.id ? '<div class="mg-gform"><div class="ua-field"><label for="gd-note">What\'s wrong? Staff get this as a ticket.</label><textarea id="gd-note" maxlength="1000" placeholder="e.g. Their goalie disconnected in the 2nd, or the box score is missing a goal"></textarea></div><div class="ua-actions"><button class="ua-btn" type="button" data-gdsend="' + g.id + '">Send to staff</button><button class="ua-btn ghost" type="button" data-gclose>Cancel</button></div></div>' : '');
    };
    return (due.length ? '<section class="ua-card"><h2>Report a result</h2><p class="ua-sub" style="margin-top:-8px">Scores and box scores can be fixed for 12 hours after the first report. After that they lock.</p>' + due.map(function (g) { return row(g, '<button class="ua-btn small" type="button" data-gopen="' + g.id + '">' + (g.status === 'final' ? 'Add box score' : 'Report') + '</button>'); }).join('') + '</section>' : '') +
      '<section class="ua-card"><h2>Recent results</h2>' + (recent.length ? recent.map(function (g) { var open = windowOpen(g) && !g.disputed && !g.forfeit; return row(g, (open ? '<button class="ua-btn ghost small" type="button" data-gopen="' + g.id + '">Edit</button>' : '') + (!g.disputed ? '<button class="ua-btn ghost small" type="button" data-gdis="' + g.id + '">Dispute</button>' : '')); }).join('') : '<p class="ua-sub" style="margin:0">Nothing played yet.</p>') + '</section>' +
      '<section class="ua-card"><div class="ua-status"><h2>Coming up</h2><a class="ua-link" style="margin-left:auto" href="schedule.html?team=' + M.team + '">Full schedule</a></div>' + (up.length ? up.map(function (g) { return row(g, ''); }).join('') : '<p class="ua-sub" style="margin:0">No more games scheduled.</p>') + '</section>';
  }
  function mgWire(host, M, ctx) {
    giBind(host,M,ctx);
    host.querySelectorAll('[data-gopen]').forEach(function (b) { b.onclick = function () { MG.open = Number(b.getAttribute('data-gopen')); MG.dis = null; ctx.render(); var f = host.querySelector('[data-gform]'); if (f) f.scrollIntoView({ block: 'nearest' }); }; });
    host.querySelectorAll('[data-gdis]').forEach(function (b) { b.onclick = function () { MG.dis = Number(b.getAttribute('data-gdis')); MG.open = null; ctx.render(); }; });
    host.querySelectorAll('[data-gclose]').forEach(function (b) { b.onclick = function () { MG.open = MG.dis = null; ctx.render(); }; });
    host.querySelectorAll('[data-pos]').forEach(function (s) { s.onchange = function () { var tr = s.closest('tr'); tr.querySelectorAll('[data-k=sa],[data-k=ga]').forEach(function (i) { i.disabled = s.value !== 'G'; }); var on = tr.querySelector('[data-on]'); if (on) on.checked = true; }; });
    host.querySelectorAll('.mg-btbl input[data-k]').forEach(function (i) { i.oninput = function () { var on = i.closest('tr').querySelector('[data-on]'); if (on && i.value !== '') on.checked = true; }; });
    host.querySelectorAll('[data-gsave]').forEach(function (b) { b.onclick = async function () {
      var gid = Number(b.getAttribute('data-gsave')), msg = $('gf-msg');
      var n = function (v) { v = String(v || '').trim(); return v === '' ? 0 : Number(v); };
      var hs = $('gf-hs').value.trim(), as = $('gf-as').value.trim();
      if (!/^\d{1,2}$/.test(hs) || !/^\d{1,2}$/.test(as)) { msg.innerHTML = '<div class="ua-note bad">Enter both scores.</div>'; return; }
      var players = [], bad = '';
      host.querySelectorAll('[data-gform="' + gid + '"] tr[data-pl]').forEach(function (tr) {
        if (!tr.querySelector('[data-on]').checked) return;
        var row = { user_id: tr.getAttribute('data-pl'), pos: tr.querySelector('[data-pos]').value };
        tr.querySelectorAll('[data-k]').forEach(function (i) { var v = n(i.value); if (!Number.isInteger(v)||(i.getAttribute('data-k')!=='pm'&&v<0)) bad = 'Use valid whole numbers in the box score.'; row[i.getAttribute('data-k')] = i.disabled ? 0 : v; });
        players.push(row);
      });
      if(GI.method==='ea'){msg.textContent='Use Submit verified result in the EA preview.';return;}
      var evidence=$('gf-evidence').value.trim();if(evidence.length<5){msg.textContent='Provide the original screenshot, clip or ticket reference for staff review.';return;}
      if (bad) { msg.innerHTML = '<div class="ua-note bad">' + bad + '</div>'; return; }
      b.disabled = true; b.textContent = 'Saving...';
      var r = await sb.rpc('uhl_submit_game_report', { gid: gid, tid: M.team, hs: Number(hs), aws: Number(as), how: $('gf-dec').value, players: players, method: GI.method, segments: GI.segments, evidence: evidence });
      if (r.error) { b.disabled = false; b.textContent = 'Try again'; msg.innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      MG.open = null;
      M.msg = { pending_review: 'Submitted for staff review. No official statistics have been recorded yet.', reported: 'Result in. The other team got a notification to add their box score.', confirmed: 'Saved. Both teams agree on the score.', updated: 'Result updated.', saved: 'Saved.', disputed: 'Your score doesn\'t match what they reported, so it went to staff as a dispute. Your box score was saved.' }[r.data] || 'Saved.';
      await ctx.reload();
    }; });
    host.querySelectorAll('[data-gdsend]').forEach(function (b) { b.onclick = async function () {
      var note = ($('gd-note').value || '').trim(); if (!note) { $('gd-note').focus(); return; }
      b.disabled = true;
      var r = await sb.rpc('dispute_game', { gid: Number(b.getAttribute('data-gdsend')), tid: M.team, msg: note });
      MG.dis = null; if (r.error) M.err = r.error.message; else M.msg = 'Sent. Staff will follow up in your ticket on the Help and tickets page.';
      await ctx.reload();
    }; });
  }
  window.UHLManagerTabs = (window.UHLManagerTabs || []).concat([{ id: 'games', label: 'Games', load: mgLoad, view: mgView, wire: mgWire }]);

  // ---------- Lineups: players say where they can play; management sets the lines ----------
  var SLOTS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  function slotGrid(lines, mineId) {
    var by = {}; (lines || []).forEach(function (l) { by[l.pos] = l; });
    return '<div class="lu-grid">' + SLOTS.map(function (p) { var l = by[p], pr = l ? (l.profiles || {}) : null;
      return '<div class="lu-slot' + (l ? ' on' : '') + (l && l.user_id === mineId ? ' me' : '') + '"><b>' + p + '</b>' + (l ? '<a class="lg-who" href="' + (LG() ? LG().playerHref(l.user_id) : '#') + '"><span>' + esc(window.UHLLive.displayName(pr,pr.user_id||pr.id,false)) + '</span></a>' : '<span class="lu-open">Open</span>') + '</div>'; }).join('') + '</div>';
  }
  function dateBox(d) { var o = { timeZone: zone() }; return '<span class="lu-date"><small>' + new Date(d).toLocaleDateString(undefined, Object.assign({ weekday: 'short' }, o)).toUpperCase() + '</small><b>' + new Date(d).toLocaleDateString(undefined, Object.assign({ day: 'numeric' }, o)) + '</b><small>' + new Date(d).toLocaleDateString(undefined, Object.assign({ month: 'short' }, o)).toUpperCase() + '</small></span>'; }

  var DLU={player:null,msg:'',err:''};
  async function demoPlayerLineups(host,lg,selected,top){
    var dp=window.UHLDemoPreview,d;
    try{d=await dp.get(dp.id(selected.id),'sixes');}catch(e){host.innerHTML=lg.seasonBar(lineupsPage)+'<section class="ua-card"><h2>Demo unavailable</h2></section>';return;}
    var canEdit=isStaff(),ps=d.data.players.filter(function(p){return p.team!=null;}),p=ps.find(function(p){return p.id===DLU.player;})||ps[0];
    var picker='<label class="gm-pick"><span>Preview as player</span><select id="demo-lineup-player">'+ps.map(function(x){return '<option value="'+x.id+'"'+(p&&p.id===x.id?' selected':'')+'>'+esc(x.name+' · '+(d.data.teams.find(function(t){return t.id===x.team;})||{}).abbr)+'</option>';}).join('')+'</select></label>';
    var mgr=canEdit?'<a class="ua-btn ghost" href="manager.html?season='+encodeURIComponent(selected.id)+'#lineups">Set demo lineups</a>':'';
    var body='';
    if(!p)body='<section class="ua-card"><h2>No rostered demo players</h2><p class="ua-sub">Create a populated demo season first.</p></section>';
    else{
      DLU.player=p.id;
      body=d.data.games.filter(function(g){return g.home_score==null&&(g.home===p.team||g.away===p.team);}).map(function(g){
        var home=g.home===p.team,opp=d.data.teams.find(function(t){return t.id===(home?g.away:g.home);})||{},a=dp.availability(d,g.id,p),ln=dp.lines(d,g).filter(function(l){return l.team_id==='demo-'+d.id+'-'+p.team;}),uid='demo-'+d.id+'-'+p.id,me=ln.find(function(l){return l.user_id===uid;}),out=a.answered&&!a.positions.length;
        var chips=SLOTS.map(function(pp){var on=a.positions.includes(pp),tag=pp===p.pos?'MAIN':pp===p.secondary?'ALSO':'';return '<button type="button" class="lu-pos'+(me&&me.pos===pp?' in':on?' on':'')+(tag?'':' extra')+'" data-demo-av="'+g.id+'" data-lp="'+pp+'" aria-pressed="'+on+'"'+(!canEdit?' disabled':'')+'><b>'+pp+'</b><small>'+(me&&me.pos===pp?'IN':tag||'&nbsp;')+'</small></button>';}).join('');
        return '<section class="ua-card lu-card"><div class="lu-head">'+dateBox(g.date)+'<span class="lu-opp"><span class="lu-vs">'+(home?'vs':'at')+'</span>'+logo(opp.name,30)+'<b>'+esc(opp.name||'')+'</b><small>'+esc(timeLabel(g.date))+'</small></span><span class="lu-pick"><span class="ua-lbl">WHERE CAN YOU PLAY?</span><span class="lu-chips">'+chips+'</span><button type="button" class="ua-link lu-out" data-demo-out="'+g.id+'"'+(!canEdit?' disabled':'')+'>Can’t make it?</button><button type="button" class="ua-link lu-out" data-demo-reset="'+g.id+'"'+(!canEdit?' disabled':'')+'>Reset to no answer</button></span></div><div class="lu-state'+(me?' ok':out?' off':'')+'">'+(me?'Confirmed. You are in the lineup at '+esc(me.pos)+'.':out?'Marked unavailable.':a.answered?'Available at '+esc(a.positions.join(', '))+'.':'No availability submitted.')+'</div>'+(ln.length?'<span class="ua-lbl">TEAM LINEUP</span>'+slotGrid(ln,uid):'')+'<a class="ua-link" href="game.html?id=demo-'+d.id+'-'+g.id+'">Game center</a><p class="lu-lock">Demo rehearsal: scheduled games remain editable regardless of date. No notifications are sent.</p></section>';
      }).join('')||'<section class="ua-card"><h2>No upcoming demo games</h2></section>';
    }
    host.innerHTML=lg.seasonBar(lineupsPage)+top('Rehearse player availability and team lineups.',picker+mgr)+(DLU.msg?'<div class="ua-note">'+esc(DLU.msg)+'</div>':'')+(DLU.err?'<div class="ua-note bad">'+esc(DLU.err)+'</div>':'')+body;
    DLU.msg=DLU.err='';
    var sel=host.querySelector('#demo-lineup-player');if(sel)sel.onchange=function(){DLU.player=Number(sel.value);lineupsPage();};
    async function save(gid,positions,b){
      b.disabled=true;var res=await sb.rpc('uhl_demo_set_availability',{p_id:d.id,p_game:gid,p_player:p.id,p_positions:positions});
      if(res.error)DLU.err=res.error.message;else DLU.msg='Demo availability saved.';await lineupsPage();
    }
    host.querySelectorAll('[data-demo-av]').forEach(function(b){b.onclick=function(){var gid=Number(b.dataset.demoAv),pp=b.dataset.lp,a=dp.availability(d,gid,p).positions;return save(gid,a.includes(pp)?a.filter(function(x){return x!==pp;}):a.concat([pp]),b);};});
    host.querySelectorAll('[data-demo-out]').forEach(function(b){b.onclick=function(){return save(Number(b.dataset.demoOut),[],b);};});
    host.querySelectorAll('[data-demo-reset]').forEach(function(b){b.onclick=function(){return save(Number(b.dataset.demoReset),null,b);};});
  }

  var LU = { msg: '', err: '' };
  async function lineupsPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var top = function (sub, tools) { return header('UHL · NHL · LINEUPS', 'Can you play?', sub, tools); };
    var mine = [], games = [], avail = {}, lines = {}, tm = {};
    var lg=LG(); if(lg&&!lg.L.sid)await lg.loadSeasons();
    var selected=lg&&lg.season(), sid=selected&&selected.id;
    if(selected&&selected.is_demo)return demoPlayerLineups(host,lg,selected,top);
    if(!sid){var open=await sb.from('seasons').select('id').eq('is_test',false).eq('signups_open',true).order('created_at',{ascending:false}).limit(1);sid=(open.data||[]).length?open.data[0].id:null;}
    var sandbox=!!(selected&&selected.is_test&&['lead','founder','commish','staff'].indexOf(U.role)>=0);
    var staffLink=sandbox?'<a class="ua-btn ghost small" href="manager.html?season='+encodeURIComponent(sid)+'#lineups">Manage test teams</a>':'';
    if (U.user && sid) {
      var rs = await sb.from('roster_spots').select('team_id, season_id, status, teams(id, name, abbr)').eq('user_id', U.user.id).eq('season_id',sid).in('status', ['active','camp','ir','waivers']);
      mine = (rs.data || []).filter(function (x) { return x.teams; });
    }
    var since = new Date(Date.now() - 3 * 3600000).toISOString(), until = new Date(Date.now() + 15 * 86400000).toISOString();
    for (var i = 0; i < mine.length; i++) {
      var t = mine[i].teams; tm[t.id] = t;
      var gq = await sb.from('games').select('*').eq('season_id',sid).or('home_id.eq.' + t.id + ',away_id.eq.' + t.id).gte('starts_at', since).lte('starts_at', until).in('status', ['scheduled', 'postponed']).order('starts_at').limit(12);
      (gq.data || []).forEach(function (g) { g._tid = t.id; games.push(g); });
    }
    var ids = games.map(function (g) { return g.id; });
    if (ids.length) {
      var oth = Array.from(new Set(games.map(function (g) { return g.home_id === g._tid ? g.away_id : g.home_id; })));
      var res = await Promise.all([
        sb.from('game_availability').select('*').eq('user_id', U.user.id).in('game_id', ids),
        sb.from('game_lineups').select('*, profiles!game_lineups_user_id_fkey(id, gamertag, discord_name)').in('game_id', ids).in('team_id',mine.map(function(x){return x.team_id;})),
        sb.from('teams').select('id, name, abbr').in('id', oth)
      ]);
      (res[0].data || []).forEach(function (a) { avail[a.game_id] = a; });
      (res[1].data || []).forEach(function (l) { (lines[l.game_id + ':' + l.team_id] = lines[l.game_id + ':' + l.team_id] || []).push(l); });
      (res[2].data || []).forEach(function (t2) { tm[t2.id] = t2; });
    }
    var p = U.profile || {}, main = p.primary_pos, also = p.secondary_pos || [];
    var mgmt = false; if (U.user && mine.length) { var ms = await sb.rpc('my_teams'); mgmt = (ms.data || []).some(function(x){return x.season_id===sid && mine.some(function(r){return r.team_id===x.team_id;});}); }
    var tabs = mgmt ? '<span class="rc-seg wide"><button type="button" aria-pressed="true">My availability</button><a class="ua-btn ghost" href="manager.html#lineups">Set lineups</a></span>' : '';
    var sub = 'Your upcoming games, availability and team lineups.';
    var body;
    if (!U.user) body = U.loginCard('Lineups', 'Log in with Discord to tell your GM which games and positions you can play.');
    else if (!mine.length) body = '<section class="ua-card"><h2>You\'re not on a roster yet</h2><p class="ua-sub" style="margin:0">Once you\'re drafted or signed, your games show up here and you can tell your GM where you can play.</p></section>';
    else if (!games.length) body = '<section class="ua-card"><h2>No games in the next two weeks</h2><p class="ua-sub" style="margin:0">Your games show here once the schedule is out. Check the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>';
    else body = games.map(function (g) {
      var home = g.home_id === g._tid, opp = tm[home ? g.away_id : g.home_id] || {}, a = avail[g.id], ln = lines[g.id + ':' + g._tid] || [], me = ln.filter(function (l) { return l.user_id === U.user.id; })[0];
      var pub = new Date(new Date(g.starts_at).getTime() - 86400000), out = a && !a.positions.length; var roster=mine.find(function(x){return x.team_id===g._tid;}); var locked=Date.now()>=new Date(g.starts_at).getTime() || !roster || ['active','camp'].indexOf(roster.status)<0;
      var chips = SLOTS.map(function (pp) { var on = a ? a.positions.indexOf(pp) >= 0 : false, tag = pp === main ? 'MAIN' : also.indexOf(pp) >= 0 ? 'ALSO' : '';
        return '<button type="button" class="lu-pos' + (me && me.pos === pp ? ' in' : on ? ' on' : '') + (tag ? '' : ' extra') + '" data-lav="' + g.id + '" data-lp="' + pp + '" aria-pressed="' + on + '"' + (locked ? ' disabled' : '') + '><b>' + pp + '</b><small>' + (me && me.pos === pp ? 'IN' : tag || '&nbsp;') + '</small></button>'; }).join('');
      var state = me ? '<div class="lu-state ok">Confirmed. You\'re in the lineup at ' + me.pos + '.</div>' : out ? '<div class="lu-state off">You said you can\'t make this one. Tap a position if that changes.</div>' : a ? '<div class="lu-state">You\'re available at ' + esc(a.positions.join(', ')) + '. Your GM will confirm.</div>' : '<div class="lu-state">Tap the positions you can play and your GM will confirm.</div>';
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp"><span class="lu-vs">' + (home ? 'vs' : 'at') + '</span>' + logo(opp.name, 30) + '<b>' + esc(opp.name || '') + '</b><small>' + esc(timeLabel(g.starts_at)) + (g.status === 'postponed' ? ' · POSTPONED' : '') + '</small></span>' +
        '<span class="lu-pick"><span class="ua-lbl">' + (me ? 'YOU ARE IN' : 'WHERE CAN YOU PLAY?') + '</span><span class="lu-chips">' + chips + '</span><button type="button" class="ua-link lu-out" data-lout="' + g.id + '"' + (out || locked ? ' disabled' : '') + '>' + (out ? 'Marked out' : 'Can\'t make it?') + '</button></span></div>' +
        (locked ? '<div class="lu-state off">Availability is locked for this game or your current roster status.</div>' : state) + (ln.length ? '<span class="ua-lbl">' + (ln.length === 6 ? 'CONFIRMED LINEUP' : 'LINEUP SO FAR') + '</span>' + slotGrid(ln, U.user.id) : '') +
        '<a class="ua-link" href="game.html?id=' + g.id + '">Game center</a><p class="lu-lock">Only your team can see these lines until ' + esc(pub.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', hour: 'numeric', minute: '2-digit' })) + ', 24 hours before puck drop. They lock at puck drop.</p></section>';
    }).join('');
    host.innerHTML = (lg&&lg.L.seasons.length&&U.user?lg.seasonBar(lineupsPage):'') + top(sub,(U.user&&mine.length?zonePick():'')+tabs+staffLink) + (LU.msg&&mine.length?'<div class="ua-note">'+esc(LU.msg)+'</div>':'') + (LU.err&&mine.length?'<div class="ua-note bad">'+esc(LU.err)+'</div>':'') + body +
      (mine.length&&games.length?'<p class="gm-legend">Lineups go public 24 hours before puck drop and lock at puck drop. Suspended players cannot be added.</p>':'');
    LU.msg = LU.err = '';
    if (U.user && !mine.length) {} else if (!U.user) { var lb = $('ua-login'); if (lb) lb.onclick = U.login; }
    wireZone(lineupsPage);
    host.querySelectorAll('[data-lav]').forEach(function (b) { b.onclick = async function () {
      var gid = Number(b.getAttribute('data-lav')), cur = (avail[gid] || {}).positions || [], pp = b.getAttribute('data-lp');
      var next = cur.indexOf(pp) >= 0 ? cur.filter(function (x) { return x !== pp; }) : cur.concat([pp]);
      b.disabled = true;
      var r = await sb.rpc('set_availability', { gid: gid, wants: next, cant: false });
      if (r.error) LU.err = r.error.message;
      lineupsPage();
    }; });
    host.querySelectorAll('[data-lout]').forEach(function (b) { b.onclick = async function () { var r = await sb.rpc('set_availability', { gid: Number(b.getAttribute('data-lout')), wants: [], cant: true }); if (r.error) LU.err = r.error.message; else LU.msg = 'Got it. Your GM can see you\'re out for that game.'; lineupsPage(); }; });
  }

  // ---------- Pro League lineups: players say where they can play, management sets the lines ----------
  var PL = { msg: '', err: '' };
  async function proLineups(el) {
    if (!el) return;
    var q = new URLSearchParams(location.search), wantGame = Number(q.get('game')), wantTeam = Number(q.get('team'));
    var top = function (sub) { return header('UHL · PRO LEAGUE · LINEUPS', 'Can you play?', sub, U.user ? zonePick() : ''); };
    if (!U.user) { el.innerHTML = top('Your upcoming Pro League games and lineups.') + U.loginCard('Lineups', 'Log in with Discord to tell your team which games and positions you can play.'); var lb = $('ua-login'); if (lb) lb.onclick = U.login; return; }
    el.innerHTML = top('Loading your games…');
    var r = await sb.rpc('plg_my_games'), mine = r.data || [];
    var staffR = await sb.rpc('plg_staff_access'), staff = !!staffR.data;
    // games to manage: my teams where I'm owner, GM or AGM, plus (for staff) the game and team from the link
    var manage = mine.filter(function (g) { return ['owner', 'gm', 'agm'].indexOf(g.role) >= 0; }).map(function (g) { return { g: g, team: g.team_id }; });
    if (wantGame && wantTeam && !manage.some(function (m) { return m.g.id === wantGame && m.team === wantTeam; })) {
      var c = await sb.rpc('plg_game_center', { p_game: wantGame }), C = c.data;
      if (C && (staff || (C.mine || []).indexOf(wantTeam) >= 0) && !C.game.finalized_at) {
        var tm0 = {}; C.teams.forEach(function (t) { tm0[t.id] = t; });
        manage.unshift({ g: { id: C.game.id, event: C.event.name, starts_at: C.game.starts_at, home_id: C.game.home_id, away_id: C.game.away_id, home: tm0[C.game.home_id], away: tm0[C.game.away_id], lineup: C.lineups }, team: wantTeam });
      }
    }
    for (var i = 0; i < manage.length; i++) { var av = await sb.rpc('plg_team_availability', { p_game: manage[i].g.id, p_team: manage[i].team }); manage[i].av = av.data || []; }
    var me = U.user.id, main = (U.profile || {}).primary_pos, also = (U.profile || {}).secondary_pos || [];
    var mineCards = mine.map(function (g) {
      var home = g.home_id === g.team_id, opp = home ? g.away : g.home, pos = g.positions, out = pos && !pos.length, locked = Date.now() >= Date.parse(g.starts_at);
      var ln = (g.lineup || []).filter(function (l) { return l.team_id === g.team_id; }), meIn = ln.filter(function (l) { return l.user_id === me; })[0];
      var chips = SLOTS.map(function (pp) { var on = pos ? pos.indexOf(pp) >= 0 : false, tag = pp === main ? 'MAIN' : also.indexOf(pp) >= 0 ? 'ALSO' : '';
        return '<button type="button" class="lu-pos' + (meIn && meIn.pos === pp ? ' in' : on ? ' on' : '') + (tag ? '' : ' extra') + '" data-pav="' + g.id + '" data-pp="' + pp + '" aria-pressed="' + on + '"' + (locked ? ' disabled' : '') + '><b>' + pp + '</b><small>' + (meIn && meIn.pos === pp ? 'IN' : tag || '&nbsp;') + '</small></button>'; }).join('');
      var state = meIn ? '<div class="lu-state ok">Confirmed. You\'re in the lineup at ' + meIn.pos + '.</div>' : out ? '<div class="lu-state off">You said you can\'t make this one. Tap a position if that changes.</div>' : pos ? '<div class="lu-state">You\'re available at ' + esc(pos.join(', ')) + '. Your team will confirm.</div>' : '<div class="lu-state">Tap the positions you can play and your team will confirm.</div>';
      var pub = new Date(Date.parse(g.starts_at) - 864e5);
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp"><span class="lu-vs">' + (home ? 'vs' : 'at') + '</span>' + proCrest(opp, 30) + '<b>' + esc((opp || {}).name || '') + '</b><small>' + esc(timeLabel(g.starts_at)) + ' · ' + esc(g.event) + '</small></span>' +
        '<span class="lu-pick"><span class="ua-lbl">' + (meIn ? 'YOU ARE IN' : 'WHERE CAN YOU PLAY?') + '</span><span class="lu-chips">' + chips + '</span><button type="button" class="ua-link lu-out" data-pout="' + g.id + '"' + (out || locked ? ' disabled' : '') + '>' + (out ? 'Marked out' : 'Can\'t make it?') + '</button></span></div>' +
        (locked ? '<div class="lu-state off">This game has started. Lineups are locked.</div>' : state) + (ln.length ? '<span class="ua-lbl">' + (ln.length === 6 ? 'CONFIRMED LINEUP' : 'LINEUP SO FAR') + '</span>' + slotGrid(ln, me) : '') +
        '<a class="ua-link" href="game.html?league=pro&id=' + g.id + '">Game center</a><p class="lu-lock">Only your team can see these lines until ' + esc(pub.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', hour: 'numeric', minute: '2-digit' })) + ', 24 hours before puck drop. They lock at puck drop.</p></section>';
    }).join('');
    var setCards = manage.map(function (m) {
      var g = m.g, home = g.home_id === m.team, own = home ? g.home : g.away, opp = home ? g.away : g.home, cur = {}, started = Date.now() >= Date.parse(g.starts_at);
      (g.lineup || []).filter(function (l) { return l.team_id === m.team; }).forEach(function (l) { cur[l.pos] = l.user_id; });
      var av = m.av, nIn = av.filter(function (x) { return x.positions.length; }).length, nOut = av.filter(function (x) { return x.answered && !x.positions.length; }).length, nQ = av.filter(function (x) { return !x.answered; }).length;
      var opts = function (pp) {
        var rank = function (x) { return x.positions.indexOf(pp) >= 0 ? 0 : !x.answered ? (x.primary_pos === pp ? 1 : 2) : x.positions.length ? 2 : 3; };
        return '<option value="">Open</option>' + av.slice().sort(function (a, b) { return rank(a) - rank(b) || String(a.gamertag).localeCompare(String(b.gamertag)); }).map(function (x) {
          var note = x.positions.indexOf(pp) >= 0 ? ' · available' : !x.answered ? ' · not submitted' : x.positions.length ? ' · prefers ' + x.positions.join('/') : ' · unavailable';
          return '<option value="' + x.user_id + '"' + (cur[pp] === x.user_id ? ' selected' : '') + '>' + esc(x.gamertag + ' (' + (x.primary_pos || '?') + ')' + note) + '</option>'; }).join('');
      };
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp">' + proCrest(own, 30) + '<b>' + esc((own || {}).name || '') + '</b><small>' + (home ? 'vs ' : 'at ') + esc((opp || {}).name || '') + ' · ' + esc(timeLabel(g.starts_at)) + '</small></span><span class="lu-count"><span class="ua-badge">' + nIn + ' IN</span><span class="ua-badge off">' + nOut + ' OUT</span><span class="ua-badge off">' + nQ + ' NO ANSWER</span></span></div>' +
        '<div class="lu-set" data-pset="' + g.id + ':' + m.team + '">' + SLOTS.map(function (pp) { return '<label class="lu-sel"><b>' + pp + '</b><select data-pslot="' + pp + '"' + (started && !staff ? ' disabled' : '') + ' aria-label="' + pp + '">' + opts(pp) + '</select></label>'; }).join('') + '</div>' +
        (started && !staff ? '<p class="lu-lock">Locked at puck drop.</p>' : '<div class="ua-actions"><button class="ua-btn small" type="button" data-psave="' + g.id + ':' + m.team + '">Save lineup</button><a class="ua-link" href="game.html?league=pro&id=' + g.id + '">Game center</a><span class="ua-fine" data-pmsg="' + g.id + ':' + m.team + '"></span></div>') + '</section>';
    }).join('');
    el.innerHTML = top('Your upcoming Pro League games, availability and lineups.') + (PL.msg ? '<div class="ua-note">' + esc(PL.msg) + '</div>' : '') + (PL.err ? '<div class="ua-note bad">' + esc(PL.err) + '</div>' : '') +
      (mine.length ? mineCards : '<section class="ua-card"><h2>No Pro League games in the next two weeks</h2><p class="ua-sub" style="margin:0">Once you\'re on a Pro team and its games are scheduled, they show here and you can tell your team where you can play.</p></section>') +
      (setCards ? '<div class="rc-top" id="manage"><span class="rc-tl"><span class="rc-k">MANAGEMENT</span><h1>Set lineups</h1><span class="rc-sub">One player per position. Your team sees the lines as soon as you save; everyone else 24 hours before puck drop.</span></span></div>' + setCards : '') +
      '<p class="gm-legend">Lineups go public 24 hours before puck drop and lock at puck drop.</p>';
    PL.msg = PL.err = '';
    if (location.hash === '#manage') { var mg = el.querySelector('#manage'); if (mg) mg.scrollIntoView(); }
    var again = function () { proLineups(el); };
    wireZone(again);
    el.querySelectorAll('[data-pav]').forEach(function (b) { b.onclick = async function () {
      var gid = Number(b.getAttribute('data-pav')), g = mine.filter(function (x) { return x.id === gid; })[0], cur = (g && g.positions) || [], pp = b.getAttribute('data-pp');
      var next = cur.indexOf(pp) >= 0 ? cur.filter(function (x) { return x !== pp; }) : cur.concat([pp]);
      b.disabled = true; var res = await sb.rpc('plg_set_availability', { p_game: gid, p_positions: next, p_cant: false }); if (res.error) PL.err = res.error.message; again();
    }; });
    el.querySelectorAll('[data-pout]').forEach(function (b) { b.onclick = async function () { var res = await sb.rpc('plg_set_availability', { p_game: Number(b.getAttribute('data-pout')), p_positions: [], p_cant: true }); if (res.error) PL.err = res.error.message; else PL.msg = 'Got it. Your team can see you\'re out for that game.'; again(); }; });
    el.querySelectorAll('[data-psave]').forEach(function (b) { b.onclick = async function () {
      var key = b.getAttribute('data-psave'), box = el.querySelector('[data-pset="' + key + '"]'), m = el.querySelector('[data-pmsg="' + key + '"]'), slots = {}, seen = {}, dup = '';
      box.querySelectorAll('[data-pslot]').forEach(function (x) { if (!x.value) return; if (seen[x.value]) dup = 'Each player can only fill one spot.'; seen[x.value] = 1; slots[x.getAttribute('data-pslot')] = x.value; });
      if (dup) { m.textContent = dup; return; }
      var ent = manage.filter(function (x) { return x.g.id + ':' + x.team === key; })[0], unavailable = ((ent && ent.av) || []).filter(function (x) { return seen[x.user_id] && x.answered && !x.positions.length; });
      if (unavailable.length && !window.confirm('These players said they can\'t make it: ' + unavailable.map(function (x) { return x.gamertag; }).join(', ') + '. Save this lineup anyway?')) return;
      b.disabled = true; b.textContent = 'Saving...';
      var res = await sb.rpc('plg_set_lineup', { p_game: Number(key.split(':')[0]), p_team: Number(key.split(':')[1]), p_slots: slots });
      if (res.error) { b.disabled = false; b.textContent = 'Save lineup'; m.textContent = res.error.message; return; }
      PL.msg = 'Lineup saved.'; again();
    }; });
  }
  window.UHLProLineups = proLineups;

  // Manager hub: Lineups tab
  var ML = { games: [], av: {}, lines: {}, sel: {}, usage:null,week:null };
  async function mlLoad(M) {
    var tid = M.team;
    if(M.season.is_demo){var dp=window.UHLDemoPreview,d=await dp.get(dp.id(M.season.id),'sixes'),t=dp.object(tid);ML.games=dp.games(d).filter(function(g){return g.status==='scheduled'&&(g.home_id===tid||g.away_id===tid);});ML.av={};ML.lines={};ML.sel={};ML.usage=null;ML.week=null;ML.games.forEach(function(g){var raw=d.data.games.find(function(x){return x.id===dp.object(g.id).local;});ML.av[g.id]=d.data.players.filter(function(p){return p.team===t.local;}).map(function(p){return Object.assign(dp.profile(d,p),dp.availability(d,raw.id,p),{user_id:'demo-'+d.id+'-'+p.id});});ML.lines[g.id]={};dp.lines(d,raw).filter(function(l){return l.team_id===tid;}).forEach(function(l){ML.lines[g.id][l.pos]=l.user_id;});});return;}

    var r = await sb.from('games').select('*').eq('season_id', M.season.id).or('home_id.eq.' + tid + ',away_id.eq.' + tid).gte('starts_at', new Date(Date.now() - 3 * 3600000).toISOString()).in('status', ['scheduled', 'postponed']).order('starts_at').limit(9);
    ML.games = r.data || []; ML.av = {}; ML.lines = {}; ML.sel = {};
    var ids = ML.games.map(function (g) { return g.id; });
    if (ids.length) { var l = await sb.from('game_lineups').select('*').eq('team_id', tid).in('game_id', ids); (l.data || []).forEach(function (x) { (ML.lines[x.game_id] = ML.lines[x.game_id] || {})[x.pos] = x.user_id; }); }
    for (var i = 0; i < ML.games.length; i++) { var a = await sb.rpc('team_availability', { gid: ML.games[i].id, tid: tid }); ML.av[ML.games[i].id] = a.data || []; }
    var ws=(M.compliance||{}).weeks||[];if(!ws.some(function(w){return w.week===ML.week;})){var w=ws.find(function(w){return Date.parse(w.ends_at)>=Date.now();})||ws[ws.length-1];ML.week=w?w.week:null;}ML.usage=null;if(ML.week!=null){var ur=await sb.rpc('uhl_usage',{sid:M.season.id,tid:tid,wk:ML.week});ML.usage=ur.data||null;}
  }
  // Who's available: players down the side, upcoming games across
  function mlGrid(M) {
    if (ML.games.length < 1) return '';
    var order = { LW: 0, C: 1, RW: 2, LD: 3, RD: 4, G: 5 }, ppl = {};
    ML.games.forEach(function (g) { (ML.av[g.id] || []).forEach(function (x) { if (!ppl[x.user_id]) ppl[x.user_id] = x; }); });
    var list = Object.keys(ppl).map(function (k) { return ppl[k]; }).sort(function (a, b) { return ((order[a.primary_pos] != null ? order[a.primary_pos] : 9) - (order[b.primary_pos] != null ? order[b.primary_pos] : 9)) || (a.gamertag || '').localeCompare(b.gamertag || ''); });
    var head = ML.games.map(function (g) { var home = g.home_id === M.team, opp = M.by[home ? g.away_id : g.home_id] || {}, d = new Date(g.starts_at);
      return '<th><span>' + esc(d.toLocaleDateString(undefined, { timeZone: zone(), weekday: 'short' })) + ' ' + esc(d.toLocaleDateString(undefined, { timeZone: zone(), month: 'numeric', day: 'numeric' })) + '</span><small>' + (home ? 'vs ' : '@ ') + esc(opp.abbr || '') + '</small></th>'; }).join('');
    var rows = list.map(function (p) {
      return '<tr><th scope="row">' + esc(window.UHLLive.displayName(p, p.user_id, false)) + '<small>' + esc(p.primary_pos || '') + '</small></th>' + ML.games.map(function (g) {
        var x = (ML.av[g.id] || []).filter(function (y) { return y.user_id === p.user_id; })[0], inPos = null, cur = ML.lines[g.id] || {};
        Object.keys(cur).forEach(function (k) { if (cur[k] === p.user_id) inPos = k; });
        if (!x) return '<td class="lu-g-na">·</td>';
        if (x.suspended) return '<td class="lu-g-out" title="' + esc(x.suspended) + '">SUSP</td>';
        if (inPos) return '<td class="lu-g-in" title="In the lineup">' + inPos + ' ✓</td>';
        if (x.positions.length) return '<td class="lu-g-yes">' + esc(x.positions.join(' ')) + '</td>';
        if (x.answered) return '<td class="lu-g-out">OUT</td>';
        return '<td class="lu-g-na">?</td>';
      }).join('') + '</tr>';
    }).join('');
    var cover = '<tr class="lu-g-cover"><th scope="row">Spots covered</th>' + ML.games.map(function (g) {
      var av = ML.av[g.id] || [], miss = SLOTS.filter(function (pp) { return !av.some(function (x) { return !x.suspended && x.positions.indexOf(pp) >= 0; }); });
      return '<td class="' + (miss.length ? 'lu-g-miss' : 'lu-g-full') + '" title="' + (miss.length ? 'Nobody marked ' + miss.join(', ') : 'Someone marked every spot') + '">' + (miss.length ? 'Need ' + esc(miss.join(' ')) : 'All 6') + '</td>';
    }).join('') + '</tr>';
    return '<section class="ua-card"><div class="ua-status"><h2>Who\'s available</h2><span class="ua-fine" style="margin-left:auto">Positions they marked · ✓ in your lineup · OUT can\'t play · ? no answer</span></div><div class="lu-g-wrap"><table class="lu-g"><thead><tr><th></th>' + head + '</tr></thead><tbody>' + rows + cover + '</tbody></table></div></section>';
  }
  function mlView(M) {
    var ws=(M.compliance||{}).weeks||[],u=ML.usage||{},rows=u.rows||[];var tally=ws.length?'<section class="ua-card"><div class="ua-status"><h2>Weekly player tally</h2><select id="ml-week" style="margin-left:auto">'+ws.map(function(w){return '<option value="'+w.week+'"'+(w.week===ML.week?' selected':'')+'>Week '+w.week+'</option>';}).join('')+'</select></div><p class="ua-fine">Planning may exceed the weekly limit. Resolve warnings before games; actual appearances are counted from reported box scores.</p><div class="lg-tw"><table class="lg-table"><thead><tr><th>Player</th><th>Status</th><th>Played</th><th>Scheduled</th><th>Total / Max</th><th>Season GP</th><th>Review</th></tr></thead><tbody>'+rows.map(function(r){var n=r.played+r.upcoming,bad=n>r.max;return '<tr><td>'+esc(r.name)+'</td><td>'+esc(r.status==='camp'?'ECU':r.status)+'</td><td>'+r.played+'</td><td>'+r.upcoming+'</td><td><strong'+(bad?' style="color:#db4c4c"':'')+'>'+n+' / '+r.max+'</strong></td><td>'+r.season_gp+'</td><td>'+esc(bad?'Over maximum':r.exempt?'Minimum exempt':n<r.min?'Below minimum':'OK')+'</td></tr>';}).join('')+'</tbody></table></div></section>':'';
    if (!ML.games.length) return tally+'<section class="ua-card"><h2>No upcoming games</h2><p class="ua-sub" style="margin:0">Lineups open here for each game once the schedule is out. Players mark where they can play on the <a class="ua-link" href="lineups.html">Lineups</a> page.</p></section>';
    return tally+(M.season.is_demo?'<p class="ua-fine">Demo mode: select any fictional roster player, edit availability on the Lineups page, and save lines for tutorial recordings. Dates do not lock scheduled demo games; no messages are sent.</p><div class="ua-actions"><a class="ua-btn ghost" href="lineups.html?season='+encodeURIComponent(M.season.id)+'">Preview player availability</a></div>':'')+mlGrid(M)+'<p class="ua-fine" style="margin:0">Tap a name under a spot to slot them in, or pick anyone from the dropdown, including players who have not answered. Players marked unavailable can be selected after confirmation. Your team sees the lines as soon as you save; other teams see them 24 hours before puck drop. Lineups lock at puck drop.</p>' + ML.games.map(function (g) {
      var home = g.home_id === M.team, opp = M.by[home ? g.away_id : g.home_id] || {}, av = ML.av[g.id] || [], cur = ML.lines[g.id] || {}, started = !M.season.is_demo&&Date.now() >= new Date(g.starts_at).getTime();
      var nIn = av.filter(function (x) { return x.positions.length; }).length, nOut = av.filter(function (x) { return x.answered && !x.positions.length; }).length, nQ = av.filter(function (x) { return !x.answered; }).length;
      var opts = function (pp) {
        var rank = function (x) { return x.suspended ? 4 : x.positions.indexOf(pp) >= 0 ? 0 : !x.answered ? (x.primary_pos === pp ? 1 : 2) : x.positions.length ? 2 : 3; };
        return '<option value="">Open</option>' + av.slice().sort(function (a, b) { return rank(a) - rank(b) || (a.gamertag || '').localeCompare(b.gamertag || ''); }).map(function (x) {
          var note = x.suspended ? ' · ' + x.suspended : x.positions.indexOf(pp) >= 0 ? ' · available' : !x.answered ? ' · not submitted (manual)' : x.positions.length ? ' · prefers ' + x.positions.join('/') : ' · unavailable (override)';
          return '<option value="' + x.user_id + '"' + (cur[pp] === x.user_id ? ' selected' : '') + (x.suspended ? ' disabled' : '') + '>' + esc((window.UHLLive.displayName(x,x.user_id||x.id,false)) + ' (' + (x.primary_pos || '?') + ')' + note) + '</option>'; }).join('');
      };
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp"><span class="lu-vs">' + (home ? 'vs' : 'at') + '</span>' + logo(opp.name, 30) + '<b>' + esc(opp.name || '') + '</b><small>' + esc(timeLabel(g.starts_at)) + '</small></span><span class="lu-count"><span class="ua-badge">' + nIn + ' IN</span><span class="ua-badge off">' + nOut + ' OUT</span><span class="ua-badge off">' + nQ + ' NO ANSWER</span></span></div>' +
        '<div class="lu-set" data-lset="' + g.id + '">' + SLOTS.map(function (pp) {
          var here = av.filter(function (x) { return !x.suspended && x.positions.indexOf(pp) >= 0; }).sort(function (a, b) { return (a.primary_pos === pp ? 0 : 1) - (b.primary_pos === pp ? 0 : 1) || (a.gamertag || '').localeCompare(b.gamertag || ''); });
          var chips = here.length ? here.map(function (x) { return '<button type="button" class="lu-av' + (cur[pp] === x.user_id ? ' on' : '') + '" data-lav-pick="' + x.user_id + '"' + (started ? ' disabled' : '') + ' title="Available at ' + esc(x.positions.join(', ')) + '">' + esc(window.UHLLive.displayName(x, x.user_id, false)) + '</button>'; }).join('') : '<span class="lu-none">No one marked ' + pp + '</span>';
          return '<div class="lu-cell' + (cur[pp] ? ' on' : '') + '" data-lcell="' + pp + '"><label class="lu-sel"><b>' + pp + '</b><select data-lslot="' + pp + '"' + (started ? ' disabled' : '') + ' aria-label="' + pp + '">' + opts(pp) + '</select></label><div class="lu-avs">' + chips + '</div></div>'; }).join('') + '</div>' +
        (started ? '<p class="lu-lock">Locked at puck drop.</p>' : '<div class="ua-actions"><button class="ua-btn small" type="button" data-lsave="' + g.id + '">Save lineup</button><span class="ua-fine" data-lmsg="' + g.id + '"></span></div>') + '</section>';
    }).join('');
  }
  function mlWire(host, M, ctx) {
    host.querySelectorAll('[data-lset]').forEach(function (box) {
      function sync() { box.querySelectorAll('[data-lcell]').forEach(function (c) { var v = c.querySelector('select').value; c.classList.toggle('on', !!v); c.querySelectorAll('[data-lav-pick]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-lav-pick') === v); b.classList.toggle('used', b.getAttribute('data-lav-pick') !== v && Array.prototype.some.call(box.querySelectorAll('[data-lslot]'), function (s) { return s.value === b.getAttribute('data-lav-pick'); })); }); }); }
      box.querySelectorAll('[data-lav-pick]').forEach(function (b) { b.onclick = function () {
        var cell = b.closest('[data-lcell]'), sel = cell.querySelector('select'), id = b.getAttribute('data-lav-pick');
        if (sel.value === id) sel.value = ''; else { box.querySelectorAll('[data-lslot]').forEach(function (s) { if (s.value === id) s.value = ''; }); sel.value = id; }
        sync(); }; });
      box.querySelectorAll('[data-lslot]').forEach(function (s) { s.onchange = function () { if (s.value) box.querySelectorAll('[data-lslot]').forEach(function (o) { if (o !== s && o.value === s.value) o.value = ''; }); sync(); }; });
      sync();
    });
    var wk=host.querySelector('#ml-week');if(wk)wk.onchange=async function(){ML.week=Number(this.value);await ctx.reload();};
    host.querySelectorAll('[data-lsave]').forEach(function (b) { b.onclick = async function () {
      var gid = M.season.is_demo?b.getAttribute('data-lsave'):Number(b.getAttribute('data-lsave')), box = host.querySelector('[data-lset="' + gid + '"]'), slots = {}, seen = {}, dup = '';
      box.querySelectorAll('[data-lslot]').forEach(function (s) { if (!s.value) return; if (seen[s.value]) dup = 'Each player can only fill one spot.'; seen[s.value] = 1; slots[s.getAttribute('data-lslot')] = s.value; });
      var m = host.querySelector('[data-lmsg="' + gid + '"]');
      if (dup) { m.textContent = dup; return; }
      var unavailable=(ML.av[gid]||[]).filter(function(x){return seen[x.user_id]&&x.answered&&!x.positions.length;});
      if(unavailable.length&&!window.confirm('The following players marked themselves unavailable: '+unavailable.map(function(x){return window.UHLLive.displayName(x,x.user_id||x.id,false);}).join(', ')+'. Save this lineup anyway?'))return;
      b.disabled = true; b.textContent = 'Saving...';
      var r;if(M.season.is_demo){var dp=window.UHLDemoPreview,local={};Object.keys(slots).forEach(function(pos){local[pos]=dp.object(slots[pos]).local;});r=await sb.rpc('uhl_demo_set_lineup',{p_id:dp.id(M.season.id),p_game:dp.object(gid).local,p_team:dp.object(M.team).local,p_slots:local});}else r=await sb.rpc('set_lineup', { gid: gid, tid: M.team, slots: slots });
      if (r.error) { b.disabled = false; b.textContent = 'Save lineup'; m.textContent = r.error.message; return; }
      M.msg = M.season.is_demo?'Demo lineup saved. No player notification sent.':M.season.is_test ? 'Test lineup saved. No player notification sent.' : 'Lineup saved. Players added got a notification.'; await ctx.reload();
    }; });
  }
  window.UHLManagerTabs = (window.UHLManagerTabs || []).concat([{ id: 'lineups', label: 'Lineups', load: mlLoad, view: mlView, wire: mlWire }]);

  // ---------- Staff: Schedule creator ----------
  var SC = { s: null, teams: [], games: [], week: '', edit: null, add: false, msg: '', err: '' };
  async function scLoad() {
    var sid = U.staff && U.staff.season; if (!sid) return;
    var r = await Promise.all([
      sb.from('seasons').select('*').eq('id', sid).maybeSingle(),
      sb.from('teams').select('id, name, abbr, active').eq('season_id', sid).order('name'),
      fetchAll(function () { return sb.from('games').select('*').eq('season_id', sid).order('starts_at').order('id'); })
    ]);
    SC.s = r[0].data; SC.teams = r[1].data || []; SC.games = r[2];
    G.sid = null; // public pages reload after edits
  }
  function conflicts(games) {
    var seen = {}, bad = {};
    games.forEach(function (g) { if (g.status === 'cancelled') return; [g.home_id, g.away_id].forEach(function (t) { var k = g.starts_at + '|' + t; if (seen[k]) { bad[g.id] = bad[seen[k]] = true; } else seen[k] = g.id; }); });
    return bad;
  }
  function teamOpts(sel) { return SC.teams.filter(function (t) { return t.active !== false || String(t.id) === String(sel); }).map(function (t) { return '<option value="' + t.id + '"' + (String(t.id) === String(sel) ? ' selected' : '') + '>' + esc(t.abbr + ' · ' + t.name) + '</option>'; }).join(''); }
  function gameEditor(g) {
    var d = g ? etDate(g.starts_at) : (SC.s.start_date || ''), t = g ? etTime(g.starts_at) : ((SC.s.game_times || [])[0] || '21:00');
    var times = Array.from(new Set((SC.s.game_times || []).concat([t]))).sort();
    return '<div class="sc-edit" data-sced="' + (g ? g.id : 'new') + '"><div class="sc-egrid">' +
      '<div class="ua-field"><label>Date (ET)</label><input type="date" data-f="d" value="' + esc(d) + '"></div>' +
      '<div class="ua-field"><label>Time (ET)</label><select data-f="t">' + times.map(function (x) { return '<option value="' + x + '"' + (x === t ? ' selected' : '') + '>' + t12(x) + '</option>'; }).join('') + '<option value="other">Other time...</option></select><input type="text" data-f="t2" placeholder="e.g. 22:30" hidden></div>' +
      '<div class="ua-field"><label>Away</label><select data-f="a">' + teamOpts(g ? g.away_id : '') + '</select></div>' +
      '<div class="ua-field"><label>Home</label><select data-f="h">' + teamOpts(g ? g.home_id : (SC.teams[1] || {}).id) + '</select></div>' +
      (g && g.status !== 'final' ? '<div class="ua-field"><label>Status</label><select data-f="st">' + [['scheduled', 'Scheduled'], ['postponed', 'Postponed'], ['cancelled', 'Cancelled']].map(function (o) { return '<option value="' + o[0] + '"' + (g.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' : '') +
      (g && g.kind === 'playoff' ? '<input type="hidden" data-f="k" value="playoff">' : '<div class="ua-field"><label>Type</label><select data-f="k">' + [['regular', 'Regular season'], ['preseason', 'Preseason']].map(function (o) { return '<option value="' + o[0] + '"' + ((g ? g.kind : SC.addKind || 'regular') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>') +
      '<div class="ua-field"><label>Week</label><input type="text" inputmode="numeric" data-f="w" value="' + esc(g && g.week ? g.week : '') + '" placeholder="Regular season only"></div>' +
      '<div class="ua-field sc-wide"><label>Note (public, optional)</label><input type="text" data-f="n" maxlength="300" value="' + esc(g && g.note ? g.note : '') + '" placeholder="e.g. Moved for the holiday"></div></div>' +
      '<div class="ua-actions"><button class="ua-btn small" type="button" data-scsave="' + (g ? g.id : 'new') + '">' + (g ? 'Save game' : 'Add game') + '</button><button class="ua-btn ghost small" type="button" data-sccancel>Cancel</button>' + (g ? '<button class="ua-btn ghost small ss-del" type="button" data-scdel="' + g.id + '">Delete game</button>' : '') + '</div></div>';
  }
  function scRender(el, rerender) {
    var s = SC.s;
    if (!s) { el.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">Pick a season at the top first.</p></section>'; return; }
    var active = SC.teams.filter(function (t) { return t.active !== false; }), n = active.length, slots = (s.game_nights || []).length * (s.game_times || []).length;
    var reg = SC.games.filter(function (g) { return g.kind === 'regular'; }), played = reg.filter(function (g) { return g.status === 'final' || g.reported_at; }).length;
    var bad = conflicts(SC.games), nBad = Object.keys(bad).length;
    var weeks = Number(s.weeks || 8), perTeam = n % 2 ? Math.round(slots * (n - 1) / n) : slots;
    var weekList = Array.from(new Set(SC.games.map(function (g) { return g.week; }).filter(Boolean))).sort(function (a, b) { return a - b; });
    var pre = SC.games.filter(function (g) { return g.kind === 'preseason'; });
    var list = SC.games.filter(function (g) { return !SC.week || (SC.week === 'bad' ? bad[g.id] : SC.week === 'pre' ? g.kind === 'preseason' : String(g.week) === SC.week && g.kind !== 'preseason'); });
    var days = [], by = {}; list.forEach(function (g) { var k = etDate(g.starts_at); if (!by[k]) { by[k] = []; days.push(k); } by[k].push(g); });
    var tm = {}; SC.teams.forEach(function (t) { tm[t.id] = t; });
    var lead = LEAD.indexOf(U.role) >= 0;
    el.innerHTML = (SC.msg ? '<div class="ua-note">' + esc(SC.msg) + '</div>' : '') + (SC.err ? '<div class="ua-note bad">' + esc(SC.err) + '</div>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>Build the ' + esc(s.name) + ' schedule</h2>' + (s.is_test ? '<span class="ua-badge off">TEST</span>' : '') + '</div>' +
        '<p class="ua-sub" style="margin-top:-8px">Every team plays in every time slot, every game night, rotating opponents round by round. Nights and times come from the season: <strong>' + esc(nightsText(s) || 'not set') + '</strong>. <button type="button" class="ua-link sc-go" data-sgo="season">Change them in Season creator</button></p>' +
        '<div class="ua-grid3"><div class="ua-field"><label for="sc-start">First game night</label><input type="date" id="sc-start" value="' + esc(s.start_date || '') + '"></div><div class="ua-field"><label for="sc-weeks">Weeks</label><input type="text" inputmode="numeric" id="sc-weeks" value="' + weeks + '"></div>' +
        '<div class="ua-field"><span class="ua-lbl">What you get</span><p class="ua-fine" style="margin:6px 0 0" id="sc-calc">' + n + ' active teams · ' + perTeam + ' games per team a week · about ' + (weeks * slots * Math.floor(n / 2)) + ' games' + (n % 2 ? ' · odd team count, one team sits each slot' : '') + '</p></div></div>' +
        (n < 2 ? '<div class="ua-note bad">Add at least two teams in Season creator first.</div>' : '') +
        '<div class="ua-actions">' + (lead ? (reg.length ? '<button class="ua-btn" type="button" id="sc-rebuild">Rebuild unplayed games</button><button class="ua-btn ghost" type="button" id="sc-clear">Clear unplayed games</button>' : '<button class="ua-btn" type="button" id="sc-gen"' + (n < 2 ? ' disabled' : '') + '>Generate schedule</button>') : '<span class="ua-fine">Only leadership can build the schedule.</span>') + '</div>' +
        (reg.length ? '<p class="ua-fine" style="margin:0">Rebuild keeps every game already played or reported (' + played + ' so far) and refills the rest from the dates above. Use it after adding or retiring a team.</p>' : '') + '</section>' +
      (n >= 2 ? '<section class="ua-card"><div class="ua-status"><h2>Preseason</h2><span class="ua-fine" style="margin-left:auto">' + pre.length + ' preseason game' + (pre.length === 1 ? '' : 's') + '</span></div>' +
        '<p class="ua-sub" style="margin-top:-8px">A few warm up games before the regular season, with the same teams and rosters. Lineups, game day, results and box scores work as usual, and roster moves carry straight into the season. Preseason has its own standings and stats and never counts toward the regular season, playoff seeding, weekly player limits or careers.</p>' +
        '<div class="ua-grid3"><div class="ua-field"><label for="sc-pday">Preseason night (ET)</label><input type="date" id="sc-pday" value="' + esc(SC.pday || '') + '"></div><div class="ua-field"><span class="ua-lbl">Time slots</span><div class="ua-chips" id="sc-pslots">' + (s.game_times || ['21:00']).map(function (x, i) { return '<label class="ua-chip"><input type="checkbox" value="' + x + '"' + (i === 0 ? ' checked' : '') + '><span>' + t12(x) + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="ua-field"><span class="ua-lbl">What you get</span><p class="ua-fine" style="margin:6px 0 0">Every team plays once in each slot you tick, against a different opponent each time' + (n % 2 ? '; with ' + n + ' teams one team sits each slot' : '') + '.</p></div></div>' +
        '<div class="ua-actions"><button class="ua-btn" type="button" id="sc-pre"' + (lead ? '' : ' disabled') + '>Add preseason night</button><button class="ua-btn ghost" type="button" id="sc-preone">Add one preseason game</button></div></section>' : '') +
      (SC.games.length ? '<section class="ua-card"><div class="ua-status"><h2>Publish</h2><span class="ua-badge' + (s.schedule_published ? '' : ' off') + '" style="margin-left:auto">' + (s.schedule_published ? 'PUBLISHED' : 'NOT PUBLISHED') + '</span></div><p class="ua-sub" style="margin:0">' + (s.schedule_published ? 'Everyone can see the schedule, scores and standings' + (s.is_test ? ' (staff only, since this is a test season)' : '') + '.' : 'Only staff and team management can see it right now. Check it over, fix any conflicts, then publish.') + '</p>' +
        (lead ? '<div class="ua-actions"><button class="ua-btn' + (s.schedule_published ? ' ghost' : '') + '" type="button" id="sc-pub">' + (s.schedule_published ? 'Unpublish' : 'Publish schedule') + '</button><a class="ua-btn ghost" href="schedule.html" target="_blank" rel="noopener">View public page</a></div>' : '') + '</section>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>Games</h2><span class="ua-fine" style="margin-left:auto">' + SC.games.length + ' games' + (nBad ? ' · <b class="sc-bad">' + nBad + ' in conflict</b>' : '') + '</span></div>' +
        '<div class="ss-add"><select id="sc-week" aria-label="Week"><option value="">All weeks</option>' + (pre.length ? '<option value="pre"' + (SC.week === 'pre' ? ' selected' : '') + '>Preseason</option>' : '') + (nBad ? '<option value="bad"' + (SC.week === 'bad' ? ' selected' : '') + '>Conflicts only</option>' : '') + weekList.map(function (w) { return '<option value="' + w + '"' + (String(w) === SC.week ? ' selected' : '') + '>Week ' + w + '</option>'; }).join('') + '</select><button class="ua-btn ghost small" type="button" id="sc-addbtn">Add a game</button></div>' +
        (SC.add ? gameEditor(null) : '') +
        (days.length ? days.map(function (k) { return '<div class="sc-day"><span class="ua-lbl">' + esc(etDay(by[k][0].starts_at).toUpperCase()) + '</span>' + by[k].map(function (g) {
          var h = tm[g.home_id] || {}, a = tm[g.away_id] || {};
          return '<div class="sc-g' + (bad[g.id] ? ' bad' : '') + (g.status === 'cancelled' ? ' off' : '') + '"><span class="sc-t">' + t12(etTime(g.starts_at)) + '</span><span class="sc-m">' + logo(a.name, 22) + '<b>' + esc(a.abbr || '?') + '</b>' + (g.status === 'final' ? ' ' + g.away_score : '') + ' <i>at</i> ' + logo(h.name, 22) + '<b>' + esc(h.abbr || '?') + '</b>' + (g.status === 'final' ? ' ' + g.home_score : '') + '</span>' +
            '<span class="sc-s">' + (bad[g.id] ? '<span class="ua-badge warn">CONFLICT</span>' : '') + (g.status !== 'scheduled' ? '<span class="ua-badge off">' + g.status.toUpperCase() + '</span>' : '') + (g.kind === 'preseason' ? '<span class="ua-badge pre">PRESEASON</span>' : g.kind === 'playoff' ? '<span class="ua-badge">PLAYOFFS</span>' : g.week ? '<small>W' + g.week + '</small>' : '') + '<button class="ua-btn ghost small" type="button" data-sce="' + g.id + '">Edit</button></span></div>' + (SC.edit === g.id ? gameEditor(g) : '');
        }).join('') + '</div>'; }).join('') : '<p class="ua-sub" style="margin:0">' + (SC.games.length ? 'No games in that week.' : 'No games yet. Generate the schedule above, or add games one at a time.') + '</p>') + '</section>';
    SC.msg = SC.err = '';
    var done = async function (r, ok) { if (r.error) SC.err = r.error.message; else SC.msg = typeof ok === 'function' ? ok(r.data) : ok; await scLoad(); rerender(); };
    var sure = function (b, t) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; b.textContent = t; return false; };
    var vals = function () { return { d: $('sc-start').value, w: Number(($('sc-weeks').value || '').replace(/\D/g, '')) }; };
    var calc = function () { var w = vals().w || 0; var c = $('sc-calc'); if (c) c.textContent = n + ' active teams · ' + perTeam + ' games per team a week · about ' + (w * slots * Math.floor(n / 2)) + ' games' + (n % 2 ? ' · odd team count, one team sits each slot' : ''); };
    if ($('sc-weeks')) $('sc-weeks').oninput = calc;
    el.querySelectorAll('[data-sgo]').forEach(function (b) { b.onclick = function () { if (window.UHLStaffGo) window.UHLStaffGo(b.getAttribute('data-sgo')); }; });
    var gen = $('sc-gen'); if (gen) gen.onclick = async function () { var v = vals(); if (!v.d) { SC.err = 'Pick the first game night.'; return rerender(); } gen.disabled = true; gen.textContent = 'Building...'; done(await sb.rpc('generate_schedule', { sid: s.id, first_day: v.d, nweeks: v.w, rebuild: false }), function (n2) { return n2 + ' games built. Check them over, then publish.'; }); };
    var rb = $('sc-rebuild'); if (rb) rb.onclick = async function () { if (!sure(rb, 'Tap again: replaces every unplayed game')) return; var v = vals(); rb.disabled = true; done(await sb.rpc('generate_schedule', { sid: s.id, first_day: v.d, nweeks: v.w, rebuild: true }), function (n2) { return 'Rebuilt: ' + n2 + ' unplayed games made. Played games were kept.'; }); };
    var cl = $('sc-clear'); if (cl) cl.onclick = async function () { if (!sure(cl, 'Tap again: deletes every unplayed game')) return; done(await sb.rpc('clear_schedule', { sid: s.id }), function (n2) { return n2 + ' unplayed games removed.'; }); };
    var pb = $('sc-pub'); if (pb) pb.onclick = async function () { done(await sb.from('seasons').update({ schedule_published: !s.schedule_published }).eq('id', s.id), s.schedule_published ? 'Unpublished. Only staff and management can see it now.' : 'Published. The schedule, standings and stats pages are live.'); };
    var wk = $('sc-week'); if (wk) wk.onchange = function () { SC.week = wk.value; rerender(); };
    var ab = $('sc-addbtn'); if (ab) ab.onclick = function () { SC.add = !SC.add; SC.addKind = 'regular'; SC.edit = null; rerender(); };
    var p1 = $('sc-preone'); if (p1) p1.onclick = function () { SC.add = true; SC.addKind = 'preseason'; SC.edit = null; rerender(); var e = el.querySelector('[data-sced="new"]'); if (e) e.scrollIntoView({ block: 'center' }); };
    var pd = $('sc-pday'); if (pd) pd.onchange = function () { SC.pday = pd.value; };
    var pb2 = $('sc-pre'); if (pb2) pb2.onclick = async function () {
      var day = $('sc-pday').value, picks = Array.prototype.map.call(el.querySelectorAll('#sc-pslots input:checked'), function (c) { return c.value; });
      if (!day || !picks.length) { SC.err = 'Pick a date and at least one time slot.'; return rerender(); }
      // circle method round robin; each new preseason slot takes the next round, so opponents rotate
      var ids = active.map(function (t) { return t.id; }); if (ids.length % 2) ids.push(null);
      var rounds = ids.length - 1, start = Math.round(pre.length / Math.floor(active.length / 2)) || 0, made = 0, err = null;
      pb2.disabled = true; pb2.textContent = 'Adding...';
      for (var i = 0; i < picks.length && !err; i++) {
        var r0 = (start + i) % rounds, arr = [ids[0]].concat(ids.slice(1).slice(r0).concat(ids.slice(1).slice(0, r0)));
        for (var j = 0; j < arr.length / 2 && !err; j++) {
          var x = arr[j], y = arr[arr.length - 1 - j]; if (x == null || y == null) continue;
          var home = (r0 + j) % 2 ? x : y, away = home === x ? y : x;
          var res = await sb.rpc('save_game', { gid: null, sid: s.id, d: day, t: picks[i], home: home, away: away, st: 'scheduled', k: 'preseason', wk: null, msg: null });
          if (res.error) err = res.error; else made++;
        }
      }
      done(err ? { error: err } : { data: made }, function (n2) { return n2 + ' preseason games added for ' + etDay(day + 'T17:00:00Z') + '.'; });
    };
    el.querySelectorAll('[data-sce]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-sce')); SC.edit = SC.edit === id ? null : id; SC.add = false; rerender(); }; });
    el.querySelectorAll('[data-sccancel]').forEach(function (b) { b.onclick = function () { SC.edit = null; SC.add = false; rerender(); }; });
    el.querySelectorAll('[data-sced] [data-f=t]').forEach(function (s2) { s2.onchange = function () { s2.parentNode.querySelector('[data-f=t2]').hidden = s2.value !== 'other'; }; });
    el.querySelectorAll('[data-scsave]').forEach(function (b) { b.onclick = async function () {
      var box = b.closest('[data-sced]'), f = function (k) { var i = box.querySelector('[data-f=' + k + ']'); return i ? i.value.trim() : ''; };
      var t = f('t') === 'other' ? f('t2') : f('t'), id = b.getAttribute('data-scsave'), wv = f('w').replace(/\D/g, '');
      b.disabled = true;
      var r = await sb.rpc('save_game', { gid: id === 'new' ? null : Number(id), sid: s.id, d: f('d'), t: t, home: Number(f('h')), away: Number(f('a')), st: f('st') || 'scheduled', k: f('k') || 'regular', wk: wv && f('k') !== 'preseason' ? Number(wv) : null, msg: f('n') || null });
      if (!r.error) { SC.edit = null; SC.add = false; }
      done(r, id === 'new' ? 'Game added.' : 'Game saved.' + (s.schedule_published && !s.is_test ? ' Both teams were notified if the time or status changed.' : ''));
    }; });
    el.querySelectorAll('[data-scdel]').forEach(function (b) { b.onclick = async function () { if (!sure(b, 'Tap again to delete')) return; var r = await sb.rpc('delete_game', { gid: Number(b.getAttribute('data-scdel')) }); if (!r.error) SC.edit = null; done(r, 'Game deleted.'); }; });
  }

  // ---------- Staff: Playoffs and bracket ----------
  var PO = { s: null, teams: {}, tlist: [], series: [], games: [], msg: '', err: '', edit: null };
  async function poLoad() {
    var sid = U.staff && U.staff.season; if (!sid) return;
    var r = await Promise.all([
      sb.from('seasons').select('*').eq('id', sid).maybeSingle(),
      sb.from('teams').select('id, name, abbr, active').eq('season_id', sid).order('name'),
      sb.from('playoff_series').select('*').eq('season_id', sid).order('round').order('slot'),
      sb.from('games').select('*').eq('season_id', sid).eq('kind', 'playoff').order('starts_at')
    ]);
    PO.s = r[0].data; PO.tlist = r[1].data || []; PO.teams = {}; PO.tlist.forEach(function (t) { PO.teams[t.id] = t; });
    PO.series = r[2].data || []; PO.games = r[3].data || []; G.sid = null;
  }
  function poRender(el, rerender) {
    var s = PO.s, tm = PO.teams, lead = LEAD.indexOf(U.role) >= 0;
    if (!s) { el.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">Pick a season at the top first.</p></section>'; return; }
    var total = PO.series.filter(function (x) { return x.round === 1; }).length * 2, played = PO.games.filter(function (g) { return g.status === 'final'; }).length;
    var nAct = PO.tlist.filter(function (t) { return t.active !== false; }).length;
    var opt = function (sel) { return PO.tlist.map(function (t) { return '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.abbr + ' · ' + t.name) + '</option>'; }).join(''); };
    var rounds = Math.max(1, Math.round(Math.log(Math.max(2, total)) / Math.LN2));
    el.innerHTML = (PO.msg ? '<div class="ua-note">' + esc(PO.msg) + '</div>' : '') + (PO.err ? '<div class="ua-note bad">' + esc(PO.err) + '</div>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>Build the bracket</h2>' + (s.is_test ? '<span class="ua-badge off">TEST</span>' : '') + '</div><p class="ua-sub" style="margin-top:-8px">Seeds come straight from the regular season standings (points, then regulation wins, goal difference and goals for). 1 plays the lowest seed, and 1 and 2 can only meet in the final. Winners move on by themselves as results come in.</p>' +
        '<div class="ua-grid3"><div class="ua-field"><label for="po-n">Playoff teams</label><select id="po-n">' + [2, 4, 8, 16].map(function (n) { return '<option' + (n === (total || s.playoff_teams) ? ' selected' : '') + (n > nAct ? ' disabled' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><label for="po-bo">Each series</label><select id="po-bo">' + [1, 3, 5, 7].map(function (n) { return '<option value="' + n + '"' + (n === s.series_length ? ' selected' : '') + '>' + (n === 1 ? 'Single game' : 'Best of ' + n) + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><span class="ua-lbl">Right now</span><p class="ua-fine" style="margin:6px 0 0">' + (PO.series.length ? total + ' teams · ' + PO.games.length + ' playoff games scheduled · ' + played + ' played' : 'No bracket yet') + '</p></div></div>' +
        (lead ? '<div class="ua-actions"><button class="ua-btn" type="button" id="po-build">' + (PO.series.length ? 'Rebuild from standings' : 'Build bracket from standings') + '</button>' + (PO.series.length ? '<button class="ua-btn ghost" type="button" id="po-clear">Clear bracket</button>' : '') + '</div>' : '<p class="ua-fine">Only leadership can build the bracket.</p>') + '</section>' +
      (PO.series.length ? '<section class="ua-card"><div class="ua-status"><h2>Publish</h2><span class="ua-badge' + (s.playoffs_published ? '' : ' off') + '" style="margin-left:auto">' + (s.playoffs_published ? 'PUBLISHED' : 'NOT PUBLISHED') + '</span></div><p class="ua-sub" style="margin:0">' + (s.playoffs_published ? 'The bracket and playoff games are public on Standings and the Schedule.' : 'Only staff and management can see the bracket. Schedule the games, then publish.') + '</p>' + (lead ? '<div class="ua-actions"><button class="ua-btn' + (s.playoffs_published ? ' ghost' : '') + '" type="button" id="po-pub">' + (s.playoffs_published ? 'Unpublish' : 'Publish bracket') + '</button><a class="ua-btn ghost" href="standings.html#playoffs" target="_blank" rel="noopener">View public bracket</a></div>' : '') + '</section>' +
        '<section class="ua-card"><h2>Bracket</h2>' + bracket(PO.series, tm) + '</section>' +
        '<section class="ua-card"><h2>Series</h2>' + PO.series.map(function (x) {
          var gs = PO.games.filter(function (g) { return g.series_id === x.id; }), started = gs.some(function (g) { return g.status === 'final' || g.reported_at; }), hi = tm[x.high_id] || {}, lo = tm[x.low_id] || {};
          return '<div class="po-s"><div class="gr-top"><span class="sc-t">' + roundName(x.round, rounds) + '</span><span class="sc-m">' + logo(hi.name, 22) + '<b>(' + (x.high_seed || '') + ') ' + esc(hi.abbr || 'TBD') + '</b> ' + x.high_wins + ' <i>vs</i> ' + logo(lo.name, 22) + '<b>(' + (x.low_seed || '') + ') ' + esc(lo.abbr || 'TBD') + '</b> ' + x.low_wins + '</span><span class="sc-s">' + (x.winner_id ? '<span class="ua-badge">' + esc((tm[x.winner_id] || {}).abbr || '') + ' WON</span>' : '') + '<small>' + gs.length + ' games</small>' + (!started && lead ? '<button class="ua-btn ghost small" type="button" data-poe="' + x.id + '">' + (PO.edit === x.id ? 'Close' : 'Edit teams') + '</button>' : '') + '</span></div>' +
            (PO.edit === x.id ? '<div class="sc-edit"><div class="sc-egrid"><div class="ua-field"><label>Higher seed</label><select data-pof="h">' + opt(x.high_id) + '</select></div><div class="ua-field"><label>Seed</label><input type="text" inputmode="numeric" data-pof="hs" value="' + (x.high_seed || '') + '"></div><div class="ua-field"><label>Lower seed</label><select data-pof="l">' + opt(x.low_id) + '</select></div><div class="ua-field"><label>Seed</label><input type="text" inputmode="numeric" data-pof="ls" value="' + (x.low_seed || '') + '"></div></div><div class="ua-actions"><button class="ua-btn small" type="button" data-posave="' + x.id + '">Save series</button></div><p class="ua-fine" style="margin:0">Saving clears this series\' games; schedule them again after.</p></div>' : '') +
            (gs.length ? '<div class="po-g">' + gs.map(function (g) { var h = tm[g.home_id] || {}, a = tm[g.away_id] || {}; return '<a href="game.html?id=' + g.id + '" target="_blank" rel="noopener"><span>' + esc(etLabel(g.starts_at)) + '</span><b>' + esc(a.abbr || '') + (g.status === 'final' ? ' ' + g.away_score : '') + ' at ' + esc(h.abbr || '') + (g.status === 'final' ? ' ' + g.home_score : '') + '</b><small>' + (g.status === 'scheduled' ? esc(g.note || '') : g.status.toUpperCase()) + '</small></a>'; }).join('') + '</div>' : '') +
            (!started && x.high_id && x.low_id && !x.winner_id ? '<div class="ss-add"><input type="date" data-pod="' + x.id + '" value="' + esc(gs.length ? etDate(gs[0].starts_at) : '') + '" aria-label="First game night"><button class="ua-btn ghost small" type="button" data-posch="' + x.id + '">' + (gs.length ? 'Reschedule games' : 'Schedule games') + '</button><span class="ua-fine">Back to back slots on game nights from that date.</span></div>' : '') + '</div>';
        }).join('') + '</section>' : '');
    PO.msg = PO.err = '';
    var done = async function (r, ok) { if (r.error) PO.err = r.error.message; else { PO.msg = typeof ok === 'function' ? ok(r.data) : ok; PO.edit = null; } await poLoad(); rerender(); };
    var sure = function (b, t) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; b.textContent = t; return false; };
    var bb = $('po-build'); if (bb) bb.onclick = async function () { if (PO.series.length && !sure(bb, 'Tap again: replaces the bracket')) return; var bo = Number($('po-bo').value); done(await sb.rpc('build_bracket', { sid: s.id, nteams: Number($('po-n').value), wins: (bo + 1) / 2 }), 'Bracket built from the standings. Schedule each series next.'); };
    var cb = $('po-clear'); if (cb) cb.onclick = async function () { if (!sure(cb, 'Tap again to clear it')) return; done(await sb.rpc('clear_bracket', { sid: s.id }), 'Bracket cleared.'); };
    var pb = $('po-pub'); if (pb) pb.onclick = async function () { done(await sb.from('seasons').update({ playoffs_published: !s.playoffs_published }).eq('id', s.id), s.playoffs_published ? 'Bracket unpublished.' : 'Bracket published.'); };
    el.querySelectorAll('[data-poe]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-poe')); PO.edit = PO.edit === id ? null : id; rerender(); }; });
    el.querySelectorAll('[data-posave]').forEach(function (b) { b.onclick = async function () { var box = b.closest('.sc-edit'), f = function (k) { return box.querySelector('[data-pof=' + k + ']').value; }; done(await sb.rpc('edit_series', { srid: Number(b.getAttribute('data-posave')), high: Number(f('h')), low: Number(f('l')), hseed: Number(f('hs')) || null, lseed: Number(f('ls')) || null }), 'Series saved.'); }; });
    el.querySelectorAll('[data-posch]').forEach(function (b) { b.onclick = async function () { var id = b.getAttribute('data-posch'), d = el.querySelector('[data-pod="' + id + '"]').value; if (!d) { PO.err = 'Pick the first game night.'; return rerender(); } done(await sb.rpc('schedule_series', { srid: Number(id), first_day: d }), function (n) { return n + ' games scheduled. Games that aren\'t needed are cancelled once a team wins.'; }); }; });
  }

  // ---------- Staff: Game results ----------
  var GR = { s: null, games: [], teams: {}, filter: 'attention', edit: null, msg: '', err: '' };
  function needsAttention(g) { var t = new Date(g.starts_at).getTime(); return g.disputed || (g.status === 'scheduled' && Date.now() > t + 90 * 60000); }
  async function grLoad() {
    var sid = U.staff && U.staff.season; if (!sid) return;
    var r = await Promise.all([
      sb.from('seasons').select('id, name, is_test').eq('id', sid).maybeSingle(),
      sb.from('teams').select('id, name, abbr').eq('season_id', sid),
      fetchAll(function () { return sb.from('games').select('*').eq('season_id', sid).order('starts_at').order('id'); })
    ]);
    GR.s = r[0].data; GR.teams = {}; (r[1].data || []).forEach(function (t) { GR.teams[t.id] = t; }); GR.games = r[2];
    var queue=await sb.from('uhl_report_review').select('*').eq('status','pending').order('submitted_at',{ascending:true});GR.reviewError=queue.error&&queue.error.message;GR.reviews=(queue.data||[]).filter(function(x){return GR.games.some(function(g){return g.id===x.game_id;});});GR.count = GR.games.filter(needsAttention).length+(GR.reviews||[]).length; G.sid = null;
  }
  function grRender(el, rerender) {
    if (!GR.s) { el.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">Pick a season at the top first.</p></section>'; return; }
    var now = Date.now(), tm = GR.teams;
    var list = GR.games.filter(function (g) {
      if (GR.filter === 'attention') return needsAttention(g);
      if (GR.filter === 'recent') return g.status === 'final' && now - new Date(g.starts_at).getTime() < 7 * 86400000;
      if (GR.filter === 'finals') return g.status === 'final';
      return new Date(g.starts_at).getTime() <= now + 86400000;
    });
    if (GR.filter !== 'attention') list = list.slice().reverse().slice(0, 150);
    var n = GR.games.filter(needsAttention).length; GR.count = n;
    var review='<section class="ua-card"><h2>Manual and screenshot reports awaiting approval</h2><p class="ua-sub">Compare the submitted scores and player statistics with original evidence before approval. Unapproved reports do not count toward official statistics.</p>'+(GR.reviewError?'<p class="ua-note bad">'+esc(GR.reviewError)+'</p>':'')+((GR.reviews||[]).length?(GR.reviews||[]).map(function(r){return '<details class="ua-card"><summary>Game #'+r.game_id+' · '+esc((tm[r.team_id]||{}).name||r.team_id)+' · '+esc(r.method)+' · '+r.aws+' – '+r.hs+'</summary><p class="ua-fine">Submitted by '+esc(r.submitted_by)+' · '+esc(new Date(r.submitted_at).toLocaleString())+'</p><p><b>Evidence:</b> '+esc(r.evidence||'Not provided')+'</p><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>Player ID</th><th>POS</th><th>G</th><th>A</th><th>+/-</th><th>SOG</th><th>Hits</th><th>PIM</th><th>SA</th><th>GA</th></tr></thead><tbody>'+r.players.map(function(p){return '<tr>'+['user_id','pos','g','a','pm','sog','hits','pim','sa','ga'].map(function(k){return '<td>'+esc(p[k]==null?'—':p[k])+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div><div class="ua-actions"><a class="ua-link" href="game.html?id='+r.game_id+'">Open game</a><button type="button" class="ua-btn small" data-review-id="'+r.id+'" data-approve="1">Approve verified evidence</button><button type="button" class="ua-btn ghost small" data-review-id="'+r.id+'" data-approve="0">Reject</button></div></details>';}).join(''):'<p class="ua-fine">No pending reports in this season.</p>')+'</section>';
    el.innerHTML = (GR.msg ? '<div class="ua-note">' + esc(GR.msg) + '</div>' : '') + (GR.err ? '<div class="ua-note bad">' + esc(GR.err) + '</div>' : '') + review +
      '<section class="ua-card"><div class="ua-status"><h2>Game results</h2><span class="ua-fine" style="margin-left:auto">' + esc(GR.s.name) + '</span></div>' +
      '<p class="ua-sub" style="margin-top:-8px">Teams report their own scores and box scores, and can fix them for 12 hours. If the two teams disagree it shows up here as a dispute with a ticket. Saving a score here locks it.</p>' +
      '<div class="gm-chips">' + [['attention', 'Needs attention' + (n ? ' (' + n + ')' : '')], ['recent', 'Last 7 days'], ['finals', 'All finals'], ['all', 'Everything so far']].map(function (x) { return '<button type="button" class="ua-btn small' + (GR.filter === x[0] ? '' : ' ghost') + '" data-grf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      (list.length ? list.map(function (g) {
        var h = tm[g.home_id] || {}, a = tm[g.away_id] || {}, fin = g.status === 'final', open = GR.edit === g.id;
        var chips = (g.disputed ? '<span class="ua-badge warn">DISPUTED</span>' : '') + (!fin && g.status === 'scheduled' && now > new Date(g.starts_at).getTime() + 90 * 60000 ? '<span class="ua-badge warn">NO RESULT</span>' : '') + (fin && g.locked ? '<span class="ua-badge off">LOCKED</span>' : '') + (fin && g.confirmed && !g.locked ? '<span class="ua-badge">CONFIRMED</span>' : '') + (g.forfeit ? '<span class="ua-badge off">FORFEIT</span>' : '') + (g.status !== 'scheduled' && g.status !== 'final' ? '<span class="ua-badge off">' + g.status.toUpperCase() + '</span>' : '');
        return '<div class="gr-g"><div class="gr-top"><span class="sc-t">' + esc(etLabel(g.starts_at)) + '</span><span class="sc-m">' + logo(a.name, 22) + '<b>' + esc(a.abbr || '') + '</b>' + (fin ? ' ' + g.away_score : '') + ' <i>at</i> ' + logo(h.name, 22) + '<b>' + esc(h.abbr || '') + '</b>' + (fin ? ' ' + g.home_score + (g.decided !== 'reg' ? ' ' + g.decided.toUpperCase() : '') : '') + '</span><span class="sc-s">' + chips + '<button class="ua-btn ghost small" type="button" data-gre="' + g.id + '">' + (open ? 'Close' : 'Manage') + '</button></span></div>' +
          (g.disputed && g.dispute_note ? '<p class="gr-dn"><b>Dispute:</b> ' + esc(g.dispute_note) + (g.dispute_ticket ? ' · ticket #' + g.dispute_ticket + ' in <button type="button" class="ua-link sc-go" data-sgo="support">Support tickets</button>' : '') + '</p>' : '') +
          (open ? '<div class="sc-edit"><div class="mg-gscore"><label>' + logo(a.name, 24) + '<span>' + esc(a.abbr || '') + '</span><input type="text" inputmode="numeric" id="gr-as" value="' + (fin ? g.away_score : '') + '"></label><label>' + logo(h.name, 24) + '<span>' + esc(h.abbr || '') + '</span><input type="text" inputmode="numeric" id="gr-hs" value="' + (fin ? g.home_score : '') + '"></label><label class="mg-gdec"><span>Ended in</span><select id="gr-dec">' + [['reg', 'Regulation'], ['ot', 'Overtime'], ['so', 'Shootout']].map(function (o) { return '<option value="' + o[0] + '"' + (g.decided === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
            '<div class="ua-actions"><button class="ua-btn small" type="button" data-grsave="' + g.id + '">Save score and lock</button>' +
            (g.disputed ? '<button class="ua-btn ghost small" type="button" data-gract="resolve" data-gid="' + g.id + '">Keep score, close dispute</button>' : '') +
            (fin ? (g.locked ? '<button class="ua-btn ghost small" type="button" data-gract="unlock" data-gid="' + g.id + '">Unlock for 12 hours</button>' : '<button class="ua-btn ghost small" type="button" data-gract="lock" data-gid="' + g.id + '">Lock</button>') : '') +
            '<button class="ua-btn ghost small" type="button" data-gract="forfeit_away" data-gid="' + g.id + '">' + esc(a.abbr || 'Away') + ' forfeits</button><button class="ua-btn ghost small" type="button" data-gract="forfeit_home" data-gid="' + g.id + '">' + esc(h.abbr || 'Home') + ' forfeits</button>' +
            (fin ? '<button class="ua-btn ghost small ss-del" type="button" data-gract="clear" data-gid="' + g.id + '">Clear result</button>' : '') + '<a class="ua-link" href="game.html?id=' + g.id + '" target="_blank" rel="noopener">Box score</a></div>' +
            '<p class="ua-fine" style="margin:0">Box score rows are entered by each team in the Manager hub. To fix one, unlock the game and ask that team, or clear the result.</p></div>' : '') + '</div>';
      }).join('') : '<p class="ua-sub" style="margin:0">' + (GR.filter === 'attention' ? 'Nothing needs attention. Every game so far has a result and no disputes.' : 'No games here yet.') + '</p>') + '</section>';
    GR.msg = GR.err = '';
    var done = async function (r, ok) { if (r.error) GR.err = r.error.message; else { GR.msg = ok; GR.edit = null; } await grLoad(); rerender(); if (window.UHLStaffSidebarRefresh) window.UHLStaffSidebarRefresh(); };
    el.querySelectorAll('[data-sgo]').forEach(function (b) { b.onclick = function () { if (window.UHLStaffGo) window.UHLStaffGo(b.getAttribute('data-sgo')); }; });
    el.querySelectorAll('[data-grf]').forEach(function (b) { b.onclick = function () { GR.filter = b.getAttribute('data-grf'); GR.edit = null; rerender(); }; });
    el.querySelectorAll('[data-gre]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-gre')); GR.edit = GR.edit === id ? null : id; rerender(); }; });
    el.querySelectorAll('[data-review-id]').forEach(function(b){b.onclick=async function(){var approve=b.dataset.approve==='1';if(!confirm(approve?'Approve only after comparing every row with original evidence. Continue?':'Reject this fallback report?'))return;b.disabled=true;var r=await sb.rpc('uhl_review_fallback_report',{rid:Number(b.dataset.reviewId),approve:approve});if(r.error)GR.err=r.error.message;else GR.msg=approve?'Report approved.':'Report rejected.';await grLoad();rerender();};});
    el.querySelectorAll('[data-grsave]').forEach(function (b) { b.onclick = async function () { var hs = $('gr-hs').value.trim(), as = $('gr-as').value.trim(); if (!/^\d{1,2}$/.test(hs) || !/^\d{1,2}$/.test(as)) { GR.err = 'Enter both scores.'; return rerender(); } var gid = Number(b.getAttribute('data-grsave')); var r = await sb.rpc('report_game', { gid: gid, tid: null, hs: Number(hs), aws: Number(as), how: $('gr-dec').value, players: null, finalize: true }); if (!r.error) await sb.rpc('staff_game', { gid: gid, what: 'resolve' }); done(r, 'Score saved and locked.'); }; });
    el.querySelectorAll('[data-gract]').forEach(function (b) { b.onclick = async function () { var what = b.getAttribute('data-gract'); if ((what === 'clear' || what.indexOf('forfeit') === 0) && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; } done(await sb.rpc('staff_game', { gid: Number(b.getAttribute('data-gid')), what: what }), { lock: 'Locked.', unlock: 'Unlocked. Teams can fix it for the next 12 hours.', resolve: 'Dispute closed. Score kept and locked.', clear: 'Result cleared.', forfeit_home: 'Forfeit recorded.', forfeit_away: 'Forfeit recorded.' }[what]); }; });
  }
  window.UHLStaffCountsGames = function () { return { games: GR.count || 0 }; };
  if (U.ready) U.ready.then(async function () { if (U.page() === 'admin.html' && isStaff()) { await grLoad(); if (window.UHLStaffSidebarRefresh) window.UHLStaffSidebarRefresh(); } });

  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'schedc', label: 'Schedule creator', roles: LEAD, load: scLoad, render: scRender },
    { id: 'gamesc', label: 'Game results', roles: SUPPORT, load: grLoad, render: grRender },
    { id: 'gamedayc', label: 'Game day settings', roles: LEAD, render: gdSettings },
    { id: 'playoffsc', label: 'Playoffs and bracket', roles: LEAD, load: poLoad, render: poRender }
  ]);
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['schedule.html'] = schedulePage;
  window.UHLPages['standings.html'] = standingsPage;
  window.UHLPages['stats.html'] = statsPage;
  window.UHLPages['game.html'] = gamePage;
  window.UHLPages['lineups.html'] = lineupsPage;
})();
