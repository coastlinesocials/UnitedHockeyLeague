/* UHL staff panel: Season creator, League settings, Teams and management. Registers into window.UHLStaffTabs. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var LEAD = ['lead', 'founder', 'commish'], ALL = ['lead', 'founder', 'commish', 'staff', 'media'];
  var NHL = [
    ['Eastern', 'Atlantic', [['Boston Bruins', 'BOS'], ['Buffalo Sabres', 'BUF'], ['Detroit Red Wings', 'DET'], ['Florida Panthers', 'FLA'], ['Montreal Canadiens', 'MTL'], ['Ottawa Senators', 'OTT'], ['Tampa Bay Lightning', 'TBL'], ['Toronto Maple Leafs', 'TOR']]],
    ['Eastern', 'Metropolitan', [['Carolina Hurricanes', 'CAR'], ['Columbus Blue Jackets', 'CBJ'], ['New Jersey Devils', 'NJD'], ['New York Islanders', 'NYI'], ['New York Rangers', 'NYR'], ['Philadelphia Flyers', 'PHI'], ['Pittsburgh Penguins', 'PIT'], ['Washington Capitals', 'WSH']]],
    ['Western', 'Central', [['Chicago Blackhawks', 'CHI'], ['Colorado Avalanche', 'COL'], ['Dallas Stars', 'DAL'], ['Minnesota Wild', 'MIN'], ['Nashville Predators', 'NSH'], ['St. Louis Blues', 'STL'], ['Utah Mammoth', 'UTA'], ['Winnipeg Jets', 'WPG']]],
    ['Western', 'Pacific', [['Anaheim Ducks', 'ANA'], ['Calgary Flames', 'CGY'], ['Edmonton Oilers', 'EDM'], ['Los Angeles Kings', 'LAK'], ['San Jose Sharks', 'SJS'], ['Seattle Kraken', 'SEA'], ['Vancouver Canucks', 'VAN'], ['Vegas Golden Knights', 'VGK']]]
  ];
  var NIGHTS = [['sun', 'Sun'], ['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat']];
  var PHASES = [['setup', 'Setting up'], ['signups', 'Signups'], ['preseason', 'Preseason (draft, bidding)'], ['regular', 'Regular season'], ['playoffs', 'Playoffs'], ['complete', 'Complete']];
  var SETTINGS = [
    ['Transactions', [['approve', 'Staff approval on trades', 'Trades wait in the review queue', true], ['waivers', 'Waivers on releases', 'Released players sit on waivers for 24 hours before free agency', true], ['fairness', 'Fairness flags', 'Warn on lopsided or repeat trades', true], ['picks', 'Allow trading draft picks', 'Up to 2 seasons out', true], ['retain', 'Allow salary retention', 'Teams keep part of a cap hit', false]]],
    ['Game results', [['ea', 'Auto import from EA', 'Pulls after each time slot (pending EA access)', false], ['scan', 'Screenshot scanner backup', 'Reads stats off EA screenshots', true], ['confirm', 'GM must confirm finals', 'Imports stay pending until confirmed', true]]],
    ['Rosters', [['ir', 'Injured reserve', 'IR players do not count toward max', true], ['camp', 'Training camp', 'Unsigned invites shown on rosters', true], ['multi', 'Multi season contracts', 'Up to the max contract length', false], ['spares', 'Spare pool', 'Late signups can fill in for teams (rules under review)', false]]],
    ['Announcements', [['feed', 'Public transactions feed', 'Approved moves post to the site', true], ['discord', 'Discord notifications', 'Post moves to #transactions (needs the bot)', false]]]
  ];
  var T = { teams: [], mgmt: [], log: [], msg: '', err: '', pick: null };
  var tag = function (m, bad) { return m ? '<div class="ua-note' + (bad ? ' bad' : '') + '">' + esc(m) + '</div>' : ''; };
  var flash = function () { var h = tag(T.msg) + tag(T.err, true); T.msg = T.err = ''; return h; };
  var season = function () { return (U.staff.seasons || []).filter(function (s) { return s.id === U.staff.season; })[0]; };
  var logo = function (name, px) { return window.UHLLogo ? '<span class="ss-logo" aria-hidden="true">' + window.UHLLogo(name, px || 28) + '</span>' : ''; };

  async function loadTeams() {
    var sid = U.staff.season;
    var t = await sb.from('teams').select('*').eq('season_id', sid).order('name');
    T.teams = t.data || [];
    var ids = T.teams.map(function (x) { return x.id; });
    T.mgmt = [];
    T.offers = [];
    if (ids.length) {
      var m = await sb.from('team_staff').select('*, profiles(id, gamertag, discord_name, avatar_url)').in('team_id', ids); T.mgmt = m.data || [];
      var o = await sb.from('offers').select('*, profiles!offers_user_id_fkey(id, gamertag, discord_name, avatar_url)').in('team_id', ids).in('status', ['pending', 'declined']).order('created_at', { ascending: false }); T.offers = o.data || [];
    }
    var l = await sb.from('league_log').select('*').eq('season_id', sid).order('created_at', { ascending: false }).limit(25);
    T.log = l.data || [];
  }
  async function refresh(rerender) { await U.loadStaff(); rerender(); }

  // ---------------- Season creator ----------------
  function renderSeason(el, rerender) {
    var s = season();
    if (!s) { el.innerHTML = '<section class="ua-card"><p class="ua-sub">No season yet.</p></section>'; return; }
    var have = {}; T.teams.forEach(function (t) { have[t.name] = t; });
    var times = s.game_times || [];
    var perWeek = (s.game_nights || []).length * times.length;
    el.innerHTML = flash() +
      (s.is_test ? '<div class="ua-note ss-testnote"><strong>This is a test season.</strong> Only staff can see it, it never takes signups and players never see it, even when published for a staff preview. Moves made here stay off player timelines. Try anything; delete it when you\'re done.</div>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>' + esc(s.name) + '</h2>' + (s.is_test ? '<span class="ua-badge ss-test">TEST</span>' + (s.published ? '<span class="ua-badge">STAFF PREVIEW</span>' : '') : '<span class="ua-badge' + (s.published ? '' : ' off') + '">' + (s.published ? 'PUBLISHED' : 'NOT PUBLISHED') + '</span>') + '<span class="ss-newbtns"><button class="ua-btn ghost small" type="button" id="ss-new">New season</button><button class="ua-btn ghost small" type="button" id="ss-newtest">New test season</button></span></div>' +
        '<div class="ua-grid"><div class="ua-field"><label for="ss-name">Season name</label><input type="text" id="ss-name" value="' + esc(s.name) + '"></div>' +
        '<div class="ua-field"><label for="ss-phase">Phase</label><select id="ss-phase">' + PHASES.map(function (p) { return '<option value="' + p[0] + '"' + (s.phase === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><label for="ss-start">Target start date</label><input type="date" id="ss-start" value="' + esc(s.start_date || '') + '"></div></div>' +
        '<div class="ua-field"><span class="ua-lbl">Game nights</span><div class="ua-chips">' + NIGHTS.map(function (n) { return '<label class="ua-chip"><input type="checkbox" name="ss-night" value="' + n[0] + '"' + ((s.game_nights || []).indexOf(n[0]) >= 0 ? ' checked' : '') + '><span>' + n[1] + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="ua-field"><span class="ua-lbl">Puck drop times (Eastern)</span><div class="ua-chips" id="ss-times">' + times.map(function (t, i) { return '<span class="ss-time"><input type="time" value="' + esc(t) + '" data-ti="' + i + '" aria-label="Time slot ' + (i + 1) + '"><button type="button" class="ua-btn ghost small" data-tdel="' + i + '" aria-label="Remove time">×</button></span>'; }).join('') + '<button type="button" class="ua-btn ghost small" id="ss-tadd">Add a time</button></div><span class="ua-hint">' + perWeek + ' games a week per team, every game its own matchup.</span></div>' +
        '<div class="ua-grid"><div class="ua-field"><label for="ss-weeks">Regular season weeks</label><input type="text" inputmode="numeric" id="ss-weeks" value="' + esc(s.weeks) + '"></div>' +
        '<div class="ua-field"><label for="ss-po">Playoff teams</label><select id="ss-po">' + [0, 4, 6, 8, 10, 12, 16].map(function (n) { return '<option' + (s.playoff_teams === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><label for="ss-series">Playoff series</label><select id="ss-series">' + [1, 3, 5, 7].map(function (n) { return '<option value="' + n + '"' + (s.series_length === n ? ' selected' : '') + '>' + (n === 1 ? 'Single game' : 'Best of ' + n) + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="ua-grid"><div class="ua-field"><label for="ss-roster">Max roster size</label><input type="text" inputmode="numeric" id="ss-roster" value="' + esc(s.roster_max) + '"></div>' +
        '<div class="ua-field"><label for="ss-cap">Salary cap (optional)</label><input type="text" inputmode="numeric" id="ss-cap" value="' + esc(s.salary_cap || '') + '" placeholder="e.g. 30000000"></div></div>' +
        (s.is_test ? '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" id="ss-pub"' + (s.published ? ' checked' : '') + '> Published for staff preview (public pages show it to staff only, never to players)</label></div>' : '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" id="ss-open"' + (s.signups_open ? ' checked' : '') + '> Signups open</label><label class="ua-inline"><input type="checkbox" id="ss-pub"' + (s.published ? ' checked' : '') + '> Published (teams and management show on the public site)</label></div>') +
        '<div class="ua-actions"><button class="ua-btn" type="button" id="ss-save">Save season</button></div></section>' +
      '<section class="ua-card"><div class="ua-status"><h2>Teams in ' + esc(s.name) + '</h2><span class="ua-fine" style="margin-left:auto">' + T.teams.length + ' teams</span></div><p class="ua-sub" style="margin-top:-8px">Tick the NHL franchises playing this season. Unticking a team removes it and its management. A team that\'s already on the schedule is retired instead, so its games and stats stay.</p>' +
        NHL.map(function (d) { return '<div class="ss-div"><span class="ua-lbl">' + d[0] + ' · ' + d[1] + '</span><div class="ss-teams">' + d[2].map(function (t) { var on = !!have[t[0]] && have[t[0]].active !== false, gone = !!have[t[0]] && have[t[0]].active === false; return '<label class="ss-team' + (on ? ' on' : '') + (gone ? ' gone' : '') + '"' + (gone ? ' title="Retired: kept for its played games"' : '') + '><input type="checkbox" data-team="' + esc(t[0]) + '" data-abbr="' + t[1] + '" data-conf="' + d[0] + '" data-div="' + d[1] + '"' + (on ? ' checked' : '') + '>' + logo(t[0], 26) + '<span>' + esc(t[0]) + (gone ? ' <small>RETIRED</small>' : '') + '</span></label>'; }).join('') + '</div></div>'; }).join('') +
        '<div class="ua-actions"><button class="ua-btn ghost small" type="button" id="ss-all">Select all 32</button><button class="ua-btn" type="button" id="ss-tsave">Save teams</button></div></section>' +
      timelineEditor(s) +
      (s.is_test ? '<section class="ua-card" id="ss-tp"><div class="ua-status"><h2>Test players</h2><span class="ua-fine" style="margin-left:auto" id="ss-tpcount">Counting…</span></div>' +
        '<p class="ua-sub" style="margin-top:-8px">Made up players for trying things out: waivers, trades, bidding, the draft and lineups. They can\'t log in, they only exist inside ' + esc(s.name) + ', and they\'re deleted with it. Real seasons and the Pro League never see them.</p>' +
        '<div class="ua-grid"><div class="ua-field"><label for="ss-tpn">Players per team</label><select id="ss-tpn">' + [6, 9, 12, 15].map(function (n) { return '<option' + (n === 12 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><span class="ua-lbl">Fill every team</span><button class="ua-btn" type="button" id="ss-tpfill">Fill teams with test players</button><small class="ua-fine">Tops each team up to that many, with every position covered.</small></div></div>' +
        '<div class="ua-grid"><div class="ua-field"><label for="ss-tppool">Unsigned players for the pool</label><select id="ss-tppool">' + [6, 12, 20, 30, 40].map(function (n) { return '<option' + (n === 12 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><label for="ss-tpmode">Eligible for</label><select id="ss-tpmode"><option value="draft">The draft</option><option value="bidding">Bidding</option></select></div>' +
        '<div class="ua-field"><span class="ua-lbl">&nbsp;</span><button class="ua-btn ghost" type="button" id="ss-tpadd">Add to the free agent pool</button></div></div>' +
        '<div class="ua-actions"><a class="ua-btn ghost" href="manager.html?season=' + encodeURIComponent(s.id) + '">Run any team in the Manager hub</a><button class="ua-btn ghost ss-del" type="button" id="ss-tpclear">Remove all test players</button></div>' +
        '<p class="ua-fine" style="margin:0">In a test season every staff member can act as any team in the Manager hub: roster moves, waivers, trades, bidding, the draft, lineups and management, exactly like an owner would.</p></section>' : '') +
      (s.is_test ? '<section class="ua-card ss-danger"><h2>Delete this test season</h2><p class="ua-sub" style="margin:0">Wipes ' + esc(s.name) + ' and everything in it: teams, management, rosters, offers and its change log. Real seasons are never touched.</p><div class="ua-actions"><button class="ua-btn ss-del" type="button" id="ss-deltest">Delete ' + esc(s.name) + '</button></div></section>' : '');
    wireTimeline(el, s, function () { renderSeason(el, rerender); });
    var timesNow = function () { return Array.prototype.map.call(el.querySelectorAll('[data-ti]'), function (i) { return i.value; }).filter(Boolean); };
    $('ss-tadd').onclick = function () { var s2 = season(); s2.game_times = timesNow().concat(['23:30']); renderSeason(el, rerender); };
    el.querySelectorAll('[data-tdel]').forEach(function (b) { b.onclick = function () { var ts = timesNow(); ts.splice(Number(b.getAttribute('data-tdel')), 1); season().game_times = ts; renderSeason(el, rerender); }; });
    el.querySelectorAll('[data-team]').forEach(function (c) { c.onchange = function () { c.closest('.ss-team').classList.toggle('on', c.checked); }; });
    $('ss-all').onclick = function () { el.querySelectorAll('[data-team]').forEach(function (c) { c.checked = true; c.closest('.ss-team').classList.add('on'); }); };
    $('ss-save').onclick = async function () {
      var num = function (id) { var v = $(id).value.trim(); return v === '' ? null : Number(v.replace(/[^\d]/g, '')); };
      var row = { name: $('ss-name').value.trim() || s.name, phase: $('ss-phase').value, start_date: $('ss-start').value || null,
        game_nights: Array.prototype.map.call(el.querySelectorAll('input[name=ss-night]:checked'), function (c) { return c.value; }),
        game_times: timesNow(), weeks: num('ss-weeks') || s.weeks, playoff_teams: Number($('ss-po').value), series_length: Number($('ss-series').value),
        roster_max: num('ss-roster') || s.roster_max, salary_cap: num('ss-cap'), signups_open: s.is_test ? false : $('ss-open').checked, published: $('ss-pub').checked };
      var r = await sb.from('seasons').update(row).eq('id', s.id);
      if (r.error) T.err = 'Could not save: ' + r.error.message; else T.msg = 'Season saved.';
      await refresh(rerender);
    };
    $('ss-tsave').onclick = async function () {
      var want = Array.prototype.filter.call(el.querySelectorAll('[data-team]'), function (c) { return c.checked; });
      var wantNames = want.map(function (c) { return c.getAttribute('data-team'); });
      var add = want.filter(function (c) { return !have[c.getAttribute('data-team')]; }).map(function (c) { return { season_id: s.id, name: c.getAttribute('data-team'), abbr: c.getAttribute('data-abbr'), conference: c.getAttribute('data-conf'), division: c.getAttribute('data-div') }; });
      var back = T.teams.filter(function (t) { return t.active === false && wantNames.indexOf(t.name) >= 0; });
      var drop = T.teams.filter(function (t) { return t.active !== false && wantNames.indexOf(t.name) < 0; });
      var b = $('ss-tsave');
      if (drop.length && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again: removes ' + drop.length + ' team' + (drop.length === 1 ? '' : 's') + ' and their management'; return; }
      if (add.length) { var r1 = await sb.from('teams').insert(add); if (r1.error) T.err = r1.error.message; }
      if (back.length) await sb.from('teams').update({ active: true }).in('id', back.map(function (t) { return t.id; }));
      if (drop.length) {
        var ids = drop.map(function (t) { return t.id; }), gq = await sb.from('games').select('home_id, away_id').eq('season_id', s.id), used = {};
        (gq.data || []).forEach(function (g) { used[g.home_id] = used[g.away_id] = true; });
        var ret = ids.filter(function (id) { return used[id]; }), del = ids.filter(function (id) { return !used[id]; });
        if (ret.length) { var r3 = await sb.from('teams').update({ active: false }).in('id', ret); if (r3.error) T.err = r3.error.message; }
        if (del.length) { var r2 = await sb.from('teams').delete().in('id', del); if (r2.error) T.err = r2.error.message; }
      }
      if (!T.err) T.msg = 'Teams saved: ' + wantNames.length + ' in ' + s.name + '.';
      await refresh(rerender);
    };
    $('ss-newtest').onclick = async function () {
      var b = this;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to create a test season'; return; }
      var tests = (U.staff.seasons || []).filter(function (x) { return x.is_test; }).length;
      var id = 'test' + Date.now().toString(36), name = 'Test Season' + (tests ? ' ' + (tests + 1) : '');
      var r = await sb.from('seasons').insert({ id: id, name: name, is_test: true, signups_open: false });
      if (r.error) T.err = 'Could not create: ' + r.error.message;
      else { await sb.from('seasons').update({ phase: 'setup', game_nights: s.game_nights, game_times: s.game_times, weeks: s.weeks, playoff_teams: s.playoff_teams, series_length: s.series_length, roster_max: s.roster_max, salary_cap: s.salary_cap, settings: s.settings }).eq('id', id); U.staff.season = id; T.msg = name + ' created with ' + s.name + '\'s settings. Pick a few teams below, then use Teams and management and Rosters to fill them.'; }
      await refresh(rerender);
    };
    if (s.is_test) {
      sb.rpc('uhl_test_players_count', { sid: s.id }).then(function (r) { var c = $('ss-tpcount'); if (c && r.data) c.textContent = r.data.total + ' test players · ' + r.data.rostered + ' on teams'; });
      var tp = function (id, fn) { var b = $(id); if (b) b.onclick = async function () { b.disabled = true; var r = await fn(b); if (r && r.error) T.err = r.error.message; await refresh(rerender); }; };
      tp('ss-tpfill', async function () { var r = await sb.rpc('uhl_test_players_add', { sid: s.id, mode: 'fill', n: Number($('ss-tpn').value) }); if (!r.error) T.msg = r.data ? r.data + ' test players added to teams.' : 'Every team already has that many players.'; return r; });
      tp('ss-tpadd', async function () { var r = await sb.rpc('uhl_test_players_add', { sid: s.id, mode: $('ss-tpmode').value, n: Number($('ss-tppool').value) }); if (!r.error) T.msg = r.data + ' test players added to the pool.'; return r; });
      var cl = $('ss-tpclear'); if (cl) cl.onclick = async function () {
        if (cl.dataset.sure !== '1') { cl.dataset.sure = '1'; cl.textContent = 'Tap again to remove every test player'; return; }
        cl.disabled = true; var r = await sb.rpc('uhl_test_players_clear', { sid: s.id }); if (r.error) T.err = r.error.message; else T.msg = r.data + ' test players removed.'; await refresh(rerender);
      };
    }
    var dt = $('ss-deltest');
    if (dt) dt.onclick = async function () {
      if (dt.dataset.sure !== '1') { dt.dataset.sure = '1'; dt.textContent = 'Tap again to delete it for good'; return; }
      var r = await sb.rpc('delete_test_season', { sid: s.id });
      if (r.error) T.err = r.error.message; else { T.msg = s.name + ' deleted.'; U.staff.season = null; }
      await refresh(rerender);
    };
    $('ss-new').onclick = async function () {
      var b = this;
      var nums = (U.staff.seasons || []).map(function (x) { var m = /^s(\d+)$/.exec(x.id); return m ? Number(m[1]) : 0; });
      var n = Math.max.apply(null, nums.concat([0])) + 1;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to create Season ' + n; return; }
      var r = await sb.from('seasons').insert({ id: 's' + n, name: 'Season ' + n, signups_open: false });
      if (r.error) T.err = 'Could not create: ' + r.error.message;
      else { await sb.from('seasons').update({ phase: 'setup', game_nights: s.game_nights, game_times: s.game_times, weeks: s.weeks, playoff_teams: s.playoff_teams, series_length: s.series_length, roster_max: s.roster_max, salary_cap: s.salary_cap, settings: s.settings }).eq('id', 's' + n); U.staff.season = 's' + n; T.msg = 'Season ' + n + ' created with the same settings. Pick its teams below.'; }
      await refresh(rerender);
    };
  }

  // ---------------- Season timeline editor ----------------
  var TL = { rows: null, sid: null };
  function timelineEditor(s) {
    if (TL.sid !== s.id || !TL.rows) { TL.sid = s.id; TL.rows = JSON.parse(JSON.stringify((s.settings && Array.isArray(s.settings.timeline) && s.settings.timeline.length) ? s.settings.timeline : (window.UHLDefaultTimeline ? window.UHLDefaultTimeline(s) : []))); }
    return '<section class="ua-card"><div class="ua-status"><h2>Season timeline</h2><a class="ua-link" href="timeline.html" target="_blank" rel="noopener" style="margin-left:auto">View the public page</a></div><p class="ua-sub" style="margin-top:-10px">Key dates on the public Season timeline. Leave a date empty for "to be announced". Past dates show as done on their own.</p>' +
      '<div class="tle">' + TL.rows.map(function (r, i) { return '<div class="tle-row"><input type="text" data-tl="label" data-i="' + i + '" value="' + esc(r.label || '') + '" placeholder="What happens" aria-label="What happens"><input type="date" data-tl="date" data-i="' + i + '" value="' + esc(r.date || '') + '" aria-label="Date"><input type="text" data-tl="note" data-i="' + i + '" value="' + esc(r.note || '') + '" placeholder="Note (optional)" aria-label="Note"><label class="ua-inline"><input type="checkbox" data-tl="done" data-i="' + i + '"' + (r.done ? ' checked' : '') + '> Done</label><span class="tle-btns"><button type="button" class="ua-btn ghost small" data-tlup="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">↑</button><button type="button" class="ua-btn ghost small" data-tlx="' + i + '" aria-label="Remove">×</button></span></div>'; }).join('') + '</div>' +
      '<div class="ua-actions"><button class="ua-btn ghost small" type="button" id="tl-add">Add a date</button><button class="ua-btn" type="button" id="tl-save">Save timeline</button></div></section>';
  }
  function wireTimeline(el, s, rerender) {
    el.querySelectorAll('[data-tl]').forEach(function (inp) { var k = inp.getAttribute('data-tl'), i = Number(inp.getAttribute('data-i')); inp.oninput = inp.onchange = function () { TL.rows[i][k] = k === 'done' ? inp.checked : inp.value; }; });
    el.querySelectorAll('[data-tlup]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-tlup')); TL.rows.splice(i - 1, 0, TL.rows.splice(i, 1)[0]); rerender(); }; });
    el.querySelectorAll('[data-tlx]').forEach(function (b) { b.onclick = function () { TL.rows.splice(Number(b.getAttribute('data-tlx')), 1); rerender(); }; });
    var ad = $('tl-add'); if (ad) ad.onclick = function () { TL.rows.push({ label: '', date: '', note: '' }); rerender(); };
    var sv = $('tl-save'); if (sv) sv.onclick = async function () {
      var rows = TL.rows.filter(function (r) { return (r.label || '').trim(); }).map(function (r) { return { label: r.label.trim(), date: r.date || '', note: (r.note || '').trim(), done: !!r.done }; });
      var next = Object.assign({}, season().settings || {}, { timeline: rows });
      var r = await sb.from('seasons').update({ settings: next }).eq('id', s.id);
      if (r.error) T.err = r.error.message; else { season().settings = next; TL.rows = null; T.msg = 'Season timeline saved. It\'s live on the timeline page.'; }
      rerender();
    };
  }

  // ---------------- League settings ----------------
  function renderSettings(el, rerender) {
    var s = season(); if (!s) return;
    var cur = s.settings || {};
    var val = function (k, d) { return cur[k] === undefined ? d : !!cur[k]; };
    el.innerHTML = flash() + SETTINGS.map(function (g) {
      return '<section class="ua-card"><h2>' + esc(g[0]) + '</h2>' + g[1].map(function (x) {
        var on = val(x[0], x[3]);
        return '<label class="ss-tog"><span><strong>' + esc(x[1]) + '</strong><small>' + esc(x[2]) + '</small></span><input type="checkbox" role="switch" data-set="' + x[0] + '"' + (on ? ' checked' : '') + '><i aria-hidden="true"></i></label>';
      }).join('') + '</section>';
    }).join('') + '<p class="ua-fine">Changes save as you flip them, for ' + esc(s.name) + '.</p>';
    el.querySelectorAll('[data-set]').forEach(function (c) { c.onchange = async function () {
      var next = Object.assign({}, season().settings || {}); next[c.getAttribute('data-set')] = c.checked;
      var r = await sb.from('seasons').update({ settings: next }).eq('id', s.id);
      if (r.error) { T.err = r.error.message; c.checked = !c.checked; } else season().settings = next;
    }; });
  }

  // ---------------- Teams and management ----------------
  var ROLES = [['owner', 'Owner'], ['gm', 'GM'], ['agm', 'AGM']];
  function renderTeams(el, rerender) {
    var s = season();
    if (!T.teams.length) { el.innerHTML = flash() + '<section class="ua-card"><h2>No teams yet</h2><p class="ua-sub">Pick this season\'s teams in the Season creator first.</p><div class="ua-actions"><button class="ua-btn" type="button" data-go="season">Open Season creator</button></div></section>'; el.querySelector('[data-go]').onclick = function () { window.UHLStaffGo && window.UHLStaffGo('season'); }; return; }
    var want = (U.staff.rows || []).filter(function (r) { return r.wants_mgmt && r.status !== 'withdrawn'; });
    var placed = {}; T.mgmt.forEach(function (m) { placed[m.user_id] = 1; });
    var filled = T.teams.filter(function (t) { return T.mgmt.some(function (m) { return m.team_id === t.id && m.role === 'owner'; }); }).length;
    var html = flash() + '<section class="ua-card"><div class="ua-status"><h2>' + filled + ' of ' + T.teams.length + ' teams have an owner</h2></div>' +
      (want.length ? '<p class="ua-sub" style="margin:0">Signed up wanting to manage: ' + want.map(function (r) { var p = r.profiles || {}; return '<strong' + (placed[r.user_id] ? ' class="ss-done"' : '') + '>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</strong>'; }).join(', ') + '. Applications are under Applications.</p>' : '<p class="ua-sub" style="margin:0">Nobody has ticked "interested in managing" yet. Check Applications too.</p>') + '</section>';
    var byDiv = {}; T.teams.forEach(function (t) { var k = (t.conference || '') + ' · ' + (t.division || 'Teams'); (byDiv[k] = byDiv[k] || []).push(t); });
    Object.keys(byDiv).sort().forEach(function (k) {
      html += '<section class="ua-card"><span class="ua-lbl">' + esc(k) + '</span>' + byDiv[k].map(function (t) {
        var ms = T.mgmt.filter(function (m) { return m.team_id === t.id; });
        var open = T.pick === t.id;
        return '<div class="ss-trow"><div class="ss-thead">' + logo(t.name, 34) + '<span><strong>' + esc(t.name) + '</strong><small>' + (t.ea_club_name ? 'EA club: ' + esc(t.ea_club_name) : 'No EA club name yet') + '</small></span><button class="ua-btn ghost small" type="button" data-tpick="' + t.id + '">' + (open ? 'Done' : 'Manage') + '</button></div>' +
          '<div class="ss-mgmt">' + ROLES.map(function (r) { var list = ms.filter(function (m) { return m.role === r[0]; });
            return '<span class="ss-slot"><em>' + r[1] + '</em>' + (list.length ? list.map(function (m) { var p = m.profiles || {}; return '<span class="ss-person">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '') + esc(window.UHLLive.displayName(p,p.id,true)) + '<button type="button" class="ss-x" data-mdel="' + m.id + '" aria-label="Remove ' + esc(window.UHLLive.displayName(p,p.id,true)) + ' as ' + r[1] + '">Remove</button>' + '</span>'; }).join('') : '<span class="ua-fine">Open</span>') + '</span>'; }).join('') + '</div>' +
          T.offers.filter(function (o) { return o.team_id === t.id && (o.status === 'pending' || Date.now() - new Date(o.responded_at || o.created_at) < 7 * 864e5); }).map(function (o) { var p = o.profiles || {};
            return '<div class="ss-pend"><b>' + (o.status === 'pending' ? 'OFFER SENT' : 'DECLINED') + '</b><span>' + esc(window.UHLLive.displayName(p,p.id,true)) + ' as ' + esc(o.role.toUpperCase()) + (o.status === 'pending' ? ', waiting on them' : '') + '</span>' + (o.status === 'pending' ? '<button class="ua-btn ghost small" type="button" data-wd="' + o.id + '">Withdraw</button>' : '') + '</div>'; }).join('') +
          (open ? '<div class="ss-edit"><div class="ua-grid"><div class="ua-field"><label>EA club name</label><input type="text" data-ea="' + t.id + '" value="' + esc(t.ea_club_name || '') + '" placeholder="Exactly as it shows in EA"></div><div class="ua-field"><label>EA club ID (optional)</label><input type="text" data-eaid="' + t.id + '" value="' + esc(t.ea_club_id || '') + '"></div></div>' +
            '<div class="ua-field"><label>Offer a role</label><div class="ss-add"><input type="text" data-msearch="' + t.id + '" placeholder="Search gamertag or Discord name" autocomplete="off"><select data-mrole="' + t.id + '">' + ROLES.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select></div><input type="text" data-mnote="' + t.id + '" maxlength="500" placeholder="Note with the offer (optional)" style="margin-top:8px"><div data-mres="' + t.id + '"></div><p class="ua-fine" style="margin:6px 0 0">Send offer: they accept or decline from My account. Add now: skips the offer. Either way they go on the roster.</p></div>' +
            '<div class="ua-actions"><button class="ua-btn small" type="button" data-tsave="' + t.id + '">Save EA club</button></div></div>' : '') + '</div>';
      }).join('') + '</section>';
    });
    if (T.log.length) html += '<section class="ua-card"><h2>Change log</h2>' + T.log.map(function (l) { return '<div class="ss-log"><span>' + esc(l.detail) + '</span><small>' + window.UHLTime.when(l.created_at) + '</small></div>'; }).join('') + '</section>';
    el.innerHTML = html;
    el.querySelectorAll('[data-tpick]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-tpick')); T.pick = T.pick === id ? null : id; rerender(); }; });
    el.querySelectorAll('[data-mdel]').forEach(function (b) { b.onclick = async function () { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap to confirm'; return; } var r = await sb.from('team_staff').delete().eq('id', Number(b.getAttribute('data-mdel'))); T[r.error ? 'err' : 'msg'] = r.error ? r.error.message : 'Removed. They stay on the roster as a player; release them in Rosters if needed.'; await loadTeams(); rerender(); }; });
    el.querySelectorAll('[data-wd]').forEach(function (b) { b.onclick = async function () { var r = await sb.from('offers').update({ status: 'withdrawn' }).eq('id', Number(b.getAttribute('data-wd'))); T[r.error ? 'err' : 'msg'] = r.error ? r.error.message : 'Offer withdrawn.'; await loadTeams(); rerender(); }; });
    el.querySelectorAll('[data-tsave]').forEach(function (b) { b.onclick = async function () { var id = b.getAttribute('data-tsave'); var r = await sb.from('teams').update({ ea_club_name: el.querySelector('[data-ea="' + id + '"]').value.trim() || null, ea_club_id: el.querySelector('[data-eaid="' + id + '"]').value.trim() || null }).eq('id', Number(id)); T[r.error ? 'err' : 'msg'] = r.error ? r.error.message : 'EA club saved.'; await loadTeams(); rerender(); }; });
    el.querySelectorAll('[data-msearch]').forEach(function (inp) {
      var tid = inp.getAttribute('data-msearch'), timer;
      inp.oninput = function () { clearTimeout(timer); timer = setTimeout(async function () {
        var v = inp.value.trim().replace(/[%,()]/g, ''), box = el.querySelector('[data-mres="' + tid + '"]');
        if (v.length < 2) { box.innerHTML = ''; return; }
        var r = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%').limit(6);
        box.innerHTML = (r.data || []).map(function (p) { return '<div class="ua-hrow"><span><strong>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</strong><small>' + esc(p.discord_name || '') + '</small></span>' + (placed[p.id] ? '<span class="ua-fine">Already managing a team</span>' : '') + '<span class="ss-addbtns"><button class="ua-btn small" type="button" data-moff="' + p.id + '">Send offer</button><button class="ua-btn ghost small" type="button" data-madd="' + p.id + '">Add now</button></span></div>'; }).join('') || '<p class="ua-fine">No one found. They need to log in on the site once.</p>';
        box.querySelectorAll('[data-moff]').forEach(function (b) { b.onclick = async function () {
          var role = el.querySelector('[data-mrole="' + tid + '"]').value, note = el.querySelector('[data-mnote="' + tid + '"]').value.trim();
          var r2 = await sb.from('offers').insert({ team_id: Number(tid), user_id: b.getAttribute('data-moff'), role: role, note: note || null });
          T[r2.error ? 'err' : 'msg'] = r2.error ? (r2.error.code === '23505' ? 'They already have an offer from this team waiting.' : r2.error.message) : 'Offer sent. It shows on their account and in the bar at the top of the site until they answer.';
          await loadTeams(); rerender();
        }; });
        box.querySelectorAll('[data-madd]').forEach(function (b) { b.onclick = async function () {
          var role = el.querySelector('[data-mrole="' + tid + '"]').value;
          var r2 = await sb.from('team_staff').insert({ team_id: Number(tid), user_id: b.getAttribute('data-madd'), role: role });
          T[r2.error ? 'err' : 'msg'] = r2.error ? (r2.error.code === '23505' ? 'That team already has a ' + role.toUpperCase() + ', or that person is already on its management.' : r2.error.message) : 'Added, and put on the ' + (T.teams.filter(function (x) { return String(x.id) === String(tid); })[0] || {}).name + ' roster.';
          await loadTeams(); rerender();
        }; });
      }, 250); };
    });
  }

  window.UHLSeasonTeams = function () { return T.teams.length; };
  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'seasonc', label: 'Season creator', roles: LEAD, load: loadTeams, render: renderSeason },
    { id: 'settings', label: 'League settings', roles: LEAD, render: renderSettings },
    { id: 'teamsc', label: 'Teams and management', roles: LEAD, load: loadTeams, render: renderTeams }
  ]);
})();
