/* UHL Matchups: game night previews by week, built like the mockup.
   Week and night pickers, then a card per game: records, streaks, season series, players to watch,
   lineup status and a tale of the tape from stats the league actually collects. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;
  var ET = 'America/Toronto';
  var M = { sid: null, week: null, night: null };

  function LG() { return window.UHLLeague; }
  function etDay(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: ET }); }
  function z() { return window.UHLTime ? window.UHLTime.zone() : undefined; }
  function time(d) { return window.UHLTime ? window.UHLTime.time(d) : new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function dayName(day, o) { return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o)); }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function logo(name, px) { if (M.pro) return window.UHLProCrest(M.byName[name] || {}, px); return window.UHLLogo ? '<span class="lg-logo" aria-hidden="true">' + window.UHLLogo(name, px) + '</span>' : ''; }
  function color(t) { return window.UHLTeamAccent ? window.UHLTeamAccent(t) : '#2266B0'; }
  function fmt(n, d) { return n == null || isNaN(n) ? '–' : Number(n).toFixed(d); }

  async function load(sid) {
    var dp=window.UHLDemoPreview;if(dp&&dp.id(sid)){var d=await dp.get(dp.id(sid),'sixes');M.teams={};dp.teams(d).forEach(function(t){M.teams[t.id]=t;});M.games=dp.games(d);M.stats=dp.stats(d);M.demo=d;M.sid=sid;team();return;}
    M.demo=null;
    var r = await Promise.all([
      sb.from('teams').select('id, name, abbr, conference, division').eq('season_id', sid),
      sb.from('games').select('id, kind, week, starts_at, home_id, away_id, status, home_score, away_score, decided, forfeit').eq('season_id', sid).neq('status', 'cancelled').order('starts_at').order('id').limit(2000),
      sb.rpc('player_stats', { sid: sid, k: 'regular' })
    ]);
    var teams = {}; (r[0].data || []).forEach(function (t) { teams[t.id] = t; });
    M.teams = teams; M.games = r[1].data || []; M.stats = r[2].data || []; M.sid = sid;
    team();
  }

  // records, streaks, places and per game team stats from regular season finals
  function team() { M.T = recs('regular'); M.TP = recs('preseason'); }
  function recs(kind) {
    var T = {};
    Object.keys(M.teams).forEach(function (id) { T[id] = { w: 0, l: 0, otl: 0, gf: 0, ga: 0, gp: 0, res: [], sog: 0, hits: 0, sa: 0, sga: 0 }; });
    M.games.forEach(function (g) {
      if (g.status !== 'final' || g.kind !== kind || g.home_score == null) return;
      var h = T[g.home_id], a = T[g.away_id]; if (!h || !a) return;
      var hw = g.home_score > g.away_score, ot = g.decided === 'ot' || g.decided === 'so';
      h.gp++; a.gp++; h.gf += g.home_score; h.ga += g.away_score; a.gf += g.away_score; a.ga += g.home_score;
      var w = hw ? h : a, l = hw ? a : h; w.w++; w.res.push('W'); if (ot) { l.otl++; l.res.push('O'); } else { l.l++; l.res.push('L'); }
    });
    M.stats.forEach(function (p) { var t = T[p.team_id]; if (!t) return; if (p.goalie) { t.sa += p.sa || 0; t.sga += p.ga || 0; } else { t.sog += p.sog || 0; t.hits += p.hits || 0; } });
    Object.keys(T).forEach(function (id) {
      var t = T[id], last = t.res[t.res.length - 1], n = 0;
      for (var i = t.res.length - 1; i >= 0 && t.res[i] === last; i--) n++;
      t.pts = t.w * 2 + t.otl; t.streak = last ? (last === 'O' ? 'OT' : last) + n : '';
    });
    // place within conference (or the league when conferences aren't set)
    var groups = {};
    Object.keys(T).forEach(function (id) { var c = (M.teams[id] || {}).conference || 'League'; (groups[c] = groups[c] || []).push(id); });
    Object.keys(groups).forEach(function (c) {
      groups[c].sort(function (a, b) { var x = T[a], y = T[b]; return y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.w - x.w; })
        .forEach(function (id, i) { T[id].place = ord(i + 1) + (c === 'League' ? '' : ' in ' + c); });
    });
    return T;
  }
  // preseason games group together ahead of week 1
  function wkOf(g) { return g.kind === 'preseason' ? -1 : (g.week || 0); }
  function recOf(g) { return g.kind === 'preseason' ? M.TP : M.T; }

  function weeks() { return Array.from(new Set(M.games.map(wkOf))).sort(function (a, b) { return a - b; }); }
  function nightsOf(week) {
    var by = {}; M.games.filter(function (g) { return wkOf(g) === week; }).forEach(function (g) { (by[etDay(g.starts_at)] = by[etDay(g.starts_at)] || []).push(g); });
    return Object.keys(by).sort().map(function (d) { return [d, by[d]]; });
  }
  // default: tonight, else the next game night, else the last one played
  function pickDefault() {
    var today = etDay(Date.now());
    var next = M.games.filter(function (g) { return etDay(g.starts_at) >= today; })[0] || M.games[M.games.length - 1];
    M.week = wkOf(next); M.night = etDay(next.starts_at);
  }

  function series(g) {
    var w = {}, ties = 0; w[g.home_id] = 0; w[g.away_id] = 0;
    M.games.forEach(function (x) {
      if (x.id === g.id || x.status !== 'final' || x.home_score == null || Date.parse(x.starts_at) > Date.parse(g.starts_at)) return;
      if (!((x.home_id === g.home_id && x.away_id === g.away_id) || (x.home_id === g.away_id && x.away_id === g.home_id))) return;
      w[x.home_score > x.away_score ? x.home_id : x.away_id]++;
    });
    var a = w[g.away_id], h = w[g.home_id], A = (M.teams[g.away_id] || {}).abbr, H = (M.teams[g.home_id] || {}).abbr;
    if (!a && !h) return 'First meeting this season';
    if (a === h) return 'Season series tied ' + a + '-' + h;
    return 'Season series: ' + (a > h ? A + ' leads ' + a + '-' + h : H + ' leads ' + h + '-' + a);
  }

  function watch(tid) {
    var sk = M.stats.filter(function (p) { return p.team_id === tid && !p.goalie && p.gp; }).sort(function (a, b) { return b.pts - a.pts || b.g - a.g; }).slice(0, 2);
    var gl = M.stats.filter(function (p) { return p.team_id === tid && p.goalie && p.gp; }).sort(function (a, b) { return b.gp - a.gp; })[0];
    var href = function (p) { return M.pro ? 'profile.html?league=pro#' + p.user_id : window.UHLPlayerHref ? window.UHLPlayerHref(p.user_id) : 'profile.html#' + p.user_id; };
    var rows = sk.map(function (p) { return '<a class="mu-pl" href="' + esc(href(p)) + '"><span><b>' + esc(p.gamertag || 'Player') + '</b> <i>' + esc(p.pos || '') + '</i></span><em>' + p.g + 'G ' + p.a + 'A</em></a>'; });
    if (gl) rows.push('<a class="mu-pl" href="' + esc(href(gl)) + '"><span><b>' + esc(gl.gamertag || 'Goalie') + '</b> <i>G</i></span><em>' + (gl.sa ? '.' + String(Math.round((1 - gl.ga / gl.sa) * 1000)).padStart(3, '0') : '–') + ' SV%</em></a>');
    return rows.length ? '<div class="mu-wl"><span class="mu-k">PLAYERS TO WATCH</span>' + rows.join('') + '</div>' : '<div class="mu-wl"><span class="mu-k">PLAYERS TO WATCH</span><span class="mu-none">No games played yet</span></div>';
  }

  function tape(g) {
    var A = recOf(g)[g.away_id], H = recOf(g)[g.home_id];
    var pg = function (t, k) { return t.gp ? t[k] / t.gp : null; };
    var rows = [
      ['Goals per game', pg(A, 'gf'), pg(H, 'gf'), 2, true],
      ['Goals against per game', pg(A, 'ga'), pg(H, 'ga'), 2, false],
      ['Shots per game', pg(A, 'sog'), pg(H, 'sog'), 1, true],
      ['Hits per game', pg(A, 'hits'), pg(H, 'hits'), 1, true],
      ['Save %', A.sa ? 1 - A.sga / A.sa : null, H.sa ? 1 - H.sga / H.sa : null, 3, true]
    ];
    var ca = color(M.teams[g.away_id] || {}), ch = color(M.teams[g.home_id] || {});
    return '<div class="mu-tape" aria-label="Tale of the tape"><span class="mu-k">TALE OF THE TAPE</span>' + rows.map(function (r) {
      var a = r[1], h = r[2], tot = (a || 0) + (h || 0), wa = tot ? (a || 0) / tot * 100 : 50;
      var better = a == null || h == null || a === h ? 0 : (r[4] ? a > h : a < h) ? -1 : 1;
      var show = function (v) { return r[3] === 3 ? (v == null ? '–' : '.' + String(Math.round(v * 1000)).padStart(3, '0')) : fmt(v, r[3]); };
      return '<div class="mu-tr"><b' + (better < 0 ? ' class="up"' : '') + '>' + show(a) + '</b><span>' + esc(r[0]) + '</span><b' + (better > 0 ? ' class="up"' : '') + '>' + show(h) + '</b>' +
        '<i class="mu-bar"><i style="width:' + wa.toFixed(1) + '%;background:' + ca + '"></i><i style="width:' + (100 - wa).toFixed(1) + '%;background:' + ch + '"></i></i></div>';
    }).join('') + '</div>';
  }

  function side(g, home) {
    var id = home ? g.home_id : g.away_id, t = M.teams[id] || {}, s = recOf(g)[id] || {};
    var lu = M.lineups[g.id + ':' + id], within = Date.parse(g.starts_at) - Date.now() < 864e5;
    var lineup = g.status === 'final' ? '' : lu ? '<span class="mu-lu ok">Lineup set</span>' : within ? '<span class="mu-lu no">Lineup not set yet</span>' : '';
    return '<div class="mu-side' + (home ? ' h' : '') + '"><a class="mu-team" href="team.html?id=' + id + '">' + logo(t.name || '', 52) + '<span><span class="mu-k">' + (home ? 'HOME' : 'AWAY') + '</span><strong>' + esc(t.name || 'Team') + '</strong><small>' + esc(s.w + '-' + s.l + '-' + s.otl + (s.gp ? ' · ' + s.place : '') + (s.streak ? ' · ' + s.streak : '')) + '</small></span></a>' + watch(id) + lineup + '</div>';
  }

  function chip(g) {
    if (g.status === 'final') return '<span class="mu-chip fin">FINAL' + (g.forfeit ? ' / FORFEIT' : g.decided === 'ot' ? ' / OT' : g.decided === 'so' ? ' / SO' : '') + '</span>';
    if (g.status === 'postponed') return '<span class="mu-chip warn">POSTPONED</span>';
    var ms = Date.parse(g.starts_at) - Date.now();
    if (ms <= 0) return '<span class="mu-chip live">' + (ms > -2 * 3600e3 ? 'IN PROGRESS' : 'RESULT PENDING') + '</span>';
    if (ms < 6 * 3600e3) { var h = Math.floor(ms / 3600e3), m = Math.round(ms % 3600e3 / 6e4); return '<span class="mu-chip soon">STARTS IN ' + (h ? h + 'H ' : '') + m + 'M</span>'; }
    if (etDay(g.starts_at) === etDay(Date.now())) return '<span class="mu-chip soon">TONIGHT</span>';
    return '';
  }

  function card(g) {
    var fin = g.status === 'final' && g.home_score != null;
    var score = fin ? '<div class="mu-score"><b' + (g.away_score > g.home_score ? ' class="w"' : '') + '>' + g.away_score + '</b><span>–</span><b' + (g.home_score > g.away_score ? ' class="w"' : '') + '>' + g.home_score + '</b></div>' : '';
    return '<article class="ua-card mu-card" id="g' + g.id + '"><header class="mu-head"><span class="mu-time">' + esc(time(g.starts_at)) + '</span>' + chip(g) + '<span class="mu-ser">' + esc(series(g)) + '</span></header>' +
      '<div class="mu-body">' + side(g, false) + '<div class="mu-mid">' + score + tape(g) + '</div>' + side(g, true) + '</div>' +
      '<footer class="ua-actions mu-foot"><a class="ua-btn small" href="game.html?id=' + g.id + '">' + (fin ? 'Recap and box score' : 'Game preview') + '</a>' + (fin ? '' : '<a class="ua-btn ghost small" href="lineups.html">Lineups</a>') + '<a class="ua-btn ghost small" href="standings.html">Standings</a></footer></article>';
  }

  async function lineups(ids) {
    M.lineups = {};
    if(M.pro){M.lineups=M.pro.lineups;return;}
    if(M.demo){M.demo.data.games.forEach(function(g){window.UHLDemoPreview.lines(M.demo,g).forEach(function(l){M.lineups[l.game_id+':'+l.team_id]=true;});});return;}
    if (!ids.length) return;
    var r = await sb.from('game_lineups').select('game_id, team_id').in('game_id', ids);
    (r.data || []).forEach(function (x) { M.lineups[x.game_id + ':' + x.team_id] = true; });
  }

  async function page() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var lg = LG(); if (!lg) return;
    if (!lg.L.sid) await lg.loadSeasons();
    var s = lg.season();
    var top = function (sub, tools) { return (lg.L.seasons.length ? lg.seasonBar(function () { M.sid = null; M.week = null; page(); }) : '') + '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : '') + (M.week === -1 ? ' · PRESEASON' : M.week ? ' · WEEK ' + M.week + (weeks().length ? ' OF ' + weeks()[weeks().length - 1] : '') : '') + '</span><h1>Matchups</h1><span class="rc-sub">' + sub + '</span></span>' + (tools ? '<span class="rc-tools">' + tools + '</span>' : '') + '</div>'; };
    if (!s) { host.innerHTML = top('Game night previews, lineups and results.'); var box = document.createElement('div'); host.appendChild(box); return lg.noSeason(box, 'Matchups'); }
    if (M.sid !== s.id) { host.innerHTML = top('Loading game nights…'); await load(s.id); M.week = null; }
    if (!M.games.length) {
      host.innerHTML = top('Game night previews, lineups and results.') + '<section class="ua-card"><span class="ua-badge off" style="align-self:flex-start">COMING SOON</span><h2>Matchups show up once the schedule is out</h2><p class="ua-sub">Every game night gets a preview here: records, players to watch, lineups and the tale of the tape.</p><div class="ua-actions"><a class="ua-btn ghost" href="timeline.html">Season timeline</a></div></section>';
      return;
    }
    M.pro = null; M.redraw = page;
    return draw(host, top);
  }

  // shared by the NHL page and the Pro League (where a round plays the part of a week)
  async function draw(host, top) {
    var W = M.pro ? 'Round' : 'Week';
    var q = new URLSearchParams(location.search);
    if (M.week === null) { pickDefault(); if (q.get('week')) { M.week = Number(q.get('week')); M.night = null; } }
    var ws = weeks(), wi = ws.indexOf(M.week); if (wi < 0) { M.week = ws[0]; wi = 0; }
    var nights = nightsOf(M.week);
    if (!nights.some(function (n) { return n[0] === M.night; })) { var today = etDay(Date.now()); M.night = (nights.filter(function (n) { return n[0] >= today; })[0] || nights[nights.length - 1])[0]; }
    var cur = nights.filter(function (n) { return n[0] === M.night; })[0][1];
    await lineups(cur.map(function (g) { return g.id; }));
    var today = etDay(Date.now());
    var tools = '<span class="mu-wk"><button type="button" class="mu-arr" id="mu-prev" aria-label="Previous week"' + (wi <= 0 ? ' disabled' : '') + '>‹</button><b>' + (M.week === -1 ? 'Preseason' : M.week ? W + ' ' + M.week : 'Unscheduled ' + W.toLowerCase()) + '</b><button type="button" class="mu-arr" id="mu-next" aria-label="Next week"' + (wi >= ws.length - 1 ? ' disabled' : '') + '>›</button></span>';
    var strip = '<div class="mu-nights" role="tablist" aria-label="Game night">' + nights.map(function (n) {
      var d = n[0], gs = n[1], done = gs.every(function (g) { return g.status === 'final' || g.status === 'postponed'; });
      var tag = d === today ? (done ? 'TONIGHT · FINALS' : 'TONIGHT') : done ? 'FINALS' : d < today ? 'RESULTS PENDING' : 'UPCOMING';
      return '<button type="button" role="tab" data-night="' + d + '" aria-selected="' + (d === M.night) + '"><span class="mu-k">' + esc(dayName(d, { weekday: 'short' }).toUpperCase()) + ' · ' + tag + '</span><strong>' + esc(dayName(d, { weekday: 'short', month: 'short', day: 'numeric' })) + '</strong><small>' + gs.map(function (g) { return esc(((M.teams[g.away_id] || {}).abbr || '?') + ' @ ' + ((M.teams[g.home_id] || {}).abbr || '?')); }).join(' · ') + '</small></button>';
    }).join('') + '</div>';
    var sub = esc(dayName(M.night, { weekday: 'short', month: 'short', day: 'numeric' })) + ' · ' + cur.length + ' game' + (cur.length === 1 ? '' : 's') + ' · times in your time zone';
    host.innerHTML = top(sub, tools) + strip + '<div class="mu-list">' + cur.map(card).join('') + '</div>';
    var go = function (d) { M.week = ws[wi + d]; M.night = null; M.redraw(); };
    var p = document.getElementById('mu-prev'), n = document.getElementById('mu-next');
    if (p) p.onclick = function () { go(-1); }; if (n) n.onclick = function () { go(1); };
    host.querySelectorAll('[data-night]').forEach(function (b) { b.onclick = function () { M.night = b.getAttribute('data-night'); M.redraw(); }; });
    if (M.pro) {
      var base = 'proleague.html?event=' + encodeURIComponent(M.pro.event) + '&view=';
      host.querySelectorAll('a[href^="game.html?id="]').forEach(function (x) { x.href = x.getAttribute('href').replace('game.html?id=', 'game.html?league=pro&id='); });
      host.querySelectorAll('a[href^="team.html?id="]').forEach(function (x) { x.href = base + 'team&team=' + x.getAttribute('href').split('=')[1]; });
      host.querySelectorAll('a[href="lineups.html"]').forEach(function (x) { x.href = base + 'lineups'; });
      host.querySelectorAll('a[href="standings.html"]').forEach(function (x) { x.href = base + 'standings'; });
    }
    var sel = host.querySelector('.mu-nights [aria-selected=true]'); if (sel && sel.parentNode.scrollWidth > sel.parentNode.clientWidth) sel.parentNode.scrollLeft = sel.getBoundingClientRect().left - sel.parentNode.getBoundingClientRect().left + sel.parentNode.scrollLeft - 16;
  }

  window.UHLPages = window.UHLPages || {};
  window.UHLPages['matchups.html'] = page;
  // Pro League Matchups: ctx = { event, teams: [plg teams], games: [plg games], stats, lineups: [{game_id, team_id}] }
  window.UHLMatchupsPro = function (host, ctx) {
    if (!host) return;
    var teams = {}, byName = {};
    ctx.teams.forEach(function (t) { teams[t.id] = t; byName[t.name] = t; });
    var lu = {}; (ctx.lineups || []).forEach(function (x) { lu[x.game_id + ':' + x.team_id] = true; });
    if (M.sid !== 'pro-' + ctx.event) M.week = null;
    M.sid = 'pro-' + ctx.event; M.demo = null; M.pro = { event: ctx.event, lineups: lu }; M.byName = byName;
    M.teams = teams; M.games = ctx.games.map(window.UHLProGame).filter(function (g) { return g.status !== 'cancelled'; }); M.stats = ctx.stats || [];
    team();
    if (!M.games.length) { host.innerHTML = '<section class="ua-card"><h2>Matchups show up once the schedule is out</h2><p class="ua-sub" style="margin:0">Every game night gets a preview here: records, players to watch, lineups and the tale of the tape.</p></section>'; return; }
    var top = function (sub, tools) { return '<div class="mu-protop"><span class="rc-sub">' + sub + '</span>' + (tools || '') + '</div>'; };
    M.redraw = function () { M.pro = { event: ctx.event, lineups: lu }; return draw(host, top); };
    return M.redraw();
  };
})();
