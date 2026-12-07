/* UHL: public player profiles (profile.html#<account id>) and live activity merged into historic career pages. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;

  var KIND = {
    'JOINED': ['JOINED', 'var(--uhl-muted, #93A9C4)'],
    'GAMERTAG': ['GAMERTAG', '#5BB4F0'],
    'SIGNED UP': ['SIGNED UP', '#5DD39E'],
    'HISTORY': ['HISTORY', '#5BB4F0'],
    'ROSTER': ['ROSTER', '#5BB4F0'],
    'CONTRACT': ['CONTRACT', '#E2B33C'],
    'MANAGEMENT': ['MANAGEMENT', '#E2B33C'],
    'TRADE': ['TRADED', '#E8A33D'],
    'DRAFT': ['DRAFTED', '#5DD39E'],
    'BID': ['BIDDING', '#E2B33C'],
    'WAIVER': ['WAIVERS', '#93A9C4'],
    'DISCIPLINE': ['DISCIPLINE', '#E5484D']
  };
  var STATUS = { pending: 'Signed up, waiting on staff review', draft_eligible: 'Draft eligible', bidding_eligible: 'Free agent (bidding eligible)', signed: 'On a roster', declined: 'Not playing', withdrawn: 'Withdrew' };
  var POS_NAME = { C: 'Center', LW: 'Left wing', RW: 'Right wing', LD: 'Left defense', RD: 'Right defense', G: 'Goalie' };
  var short = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  var day = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

  async function timeline(uid) {
    var r = await sb.rpc('player_timeline', { uid: uid });
    return (r.data || []).map(function (x) {
      var k = KIND[x.kind] || [x.kind, '#5BB4F0'];
      return { at: x.at, type: k[0], dot: k[1], title: x.title, detail: x.detail || '', season: x.season_name || '' };
    });
  }

  // Historic career pages: add the player's new league activity on top of their old transaction history
  window.UHLMergeTimeline = async function (legacyId, uid) {
    window.UHLLiveMoves = window.UHLLiveMoves || {};
    if (!uid) { delete window.UHLLiveMoves[legacyId]; if(window.UHLCombinedCareer)delete window.UHLCombinedCareer[legacyId];if(window.__uhlComp)window.__uhlComp.forceUpdate();return; }
    injectLegacy(legacyId,uid);
    try {
      var rows = await timeline(uid);
      window.UHLLiveMoves[legacyId] = rows.filter(function (x) { return x.type !== 'HISTORY'; }).map(function (x) {
        return { o: 1000 + new Date(x.at).getTime() / 1e13, grp: x.season ? x.season.toUpperCase() : 'ON THE NEW SITE', date: short(x.at), when: day(x.at), type: x.type, dot: x.dot, title: x.title, detail: x.detail };
      });
      var ps = await sb.rpc('player_season', { uid: uid });
      window.UHLLiveNow = window.UHLLiveNow || {};
      window.UHLLiveNow[legacyId] = (ps.data || [])[0] || null;
      var now = window.UHLLiveNow[legacyId], bar = document.querySelector('#uhl-claimbar .in > span');
      if (now && bar && !bar.querySelector('.pf-now')) bar.insertAdjacentHTML('beforeend', ' <span class="pf-now">· ' + esc(now.season_name) + ': ' + esc(now.team_name || STATUS[now.status] || now.status) + '</span>');
      if (window.__uhlComp) window.__uhlComp.forceUpdate();
    } catch (e) { console.error(e); }
  };

  // Convert finalized games to the archive's season/team/role rows. Keep the
  // archive immutable and exclude test seasons from public career totals.
  function archiveRows(C,prefix){
    var by={},meta={};
    if(!C)return {rows:[],meta:{}};
    C.rows.forEach(function(x){
      var gm=x.games,se=C.SN[gm.season_id]||{},t=C.TN[x.team_id]||{};
      if(se.is_test||gm.status==='cancelled'||gm.kind==='preseason')return;
      var sid=prefix+String(gm.season_id),kind=gm.kind==='playoff'?'P':'R',role=x.pos==='G'?'G':'S',key=JSON.stringify([sid,kind,x.team_id,role]);
      meta[sid]={name:se.name||'Season',created_at:se.created_at||'',league:prefix==='pro-'?'PRO':'NHL'};
      (by[key]||(by[key]={sid:sid,kind:kind,role:role,team:t.name||'Team',list:[]})).list.push(x);
    });
    var rows=Object.values(by).sort(function(a,b){return String(meta[a.sid].created_at).localeCompare(String(meta[b.sid].created_at));}).map(function(z){
      var a=careerAgg(z.list);
      return z.role==='G'?[z.sid,z.kind,z.team,'G',a.gp,a.w,a.l,a.otl,a.sa,a.ga,a.so,a.gp*60]:[z.sid,z.kind,z.team,'S',z.list[0].pos,a.gp,a.g,a.a,a.pts,a.pm,a.pim,a.sog,a.hits,a.w,a.l,a.otl];
    });
    return {rows:rows,meta:meta};
  }
  var LEG={key:null,C:null,obs:null};
  async function injectLegacy(legacyId,uid){
    window.UHLCombinedCareer=window.UHLCombinedCareer||{};
    var entry={uid:uid,loading:true,nhl:{rows:[],meta:{}},pro:{rows:[],meta:{}}};
    window.UHLCombinedCareer[legacyId]=entry;
    var results=await Promise.allSettled([liveCareer(uid),proCareer(uid)]);
    if(window.UHLCombinedCareer[legacyId]!==entry)return;
    entry.loading=false;
    if(results[0].status==='fulfilled')entry.nhl=archiveRows(results[0].value,'live-');else entry.nhlError=true;
    if(results[1].status==='fulfilled')entry.pro=archiveRows(results[1].value.career,'pro-');else entry.proError=true;
    if(window.__uhlComp)window.__uhlComp.forceUpdate();
  }

  // ---------- live career: every box score this account has on the new site ----------
  async function liveCareer(uid) {
    var rows=[];
    for(var off=0;;off+=500){
      var r=await sb.from('game_players').select('game_id, team_id, pos, g, a, pm, sog, hits, pim, sa, ga, games!inner(season_id, kind, starts_at, home_id, away_id, home_score, away_score, decided, status)').eq('user_id',uid).order('game_id').order('team_id').range(off,off+499);
      if(r.error)throw Error(r.error.message);
      var batch=r.data||[];rows=rows.concat(batch.filter(function(x){return x.games&&x.games.status==='final'&&x.games.home_score!=null;}));if(batch.length<500)break;
    }
    if (!rows.length) return null;
    var sids = Array.from(new Set(rows.map(function (x) { return x.games.season_id; })));
    var tids = Array.from(new Set([].concat.apply([], rows.map(function (x) { return [x.team_id, x.games.home_id, x.games.away_id]; }))));
    var q = await Promise.all([sb.from('seasons').select('id, name, is_test, created_at').in('id', sids), sb.from('teams').select('id, name, abbr').in('id', tids)]);
    var SN = {}, TN = {}; (q[0].data || []).forEach(function (x) { SN[x.id] = x; }); (q[1].data || []).forEach(function (x) { TN[x.id] = x; });
    if(q[0].error||q[1].error)throw Error('Career metadata unavailable');rows=rows.filter(function(x){return SN[x.games.season_id]&&!SN[x.games.season_id].is_test;});if(!rows.length)return null;
    var C = { rows: rows, SN: SN, TN: TN, goalie: rows.filter(function (x) { return x.pos === 'G'; }).length > rows.length / 2 };
    return C;
  }
  function careerAgg(list) {
    var o = { gp: 0, g: 0, a: 0, pm: 0, sog: 0, hits: 0, pim: 0, sa: 0, ga: 0, so: 0, w: 0, l: 0, otl: 0, ggp: 0 };
    list.forEach(function (x) {
      var gm = x.games, home = x.team_id === gm.home_id, us = home ? gm.home_score : gm.away_score, them = home ? gm.away_score : gm.home_score, ot = gm.decided === 'ot' || gm.decided === 'so';
      o.gp++; if (us > them) o.w++; else if (ot) o.otl++; else o.l++;
      if (x.pos === 'G') { o.ggp++; o.sa += x.sa || 0; o.ga += x.ga || 0; if ((x.ga || 0) === 0) o.so++; }
      else { o.g += x.g || 0; o.a += x.a || 0; o.pm += x.pm || 0; o.sog += x.sog || 0; o.hits += x.hits || 0; o.pim += x.pim || 0; }
    });
    o.pts = o.g + o.a; return o;
  }
  var sv = function (sa, ga) { return sa ? '.' + String(Math.round((1 - ga / sa) * 1000)).padStart(3, '0') : '–'; };
  var sgn = function (v) { return v > 0 ? '+' + v : String(v); };
  var CS = { kind: 'regular', role: null };
  function careerHtml(C, legacy) {
    if (!C) return { tiles: '', main: '', side: '' };
    // preseason games show in their own Season stats tab and never count in career totals, records or game highs
    var pre = C.rows.filter(function (x) { return x.games.kind === 'preseason'; });
    C = Object.assign({}, C, { rows: C.rows.filter(function (x) { return x.games.kind !== 'preseason'; }) });
    if (CS.kind === 'preseason' && !pre.length) CS.kind = 'regular';
    var role = CS.role || (C.goalie ? 'G' : 'S');
    var all = careerAgg(C.rows), sk = careerAgg(C.rows.filter(function (x) { return x.pos !== 'G'; })), gl = careerAgg(C.rows.filter(function (x) { return x.pos === 'G'; }));
    var tile = function (v, k) { return '<div class="lc-t"><b>' + v + '</b><span>' + k + '</span></div>'; };
    var tiles = '<div class="lc-tiles">' + (C.goalie ? tile(gl.gp, 'Games') + tile(gl.w, 'Wins') + tile(gl.gp ? (gl.ga / gl.gp).toFixed(2) : '–', 'GAA') + tile(sv(gl.sa, gl.ga), 'Save %') + tile(gl.so, 'Shutouts') :
      tile(sk.gp, 'Games') + tile(sk.g, 'Goals') + tile(sk.a, 'Assists') + tile(sk.pts, 'Points') + tile(sgn(sk.pm), 'Plus / minus')) + '</div>';
    // win-loss in games dressed
    var wl = function (label, list, note) { var o = careerAgg(list), pct = o.gp ? (o.w / o.gp) : 0; return '<div class="lc-wl"><span class="lc-k">' + label + '</span><b>' + o.w + '-' + o.l + '-' + o.otl + '</b><i class="lc-bar"><i style="width:' + (pct * 100).toFixed(0) + '%"></i></i><small>' + (o.gp ? (pct >= 1 ? '1.000' : '.' + String(Math.round(pct * 1000)).padStart(3, '0')) + ' win %' : '– win %') + ' · ' + o.gp + ' GP' + (note ? ' · ' + note : '') + '</small></div>'; };
    var reg = C.rows.filter(function (x) { return x.games.kind !== 'playoff'; }), po = C.rows.filter(function (x) { return x.games.kind === 'playoff'; });
    var wlCard = '<section class="ua-card"><div class="ua-status"><h2>Win-loss record</h2><span class="ua-fine" style="margin-left:auto">Team record in games played · W-L-OTL</span></div><div class="lc-wls">' + wl('REGULAR SEASON', reg) + wl('PLAYOFFS', po) + wl('ALL GAMES', C.rows) + '</div></section>';
    // season stats
    var list = (CS.kind === 'preseason' ? pre : C.rows).filter(function (x) { return (CS.kind === 'playoff' ? x.games.kind === 'playoff' : x.games.kind !== 'playoff') && (role === 'G' ? x.pos === 'G' : x.pos !== 'G'); });
    var by = {}; list.forEach(function (x) { var k = x.games.season_id + ':' + x.team_id; (by[k] = by[k] || []).push(x); });
    var keys = Object.keys(by).sort(function (a, b) { return Date.parse((C.SN[b.split(':')[0]] || {}).created_at || 0) - Date.parse((C.SN[a.split(':')[0]] || {}).created_at || 0); });
    var head = role === 'G' ? '<th class="lg-num">GP</th><th class="lg-num">W</th><th class="lg-num">L</th><th class="lg-num">OTL</th><th class="lg-num">SA</th><th class="lg-num">GA</th><th class="lg-num">GAA</th><th class="lg-num">SV%</th><th class="lg-num">SO</th>' : '<th class="lg-num">GP</th><th class="lg-num">Record</th><th class="lg-num">G</th><th class="lg-num">A</th><th class="lg-num">P</th><th class="lg-num">+/-</th><th class="lg-num">PIM</th><th class="lg-num">Hits</th><th class="lg-num">Shots</th><th class="lg-num">SH%</th>';
    var line = function (o) { return role === 'G' ? '<td class="lg-num">' + o.gp + '</td><td class="lg-num">' + o.w + '</td><td class="lg-num">' + o.l + '</td><td class="lg-num">' + o.otl + '</td><td class="lg-num">' + o.sa + '</td><td class="lg-num">' + o.ga + '</td><td class="lg-num">' + (o.gp ? (o.ga / o.gp).toFixed(2) : '–') + '</td><td class="lg-num"><b>' + sv(o.sa, o.ga) + '</b></td><td class="lg-num">' + o.so + '</td>' :
      '<td class="lg-num">' + o.gp + '</td><td class="lg-num">' + o.w + '-' + o.l + '-' + o.otl + '</td><td class="lg-num">' + o.g + '</td><td class="lg-num">' + o.a + '</td><td class="lg-num"><b>' + o.pts + '</b></td><td class="lg-num">' + sgn(o.pm) + '</td><td class="lg-num">' + o.pim + '</td><td class="lg-num">' + o.hits + '</td><td class="lg-num">' + o.sog + '</td><td class="lg-num">' + (o.sog ? (o.g / o.sog * 100).toFixed(1) : '–') + '</td>'; };
    var seg = function (id, opts, cur) { return '<span class="lc-seg" role="group">' + opts.map(function (o) { return '<button type="button" data-' + id + '="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span>'; };
    var hasBoth = sk.gp && gl.gp;
    var table = keys.length ? '<div class="lg-tw"><table class="lg-table"><thead><tr><th>Season</th><th>Team</th>' + head + '</tr></thead><tbody>' + keys.map(function (k) {
      var p = k.split(':'), se = C.SN[p[0]] || {}, t = C.TN[p[1]] || {};
      var teamHtml=(window.UHLLogo?'<span class="lg-logo">'+window.UHLLogo(t.name||'',18)+'</span> ':'')+esc(t.name||'');var teamHref=C.pro?'proleague.html?view=teams'+(C.demo?'&event=demo-'+C.demoId:''):'team.html?id='+esc(p[1]);
      return '<tr><td><b>'+esc(se.name||p[0])+'</b>'+(se.is_test?' <small>'+(C.demo?'demo':'test')+'</small>':'')+'</td><td>'+(t.archive?teamHtml:'<a class="ua-link" href="'+teamHref+'">'+teamHtml+'</a>')+'</td>'+line(careerAgg(by[k]))+'</tr>';
    }).join('') + (keys.length > 1 ? '<tr class="lc-tot"><td colspan="2"><b>Total</b></td>' + line(careerAgg(list)) + '</tr>' : '') + '</tbody></table></div>' : '<p class="ua-sub" style="margin:0">No ' + (CS.kind === 'playoff' ? 'playoff' : CS.kind === 'preseason' ? 'preseason' : 'regular season') + ' games ' + (role === 'G' ? 'in net' : 'as a skater') + ' yet.</p>';
    var stats = '<section class="ua-card" id="lc-stats"><div class="ua-status"><h2>Season stats</h2><span class="lc-segs">' + (hasBoth ? seg('role', [['S', 'Skater'], ['G', 'Goalie']], role) : '') + seg('kind', [['regular', 'Regular season'], ['playoff', 'Playoffs']].concat(pre.length ? [['preseason', 'Preseason']] : []), CS.kind) + '</span></div>' + table + '<p class="ua-fine" style="margin:0">' + (C.demo?'Current demo box scores and illustrative archived seasons.':'From box scores reported on the new site.') + (legacy ? ' Seasons 1 to 8 are below.' : '') + '</p></section>';
    // single game highs
    var best = function (f, label, filt) { var c = C.rows.filter(filt || function (x) { return x.pos !== 'G'; }).map(function (x) { return [f(x), x]; }).filter(function (z) { return z[0] > 0; }).sort(function (a, b) { return b[0] - a[0] || Date.parse(b[1].games.starts_at) - Date.parse(a[1].games.starts_at); })[0]; if (!c) return ''; var x = c[1], o = C.TN[x.team_id === x.games.home_id ? x.games.away_id : x.games.home_id];
      var info='<b>'+c[0]+'</b><span><strong>'+label+'</strong><small>'+new Date(x.games.starts_at).toLocaleDateString(undefined,{month:'short',day:'numeric'})+(o?' vs '+esc(o.abbr):'')+(x.archive?' · sample':'')+'</small></span>';return x.archive?'<div class="lc-hi">'+info+'</div>':'<a class="lc-hi" href="'+(C.pro?(C.demo?'game.html?league=pro&id='+encodeURIComponent(x.game_id):'proleague.html?view=schedule'):'game.html?id='+x.game_id)+'">'+info+'</a>'; };
    var gk = function (x) { return x.pos === 'G'; };
    var highs = best(function (x) { return (x.g || 0) + (x.a || 0); }, 'Most points in a game') + best(function (x) { return x.g || 0; }, 'Most goals in a game') + best(function (x) { return x.a || 0; }, 'Most assists in a game') + best(function (x) { return x.hits || 0; }, 'Most hits in a game') + best(function (x) { return x.sog || 0; }, 'Most shots in a game') + best(function (x) { return (x.sa || 0) - (x.ga || 0); }, 'Most saves in a game', gk);
    var side = highs ? '<section class="ua-card"><h2>Game highs</h2><div class="lc-his">' + highs + '</div></section>' : '';
    return { tiles: tiles, main: wlCard + stats, side: side };
  }
  function wireCareer(root, redraw) {
    root.querySelectorAll('[data-kind]').forEach(function (b) { b.onclick = function () { CS.kind = b.getAttribute('data-kind'); redraw(); }; });
    root.querySelectorAll('[data-role]').forEach(function (b) { b.onclick = function () { CS.role = b.getAttribute('data-role'); redraw(); }; });
  }
  window.UHLLiveCareer = { load: liveCareer, html: careerHtml, wire: wireCareer };

  function tlHtml(rows) {
    if (!rows.length) return '<p class="ua-sub">Nothing yet. Signups, roster moves, trades, contracts, awards and discipline show up here as they happen.</p>';
    var groups = [];
    rows.forEach(function (m) { var label = m.season ? m.season.toUpperCase() : 'ON THE NEW SITE'; var g = groups.filter(function (x) { return x.label === label; })[0]; if (!g) { g = { label: label, rows: [] }; groups.push(g); } g.rows.push(m); });
    return groups.map(function (g) {
      return '<div class="pf-grp"><span class="pf-gh">' + esc(g.label) + '</span>' + g.rows.map(function (m) {
        return '<div class="pf-row"><em style="color:' + m.dot + '">' + esc(m.type) + '</em><span><strong>' + esc(m.title) + '</strong>' + (m.detail ? '<small>' + esc(m.detail) + '</small>' : '') + '</span><time>' + esc(short(m.at)) + '</time></div>';
      }).join('') + '</div>';
    }).join('');
  }

  function accountsCard(p) {
    var xb = p.xbox_gt || (p.platform === 'xbox' ? p.gamertag : ''), ps = p.psn_id || (p.platform === 'playstation' ? p.gamertag : '');
    var handle = function (v) { return String(v || '').replace(/^@/, ''); };
    var A = [['XBOX', '#107C10', 'Xbox gamertag', xb, null], ['PSN', '#0070D1', 'PlayStation ID', ps, null], ['EA', '#E4002B', 'EA ID', p.ea_id, null], ['DC', '#5865F2', 'Discord', p.discord_name, null],
      ['TW', '#9146FF', 'Twitch', p.twitch, p.twitch ? 'https://twitch.tv/' + encodeURIComponent(handle(p.twitch)) : null], ['YT', '#FF0000', 'YouTube', p.youtube, p.youtube ? 'https://youtube.com/@' + encodeURIComponent(handle(p.youtube)) : null], ['X', '#111111', 'X', p.x_handle, p.x_handle ? 'https://x.com/' + encodeURIComponent(handle(p.x_handle)) : null]];
    return '<section class="ua-card pf-acc"><h2>Accounts</h2>' + A.filter(function (a) { return a[3]; }).map(function (a) {
      return '<div class="pf-arow"><b style="background:' + a[1] + '">' + a[0] + '</b><span><small>' + a[2] + '</small><strong>' + (a[4] ? '<a class="ua-link" href="' + esc(a[4]) + '" target="_blank" rel="noopener">' + esc(a[3]) + '</a>' : esc(a[3])) + '</strong></span><button type="button" class="ua-btn ghost small" data-copy="' + esc(a[3]) + '">Copy</button></div>';
    }).join('') + '</section>';
  }

  function leagueSelector(id,legacyId,pro,demo) {
    var nhl=legacyId?'player.html#'+encodeURIComponent(legacyId):'profile.html#'+encodeURIComponent(id),pl=legacyId?'player.html?league=pro#'+encodeURIComponent(legacyId):'profile.html?league=pro#'+encodeURIComponent(id);
    var item=function(label,href,active,available){
      var cls='pf-lt'+(active?' on':'')+(label==='UHL Pro League'?' pro':'')+(available?'':' off');
      var mark='<img src="'+(label==='UHL NHL'?'logo.png':'proleague-logo.webp')+'" alt="">';
      return available?'<a class="'+cls+'" href="'+esc(href)+'"'+(active?' aria-current="page"':'')+'>'+mark+label+'</a>':'<span class="'+cls+'" aria-disabled="true" title="This fictional player belongs to the other demo league">'+mark+label+'</span>';
    };
    var back=demo?'<a class="ua-link" style="font-size:12px;margin-left:auto;padding:6px 0" href="'+(pro?'proleague.html?view=rosters&event=demo-':'rosters.html?season=demo-')+demo.id+'">Demo rosters</a>':'';
    return '<nav class="pf-league-tabs" aria-label="League career">'+item('UHL NHL',nhl,!pro,!demo||!pro)+item('UHL Pro League',pl,pro,!demo||pro)+back+'</nav>';
  }
  async function proCareer(id) {
    var r=await sb.rpc('plg_player_career',{p_user:id});
    if(r.error)throw Error(r.error.message);
    var d=r.data||{},rows=d.rows||[],SN={},TN={};
    rows.forEach(function(x){SN[x.games.season_id]={name:x.season_name,created_at:x.season_created_at};TN[x.team_id]={name:x.team_name,abbr:x.team_abbr};var o=x.team_id===x.games.home_id?x.games.away_id:x.games.home_id;TN[o]={name:x.opponent_name,abbr:x.opponent_abbr};});
    return {history:d.history||[],career:rows.length?{rows:rows,SN:SN,TN:TN,goalie:rows.filter(function(x){return x.pos==='G';}).length>rows.length/2,pro:true}:null};
  }
  var PRO_STATUS={draft:'Draft',open:'Registration open',locked:'Rosters locked',published:'In progress',complete:'Complete',completed:'Complete',confirmed:'Confirmed','free agent':'Free agent',pending:'Pending',cancelled:'Cancelled'};
  function proStatus(x){x=String(x||'');return PRO_STATUS[x.toLowerCase()]||x.charAt(0).toUpperCase()+x.slice(1);}
  function proHistory(h){
    return '<section class="ua-card"><h2>Pro League history</h2>'+(h.length?h.map(function(x){return '<div class="pf-row"><em>'+esc(proStatus(x.status))+'</em><span><strong>'+esc(x.season)+'</strong><small>'+esc([x.team||'Free agent',x.position,x.role].filter(Boolean).join(' · '))+'</small></span><time>'+esc(day(x.joined_at))+'</time></div>';}).join(''):'<p class="ua-sub">No Pro League registrations yet.</p>')+'</section>';
  }

  // Native renderer data, wholly separate from real account and career queries.
  function demoProfileData(d,p,dp){
    var sid='demo-'+d.id,uid=sid+'-'+p.id,pro=d.league==='plg',SN={},TN={},games=[],rows=[],names=[],history=[],team=d.data.teams.find(function(t){return t.id===p.team;});
    SN[sid]={name:d.name,created_at:'2027-01-01',is_test:true};
    dp.teams(d).forEach(function(t){TN[t.id]=t;});
    d.data.games.forEach(function(g){
      if(g.home_score==null)return;
      var gm={season_id:sid,kind:'regular',starts_at:g.date,home_id:sid+'-'+g.home,away_id:sid+'-'+g.away,home_score:g.home_score,away_score:g.away_score,decided:'reg',status:'final'};
      dp.box(d,g).filter(function(b){return b.user_id===uid;}).forEach(function(b){games.push(Object.assign({},b,{games:gm}));});
    });
    var n=Math.max(0,Math.min(120,Number(p.career_gp)||0)),pts=Math.max(0,Math.min(300,Number(p.career_points)||0)),wins=Math.max(0,Math.min(n,Number(p.career_wins)||0)),gl=p.pos==='G',gt=Math.round(pts*.42),at=pts-gt;
    for(var i=0;i<n;i++){
      var yr=i<Math.floor(n/2)?2025:2026,as='demo-archive-'+d.id+'-'+yr,count=i<Math.floor(n/2)?Math.floor(n/2):n-Math.floor(n/2),idx=i<Math.floor(n/2)?i:i-Math.floor(n/2);
      var clubs=d.data.teams.length?d.data.teams:[{id:1,name:pro?'Northern Elite':'Vancouver Canucks',abbr:pro?'NEL':'VAN'},{id:2,name:pro?'Ice Wolves':'Edmonton Oilers',abbr:pro?'IW':'EDM'}];
      var club=clubs[(p.id+yr)%clubs.length],op=clubs[(p.id+yr+1)%clubs.length],tid=as+'-t'+club.id,oid=as+'-t'+op.id;
      if(tid===oid){oid=as+'-other';op={name:'Demo opposition',abbr:'OPP'};}
      SN[as]={name:(pro?'Demo event ':'Demo season ')+yr+' (sample)',created_at:yr+'-01-01',is_test:true};TN[tid]={name:club.name,abbr:club.abbr,archive:true};TN[oid]={name:op.name,abbr:op.abbr,archive:true};
      var g=gl?0:Math.floor(gt*(i+1)/n)-Math.floor(gt*i/n),a=gl?0:Math.floor(at*(i+1)/n)-Math.floor(at*i/n),win=Math.floor(wins*(i+1)/n)>Math.floor(wins*i/n),us=Math.max(g,3+i%3),them=win?Math.max(0,us-1-i%2):us+1;
      games.push({archive:true,user_id:uid,team_id:tid,pos:p.pos,g:g,a:a,pm:gl?0:win?1:-1,sog:gl?0:g+2+i%4,hits:gl?0:1+i%4,pim:gl?0:i%6===0?2:0,sa:gl?them+18+i%8:0,ga:gl?them:0,games:{season_id:as,kind:idx>=Math.floor(count*.82)?'playoff':'regular',starts_at:new Date(Date.UTC(yr,0,5+idx*2,2)).toISOString(),home_id:tid,away_id:oid,home_score:us,away_score:them,decided:'reg',status:'final'}});
    }
    function entry(type,title,detail,date,season){return {at:date,type:type,dot:KIND[type][1],title:title,detail:detail,season:season};}
    var sign='2026-12-01T12:00:00Z';
    rows.push(entry('SIGNED UP','Registered for '+d.name,'Available '+(p.availability||[]).join(', '),sign,d.name));
    if(team){rows.unshift(entry('ROSTER','Signed by '+team.name,p.pos+' · '+p.platform,sign,d.name));if(!pro&&p.contract!=null)rows.unshift(entry('CONTRACT','Contract signed','$'+Number(p.contract).toLocaleString('en-US')+' · 1 season',sign,d.name));if(['owner','gm','agm'].includes(p.role))rows.unshift(entry('MANAGEMENT','Appointed '+p.role.toUpperCase(),team.name,sign,d.name));}
    names.push({gamertag:p.name+'Legacy',changed_at:'2026-09-01T12:00:00Z'});
    rows.push(entry('GAMERTAG','Gamertag updated',names[0].gamertag+' to '+p.name,names[0].changed_at,'Sample profile history'));
    rows.push(entry('JOINED','Joined the UHL website','Fictional account created','2025-01-02T12:00:00Z','Sample profile history'));
    (d.data.transactions||[]).filter(function(t){return String(t.detail||'').startsWith(p.name+' ');}).forEach(function(t){rows.unshift(entry('ROSTER',t.kind||'Roster move',t.detail,t.at,d.name));});
    history.push({season:d.name,team:team?team.name:null,position:p.pos,role:p.role,status:team?'confirmed':'free agent',joined_at:sign});
    [2026,2025].forEach(function(yr){var as='demo-archive-'+d.id+'-'+yr,old=games.find(function(g){return g.games.season_id===as;});if(old)history.push({season:SN[as].name,team:TN[old.team_id].name,position:p.pos,role:'player',status:'complete',joined_at:yr+'-01-05T12:00:00Z'});});
    return {p:dp.profile(d,p),now:{season_name:d.name,team_name:team?team.name:null,status:team?'signed':'bidding_eligible',roster_status:team?'active':null},rows:rows,names:names,history:history,career:{rows:games,SN:SN,TN:TN,goalie:games.length?games.filter(function(x){return x.pos==='G';}).length>games.length/2:gl,pro:pro,demo:true,demoId:d.id}};
  }

  async function profilePage() {
    var host = U.appHost();
    host.classList.add('acc-wide');
    var id = decodeURIComponent((location.hash || '').slice(1));
    var dp=window.UHLDemoPreview,parsed=dp&&dp.object(id),demo=!!parsed,pro=new URLSearchParams(location.search).get('league')==='pro',d=null;
    if(CS.profile!==id){CS.profile=id;CS.kind='regular';CS.role=null;}
    if (!id && U.user) id = U.user.id;
    if (!id) { host.innerHTML = '<div class="acc-pad"><section class="ua-card"><h2>Player profiles</h2><p class="ua-sub">Pick a player from a roster, the free agent list or the <a class="ua-link" href="players.html">player archive</a>.</p></section></div>'; return; }
    if(demo){
      try{d=await dp.get(parsed.id,pro?'plg':'sixes');var dummy=d.data.players.find(function(p){return p.id===parsed.local;});if(!dummy)throw Error('Not found');var fixture=demoProfileData(d,dummy,dp);}catch(e){host.innerHTML='<div class="acc-pad"><section class="ua-card"><h2>Demo unavailable</h2><p class="ua-sub">Staff access required or the player no longer exists.</p></section></div>';return;}
      var p=fixture.p,legacyId=null,rows=fixture.rows,now=fixture.now,names=fixture.names,pc={history:fixture.history,career:fixture.career},C=fixture.career,CH=careerHtml(C);
    }else{
    var pr = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url, platform, primary_pos, secondary_pos, shoots, jersey, country, bio, twitch, ea_id, xbox_gt, psn_id, youtube, x_handle, created_at').eq('id', id).maybeSingle();
    var p = pr.data;
    if (!p) { host.innerHTML = '<div class="acc-pad"><section class="ua-card"><h2>Player not found</h2><p class="ua-sub">That profile doesn\'t exist. Try the <a class="ua-link" href="players.html">player archive</a>.</p></section></div>'; return; }
    // Players with UHL history live on their career page, which carries everything
    var lg = await sb.from('legacy_players').select('id').eq('claimed_by', id).order('claimed_at', { ascending: true, nullsFirst: false }).order('id').limit(1);
    var legacyId=lg.data&&lg.data[0]?lg.data[0].id:null;
    if (legacyId) { location.replace('player.html'+(pro?'?league=pro':'')+'#'+encodeURIComponent(legacyId)); return; }
    var res = await Promise.all([timeline(id), sb.rpc('player_season', { uid: id }), sb.from('profile_names').select('gamertag, changed_at').eq('user_id', id).order('changed_at', { ascending: false }).limit(10)]);
    var rows = res[0], now = (res[1].data || [])[0], names = res[2].data || [];
    // staff can put players on a roster without a signup; find their team directly
    if (!now || !now.team_name) {
      var rs = await sb.from('roster_spots').select('status, contract_amount, contract_seasons, teams(name), seasons!inner(name, published, is_test)').eq('user_id', id).eq('seasons.published', true).eq('seasons.is_test', false).order('added_at', { ascending: false }).limit(1);
      var sp = rs.data && rs.data[0];
      if (sp && sp.teams) now = Object.assign({ status: 'signed' }, now || {}, { season_name: (now && now.season_name) || sp.seasons.name, team_name: sp.teams.name, roster_status: sp.status });
    }
    // both leagues load together, so the league tabs can switch without reloading
    var both=await Promise.allSettled([liveCareer(id),proCareer(id)]);
    var nhlC=both[0].status==='fulfilled'?both[0].value:null,nhlErr=both[0].status!=='fulfilled';
    var pc=both[1].status==='fulfilled'?both[1].value:{history:[],career:null},proErr=both[1].status!=='fulfilled';
    }
    var nhlNow=now;
    function paint(pro){
    // league specific: stats, current season and team, Pro history or the Seasons 1 to 8 card
    var C,careerError,now;
    if(demo){C=fixture.career;careerError=false;now=fixture.now;}
    else if(pro){C=pc.career;careerError=proErr;now=pc.history.length?{season_name:pc.history[0].season,status:proStatus(pc.history[0].status),team_name:pc.history[0].team,roster_status:'active'}:null;}
    else{C=nhlC;careerError=nhlErr;now=nhlNow;}
    var CH=careerHtml(C);
    var mine = !demo && U.user && U.user.id === id;
    var name = window.UHLLive.displayName(p,p.id,false);
    document.title = name + ' · UHL';
    var pos = p.primary_pos ? p.primary_pos + ((p.secondary_pos || []).length ? ' · also ' + p.secondary_pos.join(', ') : '') : 'Position not set';
    var plat = p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PlayStation' : '';
    var sub = [pos, plat, p.shoots ? 'Shoots ' + p.shoots : '', p.jersey != null && p.jersey !== '' ? '#' + p.jersey : '', p.country || ''].filter(Boolean).join(' · ');
    var team = pro?(pc.history[0]||{}).team:now && now.team_name;
    var hero = '<section class="acc-hero"><div class="acc-in"><div class="acc-id">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<b>' + esc(name.slice(0, 2).toUpperCase()) + '</b>') +
      '<span><span class="acc-k">PLAYER PROFILE' + (team ? ' · ' + esc(team.toUpperCase()) : '') + '</span><h1>' + esc(name) + '</h1><span class="acc-sub">' + esc(sub) + '</span></span>' +
      (mine ? '<a class="acc-pub" href="account.html">Edit my profile</a>' : '') + '</div></div></section>';
    var tiles = [
      ['SEASON', now ? esc(now.season_name) : 'Not signed up', now ? esc(STATUS[now.status] || now.status) : 'Hasn\'t signed up for the current season'],
      ['TEAM', team ? (window.UHLLogo ? '<span class="pf-logo">' + window.UHLLogo(team, 22) + '</span>' : '') + esc(team) : 'None yet', team ? (now&&now.roster_status === 'ir' ? 'Injured reserve' : now&&now.roster_status === 'camp' ? 'Training camp' : 'Active roster') : 'Rosters fill through the draft and bidding'],
      ['POSITION', p.primary_pos ? esc(POS_NAME[p.primary_pos] || p.primary_pos) : 'Not set', (p.secondary_pos || []).length ? 'Can also play ' + esc(p.secondary_pos.join(', ')) : 'No secondary positions'],
      ['ON THE SITE SINCE', p.created_at ? esc(day(p.created_at)) : 'Recently', names.length ? names.length + ' gamertag change' + (names.length === 1 ? '' : 's') : 'Same gamertag since joining']
    ];
    var body = '<div class="pf-tiles">' + tiles.map(function (t) { return '<div class="pf-tile"><span>' + t[0] + '</span><strong>' + t[1] + '</strong><small>' + t[2] + '</small></div>'; }).join('') + '</div>' +
      CH.tiles + '<div class="pf-grid"><div class="pf-main lc-main">' + (C?CH.main:'<section class="ua-card"><h2>Career stats</h2><p class="ua-sub">'+(careerError?'Career statistics could not be loaded. Refresh to retry.':pro?'No Pro League game data yet.':'No finalized game data yet.')+'</p></section>') + (pro?proHistory(pc.history):'') + '<section class="ua-card"><h2>Career timeline</h2><p class="ua-sub" style="margin-top:-10px">Everything that happens to this player: moves, contracts, titles, awards and discipline.</p>' + tlHtml(rows) + '</section></div>' +
      '<aside class="pf-side">' + accountsCard(p) + CH.side +
        '<section class="ua-card"><h2>About</h2>' + (p.bio ? '<p class="pf-bio">' + esc(p.bio) + '</p>' : '<p class="ua-sub">' + (mine ? 'Add a short bio on <a class="ua-link" href="account.html">My account</a>.' : 'No bio yet.') + '</p>') +
          '<dl class="pf-dl">' + [['Platform', plat], ['Shoots', p.shoots], ['Number', p.jersey != null && p.jersey !== '' ? '#' + p.jersey : ''], ['Country', p.country]].filter(function (x) { return x[1]; }).map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + (x[0] === 'Twitch' ? x[1] : esc(x[1])) + '</dd>'; }).join('') + '</dl></section>' +
        (names.length ? '<section class="ua-card"><h2>Past gamertags</h2>' + names.map(function (n) { return '<div class="pf-name"><span>' + esc(n.gamertag) + '</span><small>until ' + esc(day(n.changed_at)) + '</small></div>'; }).join('') + '</section>' : '') +
        (pro?'':'<section class="ua-card"><h2>UHL history</h2><p class="ua-sub" style="margin:0">' + (demo?'Earlier sample seasons are illustrated above. No real historical account is linked.':mine ? 'Played in Seasons 1 to 8? <a class="ua-link" href="account.html?claim=1">Link your history</a> and your stats, records held, awards and old transactions join this profile.' : 'No Season 1 to 8 career linked to this account.') + '</p></section>') +
      '</aside></div>';
    setTimeout(function () { host.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { var v = b.getAttribute('data-copy'), done = function () { b.textContent = 'Copied'; }; try { navigator.clipboard.writeText(v).then(done, done); } catch (e) { done(); } }; }); }, 0);

    var select=leagueSelector(id,legacyId,pro,demo?d:null);
    var y0=window.scrollY;
    host.innerHTML=(demo?dp.notice():'')+hero.replace('acc-hero','acc-hero pf-hero'+(pro?' pf-pro':''))+'<div class="acc-body pf-body">'+select+body+'</div>';
    window.scrollTo(0,y0);
    var redraw = function () { var box = host.querySelector('#lc-stats'), y = window.scrollY; if (!box) return; var t = document.createElement('div'); t.innerHTML = careerHtml(C).main; box.replaceWith(t.querySelector('#lc-stats')); window.scrollTo(0, y); wireCareer(host, redraw); };
    wireCareer(host, redraw);
    // league tabs: swap views in place and keep the address in step (back and forward still work)
    if(!demo)host.querySelectorAll('.pf-league-tabs a').forEach(function(a){a.onclick=function(e){if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();var next=/league=pro/.test(a.getAttribute('href'));if(next===pro)return;history.pushState({uhlLeague:next},'',a.getAttribute('href'));CS.kind='regular';CS.role=null;paint(next);};});
    }
    PF.id=id;PF.paint=demo?null:paint;
    paint(pro);
  }

    var PF={id:null,paint:null};
  // career pages (player.html): the league tabs swap in place; the page redraws from data it already has
  document.addEventListener('click',function(e){
    if(U.page()!=='player.html'||e.metaKey||e.ctrlKey||e.shiftKey)return;
    var a=e.target.closest&&e.target.closest('a[href^="player.html"]');if(!a)return;
    var href=a.getAttribute('href'),m=/^player\.html(\?league=pro)?#(.+)$/.exec(href);if(!m)return;
    if(decodeURIComponent(m[2])!==decodeURIComponent(location.hash.slice(1)))return;
    e.preventDefault();var y=window.scrollY;
    if(href!==location.pathname.split('/').pop()+location.search+location.hash)history.pushState({uhlLeague:!!m[1]},'',href);
    if(window.__uhlComp)window.__uhlComp.forceUpdate();window.scrollTo(0,y);
  },true);
  window.addEventListener('popstate',function(){if(U.page()==='player.html'&&window.__uhlComp)window.__uhlComp.forceUpdate();});
  window.addEventListener('popstate',function(){if(U.page()!=='profile.html')return;var id=decodeURIComponent((location.hash||'').slice(1));if(PF.paint&&PF.id===id){CS.kind='regular';CS.role=null;PF.paint(new URLSearchParams(location.search).get('league')==='pro');}else profilePage();});
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['profile.html'] = profilePage;
  if (!window.__uhlPfHash) { window.__uhlPfHash = 1; window.addEventListener('hashchange', function () { if (U.page() === 'profile.html') profilePage(); }); }
})();
