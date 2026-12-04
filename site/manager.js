/* UHL Manager hub (manager.html): owners, GMs and AGMs run their team here. Roster and requests, the draft, bidding and trades.
   Staff can open any team in the selected season. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var money = function (n) { return n == null ? '' : '$' + Number(n).toLocaleString('en-US'); };
  var short = function (n) { return n == null ? '' : '$' + (Number(n) / 1e6).toFixed(1) + 'M'; };
  var logo = function (name, px) { return window.UHLLogo ? '<span class="ss-logo" aria-hidden="true">' + window.UHLLogo(name, px || 24) + '</span>' : ''; };
  var when = function (d) { return window.UHLTime ? window.UHLTime.when(d) : new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var isStaff = function () { return ['lead', 'founder', 'commish', 'staff'].indexOf(U.role) >= 0; };
  var who = function (p, uid) { p = p || {}; var href = window.UHLPlayerHref ? window.UHLPlayerHref(uid) : 'profile.html#' + uid; return '<a class="lg-who" href="' + href + '">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i>' + esc((p.gamertag || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span>' + esc(window.UHLLive.displayName(p,p.id,false)) + '</span></a>'; };
  function sure(b, label) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; b.textContent = label || 'Tap again to confirm'; return false; }

  var M = { mine: [], teams: [], by: {}, team: null, season: null, tab: 'roster', msg: '', err: '', poll: null,
    roster: [], reqs: [], draft: null, picks: [], pool: [], q: '', pos: '', win: null, bids: [], bpool: [], trades: [], items: [], other: null, give: {}, get: {}, rosterB: [] };

  var EXT = function () { return window.UHLManagerTabs || []; };
  var ext = function (id) { return EXT().filter(function (x) { return x.id === id; })[0]; };
  function tabFromHash() { var h = (location.hash || '').slice(1); return ['roster', 'draft', 'bids', 'waivers', 'trades', 'mgmt'].indexOf(h) >= 0 || ext(h) ? h : null; }
  function myRole() { var m = M.mine.filter(function (x) { return x.team_id === M.team; })[0]; return m ? m.role : null; }
  var isLeadRole = function () { return ['lead', 'founder', 'commish'].indexOf(U.role) >= 0; };

  async function loadBase() {
    M.season=null;M.teams=[];M.by={};
    var r = await sb.rpc('my_teams');
    M.mine = r.data || [];
    var sid = null, query=new URLSearchParams(location.search), requestedTeam=Number(query.get('team')), requestedSeason=query.get('season');
    if (M.mine.length) {
      var want = null; try { want = sessionStorage.getItem('uhl-mgr-team'); } catch (e) {}
      var pick = M.mine.find(function(t){return t.team_id===requestedTeam&&(!requestedSeason||t.season_id===requestedSeason);})||M.mine.filter(function (t) { return String(t.team_id) === want; })[0] || M.mine[0];
      sid = pick.season_id; M.team = pick.team_id;
    }
    if (isStaff()) {
      var se = await sb.from('seasons').select('id, name, is_test, published, roster_max, salary_cap').order('created_at', { ascending: false });
      M.seasons = se.data || [];
      var dp=window.UHLDemoPreview;if(dp)M.seasons=M.seasons.concat((await dp.list('sixes')).map(function(d){return {id:'demo-'+d.id,name:d.name,is_test:true,is_demo:true,published:true,roster_max:15};}));
      var requested=query.get('season'),normal=M.seasons.filter(function(s){return !s.is_test&&!s.is_demo;});
      var pick=M.seasons.find(function(s){return String(s.id)===requested;})||normal.find(function(s){return s.id===sid;})||normal[0];
      sid=pick?pick.id:null;
      try{sessionStorage.removeItem('uhl-mgr-season');}catch(e){}

    }
    if (!sid) return;
    var dp=window.UHLDemoPreview;if(isStaff()&&dp&&dp.id(sid)){
      var d=await dp.get(dp.id(sid),'sixes');M.season={id:sid,name:d.name,is_test:true,is_demo:true,roster_max:15};M.teams=dp.teams(d);M.teams.forEach(function(t){M.by[t.id]=t;});var wantTeam=query.get('team'),savedTeam=null;try{savedTeam=sessionStorage.getItem('uhl-mgr-team');}catch(e){}M.team=M.by[wantTeam]?wantTeam:M.by[M.team]?M.team:M.by[savedTeam]?savedTeam:(M.teams[0]||{}).id;M.tab='lineups';return;
    }
    var s = await sb.from('seasons').select('id, name, is_test, published, roster_max, salary_cap, settings').eq('id', sid).maybeSingle();
    M.season = s.data;
    var t = await sb.from('teams').select('id, name, abbr').eq('season_id', sid).order('name');
    M.teams = t.data || []; M.by = {}; M.teams.forEach(function (x) { M.by[x.id] = x; });
    if(requestedTeam&&M.by[requestedTeam]&&(isStaff()||M.mine.some(function(t){return t.team_id===requestedTeam&&t.season_id===sid;}))){M.team=requestedTeam;try{sessionStorage.setItem('uhl-mgr-team',String(requestedTeam));}catch(e){}}
    if (!M.team || !M.by[M.team]) { var wt = null; try { wt = sessionStorage.getItem('uhl-mgr-team'); } catch (e) {} M.team = (M.by[wt] ? Number(wt) : (M.teams[0] || {}).id) || null; }
  }
  async function loadTab() {
    if (!M.team || !M.season) return;
    var sid = M.season.id, tid = M.team;
    if(M.season.is_demo){M.compliance={};if(M.tab!=='lineups')M.tab='lineups';if(ext('lineups'))await ext('lineups').load(M,ctx);return;}
    var cr=await sb.rpc('uhl_compliance_view',{sid:sid,tid:tid});M.compliance=cr.data||{};
    if (ext(M.tab)) { await ext(M.tab).load(M, ctx); return; }
    if (M.tab === 'roster' || M.tab === 'trades') {
      var r = await sb.from('roster_spots').select('id, team_id, user_id, status, contract_amount, contract_seasons, acquired, profiles(id, gamertag, avatar_url, primary_pos, secondary_pos, platform, jersey, discord_name)').eq('team_id', tid);
      M.roster = r.data || [];
      if (window.UHLLoadCareers) await window.UHLLoadCareers(M.roster.map(function (x) { return x.user_id; }));
    }
    if (M.tab === 'roster') { var q = await sb.from('roster_requests').select('*').eq('team_id', tid).order('created_at', { ascending: false }).limit(30); M.reqs = q.data || []; }
    if (M.tab === 'draft' || M.tab === 'trades') {
      var d = await sb.from('drafts').select('*').eq('season_id', sid).order('id', { ascending: false }).limit(1);
      M.draft = (d.data || [])[0] || null; M.picks = [];
      if (M.draft) { var p = await sb.from('draft_picks').select('*, profiles!draft_picks_user_id_fkey(id, gamertag, primary_pos, discord_name)').eq('draft_id', M.draft.id).order('overall'); M.picks = p.data || []; }
      if (M.tab === 'draft' && M.draft && M.draft.status !== 'done') { var pl = await sb.rpc('draft_pool', { did: M.draft.id }); M.pool = pl.data || []; }
    }
    if (M.tab === 'bids') {
      var w = await sb.from('bid_windows').select('*').eq('season_id', sid).order('id', { ascending: false }).limit(1);
      M.win = (w.data || [])[0] || null; M.bids = []; M.bpool = [];
      if (M.win && !M.win.live) {
        var b = await sb.from('bids').select('*, profiles!bids_user_id_fkey(id, gamertag, avatar_url, primary_pos, discord_name)').eq('window_id', M.win.id).eq('team_id', tid).order('amount', { ascending: false }); M.bids = b.data || [];
        if (M.win.status === 'open') { var bp = await sb.rpc('bid_pool', { wid: M.win.id }); M.bpool = bp.data || []; }
      }
      var r2 = await sb.from('roster_spots').select('status, contract_amount').eq('team_id', tid); M.roster = r2.data || [];
    }
    if (M.tab === 'waivers') {
      var wv = await sb.from('waivers').select('*, profiles(id, gamertag, avatar_url, primary_pos, secondary_pos, platform, discord_name)').eq('season_id', sid).order('placed_at', { ascending: false }).limit(40);
      M.waivers = wv.data || [];
      var wc = await sb.from('waiver_claims').select('waiver_id, team_id').eq('team_id', tid); M.claims = {}; (wc.data || []).forEach(function (c) { M.claims[c.waiver_id] = 1; });
      var wo = await sb.rpc('waiver_order', { sid: sid }); M.worder = wo.data || [];
    }
    if (M.tab === 'mgmt') {
      var ms = await sb.from('team_staff').select('id, user_id, role, added_at, profiles(id, gamertag, avatar_url, discord_name)').eq('team_id', tid); M.staffRows = ms.data || [];
      var of = await sb.from('offers').select('*, profiles!offers_user_id_fkey(id, gamertag, avatar_url, discord_name)').eq('team_id', tid).order('created_at', { ascending: false }).limit(20); M.offers = of.data || [];
      if (M.season.is_test) { var tq = await sb.from('test_players').select('user_id').eq('season_id', M.season.id); M.testIds = {}; (tq.data || []).forEach(function (x) { M.testIds[x.user_id] = 1; }); }
      var tt = await sb.from('teams').select('ea_club_name, ea_club_id, ea_verified_club_id').eq('id', tid).maybeSingle(); M.ea = tt.data || {};
    }
    if (M.tab === 'trades') {
      var tr = await sb.from('trades').select('*').eq('season_id', sid).or('from_team.eq.' + tid + ',to_team.eq.' + tid).order('created_at', { ascending: false }).limit(40);
      M.trades = tr.data || []; M.items = [];
      var ids = M.trades.map(function (x) { return x.id; });
      if (ids.length) { var it = await sb.from('trade_items').select('*, profiles(id, gamertag, primary_pos, discord_name), draft_picks(round, pick, overall)').in('trade_id', ids); M.items = it.data || []; }
      M.rosterB = [];
      if (M.other) { var rb = await sb.from('roster_spots').select('user_id, status, contract_amount, profiles(id, gamertag, primary_pos, discord_name)').eq('team_id', M.other); M.rosterB = rb.data || []; }
    }
  }

  // ---------- views ----------
  var RK = { release: 'Release', ir: 'Injured reserve', activate: 'Activate', camp: 'Training camp', other: 'Other' };

  function complianceSummary(){
    var d=M.compliance||{},t=(d.teams||[])[0],c=d.config||{},ds=d.deadlines||{};
    if(!d.enabled||!t)return '';
    var issues=[];if(t.active<c.roster_min)issues.push('Below active roster minimum');if(t.active>d.roster_max)issues.push('Above active roster maximum');if(d.salary_cap!=null&&t.cap>d.salary_cap)issues.push('Over salary cap');if(t.ir>c.ir_max)issues.push('Over IR limit');
    var fmt=function(x){return x==null?'Not scheduled':new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET';};
    var h='<section class="ua-card"><div class="ua-status"><h2>Roster compliance</h2><span class="ua-badge'+(issues.length?' off':'')+'">'+(issues.length?'ACTION REQUIRED':'COMPLIANT')+'</span></div>';
    h+='<div class="rc-stats mg-stats">'+[[t.active+' / '+d.roster_max,'ACTIVE · MIN '+c.roster_min],[short(t.cap),'CAP HIT'],[d.salary_cap==null?'Unlimited':short(d.salary_cap-t.cap),'CAP SPACE'],[short(t.commitments),'BIDS COMMITTED']].map(function(x){return '<div><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span></div>';}).join('')+'</div>';
    if(issues.length)h+='<p class="ua-note bad">'+esc(issues.join(' · '))+' — must be corrected before game time.</p>';
    h+='<p class="ua-fine">Trades: '+(ds.trade_open?'processing open':'processing closed')+' · Final trade cutoff: '+esc(fmt(ds.trade_deadline))+' · Regular waivers close: '+esc(fmt(ds.regular_waiver_submit))+' · Conditional submissions close: '+esc(fmt(ds.conditional_submit))+' · Roster lock: '+esc(fmt(ds.roster_lock))+'</p>';
    h+='<p class="ua-fine">Waiver submissions: '+esc(t.waiver_mode)+' · Bidding allowance: '+short(c.bid_buffer)+(d.salary_cap==null?'':' · Remaining bidding capacity: '+short(Math.max(0,d.salary_cap+c.bid_buffer-t.cap-t.commitments)))+'</p>';
    return h+'</section>';
  }
  function irForm(){
    var d=M.compliance||{};if(!d.enabled)return '';
    var active=M.roster.filter(function(r){return r.status==='active';}),camp=M.roster.filter(function(r){return r.status==='camp';});
    var weeks=(d.phase==='playoffs'?d.playoff_weeks:d.weeks)||[];weeks=weeks.filter(function(w){return Date.parse(w.starts_at)>Date.now();});
    var h='<section class="ua-card"><h2>Injured reserve</h2><p class="ua-sub">Staff approval required before the first game of the requested week. An optional replacement is temporary and automatically returns to TC without waivers at noon ET the day after the last scheduled game of the approved period. IR remains available after roster lock.</p>';
    if(active.length&&weeks.length&&d.phase!=='complete'){
      h+='<form id="mg-ir" class="ua-appform"><label>Active player<select name="player" required>'+active.map(function(r){return '<option value="'+esc(r.user_id)+'">'+esc(window.UHLLive.displayName(r.profiles,r.user_id,false))+'</option>';}).join('')+'</select></label>';
      h+='<div class="ua-grid"><label>Week<select name="week">'+weeks.map(function(w){return '<option value="'+w.week+'">Week '+w.week+' · '+esc(when(w.starts_at))+'</option>';}).join('')+'</select></label><label>Duration<select name="duration"><option value="1">1 week</option><option value="2">2 weeks</option></select></label></div>';
      h+='<label>Temporary replacement (optional)<select name="replacement"><option value="">None</option>'+camp.map(function(r){return '<option value="'+esc(r.user_id)+'">'+esc(window.UHLLive.displayName(r.profiles,r.user_id,false))+'</option>';}).join('')+'</select></label><label>Reason<textarea name="reason" required maxlength="2000"></textarea></label><label>Supporting player message or evidence reference<textarea name="evidence" required maxlength="4000"></textarea></label><p class="ua-fine">Do not include unnecessary sensitive personal information. Evidence is restricted to the requesting manager and staff.</p><button type="submit" class="ua-btn">Submit IR request</button></form>';
    }else h+='<p class="ua-fine">No upcoming eligible week or active player available.</p>';
    h+=(d.ir||[]).map(function(q){return '<div class="ss-log"><span>'+esc(q.player_name)+' · '+q.weeks+' week(s) · '+esc(q.status)+(q.replacement_name?' · Replacement: '+esc(q.replacement_name):'')+(q.review_note?' · '+esc(q.review_note):'')+'</span><small>'+esc(when(q.starts_at))+' – '+esc(when(q.ends_at))+'</small></div>';}).join('');
    return h+'</section>';
  }

  function rosterView() {
    var s = M.season, cap = M.roster.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + (x.contract_amount || 0); }, 0);
    var active = M.roster.filter(function (x) { return x.status === 'active'; }).length;
    var sorted = M.roster.slice().sort(function (a, b) { return (a.status === 'camp') - (b.status === 'camp') || POS.indexOf((a.profiles || {}).primary_pos) - POS.indexOf((b.profiles || {}).primary_pos); });
    var pend = {}; M.reqs.filter(function (q) { return q.status === 'pending'; }).forEach(function (q) { pend[q.user_id] = q; });
    return '<div class="rc-stats mg-stats">' + [[active + '/' + (s.roster_max || '?'), 'ACTIVE'], [M.roster.filter(function (x) { return x.status === 'camp'; }).length, 'IN CAMP'], [M.roster.filter(function (x) { return x.status === 'ir'; }).length, 'ON IR'], [short(cap), s.salary_cap ? 'OF ' + short(s.salary_cap) + ' CAP' : 'IN CONTRACTS']].map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>' +
      '<section class="ua-card"><h2>Roster</h2><p class="ua-sub" style="margin-top:-10px">Moving someone from the roster to training camp puts them on waivers first; if another team claims them, they\'re gone. Only training camp players can be released, and they go straight to free agency. Send a request and staff make it happen.</p>' +
      (sorted.length ? '<div class="lg-tw"><table class="lg-table mg-table"><thead><tr><th>Player</th><th>Pos</th><th>Status</th><th>Contract</th><th>Request</th></tr></thead><tbody>' + sorted.map(function (x) { var p = x.profiles || {}, q = pend[x.user_id];
        return '<tr><td>' + who(p, x.user_id) + '</td><td><b class="ua-pos">' + esc(p.primary_pos || '?') + '</b></td><td>' + (x.status === 'active' ? '<span class="ua-badge">ACTIVE</span>' : '<span class="ua-badge off">' + (x.status === 'ir' ? 'IR' : x.status === 'waivers' ? 'ON WAIVERS' : 'CAMP') + '</span>') + '</td><td>' + (x.contract_amount != null ? short(x.contract_amount) + ' <small>' + x.contract_seasons + 'y</small>' : '<small>None</small>') + '</td>' +
          '<td>' + (q ? '<span class="ua-fine">' + esc(RK[q.kind]) + ' requested</span> <button class="ua-btn ghost small" type="button" data-rcancel="' + q.id + '">Cancel</button>' : (x.status === 'waivers' ? '<span class="ua-fine">On waivers until staff process it</span>' : '<span class="mg-req"><select data-rkind="' + x.user_id + '" aria-label="Request for ' + esc(p.gamertag || '') + '"><option value="">Request…</option>' + (x.status === 'camp' ? '<option value="release">Release to free agency</option><option value="activate">Activate</option>' : '<option value="camp">Send to training camp' + (M.season.settings && M.season.settings.waivers === false ? '' : ' (through waivers)') + '</option>' + (x.status !== 'ir' ? '' : '<option value="activate">Activate</option>')) + '<option value="other">Other</option></select><input type="text" data-rnote="' + x.user_id + '" placeholder="Note" hidden><button class="ua-btn small" type="button" data-rsend="' + x.user_id + '" hidden>Send</button></span>')) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="ua-sub" style="margin:0">No players yet. They arrive through the draft, bidding and trades.</p>') + '</section>' +
      (M.reqs.length ? '<section class="ua-card"><h2>Your requests</h2>' + M.reqs.slice(0, 12).map(function (q) { var pl = M.roster.filter(function (x) { return x.user_id === q.user_id; })[0]; return '<div class="ss-log"><span>' + esc(RK[q.kind]) + ' · ' + esc(window.UHLLive.displayName(pl&&pl.profiles,q.user_id,false)) + ' · <b>' + q.status + '</b>' + (q.review_note ? ' · ' + esc(q.review_note) : '') + '</span><small>' + when(q.created_at) + '</small></div>'; }).join('') + '</section>' : '');
  }
  function draftView() {
    var d = M.draft;
    if (!d) return '<section class="ua-card"><h2>No draft yet</h2><p class="ua-sub" style="margin:0">Staff set the draft order before draft night. Your picks show here once they do.</p></section>';
    var mine = M.picks.filter(function (p) { return p.team_id === M.team; });
    var cur = M.picks.filter(function (p) { return p.overall === d.current_overall; })[0];
    var onClock = cur && cur.team_id === M.team && d.status === 'live';
    var upNext = cur ? mine.filter(function (p) { return !p.user_id && p.overall >= cur.overall; })[0] : null;
    var html = '<section class="ua-card dc-live"><div class="ua-status"><h2>' + esc(d.name) + '</h2><span class="ua-badge' + (d.status === 'live' ? '' : ' off') + '">' + d.status.toUpperCase() + '</span><a class="ua-link" href="draft.html" style="margin-left:auto">Full draft board</a></div>' +
      (onClock ? '<div class="dc-clock mine">' + logo(M.by[M.team].name, 44) + '<span><span class="ua-lbl">YOU\'RE ON THE CLOCK</span><strong>Pick ' + cur.overall + ' overall</strong><small>Round ' + cur.round + ', pick ' + cur.pick + '. Choose a player below.</small></span></div>'
        : cur && d.status !== 'done' ? '<div class="dc-clock">' + logo((M.by[cur.team_id] || {}).name, 36) + '<span><span class="ua-lbl">ON THE CLOCK</span><strong>' + esc((M.by[cur.team_id] || {}).name || '') + '</strong><small>Pick ' + cur.overall + (upNext ? '. Your next pick is ' + upNext.overall + ' overall (' + (upNext.overall - cur.overall) + ' away).' : '. You have no picks left.') + '</small></span></div>' : '') +
      '<div class="mg-picks">' + (mine.length ? mine.map(function (p) { return '<span class="mg-pick' + (p.user_id ? ' done' : '') + (cur && p.overall === cur.overall ? ' now' : '') + '"><b>' + p.overall + '</b><small>R' + p.round + (p.original_team_id !== p.team_id ? ' · via ' + esc((M.by[p.original_team_id] || {}).abbr || '') : '') + '</small>' + (p.profiles ? '<em>' + esc(window.UHLLive.displayName(p.profiles,p.user_id,false)) + '</em>' : '') + '</span>'; }).join('') : '<span class="ua-fine">You have no picks in this draft.</span>') + '</div></section>';
    if (onClock || (isStaff() && cur && d.status !== 'done')) {
      var list = M.pool.filter(function (p) { return (!M.pos || p.primary_pos === M.pos || (p.secondary_pos || []).indexOf(M.pos) >= 0) && (!M.q || (p.gamertag || '').toLowerCase().indexOf(M.q.toLowerCase()) >= 0); });
      html += '<section class="ua-card"><h2>' + (onClock ? 'Make your pick' : 'Available players') + '</h2><div class="ua-filters"><input type="text" id="mg-q" placeholder="Search available players" value="' + esc(M.q) + '" aria-label="Search"><select id="mg-pos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (M.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        (list.length ? '<div class="dc-pool">' + list.slice(0, 80).map(function (p) { return '<div class="ua-hrow">' + who(p, p.user_id) + '<b class="ua-pos">' + esc(p.primary_pos || '?') + '</b><span class="ua-fine">' + esc((p.secondary_pos || []).join(' ')) + (p.platform ? ' · ' + (p.platform === 'xbox' ? 'Xbox' : 'PS') : '') + '</span>' + (onClock ? '<button class="ua-btn small" type="button" data-mpick="' + p.user_id + '">Draft</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="ua-sub" style="margin:0">No one matches.</p>') + '</section>';
    } else if (d.status !== 'done') {
      html += '<section class="ua-card"><h2>Available players</h2><p class="ua-sub" style="margin:0">' + M.pool.length + ' players left in the pool. See them on <a class="ua-link" href="freeagents.html">Free agents</a>; you can pick here when you\'re on the clock. This page refreshes on its own.</p></section>';
    }
    return html;
  }
  function bidsView() {
    var w = M.win, s = M.season;
    if (w && w.live) return '<div id="mg-live"></div>';
    if (!w) return '<section class="ua-card"><h2>No bidding yet</h2><p class="ua-sub" style="margin:0">Staff open bidding windows for free agents. You\'ll get a notification when one opens.</p></section>';
    var used = M.roster.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + (x.contract_amount || 0); }, 0);
    var mine = {}; M.bids.forEach(function (b) { if (b.status === 'active') mine[b.user_id] = b; });
    var html = '<section class="ua-card"><div class="ua-status"><h2>' + esc(w.name) + '</h2><span class="ua-badge' + (w.status === 'open' ? '' : ' off') + '">' + w.status.toUpperCase() + '</span><span class="ua-fine" style="margin-left:auto">Min bid ' + money(w.min_bid) + (w.closes_at ? ' · closes ' + when(w.closes_at) : '') + '</span></div>' +
      '<p class="ua-sub" style="margin:0">Bids are private: only your team and staff see them. Highest bid wins when staff process the window' + (s.salary_cap ? '; total outstanding commitments must fit within cap plus the permitted allowance (' + short(used) + ' of ' + short(s.salary_cap) + ' used)' : '') + '. You can raise or withdraw a bid until bidding closes.</p></section>';
    html += '<section class="ua-card"><h2>Your bids</h2>' + (M.bids.length ? M.bids.map(function (b) { return '<div class="ua-hrow">' + who(b.profiles, b.user_id) + '<span><b>' + money(b.amount) + '</b> <small>' + b.seasons + ' season' + (b.seasons > 1 ? 's' : '') + '</small></span><span class="ua-badge' + (b.status === 'won' ? '' : ' off') + '">' + b.status.toUpperCase() + '</span>' + (b.status === 'active' && w.status === 'open' ? '<button class="ua-btn ghost small" type="button" data-bwd="' + b.id + '">Withdraw</button>' : '') + '</div>'; }).join('') : '<p class="ua-fine">No bids yet.</p>') + '</section>';
    if (w.status === 'open') {
      var list = M.bpool.filter(function (p) { return (!M.pos || p.primary_pos === M.pos || (p.secondary_pos || []).indexOf(M.pos) >= 0) && (!M.q || (p.gamertag || '').toLowerCase().indexOf(M.q.toLowerCase()) >= 0); });
      html += '<section class="ua-card"><h2>Bidding eligible players</h2><div class="ua-filters"><input type="text" id="mg-q" placeholder="Search players" value="' + esc(M.q) + '" aria-label="Search"><select id="mg-pos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (M.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        (list.length ? list.slice(0, 80).map(function (p) { var mb = mine[p.user_id]; return '<div class="ua-hrow mg-bidrow">' + who(p, p.user_id) + '<b class="ua-pos">' + esc(p.primary_pos || '?') + '</b><span class="mg-bidf"><label>$<input type="text" inputmode="numeric" data-bamt="' + p.user_id + '" value="' + (mb ? mb.amount : w.min_bid) + '" aria-label="Bid amount"></label><select data-byrs="' + p.user_id + '" aria-label="Seasons">' + [1, 2, 3].map(function (n) { return '<option value="' + n + '"' + (mb && mb.seasons === n ? ' selected' : '') + '>' + n + 'y</option>'; }).join('') + '</select><button class="ua-btn small" type="button" data-bid="' + p.user_id + '">' + (mb ? 'Update bid' : 'Bid') + '</button></span></div>'; }).join('') : '<p class="ua-sub" style="margin:0">No one available right now.</p>') + '</section>';
    }
    return html;
  }
  function waiversView() {
    var open = (M.waivers || []).filter(function (w) { return w.status === 'on'; }), done = (M.waivers || []).filter(function (w) { return w.status !== 'on'; });
    var pos = M.worder.indexOf(M.team) + 1, mineN = open.filter(function (w) { return M.claims[w.id]; }).length;
    var left = function (d) { var ms = new Date(d) - Date.now(); if (ms <= 0) return 'Closed'; var h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000); return (h ? h + 'h ' : '') + m + 'm'; };
    var init = function (p) { var n = window.UHLLive.displayName(p || {}, (p || {}).id, false); return String(n || '?').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (x) { return x[0]; }).join('').toUpperCase(); };
    var face = function (p) { p = p || {}; return p.avatar_url ? '<img class="bd-av" src="' + esc(p.avatar_url) + '" alt="" style="width:40px;height:40px">' : '<span class="bd-av" style="width:40px;height:40px;font-size:14px">' + esc(init(p)) + '</span>'; };
    var team = function (id) { return M.by[id] || {}; };
    var head = '<section class="ua-card"><div class="ua-status"><h2>Waivers</h2></div>' +
      '<div class="bd-money wv-tiles"><div><span>YOUR PRIORITY</span><b>' + (pos || '–') + ' <small>of ' + M.worder.length + '</small></b><small>' + (pos === 1 ? 'You get the next claim' : 'Claims go to the team highest up') + '</small></div><div><span>ON WAIVERS NOW</span><b>' + open.length + '</b><small>' + (open.length ? 'Claim anyone you want' : 'Nobody right now') + '</small></div><div><span>YOUR CLAIMS</span><b>' + mineN + '</b><small>' + (mineN ? 'Decided when staff process' : 'None in') + '</small></div></div>' +
      '<div class="wv-order"><span class="ua-lbl">CLAIM PRIORITY</span><ol>' + M.worder.map(function (id, i) { var t = team(id); return '<li' + (id === M.team ? ' class="me"' : '') + '><i>' + (i + 1) + '</i>' + logo(t.name, 20) + '<span>' + esc(t.abbr || '') + '</span></li>'; }).join('') + '</ol></div>' +
      '<details class="wv-how"><summary>How waivers work</summary><ul><li>A player sent from a roster down to training camp sits on waivers for 24 hours.</li><li>Any team can claim him. When staff process waivers, the claiming team highest in priority with roster room gets him on its active roster at his current contract, and drops to the bottom of the order.</li><li>Conditional claims (late in the season) also need cap space for his contract.</li><li>If nobody claims him, he clears and goes to his own team\'s training camp.</li></ul></details></section>';
    var cards = open.length ? '<div class="bd-grid">' + open.map(function (w) {
      var mine = M.claims[w.id], own = w.from_team === M.team, p = w.profiles || {}, t = team(w.from_team), live = new Date(w.expires_at) > Date.now();
      var act = own ? '<span class="wv-note">Your player. He comes back to your camp if nobody claims him.</span>' : mine ? '<button class="ua-btn ghost small" type="button" data-wun="' + w.id + '">Withdraw claim</button>' : live ? '<button class="ua-btn small" type="button" data-wclaim="' + w.id + '">Claim</button>' : '<span class="wv-note">Claims are closed. Staff process him next.</span>';
      return '<article class="bd-card' + (mine ? ' lead' : '') + '"><div class="bd-open" style="cursor:default">' + face(p) + '<span class="bd-nm"><b>' + esc(window.UHLLive.displayName(p, w.user_id, false)) + '</b><small>' + esc(p.primary_pos || '?') + ((p.secondary_pos || []).length ? ' · ' + esc(p.secondary_pos.join(' ')) : '') + (p.platform ? ' · ' + (p.platform === 'xbox' ? 'Xbox' : 'PS') : '') + '</small></span><span class="bd-chip' + (live ? ' live' : '') + '">' + esc(left(w.expires_at)) + '</span></div>' +
        '<div class="wv-from">' + logo(t.name, 22) + '<span>From <b>' + esc(t.name || 'a team') + '</b></span></div>' +
        '<div class="bd-price"><b>' + (w.contract_amount != null ? short(w.contract_amount) : '–') + '</b><small>' + w.contract_seasons + ' season' + (w.contract_seasons > 1 ? 's' : '') + (w.conditional ? ' · conditional' : '') + '</small>' + (mine ? '<span class="bd-mine ok">You claimed him</span>' : '') + '</div>' +
        '<div class="bd-act">' + act + '</div></article>';
    }).join('') + '</div>' : '<section class="ua-card"><p class="ua-sub" style="margin:0">Nobody is on waivers right now. Players show up here when a team sends someone from its roster down to training camp.</p></section>';
    var results = done.length ? '<section class="ua-card"><h2>Recent results</h2><div class="wv-res">' + done.slice(0, 12).map(function (w) {
      var t = team(w.status === 'claimed' ? w.claimed_by : w.from_team), res = w.status === 'claimed' ? '<span class="bd-chip done">CLAIMED</span>' : w.status === 'cleared' ? '<span class="bd-chip">CLEARED</span>' : '<span class="bd-chip">CANCELLED</span>';
      var txt = w.status === 'claimed' ? 'to ' + logo(t.name, 18) + '<b>' + esc(t.name || '') + '</b>' + (w.claimed_by === M.team ? ' <em>(you)</em>' : '') : w.status === 'cleared' ? 'to ' + logo(t.name, 18) + esc(t.abbr || '') + ' training camp' : 'returned to ' + logo(t.name, 18) + esc(t.abbr || '');
      return '<div class="wv-r">' + res + '<span class="wv-rn">' + esc(window.UHLLive.displayName(w.profiles, w.user_id, false)) + '</span><span class="wv-rt">' + txt + '</span><small>' + when(w.processed_at || w.placed_at) + '</small></div>';
    }).join('') + '</div></section>' : '';
    return head + '<div class="rc-top"><span class="rc-tl"><span class="rc-k">CLAIM WINDOW</span><h1>On waivers now</h1></span></div>' + cards + results;
  }
  var ROLE_T = { owner: 'Owner', gm: 'General Manager', agm: 'Assistant GM' };
  function mgmtView() {
    var me = myRole(), sandbox = isStaff() && M.season.is_test && !M.season.is_demo, owner = me === 'owner' || isLeadRole() || sandbox, canEa = owner || me === 'gm';
    var pend = (M.offers || []).filter(function (o) { return o.status === 'pending'; }), past = (M.offers || []).filter(function (o) { return o.status !== 'pending'; });
    var html = '<section class="ua-card"><h2>Front office</h2>' + ['owner', 'gm', 'agm'].map(function (r) { var list = (M.staffRows || []).filter(function (x) { return x.role === r; });
      return '<div class="ua-hrow mg-staffrow"><span class="mg-rl">' + ROLE_T[r] + '</span>' + (list.length ? list.map(function (x) { var self = U.user && x.user_id === U.user.id;
        return '<span class="mg-who">' + who(x.profiles, x.user_id) + (r !== 'owner' && (owner || self) ? '<button class="ua-btn ghost small" type="button" data-mrem="' + x.id + '">' + (self ? 'Step down' : 'Remove') + '</button>' : '') + '</span>'; }).join('') : '<span class="ua-fine">Open</span>') + '</div>'; }).join('') + '</section>';
    if (owner) {
      html += '<section class="ua-card"><h2>Hire a GM or AGM</h2><p class="ua-sub" style="margin-top:-10px">Send an offer; they accept or decline from My account, and they go on your roster when they accept. Players who are banned, on the No Management List or already running a team this season can\'t be offered.</p>' +
        '<div class="ua-field"><div class="ss-add"><input type="text" id="mg-oq" placeholder="Search gamertag or Discord name" autocomplete="off" value="' + esc(M.oq || '') + '"><select id="mg-orole">' + (isLeadRole() ? '<option value="owner">Owner</option>' : '') + '<option value="gm" selected>GM</option><option value="agm">AGM</option></select></div><input type="text" id="mg-onote" maxlength="500" placeholder="Note with the offer (optional)" style="margin-top:8px"></div>' +
        '<div id="mg-ores">' + (M.ores || []).map(function (p) { return '<div class="ua-hrow">' + who(p, p.id) + '<span class="ua-fine">' + esc(p.discord_name || '') + '</span><button class="ua-btn small" type="button" data-osend="' + p.id + '" style="margin-left:auto">Send offer</button></div>'; }).join('') + '</div>' +
        (pend.length ? '<span class="ua-lbl" style="margin-top:6px">WAITING ON THEM</span>' + pend.map(function (o) { return '<div class="ua-hrow">' + who(o.profiles, o.user_id) + '<span class="ua-fine">' + esc(ROLE_T[o.role]) + ' · sent ' + when(o.created_at) + '</span>' + (sandbox && M.testIds && M.testIds[o.user_id] ? '<button class="ua-btn small" type="button" data-otest="' + o.id + '" style="margin-left:auto">Accept for test player</button><button class="ua-btn ghost small" type="button" data-owd="' + o.id + '">Withdraw</button>' : '<button class="ua-btn ghost small" type="button" data-owd="' + o.id + '" style="margin-left:auto">Withdraw</button>') + '</div>'; }).join('') : '') +
        (past.length ? '<span class="ua-lbl" style="margin-top:6px">PAST OFFERS</span>' + past.slice(0, 8).map(function (o) { return '<div class="ss-log"><span>' + esc(window.UHLLive.displayName(o.profiles,o.user_id,false)) + ' · ' + esc(ROLE_T[o.role]) + ' · ' + o.status + '</span><small>' + when(o.responded_at || o.created_at) + '</small></div>'; }).join('') : '') + '</section>';
    }
    if (canEa) html += '<section class="ua-card"><h2>EA club</h2><p class="ua-sub" style="margin-top:-10px">Enter the exact EA club name and ID. A league lead must independently verify the club ID before automatic reporting is enabled.</p><div class="ua-grid"><div class="ua-field"><label for="mg-ea">EA club name</label><input type="text" id="mg-ea" value="' + esc(M.ea.ea_club_name || '') + '"></div><div class="ua-field"><label for="mg-eaid">EA club ID</label><input type="text" id="mg-eaid" value="' + esc(M.ea.ea_club_id || '') + '"></div></div><p class="ua-fine">' + (M.ea.ea_verified_club_id&&String(M.ea.ea_verified_club_id)===String(M.ea.ea_club_id)?'Verified club ID':'Awaiting league lead verification') + '</p><div class="ua-actions"><button class="ua-btn" type="button" id="mg-easave">' + (isLeadRole()?'Save and verify EA club':'Save EA club for verification') + '</button></div></section>';
    html += '<section class="ua-card"><h2>Need something else?</h2><p class="ua-sub" style="margin:0">Anything staff need to handle, like a dispute, a cap question or a special request, goes through <a class="ua-link" href="support.html">Help and tickets</a>.</p></section>';
    return html;
  }
  var TSTAT = { proposed: 'Waiting on them', accepted: 'Waiting on staff', completed: 'Completed', declined: 'Declined', cancelled: 'Cancelled', vetoed: 'Not approved' };
  function tradeCard(tr) {
    var side = function (tid) { var its = M.items.filter(function (i) { return i.trade_id === tr.id && i.from_team === tid; });
      return '<div class="tr-side"><span class="tr-h">' + logo((M.by[tid] || {}).name, 18) + esc((M.by[tid] || {}).abbr || '') + ' send</span>' + (its.length ? its.map(function (i) { return '<span class="tr-it">' + (i.user_id ? esc(window.UHLLive.displayName(i.profiles,i.user_id,false)) + ' <small>' + esc((i.profiles || {}).primary_pos || '') + '</small>' : 'Round ' + (i.draft_picks || {}).round + ' pick <small>' + (i.draft_picks || {}).overall + ' overall</small>') + '</span>'; }).join('') : '<span class="ua-fine">Nothing</span>') + '</div>'; };
    var incoming = tr.to_team === M.team && tr.status === 'proposed', outgoing = tr.from_team === M.team && (tr.status === 'proposed' || tr.status === 'accepted');
    return '<div class="tr-card mg-tr"><div class="ua-status"><strong>' + (tr.from_team === M.team ? 'To ' + esc((M.by[tr.to_team] || {}).name || '') : 'From ' + esc((M.by[tr.from_team] || {}).name || '')) + '</strong><span class="ua-badge' + (tr.status === 'completed' ? '' : ' off') + '">' + esc((tr.approved_for_processing&&tr.status==='accepted'?'Pending processing':TSTAT[tr.status] || tr.status).toUpperCase()) + '</span><span class="ua-fine" style="margin-left:auto">' + when(tr.created_at) + '</span></div>' +
      '<div class="tr-sides">' + side(tr.from_team) + '<span class="tr-x" aria-hidden="true">⇄</span>' + side(tr.to_team) + '</div>' + (tr.note ? '<p class="ua-fine" style="margin:0">“' + esc(tr.note) + '”</p>' : '') + (tr.review_note ? '<p class="ua-fine" style="margin:0">Staff: ' + esc(tr.review_note) + '</p>' : '') +
      (incoming ? '<div class="ua-actions"><button class="ua-btn" type="button" data-tacc="' + tr.id + '">Accept</button><button class="ua-btn ghost" type="button" data-tdec="' + tr.id + '">Decline</button></div>' : '') +
      (outgoing ? '<div class="ua-actions"><button class="ua-btn ghost small" type="button" data-tcan="' + tr.id + '">Withdraw offer</button></div>' : '') + '</div>';
  }
  function tradesView() {
    var picksOk = !(M.season.settings && M.season.settings.picks === false);
    var openPicks = function (tid) { return M.picks.filter(function (p) { return p.team_id === tid && !p.user_id; }); };
    var chk = function (store, key, label, sub) { return '<label class="mg-chk"><input type="checkbox" data-' + store + '="' + esc(key) + '"' + (M[store][key] ? ' checked' : '') + '><span>' + label + (sub ? ' <small>' + sub + '</small>' : '') + '</span></label>'; };
    var others = M.teams.filter(function (t) { return t.id !== M.team; });
    var html = '';
    var inc = M.trades.filter(function (t) { return t.to_team === M.team && t.status === 'proposed'; });
    if (inc.length) html += '<section class="ua-card"><h2>Offers for you</h2>' + inc.map(tradeCard).join('') + '</section>';
    html += '<section class="ua-card"><h2>Propose a trade</h2>' +
      '<div class="ua-field"><label for="mg-other">Trade with</label><select id="mg-other"><option value="">Pick a team</option>' + others.map(function (t) { return '<option value="' + t.id + '"' + (M.other === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
      (M.other ? '<div class="mg-build"><div><span class="ua-lbl">YOU SEND</span>' + M.roster.map(function (x) { return chk('give', 'p:' + x.user_id, esc(window.UHLLive.displayName(x.profiles,x.user_id,false)), esc((x.profiles || {}).primary_pos || '') + (x.contract_amount != null ? ' · ' + short(x.contract_amount) : '')); }).join('') + (picksOk ? openPicks(M.team).map(function (p) { return chk('give', 'k:' + p.id, 'Round ' + p.round + ' pick', p.overall + ' overall'); }).join('') : '') + '</div>' +
        '<div><span class="ua-lbl">YOU GET</span>' + M.rosterB.map(function (x) { return chk('get', 'p:' + x.user_id, esc(window.UHLLive.displayName(x.profiles,x.user_id,false)), esc((x.profiles || {}).primary_pos || '') + (x.contract_amount != null ? ' · ' + short(x.contract_amount) : '')); }).join('') + (picksOk ? openPicks(M.other).map(function (p) { return chk('get', 'k:' + p.id, 'Round ' + p.round + ' pick', p.overall + ' overall'); }).join('') : '') + '</div></div>' +
        '<div class="ua-field"><label for="mg-tnote">Message (optional)</label><input type="text" id="mg-tnote" maxlength="500" placeholder="Anything they should know"></div><div class="ua-actions"><button class="ua-btn" type="button" id="mg-propose">Send trade offer</button></div><p class="ua-fine" style="margin:0">' + (M.season.settings && M.season.settings.approve === false ? 'Approved trades wait for the weekly processing window.' : 'Once accepted, staff review it. Approved trades process only during the open window.') + '</p>' : '') + '</section>';
    var rest = M.trades.filter(function (t) { return !(t.to_team === M.team && t.status === 'proposed'); });
    if (rest.length) html += '<section class="ua-card"><h2>Your trades</h2>' + rest.map(tradeCard).join('') + '</section>';
    return html;
  }

  function tutorialHelp(){var topics={roster:['roster-compliance','Roster and cap guide'],bids:['bidding','Bidding guide'],trades:['trades','Trade guide'],waivers:['waivers','Waiver guide'],lineups:['lineup-scheduling','Lineup guide'],games:['game-reporting','Game reporting guide'],draft:['draft-management','Draft guide'],mgmt:['team-management','Management guide']};var t=topics[M.tab];return t?'<div class="ua-actions"><a class="ua-link" href="help.html#'+t[0]+'">'+t[1]+' ↗</a>'+(M.tab==='roster'?'<a class="ua-link" href="help.html#injured-reserve">IR guide ↗</a>':'')+'<a class="ua-link" href="help.html?category=management">All management tutorials</a></div>':'';}
  function managerSeasonPick(){if(!isStaff()||!M.seasons||!M.seasons.length)return '';var normal=M.seasons.some(function(s){return !s.is_test&&!s.is_demo;});return '<select id="mg-season" aria-label="Season">'+(normal?'':'<option value=""'+(!M.season?' selected':'')+'>Normal view · No live season</option>')+M.seasons.map(function(s){return '<option value="'+esc(s.id)+'"'+(M.season&&String(s.id)===String(M.season.id)?' selected':'')+'>'+(s.is_demo?'DEMO · ':s.is_test?'TEST · ':'')+esc(s.name)+'</option>';}).join('')+'</select>';}
  function wireManagerSeason(){var sp=$('mg-season');if(sp)sp.onchange=async function(){try{sessionStorage.removeItem('uhl-mgr-season');sessionStorage.removeItem('uhl-mgr-team');var url=new URL(location.href);if(sp.value)url.searchParams.set('season',sp.value);else url.searchParams.delete('season');url.searchParams.delete('team');url.searchParams.delete('game');history.replaceState(null,'',url);}catch(e){}M.team=null;M.tab='roster';await loadBase();await loadTab();render();};}
  function render() {
    var host = U.appHost(); host.classList.add('lg-wide');
    if (!U.user) { host.innerHTML = U.loginCard('Manager hub', 'For owners, GMs and AGMs. Log in with Discord to run your team.'); $('ua-login').onclick = U.login; return; }
    if(M.season&&M.season.is_demo&&!M.team){host.innerHTML=window.UHLDemoPreview.notice()+'<section class="ua-card"><h2>No demo teams</h2><a class="ua-btn" href="admin.html">Create populated demo</a><button class="ua-btn ghost" id="mg-demo-exit">Return to real season</button></section>';host.querySelector('#mg-demo-exit').onclick=async function(){try{sessionStorage.removeItem('uhl-mgr-season');sessionStorage.removeItem('uhl-mgr-team');history.replaceState(null,'',location.pathname);}catch(e){}M.tab='roster';await loadBase();await loadTab();render();};return;}
    if (!M.team || !M.season) { host.innerHTML = managerSeasonPick()+'<div class="rc-top"><span class="rc-tl"><span class="rc-k">MY UHL</span><h1>Manager hub</h1></span></div><section class="ua-card"><h2>For team management</h2><p class="ua-sub">Owners, GMs and AGMs run their team here: roster requests, the draft, bidding and trades. Once you\'re named to a team, it opens up for you.</p><div class="ua-actions"><a class="ua-btn" href="apply.html">Apply to own or GM</a></div></section>'; wireManagerSeason();return; }
    var t = M.by[M.team] || {}, role = (M.mine.filter(function (x) { return x.team_id === M.team; })[0] || {}).role;
    var teamPick = (M.mine.length > 1 || isStaff()) ? '<select id="mg-team" aria-label="Team">' + (isStaff() ? M.teams : M.mine.map(function (x) { return { id: x.team_id, name: x.team_name + (x.season_id !== M.season.id ? ' (' + x.season_name + ')' : '') }; })).map(function (x) { return '<option value="' + x.id + '"' + (x.id === M.team ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>' : '';
    var seasonPick=managerSeasonPick();
    var tabs = M.season.is_demo?[['lineups','Lineups']]:[['roster', 'Roster']].concat(EXT().map(function (x) { return [x.id, x.label]; }), [['draft', 'Draft'], ['bids', 'Bidding'], ['waivers', 'Waivers'], ['trades', 'Trades'], ['mgmt', 'Management']]);
    var body = ext(M.tab) ? ext(M.tab).view(M, ctx) : M.tab === 'draft' ? draftView() : M.tab === 'bids' ? bidsView() : M.tab === 'waivers' ? waiversView() : M.tab === 'trades' ? tradesView() : M.tab === 'mgmt' ? mgmtView() : rosterView();
    host.innerHTML = (M.season.is_demo?window.UHLDemoPreview.notice():M.season.is_test ? '<div class="lg-test"><b>TEST</b><span>Test season. You can run any team here exactly like its owner: pick a team above and try waivers, trades, bidding, the draft and lineups. Nothing here touches real seasons.</span></div>' : '') +
      '<div class="mg-head">' + logo(t.name, 56) + '<span class="rc-tl"><span class="rc-k">MANAGER HUB · ' + esc(M.season.name.toUpperCase()) + '</span><h1>' + esc(t.name || '') + '</h1><span class="rc-sub">' + (role ? 'You\'re the ' + (role === 'owner' ? 'Owner' : role.toUpperCase()) : isStaff() && M.season.is_test && !M.season.is_demo ? 'Acting as this team (staff, test season)' : isStaff() ? 'Viewing as staff' : '') + ' · <a class="ua-link" href="team.html?id=' + t.id + '">Team page</a></span></span><span class="mg-pickers">' + seasonPick + teamPick + '</span></div>' +
      '<nav class="mg-tabs" role="tablist">' + tabs.map(function (x) { return '<button type="button" role="tab" data-mtab="' + x[0] + '" aria-selected="' + (M.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</nav>' +
      (M.msg ? '<div class="ua-note">' + esc(M.msg) + '</div>' : '') + (M.err ? '<div class="ua-note bad">' + esc(M.err) + '</div>' : '') + (!M.season.is_demo&&['roster','bids','waivers','trades','lineups'].includes(M.tab)&&!(M.tab==='bids'&&M.win&&M.win.live)?complianceSummary():'') + (M.season.is_demo?'':tutorialHelp()) + body + (M.tab==='roster'?irForm():'');
    M.msg = M.err = '';
    wire(host);
  }
  async function act(fn, args, ok) { var r = await sb.rpc(fn, args); if (r.error) M.err = r.error.message; else M.msg = typeof ok === 'function' ? ok(r.data) : ok; await loadTab(); render(); }
  function wire(host) {
    if (M.tab === 'bids' && M.win && M.win.live && window.UHLBidBoard) window.UHLBidBoard(host.querySelector('#mg-live'), { season: M.season, window: M.win, team: M.team });
    var ir=host.querySelector('#mg-ir');if(ir)ir.onsubmit=function(e){e.preventDefault();var a=ir.elements;act('uhl_ir_submit',{tid:M.team,uid:a.player.value,wk:Number(a.week.value),duration:Number(a.duration.value),replacement:a.replacement.value||null,p_reason:a.reason.value,p_evidence:a.evidence.value},'IR request submitted for staff approval.');};
    if (ext(M.tab) && ext(M.tab).wire) ext(M.tab).wire(host, M, ctx);
    host.querySelectorAll('[data-mtab]').forEach(function (b) { b.onclick = async function () { M.tab = b.getAttribute('data-mtab'); M.q = ''; M.pos = ''; try { history.replaceState(null, '', '#' + M.tab); } catch (e) {} await loadTab(); render(); }; });
    var tp = $('mg-team'); if (tp) tp.onchange = async function () { M.team = M.season.is_demo?tp.value:Number(tp.value); M.other = null; M.give = {}; M.get = {}; try { sessionStorage.setItem('uhl-mgr-team', M.team); } catch (e) {} var mt = M.mine.filter(function (x) { return x.team_id === M.team; })[0]; if (mt && mt.season_id !== M.season.id) { try { sessionStorage.setItem('uhl-mgr-season', mt.season_id); } catch (e) {} await loadBase(); } await loadTab(); render(); };
    wireManagerSeason();
    var q = $('mg-q'), tm; if (q) q.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { M.q = q.value; var pos = q.selectionStart; render(); var n = $('mg-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200); };
    var ps = $('mg-pos'); if (ps) ps.onchange = function () { M.pos = ps.value; render(); };
    // roster requests
    host.querySelectorAll('[data-rkind]').forEach(function (s) { s.onchange = function () { var u = s.getAttribute('data-rkind'); host.querySelector('[data-rnote="' + u + '"]').hidden = !s.value; host.querySelector('[data-rsend="' + u + '"]').hidden = !s.value; }; });
    host.querySelectorAll('[data-rsend]').forEach(function (b) { b.onclick = function () { var u = b.getAttribute('data-rsend'); act('request_roster_move', { tid: M.team, uid: u, what: host.querySelector('[data-rkind="' + u + '"]').value, msg: host.querySelector('[data-rnote="' + u + '"]').value.trim() || null }, 'Request sent to staff. You\'ll get a notification when it\'s decided.'); }; });
    host.querySelectorAll('[data-rcancel]').forEach(function (b) { b.onclick = function () { act('cancel_roster_request', { rid: Number(b.getAttribute('data-rcancel')) }, 'Request cancelled.'); }; });
    // draft
    host.querySelectorAll('[data-mpick]').forEach(function (b) { b.onclick = function () { if (!sure(b, 'Tap to confirm')) return; b.disabled = true; var cur = M.picks.filter(function (p) { return p.overall === M.draft.current_overall; })[0]; act('draft_pick', { pid: cur.id, uid: b.getAttribute('data-mpick') }, 'Pick in!'); }; });
    // bids
    host.querySelectorAll('[data-bid]').forEach(function (b) { b.onclick = function () { var u = b.getAttribute('data-bid'); var amt = Number((host.querySelector('[data-bamt="' + u + '"]').value || '').replace(/\D/g, '')); act('place_bid', { wid: M.win.id, tid: M.team, uid: u, amt: amt, nseasons: Number(host.querySelector('[data-byrs="' + u + '"]').value) }, 'Bid placed: ' + money(amt) + '.'); }; });
    host.querySelectorAll('[data-bwd]').forEach(function (b) { b.onclick = function () { if (!sure(b)) return; act('withdraw_bid', { bid: Number(b.getAttribute('data-bwd')) }, 'Bid withdrawn.'); }; });
    // trades
    var ot = $('mg-other'); if (ot) ot.onchange = async function () { M.other = ot.value ? Number(ot.value) : null; M.get = {}; await loadTab(); render(); };
    host.querySelectorAll('[data-give],[data-get]').forEach(function (c) { c.onchange = function () { var g = c.hasAttribute('data-give') ? 'give' : 'get'; M[g][c.getAttribute('data-' + g)] = c.checked; }; });
    var pr = $('mg-propose'); if (pr) pr.onclick = function () {
      var pick = function (store, kind) { return Object.keys(M[store]).filter(function (k) { return M[store][k] && k.charAt(0) === kind; }).map(function (k) { return kind === 'k' ? Number(k.slice(2)) : k.slice(2); }); };
      var gp = pick('give', 'p'), tp2 = pick('get', 'p'), gk = pick('give', 'k'), tk = pick('get', 'k');
      if (!gp.length && !tp2.length && !gk.length && !tk.length) { M.err = 'Tick at least one player or pick.'; render(); return; }
      act('propose_trade', { from_tid: M.team, to_tid: M.other, give_players: gp, get_players: tp2, give_picks: gk, get_picks: tk, msg: $('mg-tnote').value.trim() || null }, 'Trade offer sent. Their management got a notification.').then(function () { M.give = {}; M.get = {}; });
    };
    // waivers
    host.querySelectorAll('[data-wclaim]').forEach(function (b) { b.onclick = function () { act('claim_waiver', { wid: Number(b.getAttribute('data-wclaim')), tid: M.team }, 'Claim in. Staff process waivers when the window closes.'); }; });
    host.querySelectorAll('[data-wun]').forEach(function (b) { b.onclick = function () { act('unclaim_waiver', { wid: Number(b.getAttribute('data-wun')), tid: M.team }, 'Claim withdrawn.'); }; });
    // management
    var oq = $('mg-oq'), otm;
    if (oq) oq.oninput = function () { clearTimeout(otm); otm = setTimeout(async function () { M.oq = oq.value; var v = M.oq.trim().replace(/[%,()]/g, ''); M.ores = []; if (v.length > 1) { var r = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%').limit(6); M.ores = r.data || []; if (!M.season.is_test) M.ores = await U.dropTestPlayers(M.ores); } var pos = oq.selectionStart, note = $('mg-onote').value, role = $('mg-orole').value; render(); var n = $('mg-oq'); if (n) { n.focus(); n.setSelectionRange(pos, pos); $('mg-onote').value = note; $('mg-orole').value = role; } }, 250); };
    host.querySelectorAll('[data-osend]').forEach(function (b) { b.onclick = function () { var role = $('mg-orole').value; act('send_mgmt_offer', { tid: M.team, uid: b.getAttribute('data-osend'), what: role, msg: $('mg-onote').value.trim() || null }, 'Offer sent. They\'ll see it on My account and in the bar at the top of the site.').then(function () { M.ores = []; M.oq = ''; }); }; });
    host.querySelectorAll('[data-otest]').forEach(function (b) { b.onclick = function () { act('respond_offer', { oid: Number(b.getAttribute('data-otest')), accept: true }, 'Accepted for the test player.'); }; });
    host.querySelectorAll('[data-owd]').forEach(function (b) { b.onclick = function () { if (!sure(b)) return; act('withdraw_mgmt_offer', { oid: Number(b.getAttribute('data-owd')) }, 'Offer withdrawn.'); }; });
    host.querySelectorAll('[data-mrem]').forEach(function (b) { b.onclick = function () { if (!sure(b)) return; act('remove_team_staff', { sid: Number(b.getAttribute('data-mrem')) }, 'Done. They stay on the roster as a player.'); }; });
    var es = $('mg-easave'); if (es) es.onclick = function () { act('set_team_ea', { tid: M.team, cname: $('mg-ea').value, cid: $('mg-eaid').value }, isLeadRole()?'EA club saved and verified.':'EA club saved for league lead verification.'); };
    host.querySelectorAll('[data-tacc]').forEach(function (b) { b.onclick = function () { if (!sure(b, 'Tap again to accept')) return; act('respond_trade', { trid: Number(b.getAttribute('data-tacc')), accept: true }, function (s) { return s === 'completed' ? 'Trade done. Players and picks have moved.' : 'Accepted. It\'s with staff for approval now.'; }); }; });
    host.querySelectorAll('[data-tdec]').forEach(function (b) { b.onclick = function () { if (!sure(b)) return; act('respond_trade', { trid: Number(b.getAttribute('data-tdec')), accept: false }, 'Declined.'); }; });
    host.querySelectorAll('[data-tcan]').forEach(function (b) { b.onclick = function () { if (!sure(b)) return; act('cancel_trade', { trid: Number(b.getAttribute('data-tcan')) }, 'Offer withdrawn.'); }; });
  }

  var ctx = { act: function (a, b, c) { return act(a, b, c); }, render: function () { render(); }, reload: async function () { await loadTab(); render(); }, sure: sure, who: who, logo: logo, isStaff: isStaff };
  async function page() {
    M.tab = tabFromHash() || M.tab;
    if (U.user) { await loadBase(); await loadTab(); }
    render();
    clearInterval(M.poll);
    M.poll = setInterval(async function () { if (document.hidden || M.tab !== 'draft' || !M.draft || M.draft.status !== 'live') return; await loadTab(); if (!document.activeElement || document.activeElement.tagName !== 'INPUT') render(); }, 12000);
  }
  window.addEventListener('hashchange', async function () { if (U.page() !== 'manager.html') return; var t = tabFromHash(); if (t && t !== M.tab) { M.tab = t; M.q = ''; M.pos = ''; await loadTab(); render(); } });
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['manager.html'] = page;
})();
