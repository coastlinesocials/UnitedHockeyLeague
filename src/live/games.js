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
  var DAYS = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];

  // ---------- time ----------
  var ZONES = [['auto', 'My time'], ['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Los_Angeles', 'Pacific (US)'], ['Etc/GMT+7', 'B.C. (PCT)'], ['America/Halifax', 'Atlantic'], ['Europe/London', 'UK']];
  function zoneKey() { var z = null; try { z = localStorage.getItem('uhl-tz'); } catch (e) {} return z || ''; }
  var CODES = { ET: 'America/New_York', CT: 'America/Chicago', MT: 'America/Denver', PT: 'America/Los_Angeles', PCT: 'Etc/GMT+7', AT: 'America/Halifax', NT: 'America/St_Johns' };
  function okZone(z) { if (!z) return undefined; z = CODES[z] || z; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z; } catch (e) { return undefined; } }
  function zone() { var z = zoneKey(); if (z === 'auto') return undefined; var out = okZone(z) || okZone(U.profile && U.profile.timezone); if (!out || out === 'America/Vancouver') { var b = ''; try { b = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {} if (out === 'America/Vancouver' || b === 'America/Vancouver') out = 'Etc/GMT+7'; } return out; }
  function dayKey(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: zone() }); }
  function dayLabel(d) { return new Date(d).toLocaleDateString(undefined, { timeZone: zone(), weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
  function timeLabel(d) { var z = zone(), t = new Date(d).toLocaleTimeString(undefined, { timeZone: z, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); return z === 'Etc/GMT+7' ? t.replace(/\s?(GMT-7|UTC-7|PDT|PST|MST|GMT-8)$/, ' PCT') : t; }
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
  function zonePick() { var k = zoneKey() || okZone(U.profile && U.profile.timezone) || 'auto'; if (!ZONES.some(function (z) { return z[0] === k; })) k = 'auto'; return pick('gm-tz', 'Time zone', ZONES, k); }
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
      '<span class="gm-time">' + esc(timeLabel(g.starts_at)) + (g.kind === 'playoff' ? '<small class="gm-po">' + esc(g.note && g.note !== 'Not needed' ? g.note.toUpperCase() : 'PLAYOFFS') + '</small>' : '') + '</span>' +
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
    var top = (s ? lg.seasonBar(function () { G.sid = null; schedulePage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : ''), 'Schedule and scores', 'Every game, by night, in your time zone. Finals link to the box score.', tools);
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
  function table(games, teams) {
    var T = {};
    teams.forEach(function (t) { T[t.id] = { t: t, gp: 0, w: 0, l: 0, otl: 0, pts: 0, rw: 0, gf: 0, ga: 0, hw: 0, hl: 0, ho: 0, aw: 0, al: 0, ao: 0, res: [], left: 0 }; });
    games.forEach(function (g) {
      if (g.kind !== 'regular') return;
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
  var ST = { group: location.hash === '#playoffs' ? 'po' : 'league' };
  async function standingsPage() {
    var c = await begin(); if (!c) return;
    var host = c.host, s = c.s, lg = c.lg;
    var top = (s ? lg.seasonBar(function () { G.sid = null; standingsPage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : ''), 'Standings', 'Two points for a win, one for an overtime or shootout loss.');
    if (!s) { host.innerHTML = top; var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Standings'); }
    if (!G.games.length) { host.innerHTML = top + comingCard(s, 'Standings'); return; }
    var rows = table(G.games, G.tlist), played = G.games.filter(function (g) { return g.kind === 'regular' && g.status === 'final'; }).length, total = G.games.filter(function (g) { return g.kind === 'regular' && g.status !== 'cancelled'; }).length;
    var hasConf = G.tlist.some(function (t) { return t.conference; }), hasDiv = G.tlist.some(function (t) { return t.division; });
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
    else if (ST.group === 'po' && (G.series || []).length) body = '<section class="ua-card"><div class="ua-status"><h2>Playoff bracket</h2>' + (s.playoffs_published === false && isStaff() ? '<span class="ua-badge off" style="margin-left:auto">NOT PUBLISHED</span>' : '') + '</div>' + bracket(G.series, G.teams) + '<p class="ua-fine" style="margin:0">Higher seed has home ice. Playoff games are on the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>';
    else body = tbl(rows, 'League standings', true);
    var groups = [['league', 'League']].concat(hasConf ? [['conf', 'Conference']] : [], hasDiv ? [['div', 'Division']] : [], (G.series || []).length ? [['po', 'Playoffs']] : []);
    host.innerHTML = top + draftBanner(s) + (groups.length > 1 ? '<nav class="mg-tabs" role="tablist">' + groups.map(function (g) { return '<button type="button" role="tab" data-stg="' + g[0] + '" aria-selected="' + (ST.group === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</nav>' : '') + (ST.group === 'po' ? '' : tiles) + body +
      '<p class="gm-legend">P% points percentage · RW regulation wins · L10 last 10 games · LEFT games left · Ties go to points, then regulation wins, then goal difference</p>';
    host.querySelectorAll('[data-stg]').forEach(function (b) { b.onclick = function () { ST.group = b.getAttribute('data-stg'); try { history.replaceState(null, '', ST.group === 'po' ? '#playoffs' : location.pathname); } catch (e) {} standingsPage(); }; });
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
    var top = (s ? lg.seasonBar(function () { G.sid = null; SX.key = ''; statsPage(); }) : '') + header('UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : '') + ' · ' + (SX.kind === 'playoff' ? 'PLAYOFFS' : 'REGULAR SEASON'), 'League stats', 'Skater and goalie leaders from every reported box score.',
      '<span class="rc-seg wide" role="group" aria-label="Season part">' + [['regular', 'Regular season'], ['playoff', 'Playoffs']].map(function (x) { return '<button type="button" data-sk="' + x[0] + '" aria-pressed="' + (SX.kind === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</span>');
    if (!s) { host.innerHTML = top; var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Stats'); }
    if (!G.games.length) { host.innerHTML = top + comingCard(s, 'Stats'); wireStats(host); return; }
    var key = s.id + '|' + SX.kind;
    if (SX.key !== key) { var r = await sb.rpc('player_stats', { sid: s.id, k: SX.kind }); SX.rows = r.data || []; SX.key = key; await lg.loadCareers(SX.rows.map(function (x) { return x.user_id; })); }
    var gl = SX.tab === 'gl', cols = gl ? GLC : SKC, sort = SX.sort || (gl ? 'w' : 'pts');
    var GRP = { F: ['C', 'LW', 'RW'], D: ['LD', 'RD'] };
    var rows = SX.rows.filter(function (x) { return x.goalie === gl && (!SX.grp || gl || GRP[SX.grp].indexOf(x.pos) >= 0); });
    var asc = SX.sort ? SX.dir : -1;
    rows.sort(function (a, b) { return (val(a, sort) - val(b, sort)) * asc || (gl ? 0 : b.pts - a.pts) || b.gp - a.gp; });
    var lead = function (k, label, fn, list) { var best = (list || rows).slice().sort(fn)[0]; return '<div class="gm-lead"><span class="gm-bar"></span><span class="gm-lk"><small>' + label + '</small><b>' + (best ? esc(best.gamertag || 'Player') : '–') + '</b><em>' + (best ? esc(best.team_abbr || '') : '') + '</em></span><strong>' + (best ? show(best, k) : '') + '</strong></div>'; };
    var all = SX.rows.filter(function (x) { return x.goalie === gl; }), maxgp = all.reduce(function (m, x) { return Math.max(m, x.gp); }, 0), qual = all.filter(function (x) { return x.gp >= Math.max(1, Math.floor(maxgp * 0.3)); });
    var leaders = '<div class="gm-tiles">' + (gl ? lead('w', 'WINS', function (a, b) { return b.w - a.w; }, all) + lead('svp', 'SAVE %', function (a, b) { return val(b, 'svp') - val(a, 'svp'); }, qual) + lead('gaa', 'GOALS AGAINST / GP', function (a, b) { return val(a, 'gaa') - val(b, 'gaa'); }, qual) + lead('so', 'SHUTOUTS', function (a, b) { return b.so - a.so; }, all)
      : lead('pts', 'POINTS', function (a, b) { return b.pts - a.pts || b.g - a.g; }, all) + lead('g', 'GOALS', function (a, b) { return b.g - a.g; }, all) + lead('a', 'ASSISTS', function (a, b) { return b.a - a.a; }, all) + lead('pm', 'PLUS/MINUS', function (a, b) { return b.pm - a.pm; }, all)) + '</div>';
    var shown = SX.all ? rows : rows.slice(0, 25);
    host.innerHTML = top + draftBanner(s) +
      '<nav class="mg-tabs" role="tablist">' + [['sk', 'Skaters'], ['gl', 'Goalies']].map(function (x) { return '<button type="button" role="tab" data-stab="' + x[0] + '" aria-selected="' + (SX.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</nav>' +
      (rows.length || all.length ? leaders : '') +
      '<section class="ua-card gm-st">' + (gl ? '' : '<div class="gm-chips">' + [['', 'All skaters'], ['F', 'Forwards'], ['D', 'Defense']].map(function (x) { return '<button type="button" class="ua-btn small' + (SX.grp === x[0] ? '' : ' ghost') + '" data-sgrp="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>') +
      (rows.length ? '<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Player</th><th class="l">Team</th>' + (gl ? '' : '<th>POS</th>') + cols.map(function (x) { return '<th class="srt' + (x[0] === sort ? ' hi' : '') + '"><button type="button" data-scol="' + x[0] + '">' + x[1] + (x[0] === sort ? (asc > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; }).join('') + '</tr></thead><tbody>' +
        shown.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td class="l"><a class="lg-who" href="' + lg.playerHref(x.user_id) + '">' + (x.avatar_url ? '<img src="' + esc(x.avatar_url) + '" alt="">' : '<i>' + esc((x.gamertag || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span>' + esc(x.gamertag || 'Player') + '</span></a></td><td class="l"><a class="ua-link" href="team.html?id=' + x.team_id + '">' + esc(x.team_abbr || '') + '</a></td>' + (gl ? '' : '<td>' + esc(x.pos || '') + '</td>') + cols.map(function (k) { return '<td' + (k[0] === sort ? ' class="hi"' : '') + '>' + show(x, k[0]) + '</td>'; }).join('') + '</tr>'; }).join('') +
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

  // ---------- Game center ----------
  async function gamePage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var id = Number(new URLSearchParams(location.search).get('id'));
    var nf = function (msg) { host.innerHTML = header('UHL · NHL', 'Game center', '') + '<section class="ua-card"><h2>' + msg + '</h2><p class="ua-sub">Pick a game from the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>'; };
    if (!id) return nf('No game picked');
    var r = await sb.from('games').select('*').eq('id', id).maybeSingle(), g = r.data;
    if (!g) return nf('Game not found');
    var res = await Promise.all([
      sb.from('teams').select('id, name, abbr').in('id', [g.home_id, g.away_id]),
      sb.from('seasons').select('id, name, is_test').eq('id', g.season_id).maybeSingle(),
      sb.from('game_players').select('*, profiles(gamertag, avatar_url)').eq('game_id', id),
      sb.from('game_lineups').select('*, profiles!game_lineups_user_id_fkey(gamertag)').eq('game_id', id)
    ]);
    var lus = res[3].data || [];
    var tm = {}; (res[0].data || []).forEach(function (t) { tm[t.id] = t; });
    var s = res[1].data || {}, box = res[2].data || [], h = tm[g.home_id] || {}, a = tm[g.away_id] || {}, fin = g.status === 'final';
    var lg = LG(); if (lg) await lg.loadCareers(box.map(function (x) { return x.user_id; }));
    var href = function (uid) { return lg ? lg.playerHref(uid) : 'profile.html#' + uid; };
    var side = function (t, sc, win) { return '<a class="gc-team' + (win ? ' win' : '') + '" href="team.html?id=' + t.id + '">' + logo(t.name, 64) + '<span>' + esc(t.name || '') + '</span>' + (fin ? '<b>' + sc + '</b>' : '') + '</a>'; };
    var st = status(g), mine = false;
    if (U.user) { var ms = await sb.from('team_staff').select('team_id').eq('user_id', U.user.id).in('team_id', [g.home_id, g.away_id]); mine = (ms.data || []).length > 0; }
    var note = '';
    if (fin) note = g.forfeit ? 'Forfeit, set by staff.' : g.disputed ? 'Disputed. Staff are reviewing this result.' : g.locked ? 'Final, locked by staff.' : g.confirmed ? 'Final, confirmed by both teams.' : 'Reported by ' + esc((tm[g.reported_team] || {}).abbr || 'staff') + (g.reported_at ? ' · ' + new Date(g.reported_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '') + '.';
    var teamBox = function (t) {
      var rows = box.filter(function (x) { return x.team_id === t.id; }), sk = rows.filter(function (x) { return x.pos !== 'G'; }).sort(function (p, q) { return (q.g + q.a) - (p.g + p.a) || q.g - p.g; }), gl = rows.filter(function (x) { return x.pos === 'G'; });
      var nm = function (x) { var p = x.profiles || {}; return '<a class="lg-who" href="' + href(x.user_id) + '">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i>' + esc((p.gamertag || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span>' + esc(p.gamertag || 'Player') + '</span></a>'; };
      return '<section class="ua-card gm-st"><div class="ua-status">' + logo(t.name, 30) + '<h2>' + esc(t.name || '') + '</h2></div>' + (rows.length ?
        '<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th class="l">Skater</th><th>POS</th><th>G</th><th>A</th><th>P</th><th>+/-</th><th>SOG</th><th>HITS</th><th>PIM</th></tr></thead><tbody>' + sk.map(function (x) { return '<tr><td class="l">' + nm(x) + '</td><td>' + x.pos + '</td><td>' + x.g + '</td><td>' + x.a + '</td><td class="hi">' + (x.g + x.a) + '</td><td>' + (x.pm > 0 ? '+' : '') + x.pm + '</td><td>' + x.sog + '</td><td>' + x.hits + '</td><td>' + x.pim + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        (gl.length ? '<div class="gm-scroll"><table class="gm-tbl"><thead><tr><th class="l">Goalie</th><th>SA</th><th>GA</th><th>SV</th><th>SV%</th></tr></thead><tbody>' + gl.map(function (x) { return '<tr><td class="l">' + nm(x) + '</td><td>' + x.sa + '</td><td>' + x.ga + '</td><td>' + (x.sa - x.ga) + '</td><td class="hi">' + (x.sa ? ((x.sa - x.ga) / x.sa).toFixed(3).replace(/^0/, '') : '–') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '')
        : '<p class="ua-sub" style="margin:0">' + (fin ? 'Box score not reported yet.' : 'Box score comes after the game.') + '</p>') + '</section>';
    };
    host.innerHTML = (s.is_test ? '<div class="lg-test"><b>TEST</b><span>Staff preview of a test season.</span></div>' : '') +
      '<section class="gc-hero"><span class="rc-k">' + esc((s.name || '').toUpperCase()) + (g.week ? ' · WEEK ' + g.week : '') + (g.kind === 'playoff' ? ' · PLAYOFFS' : '') + '</span>' +
        '<div class="gc-row">' + side(a, g.away_score, fin && g.away_score > g.home_score) + '<div class="gc-mid"><b>' + (fin ? st : g.status === 'scheduled' ? 'AT' : st) + '</b><span>' + esc(dayLabel(g.starts_at)) + '</span><span>' + esc(timeLabel(g.starts_at)) + '</span></div>' + side(h, g.home_score, fin && g.home_score > g.away_score) + '</div>' +
        (note ? '<p class="gc-note">' + note + '</p>' : '') + (g.note ? '<p class="gc-note">' + esc(g.note) + '</p>' : '') +
        (mine || isStaff() ? '<div class="ua-actions" style="justify-content:center">' + (mine ? '<a class="ua-btn" href="manager.html#games">' + (fin ? 'Fix or confirm the result' : 'Report the result') + '</a>' : '') + (isStaff() ? '<a class="ua-btn ghost" href="admin.html">Staff panel</a>' : '') + '</div>' : '') + '</section>' +
      (!fin && g.status !== 'cancelled' ? '<section class="ua-card"><h2>Lineups</h2>' + (lus.length ? '<div class="lu-two"><div>' + '<span class="lu-tn">' + logo(a.name, 22) + '<b>' + esc(a.name || '') + '</b></span>' + slotGrid(lus.filter(function (l) { return l.team_id === a.id; })) + '</div><div>' + '<span class="lu-tn">' + logo(h.name, 22) + '<b>' + esc(h.name || '') + '</b></span>' + slotGrid(lus.filter(function (l) { return l.team_id === h.id; })) + '</div></div>' : '<p class="ua-sub" style="margin:0">Lineups go public 24 hours before puck drop.</p>') + '</section>' : '') +
      '<div class="gc-box">' + teamBox(a) + teamBox(h) + '</div>';
  }

  // ---------- Manager hub: Games tab ----------
  var MG = { games: [], box: {}, roster: [], open: null, dis: null };
  async function mgLoad(M) {
    var tid = M.team;
    var r = await sb.from('games').select('*').eq('season_id', M.season.id).or('home_id.eq.' + tid + ',away_id.eq.' + tid).order('starts_at');
    MG.games = r.data || [];
    var ids = MG.games.filter(function (g) { return g.status === 'final'; }).map(function (g) { return g.id; });
    MG.box = {};
    for (var i = 0; i < ids.length; i += 100) {
      var b = await sb.from('game_players').select('*').eq('team_id', tid).in('game_id', ids.slice(i, i + 100));
      (b.data || []).forEach(function (x) { (MG.box[x.game_id] = MG.box[x.game_id] || []).push(x); });
    }
    MG.lu = {};
    var lids = MG.games.filter(function (g) { return g.status !== 'cancelled' && new Date(g.starts_at).getTime() <= Date.now() + 600000 && !MG.box[g.id]; }).map(function (g) { return g.id; });
    if (lids.length) { var lq = await sb.from('game_lineups').select('game_id, pos, user_id').eq('team_id', tid).in('game_id', lids.slice(-60)); (lq.data || []).forEach(function (x) { (MG.lu[x.game_id] = MG.lu[x.game_id] || {})[x.user_id] = x.pos; }); }
    var rs = await sb.from('roster_spots').select('user_id, status, profiles(gamertag, primary_pos, avatar_url)').eq('team_id', tid).in('status', ['active', 'camp']);
    MG.roster = (rs.data || []).sort(function (a, b) { return POS.indexOf((a.profiles || {}).primary_pos) - POS.indexOf((b.profiles || {}).primary_pos) || ((a.profiles || {}).gamertag || '').localeCompare((b.profiles || {}).gamertag || ''); });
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
  function mgForm(g, M) {
    var h = M.by[g.home_id] || {}, a = M.by[g.away_id] || {}, fin = g.status === 'final', prev = {}, lu = (!MG.box[g.id] && MG.lu && MG.lu[g.id]) || {};
    (MG.box[g.id] || []).forEach(function (x) { prev[x.user_id] = x; });
    var num = function (uid, k, dis) { var p = prev[uid]; return '<input type="text" inputmode="numeric" data-k="' + k + '" value="' + (p && p[k] ? p[k] : '') + '" aria-label="' + k + '"' + (dis ? ' disabled' : '') + '>'; };
    var theirs = fin && g.reported_team && g.reported_team !== M.team;
    return '<div class="mg-gform" data-gform="' + g.id + '">' +
      (theirs ? '<p class="ua-fine" style="margin:0">' + esc((M.by[g.reported_team] || {}).abbr || 'They') + ' reported ' + esc(a.abbr) + ' ' + g.away_score + ', ' + esc(h.abbr) + ' ' + g.home_score + (g.decided !== 'reg' ? ' (' + g.decided.toUpperCase() + ')' : '') + '. If that\'s right, leave the score and add your box score. A different score goes to staff as a dispute.</p>' : '') +
      '<div class="mg-gscore"><label>' + logo(a.name, 26) + '<span>' + esc(a.abbr || '') + '</span><input type="text" inputmode="numeric" id="gf-as" value="' + (fin ? g.away_score : '') + '" aria-label="' + esc(a.abbr) + ' score"></label>' +
      '<label>' + logo(h.name, 26) + '<span>' + esc(h.abbr || '') + '</span><input type="text" inputmode="numeric" id="gf-hs" value="' + (fin ? g.home_score : '') + '" aria-label="' + esc(h.abbr) + ' score"></label>' +
      '<label class="mg-gdec"><span>Ended in</span><select id="gf-dec"><option value="reg"' + (g.decided === 'reg' ? ' selected' : '') + '>Regulation</option><option value="ot"' + (g.decided === 'ot' ? ' selected' : '') + '>Overtime</option><option value="so"' + (g.decided === 'so' ? ' selected' : '') + '>Shootout</option></select></label></div>' +
      '<p class="ua-fine" style="margin:0">Tick everyone who played for you and copy their numbers from the EA box score. The other team adds their own players. Skater goals have to add up to your score (a shootout winner counts one extra).</p>' +
      '<div class="gm-scroll"><table class="gm-tbl mg-btbl"><thead><tr><th></th><th class="l">Player</th><th>POS</th><th>G</th><th>A</th><th>+/-</th><th>SOG</th><th>HITS</th><th>PIM</th><th>SA</th><th>GA</th></tr></thead><tbody>' +
      MG.roster.map(function (x) { var p = x.profiles || {}, was = prev[x.user_id] || (lu[x.user_id] ? { pos: lu[x.user_id] } : null), pos = was ? was.pos : p.primary_pos || 'C', isG = pos === 'G';
        return '<tr data-pl="' + x.user_id + '"><td><input type="checkbox" data-on' + (was ? ' checked' : '') + ' aria-label="Played: ' + esc(p.gamertag || '') + '"></td><td class="l">' + esc(p.gamertag || 'Player') + (x.status === 'camp' ? ' <small>TC</small>' : '') + '</td>' +
          '<td><select data-pos aria-label="Position">' + POS.map(function (o) { return '<option' + (o === pos ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></td>' +
          ['g', 'a', 'pm', 'sog', 'hits', 'pim'].map(function (k) { return '<td>' + num(x.user_id, k, false) + '</td>'; }).join('') + '<td>' + num(x.user_id, 'sa', !isG) + '</td><td>' + num(x.user_id, 'ga', !isG) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div id="gf-msg" aria-live="polite"></div><div class="ua-actions"><button class="ua-btn" type="button" data-gsave="' + g.id + '">' + (fin ? 'Save' : 'Submit result') + '</button><button class="ua-btn ghost" type="button" data-gclose>Cancel</button></div></div>';
  }
  function mgView(M) {
    var now = Date.now(), soon = now + 10 * 60000;
    var started = MG.games.filter(function (g) { return g.status !== 'cancelled' && new Date(g.starts_at).getTime() <= soon; });
    var due = started.filter(function (g) { return g.status !== 'final' || (windowOpen(g) && !MG.box[g.id]); });
    var recent = started.filter(function (g) { return g.status === 'final' && due.indexOf(g) < 0; }).slice(-12).reverse();
    var up = MG.games.filter(function (g) { return (g.status === 'scheduled' || g.status === 'postponed') && new Date(g.starts_at).getTime() > soon; }).slice(0, 9);
    if (!MG.games.length) return '<section class="ua-card"><h2>No games yet</h2><p class="ua-sub" style="margin:0">Your games show here once staff publish the schedule. You\'ll report scores and your box score here after each game.</p></section>';
    var row = function (g, btn) {
      return '<div class="mg-grow"><span class="mg-gt">' + esc(dayLabel(g.starts_at)) + '<small>' + esc(timeLabel(g.starts_at)) + '</small></span>' + mgLine(g, M) + '<span class="mg-gact">' + chip(g, M) + btn + '<a class="ua-link" href="game.html?id=' + g.id + '">Game</a></span></div>' +
        (MG.open === g.id ? mgForm(g, M) : '') +
        (MG.dis === g.id ? '<div class="mg-gform"><div class="ua-field"><label for="gd-note">What\'s wrong? Staff get this as a ticket.</label><textarea id="gd-note" maxlength="1000" placeholder="e.g. Their goalie disconnected in the 2nd, or the box score is missing a goal"></textarea></div><div class="ua-actions"><button class="ua-btn" type="button" data-gdsend="' + g.id + '">Send to staff</button><button class="ua-btn ghost" type="button" data-gclose>Cancel</button></div></div>' : '');
    };
    return (due.length ? '<section class="ua-card"><h2>Report a result</h2><p class="ua-sub" style="margin-top:-8px">Scores and box scores can be fixed for 12 hours after the first report. After that they lock.</p>' + due.map(function (g) { return row(g, '<button class="ua-btn small" type="button" data-gopen="' + g.id + '">' + (g.status === 'final' ? 'Add box score' : 'Report') + '</button>'); }).join('') + '</section>' : '') +
      '<section class="ua-card"><h2>Recent results</h2>' + (recent.length ? recent.map(function (g) { var open = windowOpen(g) && !g.disputed; return row(g, (open ? '<button class="ua-btn ghost small" type="button" data-gopen="' + g.id + '">Edit</button>' : '') + (!g.disputed ? '<button class="ua-btn ghost small" type="button" data-gdis="' + g.id + '">Dispute</button>' : '')); }).join('') : '<p class="ua-sub" style="margin:0">Nothing played yet.</p>') + '</section>' +
      '<section class="ua-card"><div class="ua-status"><h2>Coming up</h2><a class="ua-link" style="margin-left:auto" href="schedule.html?team=' + M.team + '">Full schedule</a></div>' + (up.length ? up.map(function (g) { return row(g, ''); }).join('') : '<p class="ua-sub" style="margin:0">No more games scheduled.</p>') + '</section>';
  }
  function mgWire(host, M, ctx) {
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
        tr.querySelectorAll('[data-k]').forEach(function (i) { var v = n(i.value); if (isNaN(v)) bad = 'Numbers only in the box score.'; row[i.getAttribute('data-k')] = i.disabled ? 0 : v; });
        players.push(row);
      });
      if (bad) { msg.innerHTML = '<div class="ua-note bad">' + bad + '</div>'; return; }
      b.disabled = true; b.textContent = 'Saving...';
      var r = await sb.rpc('report_game', { gid: gid, tid: M.team, hs: Number(hs), aws: Number(as), how: $('gf-dec').value, players: players, finalize: false });
      if (r.error) { b.disabled = false; b.textContent = 'Try again'; msg.innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      MG.open = null;
      M.msg = { reported: 'Result in. The other team got a notification to add their box score.', confirmed: 'Saved. Both teams agree on the score.', updated: 'Result updated.', saved: 'Saved.', disputed: 'Your score doesn\'t match what they reported, so it went to staff as a dispute. Your box score was saved.' }[r.data] || 'Saved.';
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
      return '<div class="lu-slot' + (l ? ' on' : '') + (l && l.user_id === mineId ? ' me' : '') + '"><b>' + p + '</b>' + (l ? '<a class="lg-who" href="' + (LG() ? LG().playerHref(l.user_id) : '#') + '"><span>' + esc(pr.gamertag || 'Player') + '</span></a>' : '<span class="lu-open">Open</span>') + '</div>'; }).join('') + '</div>';
  }
  function dateBox(d) { var o = { timeZone: zone() }; return '<span class="lu-date"><small>' + new Date(d).toLocaleDateString(undefined, Object.assign({ weekday: 'short' }, o)).toUpperCase() + '</small><b>' + new Date(d).toLocaleDateString(undefined, Object.assign({ day: 'numeric' }, o)) + '</b><small>' + new Date(d).toLocaleDateString(undefined, Object.assign({ month: 'short' }, o)).toUpperCase() + '</small></span>'; }
  var LU = { msg: '', err: '' };
  async function lineupsPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var top = function (sub, tools) { return header('UHL · NHL · LINEUPS', 'Can you play?', sub, tools); };
    var mine = [], games = [], avail = {}, lines = {}, tm = {};
    if (U.user) {
      var rs = await sb.from('roster_spots').select('team_id, season_id, status, teams(id, name, abbr)').eq('user_id', U.user.id).in('status', ['active', 'camp']);
      mine = (rs.data || []).filter(function (x) { return x.teams; });
    }
    var since = new Date(Date.now() - 3 * 3600000).toISOString(), until = new Date(Date.now() + 15 * 86400000).toISOString();
    for (var i = 0; i < mine.length; i++) {
      var t = mine[i].teams; tm[t.id] = t;
      var gq = await sb.from('games').select('*').or('home_id.eq.' + t.id + ',away_id.eq.' + t.id).gte('starts_at', since).lte('starts_at', until).in('status', ['scheduled', 'postponed']).order('starts_at').limit(12);
      (gq.data || []).forEach(function (g) { g._tid = t.id; games.push(g); });
    }
    var ids = games.map(function (g) { return g.id; });
    if (ids.length) {
      var oth = Array.from(new Set(games.map(function (g) { return g.home_id === g._tid ? g.away_id : g.home_id; })));
      var res = await Promise.all([
        sb.from('game_availability').select('*').eq('user_id', U.user.id).in('game_id', ids),
        sb.from('game_lineups').select('*, profiles!game_lineups_user_id_fkey(gamertag)').in('game_id', ids),
        sb.from('teams').select('id, name, abbr').in('id', oth)
      ]);
      (res[0].data || []).forEach(function (a) { avail[a.game_id] = a; });
      (res[1].data || []).forEach(function (l) { (lines[l.game_id + ':' + l.team_id] = lines[l.game_id + ':' + l.team_id] || []).push(l); });
      (res[2].data || []).forEach(function (t2) { tm[t2.id] = t2; });
    }
    var p = U.profile || {}, main = p.primary_pos, also = p.secondary_pos || [];
    var mgmt = false; if (U.user) { var ms = await sb.rpc('my_teams'); mgmt = (ms.data || []).length > 0; }
    var tabs = mgmt ? '<span class="rc-seg wide"><button type="button" aria-pressed="true">My availability</button><a class="ua-btn ghost" href="manager.html#lineups">Set lineups</a></span>' : '';
    var sub = 'Tap the positions you can play for each game. Your GM sets the lines. Your team sees them right away; other teams see them 24 hours before puck drop.';
    var body;
    if (!U.user) body = U.loginCard('Lineups', 'Log in with Discord to tell your GM which games and positions you can play.');
    else if (!mine.length) body = '<section class="ua-card"><h2>You\'re not on a roster yet</h2><p class="ua-sub" style="margin:0">Once you\'re drafted or signed, your games show up here and you can tell your GM where you can play.</p></section>';
    else if (!games.length) body = '<section class="ua-card"><h2>No games in the next two weeks</h2><p class="ua-sub" style="margin:0">Your games show here once the schedule is out. Check the <a class="ua-link" href="schedule.html">schedule</a>.</p></section>';
    else body = games.map(function (g) {
      var home = g.home_id === g._tid, opp = tm[home ? g.away_id : g.home_id] || {}, a = avail[g.id], ln = lines[g.id + ':' + g._tid] || [], me = ln.filter(function (l) { return l.user_id === U.user.id; })[0];
      var pub = new Date(new Date(g.starts_at).getTime() - 86400000), out = a && !a.positions.length;
      var chips = SLOTS.map(function (pp) { var on = a ? a.positions.indexOf(pp) >= 0 : false, tag = pp === main ? 'MAIN' : also.indexOf(pp) >= 0 ? 'ALSO' : '';
        return '<button type="button" class="lu-pos' + (me && me.pos === pp ? ' in' : on ? ' on' : '') + (tag ? '' : ' extra') + '" data-lav="' + g.id + '" data-lp="' + pp + '" aria-pressed="' + on + '"><b>' + pp + '</b><small>' + (me && me.pos === pp ? 'IN' : tag || '&nbsp;') + '</small></button>'; }).join('');
      var state = me ? '<div class="lu-state ok">Confirmed. You\'re in the lineup at ' + me.pos + '.</div>' : out ? '<div class="lu-state off">You said you can\'t make this one. Tap a position if that changes.</div>' : a ? '<div class="lu-state">You\'re available at ' + esc(a.positions.join(', ')) + '. Your GM will confirm.</div>' : '<div class="lu-state">Tap the positions you can play and your GM will confirm.</div>';
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp"><span class="lu-vs">' + (home ? 'vs' : 'at') + '</span>' + logo(opp.name, 30) + '<b>' + esc(opp.name || '') + '</b><small>' + esc(timeLabel(g.starts_at)) + (g.status === 'postponed' ? ' · POSTPONED' : '') + '</small></span>' +
        '<span class="lu-pick"><span class="ua-lbl">' + (me ? 'YOU ARE IN' : 'WHERE CAN YOU PLAY?') + '</span><span class="lu-chips">' + chips + '</span><button type="button" class="ua-link lu-out" data-lout="' + g.id + '"' + (out ? ' disabled' : '') + '>' + (out ? 'Marked out' : 'Can\'t make it?') + '</button></span></div>' +
        state + (ln.length ? '<span class="ua-lbl">' + (ln.length === 6 ? 'CONFIRMED LINEUP' : 'LINEUP SO FAR') + '</span>' + slotGrid(ln, U.user.id) : '') +
        '<p class="lu-lock">Only your team can see these lines until ' + esc(pub.toLocaleString(undefined, { timeZone: zone(), weekday: 'short', hour: 'numeric', minute: '2-digit' })) + ', 24 hours before puck drop. They lock at puck drop.</p></section>';
    }).join('');
    // tonight's public lineups
    var pubHtml = '';
    var lg = LG();
    if (lg) {
      if (!lg.L.sid) await lg.loadSeasons();
      var s = lg.season();
      if (s) {
        var pq = await sb.from('games').select('*').eq('season_id', s.id).gte('starts_at', new Date(Date.now() - 2 * 3600000).toISOString()).lte('starts_at', new Date(Date.now() + 86400000).toISOString()).order('starts_at').limit(24);
        var pg = pq.data || [];
        if (pg.length) {
          var pl = await sb.from('game_lineups').select('*, profiles!game_lineups_user_id_fkey(gamertag)').in('game_id', pg.map(function (g) { return g.id; }));
          var pt = await sb.from('teams').select('id, name, abbr').eq('season_id', s.id); var T2 = {}; (pt.data || []).forEach(function (t3) { T2[t3.id] = t3; });
          var L2 = {}; (pl.data || []).forEach(function (l) { (L2[l.game_id + ':' + l.team_id] = L2[l.game_id + ':' + l.team_id] || []).push(l); });
          pubHtml = '<section class="ua-card"><h2>Next 24 hours</h2><p class="ua-sub" style="margin-top:-8px">Every team\'s lines go public 24 hours before puck drop.</p>' + pg.map(function (g) { var a2 = T2[g.away_id] || {}, h2 = T2[g.home_id] || {};
            return '<div class="lu-pub"><div class="lu-ph"><span>' + esc(timeLabel(g.starts_at)) + '</span><b>' + esc(a2.abbr || '') + ' at ' + esc(h2.abbr || '') + '</b><a class="ua-link" href="game.html?id=' + g.id + '">Game center</a></div><div class="lu-two"><div>' + '<span class="lu-tn">' + logo(a2.name, 22) + '<b>' + esc(a2.name || '') + '</b></span>' + slotGrid(L2[g.id + ':' + g.away_id]) + '</div><div>' + '<span class="lu-tn">' + logo(h2.name, 22) + '<b>' + esc(h2.name || '') + '</b></span>' + slotGrid(L2[g.id + ':' + g.home_id]) + '</div></div></div>'; }).join('') + '</section>';
        }
      }
    }
    host.innerHTML = top(sub, (U.user ? zonePick() : '') + tabs) + (LU.msg ? '<div class="ua-note">' + esc(LU.msg) + '</div>' : '') + (LU.err ? '<div class="ua-note bad">' + esc(LU.err) + '</div>' : '') + body + pubHtml +
      '<p class="gm-legend">Lineups go public 24 hours before puck drop and lock at puck drop. Suspended players can\'t be added.</p>';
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

  // Manager hub: Lineups tab
  var ML = { games: [], av: {}, lines: {}, sel: {} };
  async function mlLoad(M) {
    var tid = M.team;
    var r = await sb.from('games').select('*').eq('season_id', M.season.id).or('home_id.eq.' + tid + ',away_id.eq.' + tid).gte('starts_at', new Date(Date.now() - 3 * 3600000).toISOString()).in('status', ['scheduled', 'postponed']).order('starts_at').limit(9);
    ML.games = r.data || []; ML.av = {}; ML.lines = {}; ML.sel = {};
    var ids = ML.games.map(function (g) { return g.id; });
    if (ids.length) { var l = await sb.from('game_lineups').select('*').eq('team_id', tid).in('game_id', ids); (l.data || []).forEach(function (x) { (ML.lines[x.game_id] = ML.lines[x.game_id] || {})[x.pos] = x.user_id; }); }
    for (var i = 0; i < ML.games.length; i++) { var a = await sb.rpc('team_availability', { gid: ML.games[i].id, tid: tid }); ML.av[ML.games[i].id] = a.data || []; }
  }
  function mlView(M) {
    if (!ML.games.length) return '<section class="ua-card"><h2>No upcoming games</h2><p class="ua-sub" style="margin:0">Lineups open here for each game once the schedule is out. Players mark where they can play on the <a class="ua-link" href="lineups.html">Lineups</a> page.</p></section>';
    return '<p class="ua-fine" style="margin:0">Players tell you where they can play on the Lineups page. Your team sees the lines as soon as you save; other teams see them 24 hours before puck drop. Lineups lock at puck drop.</p>' + ML.games.map(function (g) {
      var home = g.home_id === M.team, opp = M.by[home ? g.away_id : g.home_id] || {}, av = ML.av[g.id] || [], cur = ML.lines[g.id] || {}, started = Date.now() >= new Date(g.starts_at).getTime();
      var nIn = av.filter(function (x) { return x.positions.length; }).length, nOut = av.filter(function (x) { return x.answered && !x.positions.length; }).length, nQ = av.filter(function (x) { return !x.answered; }).length;
      var opts = function (pp) {
        var rank = function (x) { return x.suspended ? 4 : x.positions.indexOf(pp) >= 0 ? 0 : !x.answered ? (x.primary_pos === pp ? 1 : 2) : x.positions.length ? 2 : 3; };
        return '<option value="">Open</option>' + av.slice().sort(function (a, b) { return rank(a) - rank(b) || (a.gamertag || '').localeCompare(b.gamertag || ''); }).map(function (x) {
          var note = x.suspended ? ' · ' + x.suspended : x.positions.indexOf(pp) >= 0 ? ' · available' : !x.answered ? ' · no answer' : x.positions.length ? ' · prefers ' + x.positions.join('/') : ' · can\'t make it';
          return '<option value="' + x.user_id + '"' + (cur[pp] === x.user_id ? ' selected' : '') + (x.suspended ? ' disabled' : '') + '>' + esc((x.gamertag || 'Player') + ' (' + (x.primary_pos || '?') + ')' + note) + '</option>'; }).join('');
      };
      return '<section class="ua-card lu-card"><div class="lu-head">' + dateBox(g.starts_at) + '<span class="lu-opp"><span class="lu-vs">' + (home ? 'vs' : 'at') + '</span>' + logo(opp.name, 30) + '<b>' + esc(opp.name || '') + '</b><small>' + esc(timeLabel(g.starts_at)) + '</small></span><span class="lu-count"><span class="ua-badge">' + nIn + ' IN</span><span class="ua-badge off">' + nOut + ' OUT</span><span class="ua-badge off">' + nQ + ' NO ANSWER</span></span></div>' +
        '<div class="lu-set" data-lset="' + g.id + '">' + SLOTS.map(function (pp) { return '<label class="lu-sel"><b>' + pp + '</b><select data-lslot="' + pp + '"' + (started ? ' disabled' : '') + ' aria-label="' + pp + '">' + opts(pp) + '</select></label>'; }).join('') + '</div>' +
        (started ? '<p class="lu-lock">Locked at puck drop.</p>' : '<div class="ua-actions"><button class="ua-btn small" type="button" data-lsave="' + g.id + '">Save lineup</button><span class="ua-fine" data-lmsg="' + g.id + '"></span></div>') + '</section>';
    }).join('');
  }
  function mlWire(host, M, ctx) {
    host.querySelectorAll('[data-lsave]').forEach(function (b) { b.onclick = async function () {
      var gid = Number(b.getAttribute('data-lsave')), box = host.querySelector('[data-lset="' + gid + '"]'), slots = {}, seen = {}, dup = '';
      box.querySelectorAll('[data-lslot]').forEach(function (s) { if (!s.value) return; if (seen[s.value]) dup = 'Each player can only fill one spot.'; seen[s.value] = 1; slots[s.getAttribute('data-lslot')] = s.value; });
      var m = host.querySelector('[data-lmsg="' + gid + '"]');
      if (dup) { m.textContent = dup; return; }
      b.disabled = true; b.textContent = 'Saving...';
      var r = await sb.rpc('set_lineup', { gid: gid, tid: M.team, slots: slots });
      if (r.error) { b.disabled = false; b.textContent = 'Save lineup'; m.textContent = r.error.message; return; }
      M.msg = 'Lineup saved. Players added got a notification.'; await ctx.reload();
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
      '<div class="ua-field"><label>Week</label><input type="text" inputmode="numeric" data-f="w" value="' + esc(g && g.week ? g.week : '') + '"></div>' +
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
    var list = SC.games.filter(function (g) { return !SC.week || (SC.week === 'bad' ? bad[g.id] : String(g.week) === SC.week); });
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
      (SC.games.length ? '<section class="ua-card"><div class="ua-status"><h2>Publish</h2><span class="ua-badge' + (s.schedule_published ? '' : ' off') + '" style="margin-left:auto">' + (s.schedule_published ? 'PUBLISHED' : 'NOT PUBLISHED') + '</span></div><p class="ua-sub" style="margin:0">' + (s.schedule_published ? 'Everyone can see the schedule, scores and standings' + (s.is_test ? ' (staff only, since this is a test season)' : '') + '.' : 'Only staff and team management can see it right now. Check it over, fix any conflicts, then publish.') + '</p>' +
        (lead ? '<div class="ua-actions"><button class="ua-btn' + (s.schedule_published ? ' ghost' : '') + '" type="button" id="sc-pub">' + (s.schedule_published ? 'Unpublish' : 'Publish schedule') + '</button><a class="ua-btn ghost" href="schedule.html" target="_blank" rel="noopener">View public page</a></div>' : '') + '</section>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>Games</h2><span class="ua-fine" style="margin-left:auto">' + SC.games.length + ' games' + (nBad ? ' · <b class="sc-bad">' + nBad + ' in conflict</b>' : '') + '</span></div>' +
        '<div class="ss-add"><select id="sc-week" aria-label="Week"><option value="">All weeks</option>' + (nBad ? '<option value="bad"' + (SC.week === 'bad' ? ' selected' : '') + '>Conflicts only</option>' : '') + weekList.map(function (w) { return '<option value="' + w + '"' + (String(w) === SC.week ? ' selected' : '') + '>Week ' + w + '</option>'; }).join('') + '</select><button class="ua-btn ghost small" type="button" id="sc-addbtn">Add a game</button></div>' +
        (SC.add ? gameEditor(null) : '') +
        (days.length ? days.map(function (k) { return '<div class="sc-day"><span class="ua-lbl">' + esc(etDay(by[k][0].starts_at).toUpperCase()) + '</span>' + by[k].map(function (g) {
          var h = tm[g.home_id] || {}, a = tm[g.away_id] || {};
          return '<div class="sc-g' + (bad[g.id] ? ' bad' : '') + (g.status === 'cancelled' ? ' off' : '') + '"><span class="sc-t">' + t12(etTime(g.starts_at)) + '</span><span class="sc-m">' + logo(a.name, 22) + '<b>' + esc(a.abbr || '?') + '</b>' + (g.status === 'final' ? ' ' + g.away_score : '') + ' <i>at</i> ' + logo(h.name, 22) + '<b>' + esc(h.abbr || '?') + '</b>' + (g.status === 'final' ? ' ' + g.home_score : '') + '</span>' +
            '<span class="sc-s">' + (bad[g.id] ? '<span class="ua-badge warn">CONFLICT</span>' : '') + (g.status !== 'scheduled' ? '<span class="ua-badge off">' + g.status.toUpperCase() + '</span>' : '') + (g.week ? '<small>W' + g.week + '</small>' : '') + '<button class="ua-btn ghost small" type="button" data-sce="' + g.id + '">Edit</button></span></div>' + (SC.edit === g.id ? gameEditor(g) : '');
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
    var ab = $('sc-addbtn'); if (ab) ab.onclick = function () { SC.add = !SC.add; SC.edit = null; rerender(); };
    el.querySelectorAll('[data-sce]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-sce')); SC.edit = SC.edit === id ? null : id; SC.add = false; rerender(); }; });
    el.querySelectorAll('[data-sccancel]').forEach(function (b) { b.onclick = function () { SC.edit = null; SC.add = false; rerender(); }; });
    el.querySelectorAll('[data-sced] [data-f=t]').forEach(function (s2) { s2.onchange = function () { s2.parentNode.querySelector('[data-f=t2]').hidden = s2.value !== 'other'; }; });
    el.querySelectorAll('[data-scsave]').forEach(function (b) { b.onclick = async function () {
      var box = b.closest('[data-sced]'), f = function (k) { var i = box.querySelector('[data-f=' + k + ']'); return i ? i.value.trim() : ''; };
      var t = f('t') === 'other' ? f('t2') : f('t'), id = b.getAttribute('data-scsave'), wv = f('w').replace(/\D/g, '');
      b.disabled = true;
      var r = await sb.rpc('save_game', { gid: id === 'new' ? null : Number(id), sid: s.id, d: f('d'), t: t, home: Number(f('h')), away: Number(f('a')), st: f('st') || 'scheduled', k: 'regular', wk: wv ? Number(wv) : null, msg: f('n') || null });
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
    GR.count = GR.games.filter(needsAttention).length; G.sid = null;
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
    el.innerHTML = (GR.msg ? '<div class="ua-note">' + esc(GR.msg) + '</div>' : '') + (GR.err ? '<div class="ua-note bad">' + esc(GR.err) + '</div>' : '') +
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
    el.querySelectorAll('[data-grsave]').forEach(function (b) { b.onclick = async function () { var hs = $('gr-hs').value.trim(), as = $('gr-as').value.trim(); if (!/^\d{1,2}$/.test(hs) || !/^\d{1,2}$/.test(as)) { GR.err = 'Enter both scores.'; return rerender(); } var gid = Number(b.getAttribute('data-grsave')); var r = await sb.rpc('report_game', { gid: gid, tid: null, hs: Number(hs), aws: Number(as), how: $('gr-dec').value, players: null, finalize: true }); if (!r.error) await sb.rpc('staff_game', { gid: gid, what: 'resolve' }); done(r, 'Score saved and locked.'); }; });
    el.querySelectorAll('[data-gract]').forEach(function (b) { b.onclick = async function () { var what = b.getAttribute('data-gract'); if ((what === 'clear' || what.indexOf('forfeit') === 0) && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; } done(await sb.rpc('staff_game', { gid: Number(b.getAttribute('data-gid')), what: what }), { lock: 'Locked.', unlock: 'Unlocked. Teams can fix it for the next 12 hours.', resolve: 'Dispute closed. Score kept and locked.', clear: 'Result cleared.', forfeit_home: 'Forfeit recorded.', forfeit_away: 'Forfeit recorded.' }[what]); }; });
  }
  window.UHLStaffCountsGames = function () { return { games: GR.count || 0 }; };
  if (U.ready) U.ready.then(async function () { if (U.page() === 'admin.html' && isStaff()) { await grLoad(); if (window.UHLStaffSidebarRefresh) window.UHLStaffSidebarRefresh(); } });

  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'schedc', label: 'Schedule creator', roles: LEAD, load: scLoad, render: scRender },
    { id: 'gamesc', label: 'Game results', roles: SUPPORT, load: grLoad, render: grRender },
    { id: 'playoffsc', label: 'Playoffs and bracket', roles: LEAD, load: poLoad, render: poRender }
  ]);
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['schedule.html'] = schedulePage;
  window.UHLPages['standings.html'] = standingsPage;
  window.UHLPages['stats.html'] = statsPage;
  window.UHLPages['game.html'] = gamePage;
  window.UHLPages['lineups.html'] = lineupsPage;
})();
