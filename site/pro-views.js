/* UHL Pro League public views, built with the same pieces as the UHL NHL pages
   (rc-top headers, rc roster cards, gm standings/schedule/stats tables, team page hero),
   so both leagues look and behave alike. proleague.js hands these views over with its data. */
(function () {
  var U = window.UHLLive;
  if (!U) return;
  var esc = U.esc;
  var X = {}; // context from proleague.js: V, R, S, E, selected, crest, accent, date

  function teams() { return (X.V && X.V.teams || []).filter(function (t) { return t.status !== 'draft'; }); }
  function teamById(id) { return (X.V && X.V.teams || []).filter(function (t) { return String(t.id) === String(id); })[0] || null; }
  function teamByName(n) { return (X.V && X.V.teams || []).filter(function (t) { return t.name === n; })[0] || null; }
  function teamHref(t) { return 'proleague.html?view=team&event=' + encodeURIComponent(X.V.event.id) + '&team=' + encodeURIComponent(t.id); }
  function profileHref(id) { return X.demo || !id ? null : 'profile.html?league=pro#' + encodeURIComponent(id); }
  function hrefAttr(id) { var h = profileHref(id); return h ? ' href="' + h + '"' : ''; }
  function pa(cls, id, inner) { var h = profileHref(id); return h ? '<a class="' + cls + '" href="' + h + '">' + inner + '</a>' : '<span class="' + cls + '">' + inner + '</span>'; }
  function gameHref(g) { return 'game.html?league=pro&id=' + encodeURIComponent(g.id); }
  function logo(t, px) { return '<span class="lg-logo plg-lg" style="--px:' + (px || 26) + 'px" aria-hidden="true">' + X.crest(t || {}) + '</span>'; }
  function teamLink(t, px, abbr) { return t ? '<a class="gm-tl" href="' + teamHref(t) + '">' + logo(t, px) + '<span>' + esc(abbr ? (t.abbr || t.name) : t.name || 'Team') + '</span></a>' : '–'; }
  function accent(t) { return X.accent ? X.accent(t) : 'var(--plg-accent)'; }
  function ev() { return X.V && X.V.event || {}; }
  function games() { return (X.V && X.V.games || []).filter(function (g) { return !g.voided; }); }
  function finals() { return games().filter(function (g) { return g.finalized_at && g.home_score != null; }); }
  function initials(n) { return String(n || '?').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase() || '?'; }
  var GROUPS = [['FORWARDS', ['C', 'LW', 'RW', 'F']], ['DEFENSE', ['LD', 'RD', 'D']], ['GOALIES', ['G']]];
  var ROLE = { owner: 'OWN', gm: 'GM', agm: 'AGM' };

  // NHL style page header with the event picker where the NHL pages have the season picker
  function top(title, sub, tools) {
    var e = ev();
    var pick = (X.E || []).length ? '<div class="lg-sbar"><label class="lg-sw"><span>Event</span><select id="plg-event" aria-label="Event">' + ((X.E.some(function(x){return x.status!=='demo';})?'':'<option value=""'+(X.selected==null?' selected':'')+'>Normal view · No live event</option>')+X.E.map(function (x) { return '<option value="' + esc(x.id) + '"' + (String(x.id) === String(X.selected) ? ' selected' : '') + '>' + (x.status==='demo'?'DEMO · ':'')+esc(x.name) + '</option>'; }).join('')) + '</select></label></div>' : '';
    return pick + '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · PRO LEAGUE' + (e.name ? ' · ' + esc(String(e.name).toUpperCase()) : '') + '</span><h1>' + esc(title) + '</h1><span class="rc-sub">' + esc(sub) + '</span></span>' + (tools ? '<span class="rc-tools">' + tools + '</span>' : '') + '</div>';
  }
  function nothing(title, msg) { return top(title, 'UHL Pro League') + '<section class="ua-card"><p class="ua-sub">' + esc(msg) + '</p></section>'; }

  // team records from finalized games (for standings extras, team pages and schedules)
  function records() {
    var R = {};
    teams().forEach(function (t) { R[t.id] = { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0, res: [], hw: 0, hl: 0, ho: 0, aw: 0, al: 0, ao: 0 }; });
    finals().forEach(function (g) {
      var h = R[g.home_id], a = R[g.away_id]; if (!h || !a) return;
      var hw = g.home_score > g.away_score, ot = !!g.overtime;
      h.gp++; a.gp++; h.gf += g.home_score; h.ga += g.away_score; a.gf += g.away_score; a.ga += g.home_score;
      var w = hw ? h : a, l = hw ? a : h; w.w++; w.res.push('W'); if (ot) { l.otl++; l.res.push('OT'); } else { l.l++; l.res.push('L'); }
      if (hw) { h.hw++; a[ot ? 'ao' : 'al']++; } else { a.aw++; h[ot ? 'ho' : 'hl']++; }
    });
    Object.keys(R).forEach(function (id) { var r = R[id], last = r.res[r.res.length - 1], k = 0; for (var i = r.res.length - 1; i >= 0 && r.res[i] === last; i--) k++; r.streak = last ? last + k : '–'; r.pts = r.w * 2 + r.otl; });
    return R;
  }

  // ---------- rosters (and teams) ----------
  function rosters(isTeams) {
    if (!X.V) return nothing(isTeams ? 'Teams' : 'Rosters', 'Rosters show up when the first Pro League event opens.');
    var e = ev(), T = teams(), max = e.roster_max || e.roster_min || 0;
    if (!T.length) return top(isTeams ? 'Teams' : 'Rosters', 'Every team in ' + (e.name || 'this event') + '.') + '<section class="ua-card"><p class="ua-sub">No teams have been announced yet.</p></section>';
    var rostered = T.reduce(function (n, t) { return n + (t.roster || []).length; }, 0);
    var R = records();
    if (isTeams) {
      return top('Teams', 'Every team in ' + (e.name || 'this event') + '. Open one for its roster, results and stats.') +
        '<div class="rc-stats"><div><b>' + T.length + '</b><span>TEAMS</span></div><div><b>' + rostered + '</b><span>ROSTERED</span></div><div><b>' + finals().length + '</b><span>GAMES PLAYED</span></div><div><b>' + games().length + '</b><span>ON THE SCHEDULE</span></div></div>' +
        '<div class="pv-teams">' + T.map(function (t) { var r = R[t.id] || {}; return '<a class="pv-team" href="' + teamHref(t) + '" style="border-top-color:' + accent(t) + '">' + logo(t, 46) + '<span><strong>' + esc(t.name || 'Team') + '</strong><small>' + esc(t.club_name || 'EA club not set') + '</small><em>' + (r.gp ? r.w + '-' + r.l + '-' + r.otl + ' · ' : '') + (t.roster || []).length + ' players</em></span></a>'; }).join('') + '</div>';
    }
    var tools = '<label class="rc-search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><input type="search" id="pv-q" placeholder="Search players or teams" aria-label="Search players or teams"></label><span class="rc-seg" role="group" aria-label="Position"><button type="button" data-pvg="" aria-pressed="true">All</button><button type="button" data-pvg="F" aria-pressed="false">F</button><button type="button" data-pvg="D" aria-pressed="false">D</button><button type="button" data-pvg="G" aria-pressed="false">G</button></span>';
    var card = function (t) {
      var list = (t.roster || []).slice(), n = list.length;
      var rows = GROUPS.map(function (gr) {
        var ps = list.filter(function (p) { return gr[1].indexOf(String(p.pos || '').toUpperCase()) >= 0; });
        if (!ps.length) return '';
        return '<div class="rc-gh" data-pvgrp="' + gr[0][0] + '"><span>' + gr[0] + '</span><span>' + ps.length + '</span></div>' + ps.map(function (p) { return '<a class="rc-row" data-pvgrp="' + gr[0][0] + '"' + hrefAttr(p.id) + '><span class="rc-no"></span><span class="rc-nm">' + esc(p.name) + (ROLE[p.role] ? '<b class="rc-r ' + p.role + '">' + ROLE[p.role] + '</b>' : '') + '</span><span class="rc-pos">' + esc(p.pos || '') + '</span><span class="rc-c"></span></a>'; }).join('');
      }).join('');
      var other = list.filter(function (p) { return !GROUPS.some(function (gr) { return gr[1].indexOf(String(p.pos || '').toUpperCase()) >= 0; }); });
      if (other.length) rows += '<div class="rc-gh"><span>POSITION NOT SET</span><span>' + other.length + '</span></div>' + other.map(function (p) { return '<a class="rc-row"' + hrefAttr(p.id) + '><span class="rc-no"></span><span class="rc-nm">' + esc(p.name) + '</span><span class="rc-pos">–</span><span class="rc-c"></span></a>'; }).join('');
      return '<section class="rc" data-pvteam="' + esc((t.name || '').toLowerCase()) + '" style="border-top-color:' + accent(t) + '"><a class="rc-h" href="' + teamHref(t) + '">' + logo(t, 30) + '<span class="rc-t"><strong>' + esc(t.name || 'Team') + '</strong><small>' + esc(t.club_name || 'EA club not set') + '</small></span><span class="rc-n"><span><b>' + n + '</b>/' + (max || '?') + '</span><small>' + (max ? Math.max(0, max - n) + ' open' : '') + '</small></span></a>' + (rows || '<p class="ua-sub" style="padding:12px">No players yet.</p>') + '</section>';
    };
    return top('Rosters', 'Every team\'s full roster in ' + (e.name || 'this event') + ', side by side.', tools) +
      '<div class="rc-stats"><div><b>' + T.length + '</b><span>TEAMS</span></div><div><b>' + rostered + '</b><span>ROSTERED</span></div><div><b>' + (X.V.player_count != null ? Math.max(0, X.V.player_count - rostered) : '–') + '</b><span>FREE AGENTS</span></div><div><b>' + (max ? T.reduce(function (n, t) { return n + Math.max(0, max - (t.roster || []).length); }, 0) : '–') + '</b><span>OPEN SPOTS</span></div></div>' +
      '<div class="rc-legend"><span><b class="rc-r owner">OWN</b>Owner</span><span><b class="rc-r gm">GM</b>General manager</span><span><b class="rc-r agm">AGM</b>Assistant GM</span></div>' +
      '<div class="rc-grid">' + T.map(card).join('') + '</div>';
  }
  function wireRosters(host) {
    var q = host.querySelector('#pv-q'), g = '';
    var apply = function () {
      var term = (q && q.value || '').toLowerCase().trim();
      host.querySelectorAll('.rc[data-pvteam]').forEach(function (c) {
        var teamHit = !term || c.getAttribute('data-pvteam').indexOf(term) >= 0, any = false;
        c.querySelectorAll('.rc-row').forEach(function (r) { var ok = (!g || r.getAttribute('data-pvgrp') === g) && (teamHit || r.textContent.toLowerCase().indexOf(term) >= 0); r.hidden = !ok; if (ok) any = true; });
        c.querySelectorAll('.rc-gh').forEach(function (h) { h.hidden = g && h.getAttribute('data-pvgrp') !== g; });
        c.hidden = !any && !(teamHit && !term);
      });
    };
    if (q) q.oninput = apply;
    host.querySelectorAll('[data-pvg]').forEach(function (b) { b.onclick = function () { g = b.getAttribute('data-pvg'); host.querySelectorAll('[data-pvg]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); apply(); }; });
  }

  // ---------- standings ----------
  function standings() {
    if (!X.V) return nothing('Standings', 'Standings show up when the first event begins.');
    var c = X.cfg ? X.cfg(ev()) : {}, R = records(), ranks = (X.R && X.R.ranks) || [];
    var rows = ranks.map(function (r) { var t = teamById(r.team_id) || {}; return Object.assign({}, r, { t: t, group: t.group_no || 0, rec: R[r.team_id] || {} }); })
      .sort(function (a, b) { return a.group - b.group || b.pts - a.pts || (c.tiebreak === 'opponent_strength' ? b.strength - a.strength : c.tiebreak === 'wins' ? b.gw - a.gw : (b.gf - b.ga) - (a.gf - a.ga)) || b.gw - a.gw || String(a.t.name).localeCompare(String(b.t.name)); });
    if (!rows.length) return top('Standings', 'Standings fill in as results come in.') + '<section class="ua-card"><p class="ua-sub">No confirmed teams yet.</p></section>';
    var series = c.match_games && c.match_games > 1;
    var best = function (f, low) { return rows.slice().sort(function (a, b) { return low ? a[f] - b[f] : b[f] - a[f]; })[0]; };
    var lead = rows[0], second = rows[1], off = best('gf'), def = best('ga', true);
    var total = games().length, done = finals().length;
    var tiles = '<div class="gm-tiles"><div class="gm-tile"><span>FIRST PLACE</span><b>' + esc(lead.t.name || '–') + '</b><small>' + lead.pts + ' pts' + (second ? ' · ' + (lead.pts - second.pts) + ' clear of ' + esc(second.t.abbr || second.t.name || '') : '') + '</small></div><div class="gm-tile"><span>BEST OFFENSE</span><b>' + esc(off.t.name || '–') + '</b><small>' + off.gf + ' goals for</small></div><div class="gm-tile"><span>BEST DEFENSE</span><b>' + esc(def.t.name || '–') + '</b><small>' + def.ga + ' goals against</small></div><div class="gm-tile"><span>EVENT PROGRESS</span><b>' + done + ' of ' + total + ' games</b><small>' + esc(X.formatName || 'Round robin') + '</small></div></div>';
    var groups = c.format === 'group' ? Array.from(new Set(rows.map(function (r) { return r.group; }))) : [0];
    var table = function (rr, title) {
      return '<section class="ua-card gm-st"><div class="ua-status"><h2>' + esc(title) + '</h2></div><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Team</th><th>GP</th>' + (series ? '<th>SW</th><th>SL</th>' : '') + '<th>W</th><th>L</th><th>OTL</th><th class="hi">PTS</th><th>P%</th><th>GF</th><th>GA</th><th>DIFF</th><th>HOME</th><th>AWAY</th><th>STRK</th><th>SOS</th></tr></thead><tbody>' +
        rr.map(function (r, i) { var x = r.rec, d = r.gf - r.ga, gp = x.gp || 0; return '<tr><td>' + (i + 1) + '</td><td class="l">' + teamLink(r.t, 26) + '</td><td>' + gp + '</td>' + (series ? '<td>' + (r.sw || 0) + '</td><td>' + (r.sl || 0) + '</td>' : '') + '<td>' + (r.gw || 0) + '</td><td>' + ((r.gl || 0) - (r.otl || 0)) + '</td><td>' + (r.otl || 0) + '</td><td class="hi">' + r.pts + '</td><td>' + (gp ? (r.pts / (gp * 2)).toFixed(3).replace(/^0/, '') : '–') + '</td><td>' + r.gf + '</td><td>' + r.ga + '</td><td class="' + (d > 0 ? 'up' : d < 0 ? 'dn' : '') + '">' + (d > 0 ? '+' : '') + d + '</td><td>' + (x.hw || 0) + '-' + (x.hl || 0) + '-' + (x.ho || 0) + '</td><td>' + (x.aw || 0) + '-' + (x.al || 0) + '-' + (x.ao || 0) + '</td><td class="' + (/^W/.test(x.streak) ? 'up' : /^L/.test(x.streak) ? 'dn' : '') + '">' + esc(x.streak || '–') + '</td><td>' + (r.strength == null ? '–' : esc(String(r.strength))) + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
    };
    var body = groups.map(function (g) { return table(rows.filter(function (r) { return c.format !== 'group' || r.group === g; }), c.format === 'group' ? 'Group ' + g : 'Event standings'); }).join('');
    return top('Standings', 'Points from ' + String(c.points_basis || 'game') + ' results. Ties go to ' + String(c.tiebreak || 'goal difference').replace(/_/g, ' ') + '.') + tiles + body +
      '<p class="gm-legend">P% points percentage · DIFF goal difference · STRK current streak · SOS strength of schedule, how strong the teams faced so far were' + (series ? ' · SW/SL series won and lost' : '') + '</p>';
  }

  // ---------- schedule ----------
  var Zt = function () { return window.UHLTime; };
  function dayKey(d) { var Z = Zt(); return new Date(d).toLocaleDateString('en-US', { timeZone: Z ? Z.zone() : undefined, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase(); }
  function clock(d) { var Z = Zt(); return Z ? Z.time(d) : new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function byDay(list) { var by = []; list.forEach(function (g) { var k = dayKey(g.starts_at), last = by[by.length - 1]; if (!last || last.k !== k) by.push(last = { k: k, g: [] }); last.g.push(g); }); return by; }
  function side(t, cls) { var home = cls.indexOf('h') === 0; return '<span class="gm-side ' + cls + '">' + (home ? '' : logo(t, 30)) + '<span class="gm-nm"><span class="full">' + esc(t ? t.name : 'TBD') + '</span><span class="ab">' + esc(t ? (t.abbr || t.name) : 'TBD') + '</span></span>' + (home ? logo(t, 30) : '') + '</span>'; }
  function gameRow(g) {
    var a = teamById(g.away_id), h = teamById(g.home_id), done = g.finalized_at && g.home_score != null, aw = done && g.away_score > g.home_score, hw = done && g.home_score > g.away_score;
    return '<a class="gm-row" href="' + gameHref(g) + '"><span class="gm-time">' + esc(clock(g.starts_at)) + '</span>' + side(a, 'a' + (aw ? ' win' : '')) + '<span class="gm-mid">' + (done ? '<b class="gm-score">' + g.away_score + '<i>–</i>' + g.home_score + '</b><small>FINAL' + (g.overtime ? ' / OT' : '') + '</small>' : '<b class="gm-vs">at</b><small>' + (g.visible === false ? 'DRAFT' : 'UPCOMING') + '</small>') + '</span>' + side(h, 'h' + (hw ? ' win' : '')) + '<span class="gm-go">' + (done ? 'Box score' : 'Preview') + '</span></a>';
  }
  function dayBlock(d, label) {
    var fin = d.g.every(function (g) { return g.finalized_at; });
    return '<section class="gm-day"><div class="gm-dh"><span>' + esc(label ? label + ' · ' + d.k : d.k) + '</span><span>' + d.g.length + ' game' + (d.g.length === 1 ? '' : 's') + (fin ? ' · final' : '') + '</span></div>' + d.g.map(gameRow).join('') + '</section>';
  }
  function schedule(title) {
    if (!X.V) return nothing(title, 'The schedule shows up once the first event is set.');
    var list = games();
    if (!list.length) return top(title, 'Every game by night, in your time zone.') + '<section class="ua-card"><p class="ua-sub">No schedule has been published yet.</p></section>';
    var T = teams(), f = X.pvTeam || '';
    var tools = '<label class="gm-pick"><span>Team</span><select id="pv-team" aria-label="Team"><option value="">All teams</option>' + T.map(function (t) { return '<option value="' + esc(t.id) + '"' + (String(f) === String(t.id) ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></label>';
    if (f) list = list.filter(function (g) { return String(g.home_id) === String(f) || String(g.away_id) === String(f); });
    return top(title, 'Every game by night, in your time zone. Finals link to the box score.', tools) + '<p class="gm-count">' + list.length + ' games shown · ' + finals().length + ' of ' + games().length + ' played</p>' +
      byDay(list).map(function (d) { return dayBlock(d); }).join('');
  }

  // ---------- event home: where things stand, no rosters ----------
  function home(hero) {
    if (!X.V) return '';
    var e = ev(), T = teams(), R = records(), all = games(), done = finals();
    var order = T.slice().sort(function (a, b) { var x = R[a.id] || {}, y = R[b.id] || {}; return (y.pts || 0) - (x.pts || 0) || ((y.gf || 0) - (y.ga || 0)) - ((x.gf || 0) - (x.ga || 0)) || (y.w || 0) - (x.w || 0) || String(a.name).localeCompare(String(b.name)); });
    var base = 'proleague.html?event=' + encodeURIComponent(e.id) + '&view=';
    var more = function (v, txt) { return '<a class="ua-link pv-more" href="' + base + v + '">' + txt + ' →</a>'; };
    // my team strip
    var mine = X.V.my_team && teamById(X.V.my_team), strip = '';
    if (mine) {
      var r = R[mine.id] || {}, place = order.indexOf(mine) + 1, nx = all.filter(function (g) { return !g.finalized_at && (String(g.home_id) === String(mine.id) || String(g.away_id) === String(mine.id)); })[0];
      var opp = nx && teamById(String(nx.home_id) === String(mine.id) ? nx.away_id : nx.home_id);
      strip = '<a class="pv-mine" href="' + teamHref(mine) + '" style="border-left-color:' + accent(mine) + '">' + logo(mine, 40) + '<span><small>YOUR TEAM</small><strong>' + esc(mine.name) + '</strong></span><span><small>RECORD</small><b>' + (r.w || 0) + '-' + (r.l || 0) + '-' + (r.otl || 0) + '</b></span><span><small>PLACE</small><b>' + (r.gp ? ordinal(place) : '–') + '</b></span><span class="pv-next"><small>NEXT GAME</small><b>' + (nx ? (String(nx.home_id) === String(mine.id) ? 'vs ' : 'at ') + esc(opp ? opp.name : 'TBD') + '</b><em>' + esc(dayKey(nx.starts_at).replace(/, \d{4}$/, '') + ' · ' + clock(nx.starts_at)) + '</em>' : '<b>None scheduled</b>') + '</span></a>';
    }
    // schedule: next game night and the most recent results
    var days = byDay(all), nextDay = days.filter(function (d) { return d.g.some(function (g) { return !g.finalized_at; }); })[0], lastDay = days.filter(function (d) { return d.g.every(function (g) { return g.finalized_at; }); }).pop();
    var sched = (nextDay ? dayBlock(nextDay, 'UP NEXT') : '') + (lastDay ? dayBlock(lastDay, 'LATEST RESULTS') : '');
    if (!sched) sched = '<section class="ua-card"><p class="ua-sub" style="margin:0">The schedule shows here once it is published.</p></section>';
    // standings snapshot
    var stand = '<section class="ua-card gm-st pv-mini"><div class="pv-ch"><h2>Standings</h2>' + more('standings', 'Full standings') + '</div><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Team</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th class="hi">PTS</th><th>DIFF</th><th>STRK</th></tr></thead><tbody>' +
      order.map(function (t, i) { var x = R[t.id] || {}, d = (x.gf || 0) - (x.ga || 0); return '<tr><td>' + (i + 1) + '</td><td class="l">' + teamLink(t, 24) + '</td><td>' + (x.gp || 0) + '</td><td>' + (x.w || 0) + '</td><td>' + (x.l || 0) + '</td><td>' + (x.otl || 0) + '</td><td class="hi">' + (x.pts || 0) + '</td><td class="' + (d > 0 ? 'up' : d < 0 ? 'dn' : '') + '">' + (d > 0 ? '+' : '') + d + '</td><td class="' + (/^W/.test(x.streak) ? 'up' : /^L/.test(x.streak) ? 'dn' : '') + '">' + esc(x.streak || '–') + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
    // leaders
    var rows = (X.S || []).filter(function (r) { return r.kind === 'regular'; }), sk = rows.filter(function (r) { return r.role === 'S'; }), gl = rows.filter(function (r) { return r.role === 'G'; });
    var lead = function (list, f, label, fmt) {
      var x = list.slice().sort(function (a, b) { return f(b) - f(a); })[0]; if (!x) return '';
      var t = teamByName(x.team); return '<div class="gm-lead"><span class="gm-bar" style="background:' + (t ? accent(t) : 'var(--plg-accent)') + '"></span><span class="gm-lk"><small>' + label + '</small><b>' + esc(x.name) + '</b><em>' + esc(t ? (t.abbr || t.name) : x.team || '') + '</em></span><strong>' + fmt(x) + '</strong></div>';
    };
    var svp = function (r) { return r.sa ? 1 - r.ga / r.sa : 0; };
    var leaders = lead(sk, function (r) { return r.points; }, 'POINTS', function (r) { return r.points; }) + lead(sk, function (r) { return r.goals; }, 'GOALS', function (r) { return r.goals; }) + lead(sk, function (r) { return r.assists; }, 'ASSISTS', function (r) { return r.assists; }) +
      lead(gl, function (r) { return r.wins; }, 'GOALIE WINS', function (r) { return r.wins; }) + lead(gl.filter(function (r) { return r.sa >= 20; }), svp, 'SAVE %', function (r) { return '.' + String(Math.round(svp(r) * 1000)).padStart(3, '0'); });
    var leadCard = '<section class="ua-card pv-mini"><div class="pv-ch"><h2>Leaders</h2>' + more('stats', 'All stats') + '</div>' + (leaders ? '<div class="pv-leads">' + leaders + '</div>' : '<p class="ua-sub" style="margin:0">Leaders show up after the first finalized box score.</p>') + '</section>';
    var sub = T.length + ' teams · ' + done.length + ' of ' + all.length + ' games played';
    var tiles = '';
    if (window.UHLGameNightHero && window.UHLProGame && all.length) {
      var tmap = {}; T.forEach(function (t) { tmap[t.id] = t; }); var lu = {}; ((X.MU || {}).lineups || []).forEach(function (x) { lu[x.game_id + ':' + x.team_id] = true; });
      tiles = window.UHLGameNightHero({ teams: tmap, games: all.map(window.UHLProGame).filter(function (g) { return g.status !== 'cancelled'; }), lineups: lu },
        { label: 'UHL PRO LEAGUE', logo: function (n, px) { return logo(teamByName(n), px); }, game: function (id) { return 'game.html?league=pro&id=' + id; },
          buttons: '<a class="hm-btn pri" href="' + base + 'matchups">Matchup previews</a><a class="hm-btn" href="' + base + 'schedule">Full schedule</a>' });
      if (tiles) sched = '';
    }
    return top(e.name || 'Pro League', sub, '<a class="ua-btn ghost" href="' + base + 'schedule">Schedule</a><a class="ua-btn ghost" href="' + base + 'teams">Teams</a>') + (tiles ? '<div class="pv-tiles">' + tiles + '</div>' : '') + strip +
      '<div class="pv-home"><div class="pv-col">' + (sched ? '<div class="pv-ch"><h2>Schedule</h2>' + more('schedule', 'Full schedule') + '</div>' + sched : '') + leadCard + '</div><div class="pv-col">' + stand + '</div></div>';
  }
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function wireSchedule(host, rerender) {
    var s = host.querySelector('#pv-team'); if (s) s.onchange = function () { X.pvTeam = s.value; rerender(); };
  }

  // ---------- stats ----------
  function stats() {
    if (!X.V) return nothing('Stats', 'Stats show up once games are played.');
    var kind = X.pvKind || 'regular', tab = X.pvTab || 'S', sortCol = X.pvSort || (tab === 'S' ? 'points' : 'wins');
    var rows = (X.S || []).filter(function (r) { return r.kind === kind && r.role === tab; });
    var tools = '<span class="rc-seg wide" role="group" aria-label="Season part"><button type="button" data-pvk="regular" aria-pressed="' + (kind === 'regular') + '">Regular season</button><button type="button" data-pvk="playoff" aria-pressed="' + (kind === 'playoff') + '">Playoffs</button></span>';
    var tabs = '<nav class="mg-tabs" role="tablist"><button type="button" role="tab" data-pvt="S" aria-selected="' + (tab === 'S') + '">Skaters</button><button type="button" role="tab" data-pvt="G" aria-selected="' + (tab === 'G') + '">Goalies</button></nav>';
    var sv = function (r) { return r.sa ? 1 - r.ga / r.sa : 0; }, gaa = function (r) { return r.gp ? r.ga / r.gp : 0; };
    var who = function (r) { return pa('lg-who', r.user_id, '<i>' + esc(initials(r.name)) + '</i><span>' + esc(r.name) + '</span>'); };
    var tm = function (r) { var t = teamByName(r.team); return t ? '<a class="ua-link" href="' + teamHref(t) + '">' + esc(t.abbr || t.name) + '</a>' : esc(r.team || '–'); };
    var top1 = function (f, fmt) { var x = rows.slice().sort(function (a, b) { return (typeof f === 'function' ? f(b) - f(a) : b[f] - a[f]); })[0]; if (!x) return ''; var t = teamByName(x.team); return '<div class="gm-lead"><span class="gm-bar" style="background:' + (t ? accent(t) : 'var(--plg-accent)') + '"></span><span class="gm-lk"><small>' + fmt[0] + '</small><b>' + esc(x.name) + '</b><em>' + esc(t ? (t.abbr || t.name) : x.team || '') + '</em></span><strong>' + fmt[1](x) + '</strong></div>'; };
    var leaders = !rows.length ? '' : tab === 'S' ? '<div class="gm-tiles">' + top1('points', ['POINTS', function (r) { return r.points; }]) + top1('goals', ['GOALS', function (r) { return r.goals; }]) + top1('assists', ['ASSISTS', function (r) { return r.assists; }]) + top1('plusminus', ['PLUS/MINUS', function (r) { return (r.plusminus > 0 ? '+' : '') + r.plusminus; }]) + '</div>' :
      '<div class="gm-tiles">' + top1('wins', ['WINS', function (r) { return r.wins; }]) + top1(sv, ['SAVE %', function (r) { return r.sa ? '.' + String(Math.round(sv(r) * 1000)).padStart(3, '0') : '–'; }]) + top1(function (r) { return -gaa(r); }, ['GOALS AGAINST AVG', function (r) { return gaa(r).toFixed(2); }]) + top1('shutouts', ['SHUTOUTS', function (r) { return r.shutouts; }]) + '</div>';
    var cols = tab === 'S' ? [['gp', 'GP'], ['goals', 'G'], ['assists', 'A'], ['points', 'P'], ['plusminus', '+/-'], ['pim', 'PIM'], ['shots', 'SOG'], ['shp', 'SH%'], ['hits', 'HITS'], ['ppg', 'P/GP']] : [['gp', 'GP'], ['wins', 'W'], ['losses', 'L'], ['otl', 'OTL'], ['sa', 'SA'], ['ga', 'GA'], ['gaa', 'GAA'], ['svp', 'SV%'], ['shutouts', 'SO']];
    var val = function (r, k) { return k === 'shp' ? (r.shots ? r.goals / r.shots * 100 : 0) : k === 'ppg' ? (r.gp ? r.points / r.gp : 0) : k === 'gaa' ? gaa(r) : k === 'svp' ? sv(r) : r[k] || 0; };
    var show = function (r, k) { var v = val(r, k); return k === 'shp' ? (r.shots ? v.toFixed(1) : '–') : k === 'ppg' || k === 'gaa' ? v.toFixed(2) : k === 'svp' ? (r.sa ? '.' + String(Math.round(v * 1000)).padStart(3, '0') : '–') : k === 'plusminus' ? (v > 0 ? '+' : '') + v : v; };
    var asc = sortCol === 'gaa' || sortCol === 'ga' || sortCol === 'losses';
    rows.sort(function (a, b) { return asc ? val(a, sortCol) - val(b, sortCol) : val(b, sortCol) - val(a, sortCol); });
    var table = rows.length ? '<section class="ua-card gm-st"><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Player</th><th class="l">Team</th>' + cols.map(function (c) { return '<th class="srt' + (c[0] === sortCol ? ' hi' : '') + '"><button type="button" data-pvs="' + c[0] + '">' + c[1] + (c[0] === sortCol ? (asc ? ' ▲' : ' ▼') : '') + '</button></th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td><td class="l">' + who(r) + '</td><td class="l">' + tm(r) + '</td>' + cols.map(function (c) { return '<td' + (c[0] === sortCol ? ' class="hi"' : '') + '>' + show(r, c[0]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></section>' :
      '<section class="ua-card"><p class="ua-sub">No ' + (kind === 'playoff' ? 'playoff' : 'regular season') + ' ' + (tab === 'S' ? 'skater' : 'goalie') + ' stats yet. They fill in from finalized box scores.</p></section>';
    return top('Stats', (tab === 'S' ? 'Skater' : 'Goalie') + ' leaders from every finalized Pro League box score.', tools) + tabs + leaders + table;
  }
  function wireStats(host, rerender) {
    host.querySelectorAll('[data-pvk]').forEach(function (b) { b.onclick = function () { X.pvKind = b.getAttribute('data-pvk'); rerender(); }; });
    host.querySelectorAll('[data-pvt]').forEach(function (b) { b.onclick = function () { X.pvTab = b.getAttribute('data-pvt'); X.pvSort = null; rerender(); }; });
    host.querySelectorAll('[data-pvs]').forEach(function (b) { b.onclick = function () { X.pvSort = b.getAttribute('data-pvs'); rerender(); }; });
  }

  // ---------- team page ----------
  function teamPage(id) {
    var t = X.V && teamById(id);
    if (!t) return nothing('Team not found', 'That team isn\'t in this event. Pick it from Teams.');
    var e = ev(), R = records(), r = R[t.id] || { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0, streak: '–' };
    var order = teams().slice().sort(function (a, b) { var x = R[a.id] || {}, y = R[b.id] || {}; return (y.pts || 0) - (x.pts || 0) || ((y.gf || 0) - (y.ga || 0)) - ((x.gf || 0) - (x.ga || 0)); });
    var place = r.gp ? order.indexOf(t) + 1 : 0;
    var ord = function (n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
    var ST = {}; (X.S || []).filter(function (x) { return x.kind === 'regular' && x.team === t.name; }).forEach(function (x) { ST[x.user_id || x.name] = x; });
    var roster = (t.roster || []).slice();
    var grp = function (label, ps, goalie) {
      if (!ps.length) return '';
      return '<div class="tm-grp"><span class="tm-gl">' + label + ' <small>' + ps.length + ' player' + (ps.length === 1 ? '' : 's') + '</small></span><div class="lg-tw"><table class="lg-table tm-roster"><thead><tr><th>Player</th><th>Pos</th>' + (goalie ? '<th class="lg-num">GP</th><th class="lg-num">W</th><th class="lg-num">GAA</th><th class="lg-num">SV%</th><th class="lg-num">SO</th>' : '<th class="lg-num">GP</th><th class="lg-num">G</th><th class="lg-num">A</th><th class="lg-num">P</th><th class="lg-num">+/-</th>') + '<th class="lg-num">Role</th></tr></thead><tbody>' +
        ps.map(function (p) { var s = ST[p.id] || ST[p.name] || {}; var gp = s.gp || 0; return '<tr><td><span class="lg-pl">' + pa('lg-who', p.id, '<i>' + esc(initials(p.name)) + '</i><span>' + esc(p.name) + '</span>') + (ROLE[p.role] ? '<span class="rs-role">' + ROLE[p.role] + '</span>' : '') + '</span></td><td><b class="ua-pos">' + esc(p.pos || '?') + '</b></td>' +
          (goalie ? '<td class="lg-num">' + gp + '</td><td class="lg-num">' + (gp ? s.wins : '–') + '</td><td class="lg-num">' + (gp ? (s.ga / gp).toFixed(2) : '–') + '</td><td class="lg-num">' + (s.sa ? '.' + String(Math.round((1 - s.ga / s.sa) * 1000)).padStart(3, '0') : '–') + '</td><td class="lg-num">' + (gp ? s.shutouts : '–') + '</td>' :
            '<td class="lg-num">' + gp + '</td><td class="lg-num">' + (gp ? s.goals : '–') + '</td><td class="lg-num">' + (gp ? s.assists : '–') + '</td><td class="lg-num"><b>' + (gp ? s.points : '–') + '</b></td><td class="lg-num">' + (gp ? (s.plusminus > 0 ? '+' : '') + s.plusminus : '–') + '</td>') +
          '<td class="lg-num"><small>' + esc(p.role === 'player' ? 'Player' : String(p.role || '').toUpperCase()) + '</small></td></tr>'; }).join('') + '</tbody></table></div></div>';
    };
    var body = GROUPS.map(function (g) { return grp(g[0].charAt(0) + g[0].slice(1).toLowerCase(), roster.filter(function (p) { return g[1].indexOf(String(p.pos || '').toUpperCase()) >= 0; }), g[0] === 'GOALIES'); }).join('');
    var mine = games().filter(function (g) { return String(g.home_id) === String(t.id) || String(g.away_id) === String(t.id); });
    var Z = window.UHLTime, when = function (d) { return new Date(d).toLocaleDateString(undefined, { timeZone: Z ? Z.zone() : undefined, weekday: 'short', month: 'short', day: 'numeric' }); };
    var played = mine.filter(function (g) { return g.finalized_at && g.home_score != null; }).slice(-5).reverse(), next = mine.filter(function (g) { return !g.finalized_at; }).slice(0, 3);
    var recent = '<section class="ua-card"><h2>Recent results</h2>' + (played.length ? '<div class="tm-games">' + played.map(function (g) { var home = String(g.home_id) === String(t.id), o = teamById(home ? g.away_id : g.home_id) || {}, us = home ? g.home_score : g.away_score, them = home ? g.away_score : g.home_score, w = us > them; return '<a class="tm-game" href="' + gameHref(g) + '"><i class="' + (w ? 'w' : g.overtime ? 'o' : 'l') + '">' + (w ? 'W' : g.overtime ? 'OT' : 'L') + '</i><span><strong>' + (home ? 'vs ' : 'at ') + esc(o.name || '') + '</strong><small>' + esc(when(g.starts_at)) + '</small></span><b>' + us + '-' + them + '</b></a>'; }).join('') + '</div>' : '<p class="ua-sub" style="margin:0">No games played yet.</p>') + '</section>';
    var upcoming = '<section class="ua-card"><h2>Up next</h2>' + (next.length ? '<div class="tm-games">' + next.map(function (g) { var home = String(g.home_id) === String(t.id), o = teamById(home ? g.away_id : g.home_id) || {}; return '<a class="tm-game" href="' + gameHref(g) + '">' + logo(o, 28) + '<span><strong>' + (home ? 'vs ' : 'at ') + esc(o.name || '') + '</strong><small>' + esc(when(g.starts_at)) + (Z ? ' · ' + Z.time(g.starts_at) : '') + '</small></span></a>'; }).join('') + '</div>' : '<p class="ua-sub" style="margin:0">' + (mine.length ? 'No games left on the schedule.' : 'Games show here once the schedule is out.') + '</p>') + '</section>';
    var tile = function (k, v) { return '<div class="tm-tile"><span>' + k + '</span><b>' + v + '</b></div>'; };
    var sum = function (f, gk) { return Object.keys(ST).reduce(function (n, k) { var s = ST[k]; return (gk ? s.role === 'G' : s.role === 'S') ? n + (s[f] || 0) : n; }, 0); };
    var sa = sum('sa', true), sga = sum('ga', true), pg = function (v) { return r.gp ? (v / r.gp).toFixed(1) : '–'; };
    var stat = '<section class="ua-card"><h2>Team stats</h2><div class="tm-tiles">' + tile('Goals for', r.gf) + tile('Goals against', r.ga) + tile('Shots / GP', pg(sum('shots'))) + tile('Hits / GP', pg(sum('hits'))) + tile('Save %', sa ? '.' + String(Math.round((1 - sga / sa) * 1000)).padStart(3, '0') : '–') + tile('PIM / GP', pg(sum('pim'))) + '</div></section>';
    var mg = roster.filter(function (p) { return ROLE[p.role]; });
    var mgmt = '<section class="ua-card"><h2>Management</h2>' + ['owner', 'gm', 'agm'].map(function (k) { var p = mg.filter(function (x) { return x.role === k; })[0]; return '<div class="pv-mg"><span>' + ({ owner: 'OWNER', gm: 'GM', agm: 'AGM' })[k] + '</span>' + (p ? pa('ua-link', p.id, esc(p.name)) : '<em>Open</em>') + '</div>'; }).join('') + '</section>';
    var chips = '<span class="tm-chips"><span>Record <b>' + r.w + '-' + r.l + '-' + r.otl + '</b></span>' + (place ? '<span><b>' + ord(place) + '</b> of ' + order.length + '</span>' : '') + (r.streak && r.streak !== '–' ? '<span>Streak <b>' + esc(r.streak) + '</b></span>' : '') + '<span>EA club <b>' + esc(t.club_name || 'Not set yet') + '</b></span></span>';
    return '<section class="acc-hero pf-hero pf-pro pv-hero"><div class="acc-in"><div class="acc-id"><span class="lg-hlogo">' + logo(t, 84) + '</span><span><span class="acc-k">UHL PRO LEAGUE · ' + esc(String(e.name || '').toUpperCase()) + '</span><h1>' + esc(t.name || 'Team') + '</h1>' + chips + '</span>' +
      '<span class="acc-links"><a class="acc-pub" href="proleague.html?view=schedule&event=' + encodeURIComponent(e.id) + '&team=' + encodeURIComponent(t.id) + '">Team schedule</a><a class="acc-pub" href="proleague.html?view=rosters&event=' + encodeURIComponent(e.id) + '">All rosters</a></span></div></div></section>' +
      '<div class="acc-body pv-body"><div class="pf-grid"><div class="pf-main tm-main"><section class="ua-card"><h2>Roster</h2><div class="lg-meta"><span><b>' + roster.length + '</b> of ' + (e.roster_max || e.roster_min || '?') + ' players</span></div>' + (body || '<p class="ua-sub" style="margin:0">No players yet.</p>') + '</section>' + recent + '</div><aside class="pf-side">' + mgmt + stat + upcoming + '</aside></div></div>';
  }

  // ---------- season archive: imported PCL seasons plus finished UHL Pro events ----------
  function archive() {
    var H = X.history || [], A = X.arch || (X.arch = { s: null, tier: 0, tab: 'standings' });
    var done = (X.E || []).filter(function (e) { return e.status === 'complete'; });
    if (A.s == null) { var want = Number(new URLSearchParams(location.search).get('s')); A.s = H.some(function (h) { return h.season === want; }) ? want : H.length ? H[H.length - 1].season : null; }
    var S = H.filter(function (h) { return h.season === A.s; })[0];
    var chips = H.map(function (h) { var n = h.tiers.reduce(function (k, t) { return k + t.standings.length; }, 0); return '<button type="button" class="pa-chip" data-pas="' + h.season + '" aria-pressed="' + (h === S) + '"><b>PCL S' + h.season + '</b><small>' + (h.tiers[0] && h.tiers[0].champion ? 'Champion: ' + esc(h.tiers[0].champion) : h.tiers.length + ' tiers · ' + n + ' teams') + '</small></button>'; }).join('') +
      done.map(function (e) { return '<a class="pa-chip" href="proleague.html?view=standings&event=' + encodeURIComponent(e.id) + '"><b>' + esc(e.name) + '</b><small>UHL Pro League</small></a>'; }).join('');
    if (!S) {
      return '<section class="pa-hero"><div class="pa-in"><span class="pa-k">PRO LEAGUE ARCHIVE</span><h1>Season archive</h1>' + (chips ? '<div class="pa-chips">' + chips + '</div>' : '') + '</div></section><div class="pa-body"><section class="ua-card"><p class="ua-sub" style="margin:0">' + (X.historyError ? 'The archive could not be loaded right now. Try again in a moment.' : 'Past seasons show here once they are added.') + '</p></section></div>';
    }
    var tier = S.tiers[A.tier] ? A.tier : 0, T = S.tiers[tier], total = S.tiers.reduce(function (k, t) { return k + t.standings.length; }, 0);
    var tabs = [['standings', 'Standings'], ['rosters', 'Rosters'], ['playoffs', 'Playoff bracket'], ['about', 'About this archive']];
    var hero = '<section class="pa-hero"><div class="pa-in"><span class="pa-k">PRO LEAGUE ARCHIVE · PRO LEVEL CHAMPIONS LEAGUE · ' + S.tiers.length + ' TIERS · ' + total + ' TEAMS</span><h1>PCL Season ' + S.season + '</h1><div class="pa-chips">' + chips + '</div>' +
      '<nav class="pa-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-pat="' + t[0] + '" aria-selected="' + (A.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</nav></div></section>';
    var tierSeg = A.tab === 'about' ? '' : '<div class="pa-bar"><span class="rc-seg wide" role="group" aria-label="Tier">' + S.tiers.map(function (t, i) { return '<button type="button" data-patier="' + i + '" aria-pressed="' + (i === tier) + '">Tier ' + esc(t.tier) + '</button>'; }).join('') + '</span><span class="pa-note">Imported from the original PCL sheets. Not official UHL stats and worth no ranking points.</span></div>';
    var clean = function (n) { return String(n || '').replace(/^\s*\d+\.\s+/, ''); };
    var mark = function (n) { n = clean(n); var m = String(n).match(/^(.*?)\s*([\^*&]+)$/); return m ? esc(m[1]) + '<sup class="pa-sym">' + esc(m[2]) + '</sup>' : esc(n); };
    var body = '';
    if (A.tab === 'standings') {
      var rows = T.standings.map(function (r) { var v = r.values.map(Number); return { team: r.team, pts: v[0], w: v[1], l: v[2], otl: v[3], gf: v[4], ga: v[5], gd: v[6] }; });
      var gpAll = rows.reduce(function (k, r) { return k + r.w + r.l + r.otl; }, 0) / 2, lead = rows[0] || {}, off = rows.slice().sort(function (a, b) { return b.gf - a.gf; })[0] || {}, def = rows.filter(function (r) { return r.w + r.l + r.otl >= 10; }).sort(function (a, b) { return a.ga - b.ga; })[0] || {};
      var hasSym = rows.some(function (r) { return /[\^*&]$/.test(r.team); });
      body = '<div class="gm-tiles">' + (T.champion ? '<div class="gm-tile pa-champ"><span>TIER ' + esc(T.tier) + ' CHAMPION</span><b>' + esc(T.champion) + '</b><small>Won the playoffs</small></div>' : '') + '<div class="gm-tile"><span>TOP OF THE TABLE</span><b>' + mark(lead.team || '–') + '</b><small>' + (lead.pts || 0) + ' pts · ' + (lead.w || 0) + '-' + (lead.l || 0) + '-' + (lead.otl || 0) + '</small></div><div class="gm-tile"><span>BEST OFFENSE</span><b>' + mark(off.team || '–') + '</b><small>' + (off.gf || 0) + ' goals for</small></div><div class="gm-tile"><span>BEST DEFENSE</span><b>' + mark(def.team || '–') + '</b><small>' + (def.ga || 0) + ' goals against (10+ games)</small></div>' + (T.champion ? '' : '<div class="gm-tile"><span>TIER ' + esc(T.tier) + '</span><b>' + rows.length + ' teams</b><small>about ' + Math.round(gpAll) + ' games played</small></div>') + '</div>' +
        '<section class="ua-card gm-st"><div class="gm-scroll"><table class="gm-tbl"><thead><tr><th>#</th><th class="l">Team</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th class="hi">PTS</th><th>P%</th><th>GF</th><th>GA</th><th>DIFF</th></tr></thead><tbody>' +
        rows.map(function (r, i) { var gp = r.w + r.l + r.otl; return '<tr><td>' + (i + 1) + '</td><td class="l"><span class="pa-team">' + mark(r.team) + '</span></td><td>' + gp + '</td><td>' + r.w + '</td><td>' + r.l + '</td><td>' + r.otl + '</td><td class="hi">' + r.pts + '</td><td>' + (gp ? (r.pts / (gp * 2)).toFixed(3).replace(/^0/, '') : '–') + '</td><td>' + r.gf + '</td><td>' + r.ga + '</td><td class="' + (r.gd > 0 ? 'up' : r.gd < 0 ? 'dn' : '') + '">' + (r.gd > 0 ? '+' : '') + r.gd + '</td></tr>'; }).join('') + '</tbody></table></div></section>' +
        '<p class="gm-legend">Teams are in the order of the original sheet, which is not always the final finish.' + (hasSym ? ' Symbols next to team names (^, **, &) are copied from the sheet as they were.' : '') + '</p>';
    } else if (A.tab === 'rosters') {
      var players = T.rosters.reduce(function (k, r) { return k + r.players.length; }, 0);
      body = '<div class="rc-stats"><div><b>' + T.rosters.length + '</b><span>TEAMS</span></div><div><b>' + players + '</b><span>LISTED PLAYERS</span></div></div><div class="pa-grid">' + T.rosters.map(function (r) {
        var own = r.players.filter(function (p) { return p.role === 'O'; }), rest = r.players.filter(function (p) { return p.role !== 'O'; });
        return '<section class="pa-team-card"><strong>' + esc(clean(r.team)) + '</strong>' + (own.length ? '<div class="pa-own"><span>OWNER</span>' + own.map(function (p) { return esc(p.name); }).join(', ') + '</div>' : '') + '<small>' + r.players.length + ' listed players</small><ul>' + own.concat(rest).map(function (p) { return '<li>' + esc(p.name) + (p.role === 'O' ? ' <b class="rc-r owner">OWN</b>' : p.role ? ' <b class="rc-r gm">' + esc(p.role) + '</b>' : '') + '</li>'; }).join('') + '</ul></section>';
      }).join('') + '</div><p class="gm-legend">Names as listed on the original rosters. Games played and UHL accounts are not matched.</p>';
    } else if (A.tab === 'playoffs') {
      body = bracket(T);
    } else {
      body = '<section class="ua-card"><h2>About this archive</h2><p class="ua-sub">These seasons come from the Pro Level Champions League sheets and were copied in as they were. They sit apart from UHL Pro League events: they are not official UHL career stats and do not count toward power rankings.</p><ul class="pa-notes">' + (S.notes || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' + (S.source_tabs ? '<p class="ua-fine">Sheet tabs used: ' + esc(Object.values(S.source_tabs).join(' · ')) + '</p>' : '') + '</section>';
    }
    return hero + '<div class="pa-body">' + tierSeg + body + '</div>';
  }
  // Turn the sheet's bracket columns into matchups: each column lists team, its games, opponent, then the next pairing.
  // Columns run R16, QF, SF, Final, SF, QF, R16. A team that shows up in the next round toward the middle advanced.
  function bracket(T) {
    var SEED = /\((\d+)\)\s*$|^\s*\((\d+)\)/;
    var norm = function (n) { return String(n || '').replace(SEED, '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var isTeam = function (c) { return SEED.test(c); };
    var cols = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      var cells = T.playoffs.map(function (r) { return String(r.cells[i] || '').trim(); }).filter(Boolean), head = [], list = [], cur = null;
      cells.forEach(function (c) {
        if (isTeam(c)) {
          var m = c.match(SEED), team = { name: c.replace(SEED, '').trim(), seed: m[1] || m[2] };
          if (cur && !cur.b) cur.b = team; else { cur = { a: team, b: null, games: [] }; list.push(cur); }
        } else if (!cur) head.push(c);
        else if (!/^(G\d|Game \d+|n\/a)$/i.test(c) && !cur.b) cur.games.push(c);
      });
      var when = head.filter(function (h) { return /@/.test(h); }).map(function (h) { return h.replace(/^.*?-\s*(?=[A-Z][a-z]+ \d)/, ''); })[0] || '';
      var fmt = head.filter(function (h) { return /^Best of/i.test(h); })[0] || '';
      return { when: when, fmt: fmt, list: list };
    });
    var LEVEL = [0, 1, 2, 3, 2, 1, 0], inLevel = function (lv, t) { return [0, 1, 2, 3, 4, 5, 6].some(function (i) { return LEVEL[i] === lv && inCol(i, t); }); };
    var inCol = function (i, t) { return !!t && cols[i] && cols[i].list.some(function (m) { return norm(m.a.name) === norm(t.name) || (m.b && norm(m.b.name) === norm(t.name)); }); };
    if (!cols.some(function (c) { return c.list.length; })) return '<section class="ua-card"><p class="ua-sub" style="margin:0">No playoff bracket was recorded for this tier.</p></section>';
    var NAMES = ['Round of 16', 'Quarterfinals', 'Semifinals', 'Final', 'Semifinals', 'Quarterfinals', 'Round of 16'], NEXT = [1, 2, 3, null, 3, 4, 5];
    var team = function (t, won, lost, cup) { return t ? '<div class="pb-t' + (won ? ' won' : lost ? ' out' : '') + '"><i>' + esc(t.seed) + '</i><span>' + esc(t.name) + '</span>' + (won ? '<b>✓</b>' : '') + '</div>' : '<div class="pb-t tbd"><i></i><span>TBD</span></div>'; };
    var match = function (m, i) {
      var nx = LEVEL[i] < 3 ? LEVEL[i] + 1 : null, aw = nx != null && inLevel(nx, m.a), bw = nx != null && inLevel(nx, m.b);
      var cup = LEVEL[i] === 3 && !!T.champion;
      if (cup) { aw = norm(m.a.name) === norm(T.champion); bw = !!m.b && norm(m.b.name) === norm(T.champion); }
      if (aw && bw) aw = bw = false;
      return '<div class="pb-m' + (cup ? ' champ' : '') + '">' + (cup ? '<div class="pb-cup">CHAMPION · ' + esc(T.champion) + '</div>' : '') + team(m.a, aw, bw, cup) + team(m.b, bw, aw, cup) + (m.games.length ? '<div class="pb-g">' + m.games.map(function (g) { return '<span>' + esc(g) + '</span>'; }).join('') + '</div>' : '') + '</div>';
    };
    var col = function (i, side) {
      var c = cols[i]; return '<div class="pb-col ' + side + (i === 3 ? ' final' : '') + '"><div class="pb-h"><b>' + NAMES[i] + '</b><small>' + esc(c.when) + '</small>' + (c.fmt ? '<small>' + esc(c.fmt) + '</small>' : '') + '</div><div class="pb-list">' + (c.list.length ? c.list.map(function (m) { return match(m, i); }).join('') : '<div class="pb-m empty">Not recorded</div>') + '</div></div>';
    };
    var order = cols[0].list.length || cols[6].list.length ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    return '<section class="ua-card"><h2>Tier ' + esc(T.tier) + ' playoffs</h2><p class="ua-sub">Built from the recorded bracket. ' + (T.champion ? 'Champion: <b>' + esc(T.champion) + '</b>. ' : '') + 'A check marks the team that moved on' + (T.champion ? '' : '; the champion was not recorded') + '. Game scores are shown as they were written.</p><div class="pb-scroll"><div class="pb" style="grid-template-columns:repeat(' + order.length + ',minmax(170px,1fr))">' +
      order.map(function (i) { return col(i, i < 3 ? 'l' : i > 3 ? 'r' : 'c'); }).join('') + '</div></div></section>';
  }
  function wireArchive(host, rerender) {
    var A = X.arch || (X.arch = {});
    host.querySelectorAll('[data-pas]').forEach(function (b) { b.onclick = function () { A.s = Number(b.getAttribute('data-pas')); A.tier = 0; try { var u = new URL(location.href); u.searchParams.set('s', A.s); history.replaceState(null, '', u); } catch (e) {} rerender(); }; });
    host.querySelectorAll('[data-pat]').forEach(function (b) { b.onclick = function () { A.tab = b.getAttribute('data-pat'); rerender(); }; });
    host.querySelectorAll('[data-patier]').forEach(function (b) { b.onclick = function () { A.tier = Number(b.getAttribute('data-patier')); rerender(); }; });
  }

  // ---------- entry point ----------
  var VIEWS = { rosters: 1, teams: 1, standings: 1, schedule: 1, matchups: 1, stats: 1, team: 1, home: 1, history: 1 };
  window.UHLProViews = {
    handles: function (view) { return !!VIEWS[view]; },
    render: function (view, ctx) {
      X = Object.assign(X, ctx);
      var q = new URLSearchParams(location.search);
      if (q.get('team') && X.pvTeam === undefined && view !== 'team') X.pvTeam = q.get('team');
      if (view === 'rosters') return rosters(false);
      if (view === 'teams') return rosters(true);
      if (view === 'standings') return standings();
      if (view === 'schedule') return schedule('Schedule and scores');
      if (view === 'matchups') return X.demo || !X.V || !window.UHLMatchupsPro ? schedule('Matchups') : top('Matchups', 'Game night previews: records, players to watch, lineups and the tale of the tape.') + '<div id="pv-mu"><section class="ua-card"><p class="ua-sub" style="margin:0">Loading game nights…</p></section></div>';
      if (view === 'stats') return stats();
      if (view === 'team') return teamPage(q.get('team'));
      if (view === 'home') return home(X.hero);
      if (view === 'history') return archive();
      return '';
    },
    wire: function (view, host, rerender) {
      if (view === 'team') { host.classList.remove('ua-wide2'); host.classList.add('acc-wide'); }
      if (view === 'rosters') wireRosters(host);
      if (view === 'schedule' || view === 'matchups') wireSchedule(host, rerender);
      if (view === 'matchups' && !X.demo && X.V && window.UHLMatchupsPro) window.UHLMatchupsPro(host.querySelector('#pv-mu'), { event: X.V.event.id, teams: teams(), games: games(), stats: (X.MU || {}).stats, lineups: (X.MU || {}).lineups });
      if (view === 'stats') wireStats(host, rerender);
      if (view === 'history') { host.classList.remove('ua-wide2'); host.classList.add('acc-wide'); wireArchive(host, rerender); }
    },
    teamHref: function (t) { return X.V ? teamHref(t) : '#'; }
  };
})();
