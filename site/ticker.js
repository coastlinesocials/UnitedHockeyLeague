/* UHL live score ticker: the scrolling bar at the top of every page.
   Shows the latest game night's finals and the next game night, in the viewer's time zone.
   Until a published season has games on its published schedule, the Season 9 signup bar stays. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  // the Pro League pages have their own starting soon bar
  if (/^proleague/.test(U.page())) return;
  var sb = U.sb, esc = U.esc;
  var REFRESH = 120000;
  var ET = 'America/Toronto';

  function etDay(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: ET }); }
  function dayLabel(day, today) {
    var a = new Date(day + 'T12:00:00Z'), b = new Date(today + 'T12:00:00Z'), diff = Math.round((a - b) / 864e5);
    if (diff === 0) return 'Tonight';
    if (diff === -1) return 'Last night';
    if (diff === 1) return 'Tomorrow';
    return a.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  }
  function time(d) { return window.UHLTime ? window.UHLTime.time(d) : new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function logo(name) { return window.UHLLogo ? '<span class="uhl-logo-img" aria-hidden="true">' + window.UHLLogo(name, 14) + '</span>' : ''; }

  async function load() {
    var s = await sb.from('seasons').select('id, name, league, created_at, signups_open').eq('published', true).eq('is_test', false).eq('schedule_published', true).order('created_at', { ascending: false }).limit(1);
    var season = s.data && s.data[0];
    if (!season) return null;
    var res = await Promise.all([
      sb.from('teams').select('id, name, abbr').eq('season_id', season.id),
      sb.from('games').select('id, starts_at, status, home_id, away_id, home_score, away_score, decided, forfeit, kind').eq('season_id', season.id).neq('status', 'cancelled').order('starts_at').limit(1000)
    ]);
    var games = res[1].data || [];
    if (!games.length) return null;
    // preseason: keep the signup bar until the first game is a week away
    if (!games.some(function (g) { return g.status === 'final'; }) && Date.parse(games[0].starts_at) - Date.now() > 7 * 864e5) return null;
    var teams = {}; (res[0].data || []).forEach(function (t) { teams[t.id] = t; });
    return { season: season, teams: teams, games: games };
  }

  // regular season record before a given game: wins, losses, overtime losses
  function records(games) {
    var rec = {};
    var add = function (id) { return rec[id] || (rec[id] = [0, 0, 0]); };
    games.forEach(function (g) {
      if (g.status !== 'final' || g.kind === 'playoff' || g.home_score == null) return;
      var hw = g.home_score > g.away_score, ot = g.decided === 'ot' || g.decided === 'so';
      add(hw ? g.home_id : g.away_id)[0]++;
      add(hw ? g.away_id : g.home_id)[ot ? 2 : 1]++;
    });
    return rec;
  }

  function pick(data) {
    var now = Date.now(), today = etDay(now), byDay = {};
    data.games.forEach(function (g) { (byDay[etDay(g.starts_at)] = byDay[etDay(g.starts_at)] || []).push(g); });
    var days = Object.keys(byDay).sort();
    var past = days.filter(function (d) { return d < today && byDay[d].some(function (g) { return g.status === 'final'; }); }).pop();
    var next = days.filter(function (d) { return d >= today; })[0];
    // a finished night today counts as the latest results; the next night is then the following one
    if (next === today && byDay[today].every(function (g) { return g.status === 'final' || g.status === 'postponed'; })) { past = today; next = days.filter(function (d) { return d > today; })[0]; }
    var groups = [];
    if (past) groups.push([past === today ? 'Tonight' : dayLabel(past, today), byDay[past]]);
    if (next) groups.push([dayLabel(next, today), byDay[next]]);
    if (!groups.length && days.length) { var last = days[days.length - 1]; groups.push([dayLabel(last, today), byDay[last]]); }
    return groups;
  }

  function item(g, data, rec) {
    var a = data.teams[g.away_id] || {}, h = data.teams[g.home_id] || {};
    var fin = g.status === 'final' && g.home_score != null, started = Date.parse(g.starts_at) <= Date.now();
    var aw = fin && g.away_score > g.home_score, hw = fin && g.home_score > g.away_score;
    var r = function (id) { var x = rec[id] || [0, 0, 0]; return x[0] + '-' + x[1] + '-' + x[2]; };
    var tag = fin ? 'FINAL' + (g.forfeit ? ' / FF' : g.decided === 'ot' ? ' / OT' : g.decided === 'so' ? ' / SO' : '') :
      g.status === 'postponed' ? 'POSTPONED' : started ? (Date.now() - Date.parse(g.starts_at) < 2 * 3600e3 ? 'IN PROGRESS' : 'RESULT PENDING') : time(g.starts_at).toUpperCase();
    var side = function (t, id, val, win) { return '<span class="uhl-tr' + (win ? ' w' : '') + '">' + logo(t.name || '') + '<b>' + esc(t.abbr || '?') + '</b><em>' + esc(String(val)) + '</em></span>'; };
    var label = fin ? (a.name || a.abbr) + ' ' + g.away_score + ', ' + (h.name || h.abbr) + ' ' + g.home_score + ', final' : (a.name || a.abbr) + ' at ' + (h.name || h.abbr) + ', ' + tag.toLowerCase();
    return '<a class="uhl-tg' + (fin ? '' : ' up') + '" href="game.html?id=' + g.id + '" aria-label="' + esc(label) + '">' +
      side(a, g.away_id, fin ? g.away_score : r(g.away_id), aw) + side(h, g.home_id, fin ? g.home_score : r(g.home_id), hw) + '<span class="uhl-ts">' + esc(tag) + '</span></a>';
  }

  var PAUSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"></path></svg>';
  var PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z"></path></svg>';
  var paused = false;

  function render(data) {
    var groups = pick(data);
    if (!groups.length) return;
    var rec = records(data.games), n = 0;
    var run = groups.map(function (gr) { n += gr[1].length; return '<span class="uhl-tl">' + esc(gr[0]) + '</span>' + gr[1].map(function (g) { return item(g, data, rec); }).join(''); }).join('') +
      (data.season.signups_open ? '<a class="uhl-tsign" href="account.html"><b>' + esc(data.season.name.toUpperCase()) + '</b>Signups are open<em>Sign up</em></a>' : '');
    var lg = (data.season.league || 'nhl').toLowerCase();
    var t = document.getElementById('uhl-tick') || document.createElement('div');
    t.id = 'uhl-tick'; t.setAttribute('role', 'region'); t.setAttribute('aria-label', 'Scores');
    if (paused) t.classList.add('paused');
    t.innerHTML = '<a class="uhl-tbadge" href="schedule.html" aria-label="Full schedule and scores"><i class="uhl-lgb ' + esc(lg) + '">' + esc(lg.toUpperCase()) + '</i><span>Scores</span></a>' +
      '<div class="uhl-tv"><div class="uhl-tt">' + run + '<span aria-hidden="true" class="uhl-tdup">' + run.replace(/<a /g, '<a tabindex="-1" ') + '</span></div></div>' +
      '<button type="button" class="uhl-tp" aria-label="' + (paused ? 'Play scores' : 'Pause scores') + '" aria-pressed="' + paused + '">' + (paused ? PLAY : PAUSE) + '</button>';
    t.querySelector('.uhl-tt').style.animationDuration = Math.max(25, n * 6) + 's';
    t.querySelector('.uhl-tp').onclick = function () { paused = t.classList.toggle('paused'); this.setAttribute('aria-pressed', String(paused)); this.setAttribute('aria-label', paused ? 'Play scores' : 'Pause scores'); this.innerHTML = paused ? PLAY : PAUSE; };
    if (!t.parentNode) {
      var bar = document.getElementById('uhl-livebar');
      if (bar) bar.replaceWith(t); else document.body.insertBefore(t, document.body.firstChild);
    }
  }

  async function tick() {
    try { var d = await load(); if (d) render(d); } catch (e) { console.error('UHL ticker', e); }
  }
  // the signup bar is drawn first; swap it once the data is in
  (U.ready || Promise.resolve()).then(function () {
    tick();
    setInterval(function () { if (!document.hidden) tick(); }, REFRESH);
  });
})();
