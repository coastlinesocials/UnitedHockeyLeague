/* UHL home page during the season, built like the mockup.
   Once a published season's games are within two days (or underway), the preseason "We're back" hero
   becomes a game night hero, and standings, leaders, transactions and streams join the page.
   The preseason road map and game night cards hide. The page redraws itself, so this re-applies when needed. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;
  var ET = 'America/Toronto';
  var H = null, obs = null;

  function etDay(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: ET }); }
  function time(d) { return window.UHLTime ? window.UHLTime.time(d) : new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  // OPT lets another league (the Pro League home) reuse the game night tiles with its own logos, links and label
  var NHL_OPT = { label: 'UHL NHL', game: function (id) { return 'game.html?id=' + id; }, buttons: '<a class="hm-btn pri" href="matchups.html">Matchup previews</a><a class="hm-btn" href="schedule.html">Full schedule</a>' }, OPT = NHL_OPT;
  function logo(n, px) { if (OPT.logo) return OPT.logo(n, px); return window.UHLLogo ? '<span class="lg-logo" aria-hidden="true">' + window.UHLLogo(n, px) + '</span>' : ''; }
  function ago(d) { var s = (Date.now() - Date.parse(d)) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' hours ago' : s < 172800 ? 'Yesterday' : Math.round(s / 86400) + ' days ago'; }

  async function load() {
    var s = await sb.from('seasons').select('id, name, signups_open').eq('published', true).eq('is_test', false).eq('schedule_published', true).order('created_at', { ascending: false }).limit(1);
    var season = s.data && s.data[0]; if (!season) return null;
    var q = await Promise.all([
      sb.from('teams').select('id, name, abbr, conference').eq('season_id', season.id),
      sb.from('games').select('id, kind, week, starts_at, home_id, away_id, status, home_score, away_score, decided, forfeit').eq('season_id', season.id).neq('status', 'cancelled').order('starts_at').order('id').limit(2000)
    ]);
    var games = q[1].data || [];
    if (!games.length) return null;
    var started = games.some(function (g) { return g.status === 'final'; }) || Date.parse(games[0].starts_at) - Date.now() < 2 * 864e5;
    if (!started) return null;
    var q2 = await Promise.all([
      sb.rpc('player_stats', { sid: season.id, k: 'regular' }),
      sb.rpc('transactions_feed', { sid: season.id, lim: 6 })
    ]);
    var teams = {}; (q[0].data || []).forEach(function (t) { teams[t.id] = t; });
    var D = { season: season, teams: teams, games: games, stats: q2[0].data || [], moves: q2[1].data || [] };
    records(D);
    nights(D);
    var ids = D.tonight.map(function (g) { return g.id; });
    var lu = ids.length ? await sb.from('game_lineups').select('game_id, team_id').in('game_id', ids) : { data: [] };
    D.lineups = {}; (lu.data || []).forEach(function (x) { D.lineups[x.game_id + ':' + x.team_id] = true; });
    // tonight's players who stream
    var tids = []; D.tonight.forEach(function (g) { tids.push(g.home_id, g.away_id); });
    if (tids.length) {
      var rs = await sb.from('roster_spots').select('team_id, profiles(id, gamertag, twitch, discord_name)').eq('season_id', season.id).in('team_id', tids).neq('status', 'camp');
      D.streams = (rs.data || []).filter(function (x) { return x.profiles && x.profiles.twitch; }).map(function (x) { return { team: teams[x.team_id], name: window.UHLLive.displayName(x.profiles,x.profiles.id,false), uid: x.profiles.id, twitch: String(x.profiles.twitch).replace(/^@/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//, '') }; });
    } else D.streams = [];
    return D;
  }

  // tonight (or the next game night) and the last night with results
  function nights(D) {
    var games = D.games, today = etDay(Date.now()), days = Array.from(new Set(games.map(function (g) { return etDay(g.starts_at); }))).sort();
    D.night = days.filter(function (d) { return d >= today; })[0] || days[days.length - 1];
    D.last = days.filter(function (d) { return d < D.night && games.some(function (g) { return etDay(g.starts_at) === d && g.status === 'final'; }); }).pop();
    D.tonight = games.filter(function (g) { return etDay(g.starts_at) === D.night; });
    D.lastGames = D.last ? games.filter(function (g) { return etDay(g.starts_at) === D.last; }) : [];
  }
  function records(D) {
    var R = {};
    Object.keys(D.teams).forEach(function (id) { R[id] = { w: 0, l: 0, otl: 0, gf: 0, ga: 0, gp: 0, res: [] }; });
    D.games.forEach(function (g) {
      if (g.status !== 'final' || g.kind !== 'regular' || g.home_score == null || !R[g.home_id] || !R[g.away_id]) return;
      var h = R[g.home_id], a = R[g.away_id], hw = g.home_score > g.away_score, ot = g.decided === 'ot' || g.decided === 'so';
      h.gp++; a.gp++; h.gf += g.home_score; h.ga += g.away_score; a.gf += g.away_score; a.ga += g.home_score;
      (hw ? h : a).w++; (hw ? h : a).res.push('W'); (hw ? a : h)[ot ? 'otl' : 'l']++; (hw ? a : h).res.push(ot ? 'OT' : 'L');
    });
    Object.keys(R).forEach(function (id) { var r = R[id], last = r.res[r.res.length - 1], k = 0; for (var i = r.res.length - 1; i >= 0 && r.res[i] === last; i--) k++; r.pts = r.w * 2 + r.otl; r.streak = last ? last + k : '–'; });
    D.R = R;
    D.table = Object.keys(R).sort(function (a, b) { var x = R[a], y = R[b]; return y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.w - x.w; });
  }

  function heroHtml(D) {
    var today = etDay(Date.now()), isTonight = D.night === today;
    var dayTxt = new Date(D.night + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
    var allDone = D.tonight.every(function (g) { return g.status === 'final' || g.status === 'postponed'; });
    var n = D.tonight.length;
    var title = isTonight ? (allDone ? 'Tonight\'s finals' : n + ' game' + (n === 1 ? '' : 's') + ' tonight') : 'Next up: ' + new Date(D.night + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
    // compact tiles grouped by puck drop, so a full night (every team in every slot) still fits
    var rec = function (id) { var r = D.R[id] || { w: 0, l: 0, otl: 0 }; return r.w + '-' + r.l + '-' + r.otl; };
    var tileOf = function (g) {
      var a = D.teams[g.away_id] || {}, h = D.teams[g.home_id] || {}, fin = g.status === 'final' && g.home_score != null;
      var ms = Date.parse(g.starts_at) - Date.now(), lA = D.lineups[g.id + ':' + g.away_id], lH = D.lineups[g.id + ':' + g.home_id];
      // the slot header carries live/upcoming; tiles only flag what differs from it
      var st = fin ? (g.decided === 'ot' || g.decided === 'so' ? [g.decided.toUpperCase(), 'fin'] : ['', '']) : g.status === 'postponed' ? ['PPD', 'ppd'] : ms <= -2 * 3600e3 ? ['PENDING', 'live'] : ms > 0 && lA && lH ? ['✓', 'ok'] : ['', ''];
      var row = function (t, id, sc, w) { return '<span class="hc-r' + (fin && !w ? ' dim' : '') + '">' + logo(t.name || '', 20) + '<b>' + esc(t.abbr || '?') + '</b><small>' + rec(id) + '</small>' + (fin ? '<em>' + sc + '</em>' : '') + '</span>'; };
      return '<a class="hc-t' + (fin ? ' fin' : '') + '" href="' + OPT.game(g.id) + '" aria-label="' + esc((a.name || '') + ' at ' + (h.name || '')) + '">' + row(a, g.away_id, g.away_score, fin && g.away_score > g.home_score) + row(h, g.home_id, g.home_score, fin && g.home_score > g.away_score) + (st[0] ? '<i class="hc-s ' + st[1] + '">' + st[0] + '</i>' : '') + '</a>';
    };
    var slots = []; D.tonight.forEach(function (g) { var s = slots[slots.length - 1]; if (!s || s.t !== g.starts_at) slots.push(s = { t: g.starts_at, g: [] }); s.g.push(g); });
    var slotHtml = slots.map(function (s) {
      var ms = Date.parse(s.t) - Date.now(), done = s.g.every(function (g) { return g.status === 'final' || g.status === 'postponed'; });
      var live = !done && ms <= 0, fins = s.g.filter(function (g) { return g.status === 'final'; }).length;
      var note = done ? 'Finals' : ms <= 0 ? 'In progress' + (fins ? ' · ' + fins + ' final' : '') : ms < 3600e3 ? 'Puck drop in ' + Math.max(1, Math.round(ms / 6e4)) + ' min' : 'Lineups lock at puck drop';
      return '<div class="hc-slot"><div class="hc-sh">' + (live ? '<i class="hc-dot" aria-hidden="true"></i>' : '') + '<b>' + esc(time(s.t)) + '</b><span>' + s.g.length + ' game' + (s.g.length === 1 ? '' : 's') + ' · ' + note + '</span></div><div class="hc-grid">' + s.g.map(tileOf).join('') + '</div></div>';
    }).join('');
    var last = D.lastGames.filter(function (g) { return g.status === 'final' && g.home_score != null; }).map(function (g) {
      var a = D.teams[g.away_id] || {}, h = D.teams[g.home_id] || {}, aw = g.away_score > g.home_score;
      return '<a class="hm-l" href="' + OPT.game(g.id) + '"><span><span class="' + (aw ? 'w' : '') + '">' + logo(a.name || '', 16) + esc(a.name || '') + '<b>' + g.away_score + '</b></span><span class="' + (aw ? '' : 'w') + '">' + logo(h.name || '', 16) + esc(h.name || '') + '<b>' + g.home_score + '</b></span></span><em>FINAL' + (g.decided === 'ot' ? ' OT' : g.decided === 'so' ? ' SO' : '') + '</em></a>';
    }).join('');
    return '<section class="hm-hero" data-hm><div class="hm-in"><div class="hm-top"><div><span class="hm-k"><i class="' + (isTonight && !allDone ? 'on' : '') + '"></i>GAME NIGHT · ' + dayTxt + ' · ' + esc(OPT.label) + '</span><h1>' + esc(title) + '</h1></div><div class="hm-btns">' + OPT.buttons + '</div></div>' +
      '<div class="hc-slots">' + slotHtml + '</div>' + (last ? '<div class="hm-last"><span>' + (D.last === etDay(Date.now() - 864e5) ? 'Last night' : 'Last game night') + '</span><div>' + last + '</div></div>' : '') + '</div></section>';
  }

  // D: { teams: {id: team}, games: NHL shaped games, lineups: {'game:team': true} }; opt: { label, logo(name, px), game(id), buttons }
  window.UHLGameNightHero = function (D, opt) {
    if (!D.games || !D.games.length) return '';
    OPT = Object.assign({}, NHL_OPT, opt || {});
    try { D.lineups = D.lineups || {}; records(D); nights(D); return heroHtml(D); } finally { OPT = NHL_OPT; }
  };
  function bodyHtml(D) {
    var R = D.R, s = D.season;
    var office = s.signups_open ? '<section class="hm-office" data-hm><span class="hm-tag">LEAGUE OFFICE</span><span><strong>' + esc(s.name) + ' signups are still open.</strong><small>Late signups can still be drafted, picked up in bidding or join the spare pool.</small></span><span class="hm-ob"><a class="ua-btn small" href="account.html">Sign up</a><a class="ua-btn ghost small" href="rules.html">Read the rules</a></span></section>' : '';
    var weeks = D.games.map(function (g) { return g.week || 0; }), wk = D.games.filter(function (g) { return g.status === 'final'; }).map(function (g) { return g.week || 0; }).pop();
    var table = '<section class="ua-card hm-card" data-hm><div class="hm-ch"><h2>Standings</h2>' + (wk ? '<small>Week ' + wk + ' of ' + Math.max.apply(null, weeks) + '</small>' : '') + '<a class="ua-link" href="standings.html">Full standings</a></div><div class="lg-tw"><table class="lg-table hm-st"><thead><tr><th></th><th>Team</th><th class="lg-num">GP</th><th class="lg-num">W</th><th class="lg-num">L</th><th class="lg-num">OTL</th><th class="lg-num">PTS</th><th class="lg-num hm-x">GF</th><th class="lg-num hm-x">GA</th><th class="lg-num">Streak</th></tr></thead><tbody>' +
      D.table.slice(0, 10).map(function (id, i) { var t = D.teams[id] || {}, r = R[id]; return '<tr><td class="lg-num">' + (i + 1) + '</td><td><a class="hm-tl" href="team.html?id=' + id + '">' + logo(t.name || '', 20) + esc(t.name || '') + '</a></td><td class="lg-num">' + r.gp + '</td><td class="lg-num">' + r.w + '</td><td class="lg-num">' + r.l + '</td><td class="lg-num">' + r.otl + '</td><td class="lg-num"><b>' + r.pts + '</b></td><td class="lg-num">' + r.gf + '</td><td class="lg-num">' + r.ga + '</td><td class="lg-num">' + esc(r.streak) + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
    var sk = D.stats.filter(function (p) { return !p.goalie && p.gp; }), gl = D.stats.filter(function (p) { return p.goalie && p.gp; });
    var minGp = Math.max(1, Math.floor(Math.max.apply(null, [0].concat(gl.map(function (p) { return p.gp; }))) / 2));
    var top = function (list, f) { return list.slice().sort(function (a, b) { return f(b) - f(a); })[0]; };
    var href = function (p) { return window.UHLPlayerHref ? window.UHLPlayerHref(p.user_id) : 'profile.html#' + p.user_id; };
    var lead = function (label, p, v) { if (!p) return ''; var t = D.teams[p.team_id] || {}; return '<a class="hm-ld" href="' + esc(href(p)) + '">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i>' + esc((p.gamertag || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span><small>' + label + '</small><strong>' + esc(window.UHLLive.displayName(p,p.user_id||p.id,false)) + '</strong><em>' + esc(t.name || '') + '</em></span><b>' + v + '</b></a>'; };
    var bestSv = top(gl.filter(function (p) { return p.gp >= minGp && p.sa; }), function (p) { return 1 - p.ga / p.sa; });
    var leaders = '<section class="ua-card hm-card" data-hm><div class="hm-ch"><h2>NHL leaders</h2><a class="ua-link" href="stats.html">All stats</a></div>' +
      (sk.length || gl.length ? lead('Points', top(sk, function (p) { return p.pts * 100 + p.g; }), (top(sk, function (p) { return p.pts * 100 + p.g; }) || {}).pts) + lead('Goals', top(sk, function (p) { return p.g; }), (top(sk, function (p) { return p.g; }) || {}).g) + lead('Assists', top(sk, function (p) { return p.a; }), (top(sk, function (p) { return p.a; }) || {}).a) +
        (bestSv ? lead('Save %', bestSv, '.' + String(Math.round((1 - bestSv.ga / bestSv.sa) * 1000)).padStart(3, '0')) : '') : '<p class="ua-sub">Leaders show up after the first games.</p>') + '</section>';
    var KIND = { trade: 'TRADE', roster: 'ROSTER', contract: 'CONTRACT', management: 'FRONT OFFICE', draft: 'DRAFT', bid: 'BIDDING', waiver: 'WAIVERS' };
    var moves = '<section class="ua-card hm-card" data-hm><div class="hm-ch"><h2>Transactions</h2><a class="ua-link" href="transactions.html">All</a></div>' + (D.moves.length ? D.moves.slice(0, 5).map(function (m) { return '<div class="hm-mv"><i>' + esc(KIND[m.kind] || String(m.kind || '').toUpperCase()) + '</i>' + (window.UHLMoveLogos ? window.UHLMoveLogos(m.detail, Object.keys(D.teams).map(function (k) { return D.teams[k].name; })) : '') + '<span>' + esc(m.detail) + '<small>' + esc(ago(m.at)) + '</small></span></div>'; }).join('') : '<p class="ua-sub">No moves yet.</p>') + '</section>';
    var live = D.tonight.some(function (g) { var ms = Date.parse(g.starts_at) - Date.now(); return ms <= 0 && ms > -2 * 3600e3 && g.status !== 'final'; });
    var glass = '<section class="ua-card hm-card" data-hm><div class="hm-ch"><h2>On the glass</h2>' + (live ? '<span class="hm-live">● LIVE NOW</span>' : '') + '</div>' + (D.streams.length ? '<p class="ua-sub" style="margin:0">Players in tonight\'s games who stream on Twitch.</p><div class="hm-streams">' + D.streams.slice(0, 8).map(function (x) { return '<a class="hm-stream" href="https://twitch.tv/' + encodeURIComponent(x.twitch) + '" target="_blank" rel="noopener">' + logo((x.team || {}).name || '', 22) + '<span><strong>' + esc(x.name || x.twitch) + '</strong><small>twitch.tv/' + esc(x.twitch) + '</small></span><em>Watch</em></a>'; }).join('') + '</div>' :
      '<div class="hm-glass"><span>▶</span><p>Nobody in tonight\'s games has linked Twitch yet.</p></div><p class="ua-sub" style="margin:0">Players can add their Twitch on <a class="ua-link" href="account.html">My account</a>. Whoever is playing tonight shows up here.</p>') + '</section>';
    return office + '<div class="hm-row2" data-hm>' + table + leaders + '</div><div class="hm-row3" data-hm>' + moves + glass + '</div>';
  }

  function apply() {
    if (!H) return;
    var root = document.getElementById('dc-root'); if (!root) return;
    var hero = root.querySelector('section.hero');
    if (!hero || root.querySelector('[data-hm]')) return;
    var wrap = hero.nextElementSibling; // the preseason content column
    hero.style.display = 'none';
    hero.insertAdjacentHTML('afterend', heroHtml(H));
    if (wrap) {
      // hide the stats strip, the road to puck drop and the game night explainer; keep Get involved and history
      wrap.querySelectorAll(':scope > .strip').forEach(function (e) { e.style.display = 'none'; });
      wrap.querySelectorAll(':scope > section.card').forEach(function (c) { if (c.querySelector('.road, .nights')) c.style.display = 'none'; });
      wrap.insertAdjacentHTML('afterbegin', bodyHtml(H));
    }
    document.body.classList.add('uhl-inseason');
  }

  async function run() {
    try { H = await load(); } catch (e) { console.error('UHL home', e); return; }
    if (!H) return;
    var root = document.getElementById('dc-root');
    root.querySelectorAll('[data-hm]').forEach(function (e) { e.remove(); });
    apply();
    if (!obs && root) { var t; obs = new MutationObserver(function () { clearTimeout(t); t = setTimeout(apply, 20); }); obs.observe(root, { childList: true, subtree: true }); }
  }
  if (U.page() !== 'index.html') return;
  (U.ready || Promise.resolve()).then(function () { run(); setInterval(function () { if (!document.hidden) run(); }, 180000); });
})();
