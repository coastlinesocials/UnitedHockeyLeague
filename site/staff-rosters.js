/* UHL staff panel: Rosters and Player manager. Registers into window.UHLStaffTabs. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var SUPPORT = ['lead', 'founder', 'commish', 'staff'];
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var STATUS = { pending: 'Pending', draft_eligible: 'Draft eligible', bidding_eligible: 'Bidding eligible', signed: 'Signed', declined: 'Declined', withdrawn: 'Withdrawn' };
  var ACQ = [['draft', 'Draft'], ['bid', 'Bidding'], ['signed', 'Signed'], ['trade', 'Trade'], ['staff', 'Staff']];
  var R = { sort: 'az', teams: [], spots: [], team: null, add: false, q: '', pos: '', msg: '', err: '', edit: null };
  var P = { q: '', results: [], pick: null, detail: null, msg: '', err: '' };
  var money = function (n) { return n == null ? '' : '$' + Number(n).toLocaleString('en-US'); };
  var logo = function (name, px) { return window.UHLLogo ? '<span class="ss-logo" aria-hidden="true">' + window.UHLLogo(name, px || 28) + '</span>' : ''; };
  var season = function () { return (U.staff.seasons || []).filter(function (s) { return s.id === U.staff.season; })[0] || {}; };
  var flash = function (o) { var h = (o.msg ? '<div class="ua-note">' + esc(o.msg) + '</div>' : '') + (o.err ? '<div class="ua-note bad">' + esc(o.err) + '</div>' : ''); o.msg = o.err = ''; return h; };
  var person = function (p) { p = p || {}; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</strong><small>' + esc(p.discord_name || '') + '</small></span></span>'; };
  var posText = function (p) { return (p.primary_pos || '?') + ((p.secondary_pos || []).length ? ' <small>+ ' + esc(p.secondary_pos.join(' ')) + '</small>' : ''); };

  async function loadRosters() {
    var sid = U.staff.season;
    var t = await sb.from('teams').select('id, name, abbr, conference, division').eq('season_id', sid).order('name');
    R.teams = t.data || [];
    var s = await sb.from('roster_spots').select('*, profiles(id, gamertag, discord_name, avatar_url, primary_pos, secondary_pos, platform, discord_id)').eq('season_id', sid);
    R.spots = s.data || [];
    R.testPool = [];
    if (season().is_test) {
      var free = await sb.rpc('free_agents', { sid: sid });
      if (free.error) R.err = free.error.message;
      else R.testPool = (free.data || []).map(function (p) { return { user_id: p.user_id, status: p.status, profiles: p }; });
    }
    R.titles = {};
    var ids = R.teams.map(function (x) { return x.id; });
    if (ids.length) { var ts = await sb.from('team_staff').select('id, team_id, user_id, role').in('team_id', ids); (ts.data || []).forEach(function (m) { R.titles[m.team_id + ':' + m.user_id] = m; }); }
    if (!R.team || !R.teams.some(function (x) { return x.id === R.team; })) R.team = R.teams[0] ? R.teams[0].id : null;
  }

  function sortPlayerProfiles(a,b,mode) {
    var order=['C','LW','RW','LD','RD','G'];
    var na=(window.UHLLive.displayName(a,a.id,true)).trim(), nb=(window.UHLLive.displayName(b,b.id,true)).trim();
    var name=(na?0:1)-(nb?0:1) || (mode==='za'?-1:1)*na.localeCompare(nb,undefined,{sensitivity:'base',numeric:true});
    if(mode==='pos'){var ap=order.indexOf(a.primary_pos),bp=order.indexOf(b.primary_pos);return (ap<0?99:ap)-(bp<0?99:bp)||name;}
    return name;
  }
  // ---------------- Rosters ----------------
  function renderRosters(el, rerender) {
    var s = season();
    if (!R.teams.length) { el.innerHTML = '<section class="ua-card"><h2>No teams yet</h2><p class="ua-sub">Pick this season\'s teams in the Season creator first.</p></section>'; return; }
    var team = R.teams.filter(function (x) { return x.id === R.team; })[0];
    var mine = R.spots.filter(function (x) { return x.team_id === R.team; }).sort(function (a, b) { return POS.indexOf((a.profiles || {}).primary_pos) - POS.indexOf((b.profiles || {}).primary_pos); });
    var active = mine.filter(function (x) { return x.status === 'active'; });
    var cap = mine.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + (x.contract_amount || 0); }, 0);
    var onRoster = {}; R.spots.forEach(function (x) { onRoster[x.user_id] = x; });
    var picker = '<div class="rs-teams">' + R.teams.map(function (x) { var n = R.spots.filter(function (y) { return y.team_id === x.id && y.status === 'active'; }).length;
      return '<button type="button" class="rs-tm" data-team="' + x.id + '" aria-pressed="' + (x.id === R.team) + '">' + logo(x.name, 22) + '<span>' + esc(x.abbr) + '</span><i>' + n + '</i></button>'; }).join('') + '</div>';
    var rows = mine.length ? mine.map(function (x) { var p = x.profiles || {}, ed = R.edit === x.id;
      var ttl = (R.titles || {})[x.team_id + ':' + x.user_id];
      var main = '<tr' + (x.status !== 'active' ? ' class="rs-dim"' : '') + '><td>' + person(p) + (ttl ? '<span class="rs-role">' + ttl.role.toUpperCase() + '</span>' : '') + '</td><td><b class="ua-pos">' + posText(p) + '</b></td><td>' + (x.status === 'ir' ? '<span class="ua-badge off">IR</span>' : x.status === 'camp' ? '<span class="ua-badge off">CAMP</span>' : x.status === 'waivers' ? '<span class="ua-badge off">WAIVERS</span>' : '<span class="ua-badge">ACTIVE</span>') + '</td><td>' + (x.contract_amount != null ? money(x.contract_amount) + ' · ' + x.contract_seasons + ' szn' : '<span class="ua-fine">No contract</span>') + '</td><td>' + esc((ACQ.filter(function (a) { return a[0] === x.acquired; })[0] || [0, x.acquired])[1]) + '</td><td class="ac-act"><button class="ua-btn ghost small" type="button" data-edit="' + x.id + '">' + (ed ? 'Close' : 'Edit') + '</button></td></tr>';
      if (!ed) return main;
      return main + '<tr class="ac-banrow"><td colspan="6"><div class="rs-edit">' +
        '<label>Status<select data-f="status"' + (x.status === 'waivers' ? ' disabled title="On waivers: use the Waivers tool"' : '') + '>' + [['active', 'Active'], ['ir', 'Injured reserve'], ['camp', 'Training camp']].concat(x.status === 'waivers' ? [['waivers', 'On waivers']] : []).map(function (o) { return '<option value="' + o[0] + '"' + (x.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
        '<label>Contract ($)<input type="text" inputmode="numeric" data-f="amount" value="' + esc(x.contract_amount != null ? x.contract_amount : '') + '"></label>' +
        '<label>Seasons<select data-f="seasons">' + [1, 2, 3, 4, 5].map(function (n) { return '<option' + (x.contract_seasons === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
        '<label>Title<select data-f="title">' + [['', 'Player only'], ['owner', 'Owner'], ['gm', 'GM'], ['agm', 'AGM']].map(function (o) { return '<option value="' + o[0] + '"' + ((ttl ? ttl.role : '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
        '<label>Move to<select data-f="team">' + R.teams.map(function (t2) { return '<option value="' + t2.id + '"' + (t2.id === x.team_id ? ' selected' : '') + '>' + esc(t2.name) + '</option>'; }).join('') + '</select></label>' +
        '<span class="rs-btns"><button class="ua-btn small" type="button" data-save="' + x.id + '">Save</button><button class="ua-btn ghost small" type="button" data-release="' + x.id + '">' + (x.status === 'waivers' ? 'Cancel waivers & release (override)' : 'Release (staff override)') + '</button>' + (x.status === 'active' || x.status === 'ir' ? '<button class="ua-btn ghost small" type="button" data-waive="' + x.user_id + '">Waive to camp (24h)</button>' : '') + '</span></div></td></tr>';
    }).join('') : '<tr><td colspan="6"><span class="ua-fine">No players yet. Add players below, or they\'ll arrive through the draft and bidding.</span></td></tr>';
    var fa = (s.is_test ? (R.testPool || []) : (U.staff.rows || [])).filter(function (r) { return !onRoster[r.user_id] && ['pending', 'draft_eligible', 'bidding_eligible'].indexOf(r.status) >= 0; })
      .filter(function (r) { var p = r.profiles || {}; return (!R.q || ((p.gamertag || '') + ' ' + (p.discord_name || '')).toLowerCase().indexOf(R.q.toLowerCase()) >= 0) && (!R.pos || p.primary_pos === R.pos || (p.secondary_pos || []).indexOf(R.pos) >= 0); }).sort(function(a,b){return sortPlayerProfiles(a.profiles||{},b.profiles||{},R.sort);});
    el.innerHTML = flash(R) + '<section class="ua-card">' + picker + '</section>' +
      '<section class="ua-card"><div class="ss-thead">' + logo(team.name, 40) + '<span><h2>' + esc(team.name) + '</h2><small>' + active.length + ' of ' + s.roster_max + ' active' + (s.salary_cap ? ' · ' + money(cap) + ' of ' + money(s.salary_cap) + ' cap' + (cap > s.salary_cap ? ' · OVER THE CAP' : '') : cap ? ' · ' + money(cap) + ' in contracts' : '') + '</small></span><button class="ua-btn small" type="button" id="rs-add">' + (R.add ? 'Done adding' : 'Add players') + '</button></div>' +
        '<div class="ua-tablewrap"><table class="ua-table"><thead><tr><th>Player</th><th>Pos</th><th>Status</th><th>Contract</th><th>How</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      (R.add ? '<section class="ua-card"><h2>Add to ' + esc(team.abbr) + '</h2><p class="ua-sub" style="margin-top:-8px">' + (s.is_test ? 'Search any eligible website account, even without a gamertag or season signup. Test season only.' : 'Signed up players who aren\'t on a roster yet. Need someone who hasn\'t signed up? Use the Player manager to check their account first.') + '</p>' +
        '<div class="ua-filters"><input type="text" id="rs-q" placeholder="Search gamertag" value="' + esc(R.q) + '" aria-label="Search free agents"><select id="rs-pos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (R.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' + '<select id="rs-sort" aria-label="Sort players"><option value="az"' + (R.sort === 'az' ? ' selected' : '') + '>Name A–Z</option><option value="za"' + (R.sort === 'za' ? ' selected' : '') + '>Name Z–A</option><option value="pos"' + (R.sort === 'pos' ? ' selected' : '') + '>Primary position</option></select>' +
        '<label class="ua-inline">How<select id="rs-acq">' + ACQ.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === 'signed' ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select></label><label class="ua-inline">$<input type="text" inputmode="numeric" id="rs-amt" placeholder="Contract" style="width:130px"></label></div>' +
        (fa.length ? fa.slice(0, 40).map(function (r) { var p = r.profiles || {}; return '<div class="ua-hrow">' + person(p) + '<b class="ua-pos">' + posText(p) + '</b><span class="ua-fine">' + esc(STATUS[r.status] || r.status) + '</span><button class="ua-btn small" type="button" data-add="' + r.user_id + '">Add</button></div>'; }).join('') : '<p class="ua-sub">No free agents match.</p>') + '</section>' : '');
    el.querySelectorAll('[data-team]').forEach(function (b) { b.onclick = function () { R.team = Number(b.getAttribute('data-team')); R.edit = null; rerender(); }; });
    $('rs-add').onclick = function () { R.add = !R.add; rerender(); };
    el.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute('data-edit')); R.edit = R.edit === id ? null : id; rerender(); }; });
    el.querySelectorAll('[data-save]').forEach(function (b) { b.onclick = async function () {
      var row = b.closest('tr'), g = function (k) { return row.querySelector('[data-f=' + k + ']').value; };
      var amt = g('amount').replace(/[^\d]/g, '');
      var r = await sb.from('roster_spots').update({ status: g('status'), contract_amount: amt === '' ? null : Number(amt), contract_seasons: Number(g('seasons')), team_id: Number(g('team')) }).eq('id', Number(b.getAttribute('data-save')));
      if (r.error) R.err = r.error.message;
      else {
        var spot = R.spots.filter(function (y) { return y.id === Number(b.getAttribute('data-save')); })[0];
        var newTeam = Number(g('team')), want = g('title'), had = R.titles[spot.team_id + ':' + spot.user_id], tr = null;
        if (newTeam !== spot.team_id) had = null; // moving teams ends the old title automatically
        if (had && !want) tr = await sb.from('team_staff').delete().eq('id', had.id);
        else if (had && want && had.role !== want) tr = await sb.from('team_staff').update({ role: want }).eq('id', had.id);
        else if (!had && want) tr = await sb.from('team_staff').insert({ team_id: newTeam, user_id: spot.user_id, role: want });
        if (tr && tr.error) R.err = tr.error.code === '23505' ? 'Roster saved, but that team already has a ' + want.toUpperCase() + '. Set the current one to Player only first.' : tr.error.message;
        else { R.msg = 'Saved and logged.'; R.edit = null; }
      }
      await loadRosters(); rerender();
    }; });
    el.querySelectorAll('[data-waive]').forEach(function (b) { b.onclick = async function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to waive'; return; }
      var r = await sb.rpc('place_on_waivers', { tid: R.team, uid: b.getAttribute('data-waive'), hrs: 24 });
      if (r.error) R.err = r.error.message; else { R.msg = 'On waivers for 24 hours on the way to training camp. Process them in the Waivers tool.'; R.edit = null; }
      await U.loadStaff(); rerender();
    }; });
    el.querySelectorAll('[data-release]').forEach(function (b) { b.onclick = async function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to release'; return; }
      var rid=Number(b.getAttribute('data-release')), spot=R.spots.find(function(x){return x.id===rid;});
      var override=!!(spot && spot.status==='waivers');
      if(override && !window.confirm('Cancel this player’s open waiver and any pending claims, and release directly to free agency?')){b.dataset.sure='';b.textContent='Cancel waivers & release (override)';return;}
      var r=await sb.rpc('staff_release_player',{p_roster:rid,p_override_waivers:override});
      if (r.error) R.err = r.error.message; else { R.msg = 'Released straight to free agency (skipping waivers), and any management title on that team ended.'; R.edit = null; }
      await U.loadStaff(); rerender();
    }; });
    var q = $('rs-q'); if (q) { var tm; q.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { R.q = q.value; var pos = q.selectionStart; rerender(); var n = $('rs-q'); n.focus(); n.setSelectionRange(pos, pos); }, 200); }; }
    var sr=$('rs-sort');if(sr)sr.onchange=function(){R.sort=sr.value;rerender();};
    var ps = $('rs-pos'); if (ps) ps.onchange = function () { R.pos = ps.value; rerender(); };
    el.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = async function () {
      var amt = ($('rs-amt').value || '').replace(/[^\d]/g, '');
      b.disabled = true;
      var r = await sb.from('roster_spots').insert({ season_id: U.staff.season, team_id: R.team, user_id: b.getAttribute('data-add'), acquired: $('rs-acq').value, contract_amount: amt === '' ? null : Number(amt) });
      if (r.error) R.err = r.error.message; else R.msg = 'Added to ' + team.name + (season().is_test ? ' in the test season.' : '. Their signup is now marked Signed.');
      await U.loadStaff(); rerender();
    }; });
  }

  // ---------------- Player manager ----------------
  async function searchPlayers(v) {
    v = v.trim().replace(/[%,()]/g, '');
    if (v.length < 2) return [];
    var r = await sb.from('profiles').select('id, gamertag, discord_name, discord_id, avatar_url, primary_pos, secondary_pos, platform').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%,discord_id.eq.' + v.replace(/\D/g, '0')).limit(12);
    return r.data || [];
  }
  async function loadDetail(id) {
    var q = await Promise.all([
      sb.from('profiles').select('*').eq('id', id).maybeSingle(),
      sb.from('signups').select('*').eq('user_id', id).order('created_at', { ascending: false }),
      sb.from('roster_spots').select('*, teams(name)').eq('user_id', id),
      sb.from('legacy_players').select('id, name, seasons').eq('claimed_by', id),
      sb.from('profile_names').select('*').eq('user_id', id).order('changed_at', { ascending: false }),
      sb.from('bans').select('*').eq('user_id', id).maybeSingle(),
      sb.from('staff').select('role').eq('user_id', id).maybeSingle(),
      sb.from('account_seen').select('ip, last_seen, hits').eq('user_id', id)
    ]);
    P.detail = { p: q[0].data, signups: q[1].data || [], spots: q[2].data || [], legacy: q[3].data || [], names: q[4].data || [], ban: q[5].data, role: q[6].data ? q[6].data.role : null, seen: q[7].data || [] };
  }
  function renderPlayers(el, rerender) {
    var h = flash(P) + '<section class="ua-card"><div class="ua-field"><label for="pm-q">Find a player</label><input type="text" id="pm-q" placeholder="Gamertag, Discord name or Discord ID" value="' + esc(P.q) + '" autocomplete="off"></div>' +
      (P.results.length ? '<div>' + P.results.map(function (p) { return '<button type="button" class="ua-trow" data-pm="' + p.id + '">' + person(p) + '<b class="ua-pos">' + posText(p) + '</b><span class="ua-fine">' + (p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PlayStation' : '') + '</span></button>'; }).join('') + '</div>' : (P.q.length > 1 ? '<p class="ua-fine">No one found.</p>' : '<p class="ua-fine">Search anyone who has logged in. Stats are read only; everything else here can be fixed and is logged.</p>')) + '</section>';
    var d = P.detail;
    if (d && d.p) {
      var p = d.p, cur = d.signups.filter(function (s) { return s.season_id === U.staff.season; })[0], spot = d.spots.filter(function (s) { return s.season_id === U.staff.season; })[0];
      var canBan = ['lead', 'founder', 'commish'].indexOf(U.role) >= 0;
      h += '<section class="ua-card"><div class="ss-thead">' + (p.avatar_url ? '<img class="pm-av" src="' + esc(p.avatar_url) + '" alt="">' : '') + '<span><h2>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</h2><small>' + esc(p.discord_name || '') + ' · Discord ID ' + esc(p.discord_id || '?') + (p.discord_created ? ' · Discord ' + U.age(p.discord_created) + ' old' : '') + ' · joined ' + new Date(p.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + '</small></span>' + (d.role ? '<span class="ua-badge">' + esc((U.ROLE_NAME[d.role] || d.role).toUpperCase()) + '</span>' : '') + (d.ban ? '<span class="ua-badge off">BANNED</span>' : '') + '</div>' +
        '<form id="pm-form" novalidate class="ua-appform"><div class="ua-grid3">' +
        '<div class="ua-field"><label>Gamertag</label><input type="text" data-p="gamertag" value="' + esc(p.gamertag || '') + '"></div>' +
        '<div class="ua-field"><label>Platform</label><select data-p="platform"><option value="">Not set</option><option value="xbox"' + (p.platform === 'xbox' ? ' selected' : '') + '>Xbox</option><option value="playstation"' + (p.platform === 'playstation' ? ' selected' : '') + '>PlayStation</option></select></div>' +
        '<div class="ua-field"><label>Main position</label><select data-p="primary_pos"><option value="">Not set</option>' + POS.map(function (x) { return '<option' + (p.primary_pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        '<div class="ua-field"><label>Also plays</label><input type="text" data-p="secondary_pos" value="' + esc((p.secondary_pos || []).join(' ')) + '" placeholder="e.g. LW RW"></div>' +
        '<div class="ua-field"><label>Shoots</label><select data-p="shoots"><option value="">Not set</option><option value="L"' + (p.shoots === 'L' ? ' selected' : '') + '>Left</option><option value="R"' + (p.shoots === 'R' ? ' selected' : '') + '>Right</option></select></div>' +
        '<div class="ua-field"><label>Number</label><input type="text" inputmode="numeric" data-p="jersey" value="' + esc(p.jersey != null ? p.jersey : '') + '"></div>' +
        '<div class="ua-field"><label>Time zone</label><input type="text" data-p="timezone" value="' + esc(p.timezone || '') + '"></div>' +
        '<div class="ua-field"><label>EA ID</label><input type="text" data-p="ea_id" value="' + esc(p.ea_id || '') + '"></div>' +
        '<div class="ua-field"><label>Xbox Gamertag</label><input type="text" maxlength="32" data-p="xbox_gt" value="' + esc(p.xbox_gt || '') + '"></div>' +
        '<div class="ua-field"><label>PSN ID</label><input type="text" maxlength="32" data-p="psn_id" value="' + esc(p.psn_id || '') + '"></div></div>' +
        '<div class="ua-actions"><button class="ua-btn small" type="submit">Save player</button><span class="ua-fine">Changes are logged. Position changes here skip the request queue.</span></div></form></section>' +
        '<div class="acc-cols even"><section class="ua-card"><h2>' + esc(season().name || 'Season') + '</h2>' +
          (cur ? '<div class="ua-field"><label for="pm-st">Signup status</label><select id="pm-st">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (cur.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('') + '</select></div><p class="ua-fine" style="margin:0">Nights: ' + esc((cur.nights || []).join(', ')) + (cur.wants_mgmt ? ' · wants to manage' : '') + (cur.notes ? ' · “' + esc(cur.notes) + '”' : '') + '</p>' : '<p class="ua-sub">Not signed up this season.</p>') +
          '<p class="ua-fine" style="margin:0">' + (spot ? 'On the ' + esc((spot.teams || {}).name) + ' roster (' + spot.status + ')' : 'Not on a roster') + '</p></section>' +
        '<section class="ua-card"><h2>History and safety</h2>' +
          '<p class="ua-fine" style="margin:0">Linked history: ' + (d.legacy.length ? d.legacy.map(function (l) { return '<a class="ua-link" href="player.html#' + esc(l.id) + '" target="_blank" rel="noopener">' + esc(l.name) + '</a>'; }).join(', ') : 'none') + '</p>' +
          '<div class="ua-field pm-link"><label for="pm-lq">Link a UHL career (Seasons 1 to 8)</label><input type="text" id="pm-lq" placeholder="Search old player names" value="' + esc(P.lq || '') + '" autocomplete="off"><div id="pm-lres">' + (P.lres || []).map(function (l) {
            return '<div class="ua-hrow"><span><strong>' + esc(l.name) + '</strong><small>' + esc((l.aka && l.aka.length ? 'aka ' + l.aka.join(', ') + ' · ' : '') + 'S' + (l.seasons || []).join(', S') + (l.last_team ? ' · ' + l.last_team : '')) + '</small></span>' + (l.claimed_by ? '<span class="ua-fine">' + (l.claimed_by === p.id ? 'Already linked here' : 'Linked to another account') + '</span>' : '<button class="ua-btn small" type="button" data-plink="' + esc(l.id) + '">Link to ' + esc(p.gamertag || p.discord_name || 'this player') + '</button>') + '</div>';
          }).join('') + '</div><span class="ua-hint">Links right away, no claim needed. To undo it, use Unlink in Profile claims.</span></div>' +
          '<p class="ua-fine" style="margin:0">Past gamertags: ' + (d.names.length ? d.names.map(function (n) { return esc(n.gamertag); }).join(', ') : 'none') + '</p>' +
          (canBan ? '<p class="ua-fine" style="margin:0">Logged in from ' + d.seen.length + ' internet address' + (d.seen.length === 1 ? '' : 'es') + '.</p>' : '') +
          (d.ban ? '<div class="ua-note bad">Banned ' + new Date(d.ban.banned_at).toLocaleDateString() + (d.ban.reason ? ': ' + esc(d.ban.reason) : '') + '</div>' : '') +
          (canBan && !d.role ? '<div class="ua-actions">' + (d.ban ? '<button class="ua-btn ghost small" type="button" id="pm-unban">Unban</button>' : '<input type="text" id="pm-reason" placeholder="Ban reason" maxlength="300" style="flex:1 1 200px;width:auto"><button class="ua-btn ghost small" type="button" id="pm-ban">Ban</button>') + '</div>' : '') +
        '</section></div>';
    }
    el.innerHTML = h;
    var qi = $('pm-q'), tm;
    qi.oninput = function () { clearTimeout(tm); tm = setTimeout(async function () { P.q = qi.value; P.results = await searchPlayers(P.q); var pos = qi.selectionStart; rerender(); var n = $('pm-q'); n.focus(); n.setSelectionRange(pos, pos); }, 250); };
    el.querySelectorAll('[data-pm]').forEach(function (b) { b.onclick = async function () { P.pick = b.getAttribute('data-pm'); P.results = []; P.q = ''; await loadDetail(P.pick); rerender(); }; });
    var f = $('pm-form');
    if (f) f.onsubmit = async function (e) {
      e.preventDefault();
      var g = function (k) { return f.querySelector('[data-p=' + k + ']').value.trim(); };
      var sec = g('secondary_pos').toUpperCase().split(/[\s,]+/).filter(function (x) { return POS.indexOf(x) >= 0 && x !== g('primary_pos'); });
      var num = g('jersey');
      var r = await sb.from('profiles').update({ gamertag: g('gamertag') || null, platform: g('platform') || null, primary_pos: g('primary_pos') || null, secondary_pos: sec, shoots: g('shoots') || null, jersey: num === '' ? null : Number(num), timezone: g('timezone') || null, ea_id: g('ea_id') || null, xbox_gt: g('xbox_gt') || null, psn_id: g('psn_id') || null }).eq('id', P.pick);
      if (r.error) P.err = r.error.code === '23505' ? 'That gamertag belongs to another account.' : r.error.message; else P.msg = 'Player saved and logged.';
      await loadDetail(P.pick); rerender();
    };
    var lq = $('pm-lq');
    if (lq) { var ltm; lq.oninput = function () { clearTimeout(ltm); ltm = setTimeout(async function () { P.lq = lq.value; var v = P.lq.trim().replace(/[%,()]/g, ''); P.lres = []; if (v.length > 1) { var r = await sb.from('legacy_players').select('id, name, aka, seasons, last_team, claimed_by').ilike('name', '%' + v + '%').limit(8); P.lres = r.data || []; } var pos = lq.selectionStart; rerender(); var n = $('pm-lq'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); }; }
    el.querySelectorAll('[data-plink]').forEach(function (b2) { b2.onclick = async function () {
      if (b2.dataset.sure !== '1') { b2.dataset.sure = '1'; b2.textContent = 'Tap again to link'; return; }
      var target = (P.lres || []).find(function (l) { return l.id === b2.getAttribute('data-plink'); });
      if (target && (P.detail.legacy || []).some(function (l) { return l.id !== target.id && (l.seasons || []).some(function (s) { return (target.seasons || []).indexOf(s) >= 0; }); })) {
        if (!confirm('This account already has historical records in the same season. Confirm both identities belong to the same player and check for overlapping statistics before linking. Distinct imported stat lines will be retained. Continue?')) return;
      }
      var r = await sb.from('profile_claims').insert({ user_id: P.pick, legacy_id: b2.getAttribute('data-plink'), status: 'approved', note: 'Linked by staff' });
      if (r.error) P.err = r.error.code === '23505' ? 'There is already a claim for that career on this account. Approve it in Profile claims.' : r.error.message; else { P.msg = 'Career linked. It shows on their account and player page now.'; P.lres = []; P.lq = ''; }
      await loadDetail(P.pick); rerender();
    }; });
    var st = $('pm-st'); if (st) st.onchange = async function () { var cur = P.detail.signups.filter(function (s) { return s.season_id === U.staff.season; })[0]; var r = await sb.from('signups').update({ status: st.value }).eq('id', cur.id); if (r.error) P.err = r.error.message; else P.msg = 'Signup status updated.'; await loadDetail(P.pick); rerender(); };
    var bn = $('pm-ban'); if (bn) bn.onclick = async function () { if (bn.dataset.sure !== '1') { bn.dataset.sure = '1'; bn.textContent = 'Tap again to ban'; return; } var r = await sb.rpc('set_ban', { target: P.pick, ban: true, why: $('pm-reason').value.trim() || null }); if (r.error) P.err = r.error.message; else P.msg = 'Banned.'; await loadDetail(P.pick); rerender(); };
    var ub = $('pm-unban'); if (ub) ub.onclick = async function () { var r = await sb.rpc('set_ban', { target: P.pick, ban: false }); if (r.error) P.err = r.error.message; else P.msg = 'Unbanned.'; await loadDetail(P.pick); rerender(); };
  }

  window.UHLOpenPlayer = async function (id) { P.pick = id; await loadDetail(id); if (window.UHLStaffGo) window.UHLStaffGo('players'); };
  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'rostersc', label: 'Rosters', roles: SUPPORT, load: loadRosters, render: renderRosters },
    { id: 'playersc', label: 'Player manager', roles: SUPPORT, load: async function () { if (P.pick) await loadDetail(P.pick); }, render: renderPlayers }
  ]);
})();
