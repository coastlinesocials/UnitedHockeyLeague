/* UHL: public league pages built from the live database: Rosters, Team pages, Free agents, Transactions.
   Players see real published seasons only. Staff also see test seasons (marked TEST) so they can check everything. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;
  var POS_GROUPS = [['FORWARDS', ['C', 'LW', 'RW']], ['DEFENSE', ['LD', 'RD']], ['GOALIES', ['G']]];
  var POS_ORDER = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var money = function (n) { if (n == null) return ''; n = Number(n); return n >= 1e6 ? '$' + parseFloat((n / 1e6).toFixed(2)) + 'M' : '$' + n.toLocaleString('en-US'); };
  var logo = function (name, px) { return window.UHLLogo ? '<span class="lg-logo" aria-hidden="true">' + window.UHLLogo(name, px || 28) + '</span>' : ''; };
  var L = { seasons: [], sid: null };


  // Fictional records are namespaced strings; never pass them to live account/season RPCs.
  var DEMO_PREFIX='demo-';
  function demoId(v){var m=/^demo-(\d+)$/.exec(String(v||''));return m?Number(m[1]):null;}
  function demoObject(v){var m=/^demo-(\d+)-(\d+)$/.exec(String(v||''));return m?{id:Number(m[1]),local:Number(m[2])}:null;}
  function demoKey(id,local){return 'demo-'+id+'-'+local;}
  async function demoList(kind){
    if(!U.user)return [];
    var r=await sb.rpc('uhl_demo_list',{p_league:kind});return r.error?[]:r.data||[];
  }
  async function demoGet(id,kind){
    var r=await sb.rpc('uhl_demo_get',{p_id:Number(id)});
    if(r.error||!r.data||r.data.league!==kind)throw Error('Staff demo unavailable');
    return r.data;
  }
  function demoProfile(d,p){var k=Math.max(0,Math.min(4,(Number(p.template)||1)-1)),colors=['#2D6086','#567D46','#7752A8','#AD6A35','#476478'],bios=['Two-way player focused on quick puck movement.','Team-first player focused on positioning and defensive reads.','Competitive sixes player who enjoys building chemistry.','Versatile player available for multiple positions.','Experienced club player focused on communication.'];var svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="'+colors[k]+'"/><path d="M48 14 77 26v26c0 15-13 27-29 32C32 79 19 67 19 52V26z" fill="none" stroke="white" stroke-opacity=".45" stroke-width="3"/><path d="m32 36 22 29h12l8-8" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="29" cy="65" r="5" fill="white"/></svg>';return {id:demoKey(d.id,p.id),gamertag:p.name,discord_name:p.name+'.demo',avatar_url:'data:image/svg+xml,'+encodeURIComponent(svg),primary_pos:p.pos,secondary_pos:[p.secondary].filter(Boolean),platform:p.platform==='Xbox'?'xbox':'playstation',jersey:p.id,shoots:p.id%2?'L':'R',country:p.id%3?'Canada':'United States',bio:p.pos==='G'?'Goalie focused on rebound control and communication.':bios[k],ea_id:p.name+'EA',created_at:'2025-01-02T12:00:00Z'};}
  function demoTeams(d){return d.data.teams.map(function(t){return Object.assign({},t,{id:demoKey(d.id,t.id),active:true,conference:d.league==='sixes'?(t.id<=2?'Western':'Eastern'):null,division:d.league==='sixes'?(t.id<=2?'Pacific':t.id===3?'Atlantic':'Metropolitan'):null});});}
  function demoGames(d){return d.data.games.map(function(g){return {id:demoKey(d.id,g.id),home_id:demoKey(d.id,g.home),away_id:demoKey(d.id,g.away),starts_at:g.date,kind:'regular',week:g.id<=6?1:2,status:g.home_score==null?'scheduled':'final',home_score:g.home_score,away_score:g.away_score,decided:'reg',box:g.box||[]};});}
  function demoStats(d){
    var rows={},players={};d.data.players.forEach(function(p){players[p.id]=p;});
    d.data.games.forEach(function(g){if(g.home_score==null)return;(g.box||[]).forEach(function(b){
      var p=players[b.player];if(!p)return;var goalie=b.position==='G',key=b.player+'|'+b.team+'|'+goalie;
      var t=d.data.teams.find(function(t){return t.id===b.team;});
      var x=rows[key]||(rows[key]=Object.assign(demoProfile(d,p),{user_id:demoKey(d.id,p.id),team_id:demoKey(d.id,b.team),team_abbr:t?t.abbr:'',team:t?t.name:'',pos:b.position,goalie:goalie,gp:0,g:0,a:0,pts:0,sog:0,pm:0,pim:0,hits:0,w:0,l:0,otl:0,sa:0,ga:0,so:0}));
      var bx=demoBox(d,g).find(function(x){return x.user_id===demoKey(d.id,b.player)&&x.team_id===demoKey(d.id,b.team);});x.gp++;if(goalie){x.w+=b.win;x.l+=1-b.win;x.sa+=b.sa;x.ga+=b.ga;x.so+=b.ga===0?1:0;}else{x.g+=b.goals;x.a+=b.assists;x.pts+=b.goals+b.assists;x.sog+=bx.sog;x.hits+=bx.hits;x.pim+=bx.pim;x.pm+=bx.pm;}
    });});return Object.values(rows);
  }

  function demoAvailability(d,gid,p){
    var a=(d.data.availability||{})[gid+':'+p.id];
    if(a&&a.team===p.team)return {answered:Array.isArray(a.positions),positions:a.positions||[]};
    var n=(gid+p.id)%5;
    return {answered:n!==0,positions:n===0||n===1?[]:[p.pos,p.secondary].filter(function(x,i,a){return x&&a.indexOf(x)===i;})};
  }
  function demoLines(d,g){
    var rows=[],key=function(n){return demoKey(d.id,n);};
    [g.home,g.away].forEach(function(tid){
      var saved=(d.data.lineups||{})[g.id+':'+tid],slots=saved?saved.slots:{};
      if(g.home_score!=null){slots={};(g.box||[]).filter(function(b){return b.team===tid;}).forEach(function(b){slots[b.position]=b.player;});}
      Object.keys(slots||{}).forEach(function(pos){var p=d.data.players.find(function(x){return x.id===slots[pos]&&(g.home_score!=null||x.team===tid);});if(p)rows.push({game_id:key(g.id),team_id:key(tid),user_id:key(p.id),pos:pos,set_at:saved?saved.set_at:g.date,profiles:demoProfile(d,p)});});
    });return rows;
  }
  function demoBox(d,g){
    var raw=g.box||[],n=Number(g.id)||1;
    return raw.map(function(b){
      var p=d.data.players.find(function(x){return x.id===b.player;}),z=(Number(b.player)||1)+n,gl=b.position==='G',side=raw.filter(function(x){return x.team===b.team&&x.position!=='G';}),idx=side.indexOf(b),opp=raw.find(function(x){return x.team!==b.team&&x.position==='G';});
      var teamGoals=side.reduce(function(m,x){return m+(x.goals||0);},0),spare=opp?Math.max(0,(opp.sa||0)-teamGoals):0;
      var shots=gl?0:opp&&side.length?(b.goals||0)+Math.floor(spare/side.length)+(idx<spare%side.length?1:0):(b.shots||0);
      var hits=gl?0:1+z%6,pim=gl?0:z%4===0?2:0,pm=gl?0:(b.team===g.home?g.home_score-g.away_score:g.away_score-g.home_score);
      var ea=gl?{toi_seconds:3600,saves:(b.sa||0)-(b.ga||0),breakaway_saves:Math.min(Math.max(0,(b.sa||0)-(b.ga||0)),1+z%3),breakaway_shots_against:Math.min(b.sa||0,2+z%3),penalty_shot_saves:0,penalty_shots_against:0,goalie_poke_checks:z%4,goalie_pk_clears:z%3}:{giveaways:z%7,takeaways:1+z%4,interceptions:1+z%6,blocked_shots:z%4,shot_attempts:shots+z%4,passes_completed:10+z%15,passes_attempted:14+z%15,faceoff_wins:b.position==='C'?7+z%6:0,faceoff_losses:b.position==='C'?5+z%5:0,toi_seconds:3600,penalties_drawn:z%3,power_play_goals:0,short_handed_goals:0,saucer_passes:z%3,deflections:z%3,penalty_kill_clears:z%4};
      return {game_id:demoKey(d.id,g.id),team_id:demoKey(d.id,b.team),user_id:demoKey(d.id,b.player),pos:b.position,g:b.goals,a:b.assists,pm:pm,sog:shots,hits:hits,pim:pim,sa:b.sa,ga:b.ga,ea_stats:ea,profiles:p?demoProfile(d,p):{gamertag:'Demo player'}};
    });
  }

  async function demoLeague(id,source){var d=source||await demoGet(id,'sixes'),teams=demoTeams(d),spots=[],mgmt=[];d.data.players.forEach(function(p){if(p.team==null)return;var pr=demoProfile(d,p),t=demoKey(d.id,p.team);spots.push({id:pr.id,team_id:t,user_id:pr.id,status:'active',contract_amount:p.contract,contract_seasons:1,profiles:pr});if(['owner','gm','agm'].includes(p.role))mgmt.push({team_id:t,user_id:pr.id,role:p.role,profiles:pr});});return {teams:teams,spots:spots,mgmt:mgmt};}
  function demoNotice(){return '<div class="lg-test"><b>DEMO</b><span>Staff only · fictional records. No live player accounts or game operations.</span></div>';}
  function demoGrid(headers,rows){return '<div class="lg-tw"><table class="lg-table"><thead><tr>'+headers.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){return '<tr>'+row.map(function(x){return '<td>'+x+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
  function demoPlayerLink(d,p){return '<a class="ua-link" href="profile.html'+(d.league==='plg'?'?league=pro':'')+'#'+demoKey(d.id,p.id)+'">'+esc(p.name)+'</a>';}
  async function demoDetail(host,kind,type,raw){
    var parsed=demoObject(raw);
    host.classList.add('lg-wide');
    try{
      if(!parsed)throw Error('Demo not available');
      var d=await demoGet(parsed.id,kind),data=d.data;
      var back=kind==='plg'?'proleague.html?view=rosters&event=demo-'+d.id:'rosters.html?season=demo-'+d.id;
      var top=demoNotice()+'<p><a class="ua-link" href="'+back+'">Back to demo rosters</a></p>',h='';
      if(type==='team'){
        var t=data.teams.find(function(x){return x.id===parsed.local;});if(!t)throw Error('Demo team not found');
        var players=data.players.filter(function(p){return p.team===t.id;});
        h='<section class="ua-card"><div class="ua-status">'+logo(t.name,44)+'<h2>'+esc(t.name)+'</h2></div>'+demoGrid(['Player','Position','Role','Contract'],players.map(function(p){return [demoPlayerLink(d,p),esc(p.pos),esc(p.role),esc(money(p.contract))];}))+'</section>';
      }else if(type==='game'){
        var g=data.games.find(function(x){return x.id===parsed.local;});if(!g)throw Error('Demo game not found');
        var tn=function(id){var t=data.teams.find(function(t){return t.id===id;});return t?t.name:'Team';};
        h='<section class="ua-card"><h2>'+esc(tn(g.away))+' at '+esc(tn(g.home))+'</h2><p>'+esc(new Date(g.date).toLocaleString())+' · '+(g.home_score==null?'Scheduled':esc(g.away_score+' – '+g.home_score))+'</p>'+demoGrid(['Player','Team','Position','G','A','Saves'],(g.box||[]).map(function(b){var p=data.players.find(function(p){return p.id===b.player;});return [p?demoPlayerLink(d,p):'—',esc(tn(b.team)),esc(b.position),esc(b.goals),esc(b.assists),esc(b.saves)];}))+'</section>';
      }else{
        var p=data.players.find(function(x){return x.id===parsed.local;});if(!p)throw Error('Demo player not found');
        var t=data.teams.find(function(t){return t.id===p.team;}),rows=demoStats(d).filter(function(x){return x.user_id===raw;});
        h='<section class="acc-hero"><div class="acc-in"><div class="acc-id"><b>'+esc(p.name.slice(0,2).toUpperCase())+'</b><span><span class="acc-k">DEMO PLAYER PROFILE</span><h1>'+esc(p.name)+'</h1><span class="acc-sub">'+esc([p.platform,p.pos,p.secondary,p.timezone,t?t.name:'Free agent'].join(' · '))+'</span></span></div></div></section><section class="ua-card"><h2>Fictional career</h2><p>Sample career games: '+esc(p.career_gp)+' · Sample career points: '+esc(p.career_points)+'</p><h2>Demo season stats</h2>'+demoGrid(['Team','GP','G','A','PTS','W','SA','GA'],rows.map(function(x){return [esc(x.team),esc(x.gp),esc(x.g),esc(x.a),esc(x.pts),esc(x.w),esc(x.sa),esc(x.ga)];}))+'</section>';
      }
      host.innerHTML=top+h;
    }catch(e){host.innerHTML='<section class="ua-card"><h2>Demo unavailable</h2><p class="ua-sub">This staff preview is unavailable or you do not have access.</p></section>';}
  }
  window.UHLDemoPreview={id:demoId,object:demoObject,list:demoList,get:demoGet,profile:demoProfile,teams:demoTeams,games:demoGames,stats:demoStats,availability:demoAvailability,lines:demoLines,box:demoBox,detail:demoDetail,notice:demoNotice};

  // ---------- seasons ----------
  async function loadSeasons() {
    var r = await sb.from('seasons').select('*').order('created_at', { ascending: false });
    var all = r.data || [];
    L.seasons = all.filter(function (s) { return (s.published && !s.is_test) || (U.role && s.is_test); });
    if(U.role) L.seasons=L.seasons.concat((await demoList('sixes')).map(function(d){return {id:'demo-'+d.id,name:d.name,is_test:true,is_demo:true,published:true,schedule_published:true,roster_max:15,weeks:2,game_nights:['wed','thu','fri']};}));
    var q = new URLSearchParams(location.search).get('season');
    var pick = L.seasons.filter(function (s) { return String(s.id) === q; })[0] || L.seasons.filter(function (s) { return !s.is_test && !s.is_demo; })[0];
    L.sid = pick ? pick.id : null;
    try { sessionStorage.removeItem('uhl-league-season'); }catch(e){}
    return pick;
  }
  function season() { return L.seasons.filter(function (s) { return s.id === L.sid; })[0]; }
  function seasonBar(rerender) {
    var s = season();
    var pick = L.seasons.length ? '<label class="lg-sw"><span>Season</span><select id="lg-season" aria-label="Season">' + ((L.seasons.some(function(x){return !x.is_test&&!x.is_demo;})?'':'<option value=""'+(!L.sid?' selected':'')+'>Normal view · No live season</option>')+L.seasons.map(function (x) { return '<option value="' + esc(x.id) + '"' + (String(x.id) === String(L.sid) ? ' selected' : '') + '>' + (x.is_demo ? 'DEMO · ' : x.is_test ? 'TEST · ' : '') + esc(x.name) + '</option>'; }).join('')) + '</select></label>' : '';
    var h = (s && s.is_demo ? demoNotice() : s && s.is_test ? '<div class="lg-test"><b>TEST</b><span>You\'re previewing <strong>' + esc(s.name) + '</strong>. Only staff can see this; players never do.</span></div>' : '') +
      (pick ? '<div class="lg-sbar">' + pick + '</div>' : '');
    setTimeout(function () { var sel = document.getElementById('lg-season'); if (sel) sel.onchange = function () { L.sid = sel.value||null; try { var url=new URL(location.href);if(L.sid)url.searchParams.set('season',L.sid);else url.searchParams.delete('season');history.replaceState(null,'',url);sessionStorage.removeItem('uhl-league-season'); }catch(e){} rerender(); }; }, 0);
    return h;
  }
  function noSeason(host, what) {
    host.innerHTML = '<section class="ua-card"><span class="ua-badge off" style="align-self:flex-start">COMING WITH SEASON 9</span><h2>' + esc(what) + ' arrive once Season 9 teams are set</h2><p class="ua-sub">Staff are setting up teams and management now. Signups are open on <a class="ua-link" href="account.html">My account</a>, targeting a January 27, 2027 start.</p>' +
      (U.role ? '<p class="ua-fine" style="margin:0">Staff: nothing is published yet. Create a test season in the Season creator to preview this page.</p>' : '') + '</section>';
  }

  async function loadLeague(sid) {
    if(demoId(sid))return demoLeague(demoId(sid));
    var res = await Promise.all([
      sb.from('teams').select('id, name, abbr, conference, division, ea_club_name, active').eq('season_id', sid).order('name'),
      sb.from('roster_spots').select('id, team_id, user_id, status, contract_amount, contract_seasons, acquired, profiles(id, gamertag, discord_name, avatar_url, primary_pos, secondary_pos, platform, jersey)').eq('season_id', sid)
    ]);
    var teams = res[0].data || [], spots = res[1].data || [];
    var ids = teams.map(function (t) { return t.id; }), mg = [];
    if (ids.length) { var m = await sb.from('team_staff').select('team_id, user_id, role, profiles(id, gamertag, discord_name, avatar_url)').in('team_id', ids); mg = m.data || []; }
    await loadCareers(spots.map(function (x) { return x.user_id; }).concat(mg.map(function (m) { return m.user_id; })));
    return { teams: teams, spots: spots, mgmt: mg };
  }

  var CAREER = {};
  function playerHref(uid) { if(demoObject(uid))return 'profile.html#'+encodeURIComponent(uid); return CAREER[uid] ? 'player.html#' + encodeURIComponent(CAREER[uid]) : 'profile.html#' + encodeURIComponent(uid || ''); }
  async function loadCareers(ids) {
    ids = ids.filter(function (id) { return id && !demoObject(id) && !(id in CAREER); });
    if (!ids.length) return;
    ids.forEach(function (id) { CAREER[id] = null; });
    var r = await sb.from('legacy_players').select('id, claimed_by').in('claimed_by', ids);
    (r.data || []).forEach(function (l) { if (!CAREER[l.claimed_by]) CAREER[l.claimed_by] = l.id; });
  }
  window.UHLPlayerHref = playerHref; window.UHLLoadCareers = loadCareers;
  function who(p, uid) { p = p || {}; return '<a class="lg-who" href="' + playerHref(uid || p.id) + '">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i>' + esc((p.gamertag || p.discord_name || '?').slice(0, 2).toUpperCase()) + '</i>') + '<span>' + esc(window.UHLLive.displayName(p,p.id,false)) + '</span></a>'; }
  function mgmtLine(D, t) {
    var ms = D.mgmt.filter(function (m) { return m.team_id === t.id; });
    return '<div class="lg-mgmt">' + [['owner', 'OWNER'], ['gm', 'GM'], ['agm', 'AGM']].map(function (r) {
      var list = ms.filter(function (m) { return m.role === r[0]; });
      return '<span><em>' + r[1] + '</em>' + (list.length ? list.map(function (m) { return who(m.profiles, m.user_id); }).join('') : '<small>Open</small>') + '</span>';
    }).join('') + '</div>';
  }
  function rosterTable(D, t, s, ST) {
    ST = ST || {};
    var mine = D.spots.filter(function (x) { return x.team_id === t.id; });
    var title = {}; D.mgmt.filter(function (m) { return m.team_id === t.id; }).forEach(function (m) { title[m.user_id] = m.role.toUpperCase(); });
    var n = function (v) { return v == null ? '–' : v; };
    var pm = function (v) { return v == null ? '–' : v > 0 ? '+' + v : String(v); };
    var cells = function (x, goalie) {
      var st = ST[x.user_id];
      if (!st || !st.gp) return goalie ? '<td class="lg-num">0</td><td class="lg-num">–</td><td class="lg-num">–</td><td class="lg-num">–</td><td class="lg-num">–</td>' : '<td class="lg-num">0</td><td class="lg-num">–</td><td class="lg-num">–</td><td class="lg-num">–</td><td class="lg-num">–</td>';
      if (goalie) return '<td class="lg-num">' + st.gp + '</td><td class="lg-num">' + n(st.w) + '</td><td class="lg-num">' + (st.gp ? (st.ga / st.gp).toFixed(2) : '–') + '</td><td class="lg-num">' + (st.sa ? '.' + String(Math.round((1 - st.ga / st.sa) * 1000)).padStart(3, '0') : '–') + '</td><td class="lg-num">' + n(st.so) + '</td>';
      return '<td class="lg-num">' + st.gp + '</td><td class="lg-num">' + n(st.g) + '</td><td class="lg-num">' + n(st.a) + '</td><td class="lg-num"><b>' + n(st.pts) + '</b></td><td class="lg-num">' + pm(st.pm) + '</td>';
    };
    var row = function (x, goalie) { var p = x.profiles || {};
      return '<tr><td><span class="lg-pl">' + who(p, x.user_id) + (title[x.user_id] ? '<span class="rs-role">' + title[x.user_id] + '</span>' : '') + (x.status === 'ir' ? '<span class="ua-badge off">IR</span>' : '') + '</span></td><td><b class="ua-pos">' + esc(p.primary_pos || '?') + '</b>' + ((p.secondary_pos || []).length ? ' <small class="lg-sec">' + esc(p.secondary_pos.join(' ')) + '</small>' : '') + '</td>' + cells(x, goalie) +
        '<td class="lg-num">' + (x.contract_amount != null ? money(x.contract_amount) + '<small> · ' + x.contract_seasons + ' szn</small>' : '<small>None</small>') + '</td></tr>'; };
    var active = mine.filter(function (x) { return x.status !== 'camp'; }), camp = mine.filter(function (x) { return x.status === 'camp'; });
    var sortP = function (a, b) { var pa = (ST[a.user_id] || {}).pts || 0, pb = (ST[b.user_id] || {}).pts || 0; return POS_ORDER.indexOf((a.profiles || {}).primary_pos) - POS_ORDER.indexOf((b.profiles || {}).primary_pos) || pb - pa || (window.UHLLive.displayName(a.profiles,a.user_id,false)).localeCompare(window.UHLLive.displayName(b.profiles,b.user_id,false)); };
    var table = function (label, list, goalie) {
      if (!list.length) return '';
      return '<div class="tm-grp"><span class="tm-gl">' + label + ' <small>' + list.length + ' player' + (list.length === 1 ? '' : 's') + '</small></span><div class="lg-tw"><table class="lg-table tm-roster"><thead><tr><th>Player</th><th>Pos</th>' +
        (goalie ? '<th class="lg-num">GP</th><th class="lg-num">W</th><th class="lg-num">GAA</th><th class="lg-num">SV%</th><th class="lg-num">SO</th>' : '<th class="lg-num">GP</th><th class="lg-num">G</th><th class="lg-num">A</th><th class="lg-num">P</th><th class="lg-num">+/-</th>') +
        '<th class="lg-num">Contract</th></tr></thead><tbody>' + list.sort(sortP).map(function (x) { return row(x, goalie); }).join('') + '</tbody></table></div></div>';
    };
    var body = POS_GROUPS.map(function (g) { return table(g[0].charAt(0) + g[0].slice(1).toLowerCase(), active.filter(function (x) { return g[1].indexOf((x.profiles || {}).primary_pos) >= 0; }), g[0] === 'GOALIES'); }).join('');
    body += table('Position not set', active.filter(function (x) { return POS_ORDER.indexOf((x.profiles || {}).primary_pos) < 0; }), false);
    body += table('Training camp', camp, false);
    var nActive = mine.filter(function (x) { return x.status === 'active'; }).length;
    var cap = mine.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + (x.contract_amount || 0); }, 0);
    return '<div class="lg-meta"><span><b>' + nActive + '</b> of ' + (s.roster_max || '?') + ' active</span>' + (camp.length ? '<span><b>' + camp.length + '</b> in camp</span>' : '') + '<span><b>' + money(cap) + '</b> in contracts' + (s.salary_cap ? ' of ' + money(s.salary_cap) + ' cap' : '') + '</span></div>' +
      (mine.length ? body : '<p class="ua-sub" style="margin:0">No players yet. Rosters fill through the draft and bidding.</p>');
  }

  // ---------- Rosters (every team side by side, like the mockup) ----------
  var R = { q: '', grp: '' };
  var GRP_OF = { C: 'F', LW: 'F', RW: 'F', LD: 'D', RD: 'D', G: 'G' };
  function teamCard(D, t, s) {
    var mine = D.spots.filter(function (x) { return x.team_id === t.id; });
    var title = {}; D.mgmt.filter(function (m) { return m.team_id === t.id; }).forEach(function (m) { title[m.user_id] = m.role; });
    var q = R.q.trim().toLowerCase(), teamHit = q && t.name.toLowerCase().indexOf(q) >= 0;
    var show = function (x) { var p = x.profiles || {}; return (!R.grp || GRP_OF[p.primary_pos] === R.grp) && (!q || teamHit || (p.gamertag || '').toLowerCase().indexOf(q) >= 0); };
    var sortP = function (a, b) { var ra = { owner: 0, gm: 1, agm: 2 }[title[a.user_id]], rb = { owner: 0, gm: 1, agm: 2 }[title[b.user_id]]; return (ra == null ? 9 : ra) - (rb == null ? 9 : rb) || POS_ORDER.indexOf((a.profiles || {}).primary_pos) - POS_ORDER.indexOf((b.profiles || {}).primary_pos) || (window.UHLLive.displayName(a.profiles,a.user_id,false)).localeCompare(window.UHLLive.displayName(b.profiles,b.user_id,false)); };
    var row = function (x, camp) { var p = x.profiles || {}, r = title[x.user_id];
      return '<a class="rc-row' + (camp ? ' camp' : '') + (x.status === 'ir' ? ' ir' : '') + '" href="' + playerHref(x.user_id) + '"><span class="rc-no">' + (camp ? '<b class="rc-tc">TC</b>' : esc(p.jersey != null ? p.jersey : '')) + '</span><span class="rc-nm">' + esc(window.UHLLive.displayName(p,p.id,false)) +
        (r ? '<b class="rc-r ' + r + '">' + (r === 'owner' ? 'OWN' : r.toUpperCase()) + '</b>' : '') + (x.status === 'ir' ? '<b class="rc-r ir">IR</b>' : x.status === 'waivers' ? '<b class="rc-r ir">WAIVERS</b>' : '') + '</span><span class="rc-pos">' + esc(p.primary_pos || '?') + '</span><span class="rc-c">' + (x.contract_amount != null ? '$' + (x.contract_amount / 1e6).toFixed(1) + 'M' : '') + '</span></a>'; };
    var active = mine.filter(function (x) { return x.status !== 'camp'; }), camp = mine.filter(function (x) { return x.status === 'camp'; });
    var body = POS_GROUPS.map(function (g) {
      var all = active.filter(function (x) { return g[1].indexOf((x.profiles || {}).primary_pos) >= 0; }), list = all.filter(show).sort(sortP);
      return list.length ? '<div class="rc-gh"><span>' + g[0] + '</span><span>' + all.length + '</span></div>' + list.map(function (x) { return row(x, false); }).join('') : '';
    }).join('');
    var other = active.filter(function (x) { return POS_ORDER.indexOf((x.profiles || {}).primary_pos) < 0; }).filter(show);
    if (other.length) body += '<div class="rc-gh"><span>NO POSITION</span><span>' + other.length + '</span></div>' + other.map(function (x) { return row(x, false); }).join('');
    var campShown = camp.filter(show).sort(sortP);
    if (campShown.length) body += '<div class="rc-gh camp"><span>TRAINING CAMP</span><span>' + camp.length + '</span></div>' + campShown.map(function (x) { return row(x, true); }).join('');
    if (q && !teamHit && !body) return '';
    var nAct = mine.filter(function (x) { return x.status === 'active'; }).length, max = s.roster_max || 0, open = Math.max(0, max - nAct);
    var cap = mine.filter(function (x) { return x.status === 'active'; }).reduce(function (n, x) { return n + (x.contract_amount || 0); }, 0);
    var col = window.UHLTeamAccent ? window.UHLTeamAccent(t) : 'var(--uhl-accent)';
    return '<section class="rc" style="border-top-color:' + col + '"><a class="rc-h" href="team.html?id=' + t.id + '">' + logo(t.name, 30) + '<span class="rc-t"><strong>' + esc(t.name) + '</strong><small>Cap $' + (cap / 1e6).toFixed(1) + 'M' + (s.salary_cap ? ' / $' + (s.salary_cap / 1e6).toFixed(1) + 'M' : '') + '</small></span><span class="rc-n"><span><b>' + nAct + '</b>/' + max + '</span><small>' + (max && !open ? 'Full' : open + ' open') + '</small></span></a>' +
      (body || '<p class="rc-empty">No players yet</p>') + '</section>';
  }
  async function rostersPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    if (!L.sid) await loadSeasons();
    var s = season();
    if (!s) { host.innerHTML = '<div class="rc-top"><span class="rc-k">UHL · NHL</span><h1>League rosters</h1></div>'; var box = document.createElement('div'); host.appendChild(box); noSeason(box, 'Rosters');host.insertAdjacentHTML('afterbegin',seasonBar(rostersPage));return; }
    var D = await loadLeague(s.id);
    D.teams = D.teams.filter(function (t) { return t.active !== false; });
    var max = s.roster_max || 0, active = D.spots.filter(function (x) { return x.status === 'active'; }).length;
    var camp = D.spots.filter(function (x) { return x.status === 'camp'; }).length;
    var open = D.teams.reduce(function (n, t) { return n + Math.max(0, max - D.spots.filter(function (x) { return x.team_id === t.id && x.status === 'active'; }).length); }, 0);
    var cards = D.teams.map(function (t) { return teamCard(D, t, s); }).join('');
    host.innerHTML = seasonBar(rostersPage) +
      '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · NHL · ' + esc(s.name.toUpperCase()) + '</span><h1>League rosters</h1><span class="rc-sub">Every team\'s full roster and training camp, side by side.</span></span>' +
        '<span class="rc-tools"><label class="rc-search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="rc-q" placeholder="Search players or teams" value="' + esc(R.q) + '" aria-label="Search players or teams"></label>' +
        '<span class="rc-seg" role="group" aria-label="Position">' + [['', 'All'], ['F', 'F'], ['D', 'D'], ['G', 'G']].map(function (g) { return '<button type="button" data-g="' + g[0] + '" aria-pressed="' + (R.grp === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</span></span></div>' +
      '<div class="rc-stats">' + [[D.teams.length, 'TEAMS'], [active, 'ROSTERED'], [camp, 'IN TRAINING CAMP'], [open, 'OPEN SPOTS']].map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>' +
      '<div class="rc-legend"><span><b class="rc-r owner">OWN</b>Owner</span><span><b class="rc-r gm">GM</b>General manager</span><span><b class="rc-r agm">AGM</b>Assistant GM</span><span><b class="rc-tc">TC</b>Training camp</span><span><b class="rc-r ir">IR</b>Injured reserve</span></div>' +
      (D.teams.length ? (cards ? '<div class="rc-grid">' + cards + '</div>' : '<section class="ua-card"><p class="ua-sub" style="margin:0">No players or teams match that search.</p></section>') : '<section class="ua-card"><h2>No teams in ' + esc(s.name) + ' yet</h2><p class="ua-sub">Teams show here once they\'re picked in the Season creator.</p></section>');
    var qi = document.getElementById('rc-q'), tm;
    if (qi) qi.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { R.q = qi.value; var pos = qi.selectionStart; rostersPage().then(function () { var n = document.getElementById('rc-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }); }, 200); };
    host.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { R.grp = b.getAttribute('data-g'); rostersPage(); }; });
  }

  // ---------- Team page ----------
  // season results for one team from the games table: record, streak, place, team stats
  function teamSeason(t, teams, games, stats) {
    var rec = {};
    teams.forEach(function (x) { rec[x.id] = { w: 0, l: 0, otl: 0, gf: 0, ga: 0, gp: 0, res: [] }; });
    games.forEach(function (g) {
      if (g.status !== 'final' || g.kind === 'playoff' || g.home_score == null || !rec[g.home_id] || !rec[g.away_id]) return;
      var h = rec[g.home_id], a = rec[g.away_id], hw = g.home_score > g.away_score, ot = g.decided === 'ot' || g.decided === 'so';
      h.gp++; a.gp++; h.gf += g.home_score; h.ga += g.away_score; a.gf += g.away_score; a.ga += g.home_score;
      (hw ? h : a).w++; (hw ? h : a).res.push('W'); (hw ? a : h)[ot ? 'otl' : 'l']++; (hw ? a : h).res.push(ot ? 'OT' : 'L');
    });
    Object.keys(rec).forEach(function (id) { var r = rec[id]; r.pts = r.w * 2 + r.otl; });
    var me = rec[t.id] || { w: 0, l: 0, otl: 0, gf: 0, ga: 0, gp: 0, res: [], pts: 0 };
    var conf = teams.filter(function (x) { return (x.conference || '') === (t.conference || ''); }).map(function (x) { return x.id; })
      .sort(function (a, b) { var x = rec[a], y = rec[b]; return y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.w - x.w; });
    var last = me.res[me.res.length - 1], k = 0; for (var i = me.res.length - 1; i >= 0 && me.res[i] === last; i--) k++;
    var mine = stats.filter(function (p) { return p.team_id === t.id; });
    var sum = function (f, goalie) { return mine.filter(function (p) { return !!p.goalie === goalie; }).reduce(function (n, p) { return n + (p[f] || 0); }, 0); };
    return { rec: me, place: me.gp ? conf.indexOf(t.id) + 1 : 0, of: conf.length, streak: last ? last + k : '', sog: sum('sog', false), hits: sum('hits', false), pim: sum('pim', false), sa: sum('sa', true), sga: sum('ga', true), players: mine };
  }
  function ordinal(n) { var x = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (x[(v - 20) % 10] || x[v] || x[0]); }

  async function teamPage() {
    var host = U.appHost(); host.classList.add('acc-wide');
    var rawId=new URLSearchParams(location.search).get('id'),parsed=demoObject(rawId),demo=!!parsed,d=null;
    if(demo){
      try{d=await demoGet(parsed.id,'sixes');}catch(e){host.innerHTML='<section class="ua-card"><h2>Demo unavailable</h2><p class="ua-sub">Staff access required.</p></section>';return;}
      var D=await demoLeague(d.id,d),t=D.teams.find(function(x){return x.id===rawId;});
      if(!t){host.innerHTML='<section class="ua-card"><h2>Demo team not found</h2></section>';return;}
      var s={id:'demo-'+d.id,name:d.name,is_test:true,is_demo:true,roster_max:15},games=demoGames(d),stats=demoStats(d),moves=(d.data.transactions||[]).filter(function(x){return String(x.detail||'').includes(t.name);}).slice().reverse().slice(0,6);
      t.ea_club_name=t.name+' (demo)';
      try{sessionStorage.removeItem('uhl-league-season');}catch(e){}
    }else{
    var id = Number(rawId);
    if (!id) { location.replace('rosters.html'); return; }
    var tr = await sb.from('teams').select('id, season_id, name, abbr, conference, division, ea_club_name').eq('id', id).maybeSingle();
    var t = tr.data;
    if (!t) { host.innerHTML = '<div class="acc-pad"><section class="ua-card"><h2>Team not found</h2><p class="ua-sub">It may not be published yet. See <a class="ua-link" href="rosters.html">all rosters</a> or <a class="ua-link" href="franchises.html">franchise history</a>.</p></section></div>'; return; }
    await loadSeasons(); L.sid = t.season_id;
    var s = season() || { name: '', roster_max: null };
    var q = await Promise.all([
      loadLeague(t.season_id),
      sb.rpc('transactions_feed', { sid: t.season_id, lim: 200 }),
      sb.from('games').select('id, kind, starts_at, home_id, away_id, status, home_score, away_score, decided, forfeit').eq('season_id', t.season_id).neq('status', 'cancelled').order('starts_at').limit(2000),
      sb.rpc('player_stats', { sid: t.season_id, k: 'regular' })
    ]);
    var D = q[0], moves = (q[1].data || []).filter(function (x) { return x.detail.indexOf(t.name) >= 0; }).slice(0, 6);
    var games = q[2].data || [], stats = q[3].data || [];
    }
    var TS = teamSeason(t, D.teams, games, stats), R = TS.rec;
    var ST = {}; TS.players.forEach(function (p) { ST[p.user_id] = p; });
    var byId = {}; D.teams.forEach(function (x) { byId[x.id] = x; });
    var mineG = games.filter(function (g) { return g.home_id === t.id || g.away_id === t.id; });
    var played = mineG.filter(function (g) { return g.status === 'final' && g.home_score != null; }).slice(-5).reverse();
    var upcoming = mineG.filter(function (g) { return g.status !== 'final'; }).slice(0, 3);
    document.title = t.name + ' · UHL';
    var franchise = 'franchises.html#' + encodeURIComponent(t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    var opp = function (g) { var home = g.home_id === t.id, o = byId[home ? g.away_id : g.home_id] || {}; return { home: home, o: o }; };
    var when = function (d) { return new Date(d).toLocaleDateString(undefined, window.UHLTime ? window.UHLTime.opts({ weekday: 'short', month: 'short', day: 'numeric' }) : { weekday: 'short', month: 'short', day: 'numeric' }); };
    var chips = '<span class="tm-chips"><span>Record <b>' + R.w + '-' + R.l + '-' + R.otl + '</b></span>' + (TS.place ? '<span><b>' + ordinal(TS.place) + '</b> in ' + esc(t.conference || 'the league') + '</span>' : '') + (TS.streak ? '<span>Streak <b>' + esc(TS.streak) + '</b></span>' : '') + '<span>EA club <b>' + esc(t.ea_club_name || 'Not set yet') + '</b></span></span>';
    var tile = function (k, v) { return '<div class="tm-tile"><span>' + k + '</span><b>' + v + '</b></div>'; };
    var pg = function (v) { return R.gp ? (v / R.gp).toFixed(1) : '–'; };
    var teamStats = '<section class="ua-card"><h2>Team stats</h2><div class="tm-tiles">' + tile('Goals for', R.gf) + tile('Goals against', R.ga) + tile('Shots / GP', pg(TS.sog)) + tile('Hits / GP', pg(TS.hits)) + tile('Save %', TS.sa ? '.' + String(Math.round((1 - TS.sga / TS.sa) * 1000)).padStart(3, '0') : '–') + tile('PIM / GP', pg(TS.pim)) + '</div></section>';
    var recent = '<section class="ua-card"><h2>Recent results</h2>' + (played.length ? '<div class="tm-games">' + played.map(function (g) {
      var x = opp(g), us = x.home ? g.home_score : g.away_score, them = x.home ? g.away_score : g.home_score, win = us > them, ot = g.decided === 'ot' || g.decided === 'so';
      return '<a class="tm-game" href="game.html?id=' + g.id + '"><i class="' + (win ? 'w' : ot ? 'o' : 'l') + '">' + (win ? 'W' : ot ? 'OT' : 'L') + '</i><span><strong>' + (x.home ? 'vs ' : 'at ') + esc(x.o.name || '') + '</strong><small>' + esc(when(g.starts_at)) + (ot ? ' · ' + g.decided.toUpperCase() : '') + '</small></span><b>' + us + '-' + them + '</b></a>';
    }).join('') + '</div>' : '<p class="ua-sub" style="margin:0">No games played yet.</p>') + '</section>';
    var next = '<section class="ua-card"><h2>Up next</h2>' + (upcoming.length ? '<div class="tm-games">' + upcoming.map(function (g) {
      var x = opp(g);
      return '<a class="tm-game" href="game.html?id=' + g.id + '">' + (window.UHLLogo ? '<span class="lg-logo">' + window.UHLLogo(x.o.name || '', 28) + '</span>' : '') + '<span><strong>' + (x.home ? 'vs ' : 'at ') + esc(x.o.name || '') + '</strong><small>' + esc(when(g.starts_at)) + ' · ' + esc(window.UHLTime ? window.UHLTime.time(g.starts_at) : '') + (g.status === 'postponed' ? ' · Postponed' : '') + '</small></span></a>';
    }).join('') + '</div><a class="ua-link" href="schedule.html?team=' + t.id + '">Full team schedule</a>' : '<p class="ua-sub" style="margin:0">' + (mineG.length ? 'No games left on the schedule.' : 'Games show here once the schedule is out.') + '</p>') + '</section>';
    var lead = function (label, list, f, fmt) { var p = list.filter(function (x) { return x[f]; }).sort(function (a, b) { return b[f] - a[f]; })[0]; return p ? '<div class="tm-lead"><span><small>' + label + '</small><a href="' + playerHref(p.user_id) + '">' + esc(window.UHLLive.displayName(p,p.user_id||p.id,false)) + '</a></span><b>' + (fmt ? fmt(p) : p[f]) + '</b></div>' : ''; };
    var sk = TS.players.filter(function (p) { return !p.goalie; }), gl = TS.players.filter(function (p) { return p.goalie; });
    var leaders = lead('Points', sk, 'pts') + lead('Goals', sk, 'g') + lead('Assists', sk, 'a') + lead('Hits', sk, 'hits') + lead('Goalie wins', gl, 'w');
    var leadCard = '<section class="ua-card"><h2>Team leaders</h2>' + (leaders || '<p class="ua-sub" style="margin:0">Leaders show up after the first game.</p>') + '</section>';
    var movesCard = '<section class="ua-card"><h2>Recent moves</h2>' + (moves.length ? moves.map(function (m) { return '<div class="lg-mv">' + moveLogos(m.detail, D.teams.map(function (x) { return x.name; })) + '<span>' + esc(m.detail) + '</span><small>' + new Date(m.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</small></div>'; }).join('') + '<a class="ua-link" href="transactions.html">All transactions</a>' : '<p class="ua-sub" style="margin:0">No moves yet.</p>') + '</section>';
    host.innerHTML = '<section class="acc-hero pf-hero"><div class="acc-in"><div class="acc-id">' + (window.UHLLogo ? '<span class="lg-hlogo">' + window.UHLLogo(t.name, 84) + '</span>' : '') +
      '<span><span class="acc-k">' + (s.is_test && !/test/i.test(s.name || '') ? 'TEST · ' : '') + esc((s.name || '').toUpperCase()) + ' · ' + esc([t.conference, t.division].filter(Boolean).join(' · ').toUpperCase()) + '</span><h1>' + esc(t.name) + '</h1>' + chips + '</span>' +
      '<span class="acc-links"><a class="acc-pub" href="schedule.html?team=' + t.id + '">Team schedule</a><a class="acc-pub" href="rosters.html#' + t.id + '">All rosters</a><a class="acc-pub" href="#tm-history">Franchise history</a></span></div></div></section>' +
      '<div class="acc-body">' + (demo?demoNotice():s.is_test ? '<div class="lg-test"><b>TEST</b><span>Staff preview of a test season. Players never see this page.</span></div>' : '') +
      '<div class="pf-grid"><div class="pf-main tm-main"><section class="ua-card"><h2>Roster</h2>' + rosterTable(D, t, s, ST) + '</section>' + recent + '</div>' +
      '<aside class="pf-side"><section class="ua-card"><h2>Management</h2>' + mgmtLine(D, t).replace('lg-mgmt', 'lg-mgmt col') + '</section>' + teamStats + next + leadCard + movesCard + '</aside></div>' +
      '<div id="tm-history"></div></div>';
    if(demo){
      var hbox=document.getElementById('tm-history');if(hbox)hbox.innerHTML='<section class="tm-hist"><span class="tm-k">FRANCHISE HISTORY</span><h2 class="tm-h">'+esc(t.name)+' in the demo</h2><div class="tm-htiles">'+[['Record',R.w+'-'+R.l+'-'+R.otl],['Points',R.pts],['Goals for',R.gf],['Goals against',R.ga],['Games played',R.gp]].map(function(x){return '<div class="tm-ht"><span>'+x[0]+'</span><b>'+x[1]+'</b></div>';}).join('')+'</div><p class="ua-fine">Fictional team history is not combined with the real franchise archive.</p></section>';
    }else franchiseHistory(t,R,s,franchise);
  }

  // franchise history from the imported UHL archive (history.json), with this season on top
  var HIST = null;
  async function franchiseHistory(t, R, s, link) {
    var box = document.getElementById('tm-history'); if (!box) return;
    try { HIST = HIST || await (await fetch('history.json')).json(); } catch (e) { return; }
    if (!box.isConnected) return;
    var key = function (n) { return String(n || '').toLowerCase().replace(/[^a-z]/g, ''); }, me = key(t.name);
    var rows = [], mgmt = [], cups = [], firsts = 0, tot = { gp: 0, w: 0, l: 0, otl: 0, pts: 0, gf: 0, ga: 0, n: 0 };
    HIST.seasons.filter(function (x) { return x.league === 'NHL'; }).forEach(function (se) {
      var team = (se.teams || []).filter(function (x) { return key(x.name) === me; })[0];
      if (!team) return;
      var R0 = (se.stand && se.stand.R) || [], idx = -1;
      R0.forEach(function (r, i) { if (key(r[0]) === me) idx = i; });
      var st = idx >= 0 ? R0[idx] : null;
      var owner = (team.mgmt || []).filter(function (m) { return m[0] === 'Owner'; }).map(function (m) { return m[1]; }).join(', ');
      if (st) { tot.gp += st[1]; tot.w += st[2]; tot.l += st[3]; tot.otl += st[4]; tot.pts += st[5]; tot.gf += st[6]; tot.ga += st[7]; tot.n++; if (idx === 0) firsts++; }
      rows.push({ label: se.label, st: st, finish: st ? (idx + 1) + ' of ' + R0.length : '', owner: owner, folded: team.folded });
      if ((team.mgmt || []).length) mgmt.push([se.label, team.mgmt]);
    });
    (HIST.awards || []).forEach(function (a) { if (a[1] === 'Stanley Cup' && key(a[5]) === me) cups.push('Season ' + a[0]); });
    if (!rows.length) { box.innerHTML = '<section class="tm-hist"><span class="tm-k">FRANCHISE HISTORY</span><h2 class="tm-h">' + esc(t.name) + ' in the UHL</h2><p class="ua-sub">' + esc(s.name || 'This season') + ' is this franchise\'s first in the UHL.</p></section>'; return; }
    var cur = R.gp ? '<tr class="tm-cur"><td><b>' + esc(s.name || 'This season') + '</b> <small>so far</small></td><td class="lg-num">' + R.gp + '</td><td class="lg-num">' + R.w + '</td><td class="lg-num">' + R.l + '</td><td class="lg-num">' + R.otl + '</td><td class="lg-num"><b>' + R.pts + '</b></td><td class="lg-num">' + R.gf + '</td><td class="lg-num">' + R.ga + '</td><td></td><td></td></tr>' : '';
    var tiles = [['All time record', tot.n ? tot.w + '-' + tot.l + '-' + tot.otl : '–', tot.n ? tot.gp + ' games over ' + tot.n + ' season' + (tot.n === 1 ? '' : 's') + ' with standings' : 'No standings on file'],
      ['Points %', tot.gp ? '.' + String(Math.round(tot.pts / (tot.gp * 2) * 1000)).padStart(3, '0') : '–', tot.gp ? tot.gf + ' GF · ' + tot.ga + ' GA' : ''],
      ['Championships', String(cups.length), cups.length ? cups.join(', ') : 'None yet'],
      ['First place finishes', String(firsts), ''],
      ['Seasons in the UHL', String(rows.length + (s.name ? 1 : 0)), rows.map(function (r) { return r.label.replace('Season ', 'S'); }).join(', ') + (s.name ? ', ' + s.name.replace('Season ', 'S') : '')]];
    box.innerHTML = '<section class="tm-hist"><div class="tm-hh"><span><span class="tm-k">FRANCHISE HISTORY</span><h2 class="tm-h">' + esc(t.name) + ' through the years</h2></span><a class="ua-link" href="' + link + '">Record book and full history →</a></div>' +
      '<div class="tm-htiles">' + tiles.map(function (x, i) { return '<div class="tm-ht' + (i === 0 ? ' on' : '') + '"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b>' + (x[2] ? '<small>' + esc(x[2]) + '</small>' : '') + '</div>'; }).join('') + '</div>' +
      '<div class="pf-grid"><section class="ua-card pf-main"><h2>Season by season</h2><div class="lg-tw"><table class="lg-table"><thead><tr><th>Season</th><th class="lg-num">GP</th><th class="lg-num">W</th><th class="lg-num">L</th><th class="lg-num">OTL</th><th class="lg-num">PTS</th><th class="lg-num">GF</th><th class="lg-num">GA</th><th>Finish</th><th>Owner</th></tr></thead><tbody>' + cur +
      rows.slice().reverse().map(function (r) { var x = r.st; return '<tr><td><b>' + esc(r.label) + '</b>' + (r.folded ? ' <small>folded</small>' : '') + '</td>' + (x ? '<td class="lg-num">' + x[1] + '</td><td class="lg-num">' + x[2] + '</td><td class="lg-num">' + x[3] + '</td><td class="lg-num">' + x[4] + '</td><td class="lg-num"><b>' + x[5] + '</b></td><td class="lg-num">' + x[6] + '</td><td class="lg-num">' + x[7] + '</td><td>' + esc(r.finish) + '</td>' : '<td colspan="8"><small>Roster only on file</small></td>') + '<td>' + esc(r.owner || '–') + '</td></tr>'; }).join('') +
      '</tbody></table></div></section><aside class="pf-side"><section class="ua-card"><h2>Management history</h2>' + mgmt.slice().reverse().map(function (m) { return '<div class="tm-mh"><span class="tm-k">' + esc(m[0].toUpperCase()) + '</span>' + m[1].map(function (r) { return '<span><em>' + esc(r[0]) + '</em>' + esc(r[1]) + '</span>'; }).join('') + '</div>'; }).join('') + '</section></aside></div></section>';
  }

  // ---------- Free agents ----------
  function sortPlayerProfiles(a,b,mode) {
    var order=['C','LW','RW','LD','RD','G'];
    var na=(window.UHLLive.displayName(a,a.id,false)).trim(), nb=(window.UHLLive.displayName(b,b.id,false)).trim();
    var name=(na?0:1)-(nb?0:1) || (mode==='za'?-1:1)*na.localeCompare(nb,undefined,{sensitivity:'base',numeric:true});
    if(mode==='pos'){var ap=order.indexOf(a.primary_pos),bp=order.indexOf(b.primary_pos);return (ap<0?99:ap)-(bp<0?99:bp)||name;}
    return name;
  }
  var F = { pos: '', st: '', plat: '', sort: 'pos' };
  async function freeAgentsPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    if (!L.sid) await loadSeasons();
    var s = season();
    if (!s) {
      // Before any season is published, show who has signed up for the open season (no team info yet)
      var op = await sb.from('seasons').select('id, name').eq('signups_open', true).limit(1);
      if (op.data && op.data[0]) s = op.data[0]; else {noSeason(host, 'Free agents');host.insertAdjacentHTML('afterbegin',seasonBar(freeAgentsPage));return;}
    }
    var r=s.is_demo?{data:(await demoGet(demoId(s.id),'sixes')).data.players.filter(function(p){return p.team==null;}).map(function(p){return Object.assign(demoProfile({id:demoId(s.id)},p),{user_id:demoKey(demoId(s.id),p.id),nights:p.availability.map(function(n){return n.toLowerCase();}),status:p.id%2?'draft_eligible':'bidding_eligible'});})}:await sb.rpc('free_agents', { sid: s.id });
    var all = r.data || [];
    var list = all.filter(function (p) { return (!F.pos || p.primary_pos === F.pos || (p.secondary_pos || []).indexOf(F.pos) >= 0) && (!F.st || p.status === F.st) && (!F.plat || p.platform === F.plat); })
      .sort(function(a,b){return sortPlayerProfiles(a,b,F.sort);});
    var counts = {}; all.forEach(function (p) { counts[p.primary_pos] = (counts[p.primary_pos] || 0) + 1; });
    host.innerHTML = (L.seasons.length ? seasonBar(freeAgentsPage) : '') +
      '<div class="pf-tiles">' + POS_ORDER.map(function (p) { return '<button type="button" class="pf-tile lg-ptile" data-pos="' + p + '" aria-pressed="' + (F.pos === p) + '"><span>' + p + '</span><strong>' + (counts[p] || 0) + '</strong><small>available</small></button>'; }).join('') + '</div>' +
      '<section class="ua-card"><div class="ua-status"><h2>' + list.length + ' free agent' + (list.length === 1 ? '' : 's') + (F.pos ? ' at ' + F.pos : '') + '</h2>' +
        '<span class="lg-filters">' + '<select id="fa-sort" aria-label="Sort players"><option value="az"' + (F.sort === 'az' ? ' selected' : '') + '>Name A–Z</option><option value="za"' + (F.sort === 'za' ? ' selected' : '') + '>Name Z–A</option><option value="pos"' + (F.sort === 'pos' ? ' selected' : '') + '>Primary position</option></select>' + '<select id="fa-st" aria-label="Status"><option value="">Draft and bidding</option><option value="draft_eligible"' + (F.st === 'draft_eligible' ? ' selected' : '') + '>Draft eligible</option><option value="bidding_eligible"' + (F.st === 'bidding_eligible' ? ' selected' : '') + '>Bidding eligible</option></select>' +
        '<select id="fa-pl" aria-label="Platform"><option value="">Both platforms</option><option value="xbox"' + (F.plat === 'xbox' ? ' selected' : '') + '>Xbox</option><option value="playstation"' + (F.plat === 'playstation' ? ' selected' : '') + '>PlayStation</option></select></span></div>' +
        (list.length ? '<div class="lg-tw"><table class="lg-table"><thead><tr><th>Player</th><th>Pos</th><th>Platform</th><th>Nights</th><th>Status</th></tr></thead><tbody>' + list.map(function (p) {
          return '<tr><td>' + who({ id: p.user_id, gamertag: p.gamertag, avatar_url: p.avatar_url }, p.user_id) + '</td><td><b class="ua-pos">' + esc(p.primary_pos || '?') + '</b>' + ((p.secondary_pos || []).length ? ' <small class="lg-sec">' + esc(p.secondary_pos.join(' ')) + '</small>' : '') + '</td><td>' + (p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PS' : '') + '</td><td><small>' + esc((p.nights || []).map(function (n) { return n.charAt(0).toUpperCase() + n.slice(1); }).join(' ')) + '</small></td><td><span class="ua-badge' + (p.status === 'draft_eligible' ? '' : ' off') + '">' + (p.status === 'draft_eligible' ? 'DRAFT' : 'BIDDING') + '</span></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="ua-sub" style="margin:0">' + (all.length ? 'No one matches those filters.' : 'No free agents yet. Players show here once staff mark their signup draft or bidding eligible.') + '</p>') + '</section>';
    host.querySelectorAll('[data-pos]').forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-pos'); F.pos = F.pos === p ? '' : p; freeAgentsPage(); }; });
    var fs = document.getElementById('fa-sort'); if(fs) fs.onchange=function(){F.sort=fs.value;freeAgentsPage();};
    var st = document.getElementById('fa-st'); if (st) st.onchange = function () { F.st = st.value; freeAgentsPage(); };
    var pl = document.getElementById('fa-pl'); if (pl) pl.onchange = function () { F.plat = pl.value; freeAgentsPage(); };
  }

  // ---------- Transactions ----------
  var X = { kind: '' };
  var KIND = { roster: ['ROSTER', '#5BB4F0'], contract: ['CONTRACT', '#E2B33C'], management: ['MANAGEMENT', '#E2B33C'], trade: ['TRADE', '#E8A33D'], draft: ['DRAFT', '#5DD39E'], bid: ['BIDDING', '#E2B33C'], waiver: ['WAIVERS', '#93A9C4'] };
  // logos for the teams named in a move (two for trades), in the order they're mentioned
  function moveLogos(detail, names) {
    var hits = [];
    names.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (n) { var i = detail.indexOf(n); if (i >= 0 && !hits.some(function (h) { return i >= h[0] && i < h[0] + h[1].length; })) hits.push([i, n]); });
    hits.sort(function (a, b) { return a[0] - b[0]; });
    return window.UHLLogo && hits.length ? '<span class="lg-mvl">' + hits.slice(0, 2).map(function (h) { return '<span class="lg-logo" title="' + esc(h[1]) + '">' + window.UHLLogo(h[1], 22) + '</span>'; }).join('') + '</span>' : '<span class="lg-mvl"></span>';
  }
  window.UHLMoveLogos = moveLogos;

  async function transactionsPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    if (!L.sid) await loadSeasons();
    var s = season();
    if (!s) {noSeason(host, 'Transactions');host.insertAdjacentHTML('afterbegin',seasonBar(transactionsPage));return;}
    var rr;if(s.is_demo){var d=await demoGet(demoId(s.id),'sixes');rr=[{data:d.data.transactions.slice().reverse().map(function(t){return Object.assign({},t,{kind:'roster'});})},{data:d.data.teams}];}else rr = await Promise.all([sb.rpc('transactions_feed', { sid: s.id, lim: 500 }), sb.from('teams').select('name').eq('season_id', s.id)]);
    var r = rr[0], names = (rr[1].data || []).map(function (t) { return t.name; });
    var all = r.data || [], list = all.filter(function (x) { return !X.kind || x.kind === X.kind; });
    var byDay = [];
    list.forEach(function (x) { var d = new Date(x.at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); var g = byDay[byDay.length - 1]; if (!g || g.d !== d) { g = { d: d, rows: [] }; byDay.push(g); } g.rows.push(x); });
    host.innerHTML = seasonBar(transactionsPage) +
      '<div class="lg-kinds">' + [['', 'Everything']].concat(Object.keys(KIND).map(function (k) { return [k, KIND[k][0].charAt(0) + KIND[k][0].slice(1).toLowerCase()]; })).map(function (k) { return '<button type="button" data-k="' + k[0] + '" aria-pressed="' + (X.kind === k[0]) + '">' + esc(k[1]) + '</button>'; }).join('') + '</div>' +
      '<section class="ua-card">' + (byDay.length ? byDay.map(function (g) {
        return '<div class="pf-grp"><span class="pf-gh">' + esc(g.d.toUpperCase()) + '</span>' + g.rows.map(function (x) { var k = KIND[x.kind] || [x.kind.toUpperCase(), '#5BB4F0'];
          return '<div class="pf-row lg-txrow"><em style="color:' + k[1] + '">' + k[0] + '</em>' + moveLogos(x.detail, names) + '<span><strong>' + esc(x.detail) + '</strong></span><time>' + window.UHLTime.time(x.at) + '</time></div>'; }).join('') + '</div>';
      }).join('') : '<p class="ua-sub" style="margin:0">' + (s.published ? 'No transactions yet.' : esc(s.name) + ' isn\'t published, so its transactions stay hidden. Tick Published in the Season creator to preview them.') + '</p>') + '</section>';
    host.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { X.kind = b.getAttribute('data-k'); transactionsPage(); }; });
  }

  // ---------- Draft board ----------
  var DB = { timer: null };
  async function draftPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    if (!L.sid) await loadSeasons();
    var s = season();
    if (!s) { host.innerHTML = '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · NHL</span><h1>Draft board</h1></span></div>'; var box = document.createElement('div'); host.appendChild(box); noSeason(box, 'The draft board and picks');host.insertAdjacentHTML('afterbegin',seasonBar(draftPage));return; }
    if(s.is_demo){host.innerHTML=seasonBar(draftPage)+'<section class="ua-card"><h2>Demo draft</h2><p class="ua-sub">Draft operations are not connected to fictional records. Select a normal test season to test the draft.</p></section>';return;}
    var dr = await sb.from('drafts').select('*').eq('season_id', s.id).order('id', { ascending: false }).limit(1);
    var d = (dr.data || [])[0];
    var tr = await sb.from('teams').select('id, name, abbr').eq('season_id', s.id); var by = {}; (tr.data || []).forEach(function (t) { by[t.id] = t; });
    var picks = [];
    if (d) { var pr = await sb.from('draft_picks').select('*, profiles!draft_picks_user_id_fkey(id, gamertag, primary_pos, avatar_url, discord_name)').eq('draft_id', d.id).order('overall'); picks = pr.data || []; await loadCareers(picks.map(function (p) { return p.user_id; }).filter(Boolean)); }
    var head = '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · NHL · ' + esc(s.name.toUpperCase()) + '</span><h1>' + (d ? esc(d.name) : 'Draft board') + '</h1><span class="rc-sub">' + (d ? (d.status === 'live' ? 'Live now. This board updates on its own.' : d.status === 'paused' ? 'Paused by staff.' : d.status === 'done' ? 'Complete.' : 'The order is set. Picks show here on draft night.') : 'The draft order shows here once staff set it.') + '</span></span>' + (d ? '<span class="ua-badge' + (d.status === 'live' ? '' : ' off') + ' db-st">' + (d.status === 'setup' ? 'UPCOMING' : d.status.toUpperCase()) + '</span>' : '') + '</div>';
    if (!d) { host.innerHTML = seasonBar(draftPage) + head + '<section class="ua-card"><p class="ua-sub" style="margin:0">Draft eligible players are on <a class="ua-link" href="freeagents.html">Free agents</a>.</p></section>'; return; }
    var cur = picks.filter(function (p) { return p.overall === d.current_overall; })[0], ct = cur ? by[cur.team_id] || {} : {};
    var last = picks.filter(function (p) { return p.user_id; }).sort(function (a, b) { return new Date(b.picked_at) - new Date(a.picked_at); })[0];
    var rounds = {}; picks.forEach(function (p) { (rounds[p.round] = rounds[p.round] || []).push(p); });
    host.innerHTML = seasonBar(draftPage) + head +
      ((cur && d.status !== 'done') || last ? '<div class="db-now">' + (cur && d.status !== 'done' ? '<div class="db-clock">' + logo(ct.name, 52) + '<span><span class="ua-lbl">ON THE CLOCK</span><strong>' + esc(ct.name || '') + '</strong><small>Round ' + cur.round + ', pick ' + cur.pick + ' · ' + cur.overall + ' overall</small></span></div>' : '') +
        (last ? '<div class="db-last"><span class="ua-lbl">LAST PICK</span><strong><a href="' + playerHref(last.user_id) + '">' + esc(window.UHLLive.displayName(last.profiles,last.user_id,false)) + '</a></strong><small>' + esc((last.profiles || {}).primary_pos || '') + ' to the ' + esc((by[last.team_id] || {}).name || '') + ' · ' + last.overall + ' overall</small></div>' : '') + '</div>' : '') +
      '<div class="db-grid">' + Object.keys(rounds).map(function (r) {
        return '<section class="db-round"><span class="db-rh">ROUND ' + r + '</span>' + rounds[r].map(function (p) { var t = by[p.team_id] || {}, pl = p.profiles;
          return '<div class="db-pick' + (cur && p.overall === cur.overall && d.status !== 'done' ? ' now' : '') + (pl ? ' done' : '') + '"><b>' + p.overall + '</b>' + logo(t.name, 22) + '<span class="db-who">' + (pl ? '<a href="' + playerHref(p.user_id) + '">' + esc(pl.gamertag) + '</a><small>' + esc(pl.primary_pos || '') + ' · ' + esc(t.abbr || '') + '</small>' : '<span>' + esc(t.name || '') + '</span><small>' + (p.original_team_id && p.original_team_id !== p.team_id ? 'via ' + esc((by[p.original_team_id] || {}).abbr || '') : (cur && p.overall === cur.overall && d.status !== 'done' ? 'On the clock' : '')) + '</small>') + '</span></div>'; }).join('') + '</section>';
      }).join('') + '</div>';
    clearTimeout(DB.timer);
    if (d.status === 'live' || d.status === 'paused') DB.timer = setTimeout(function () { if (U.page() === 'draft.html') draftPage(); }, document.hidden ? 30000 : 10000);
  }

  // ---------- Season timeline ----------
  function defaultTimeline(s) {
    return [
      { label: 'Signups open', date: '2026-11-30', note: 'Sign up on My account with your Discord.', done: true },
      { label: 'Management and staff applications close', date: '2026-12-31', note: 'Apply to own, GM or join the staff.' },
      { label: 'Owners and GMs announced', date: '', note: '' },
      { label: 'Entry draft', date: '', note: 'Watch it live on the draft board.' },
      { label: 'Free agent bidding', date: '', note: 'For players not taken in the draft.' },
      { label: 'Puck drop', date: s && s.start_date ? s.start_date : '2027-01-27', note: 'Wednesday, Thursday and Friday at 9:00, 9:30 and 10:00 PM ET.' },
      { label: 'Trade deadline', date: '', note: '' },
      { label: 'Playoffs begin', date: '', note: '' }
    ];
  }
  window.UHLDefaultTimeline = defaultTimeline;
  async function timelinePage() {
    var host = U.appHost();
    var r = await sb.from('seasons').select('id, name, is_test, published, signups_open, start_date, settings, created_at').order('created_at', { ascending: false });
    var all = (r.data || []).filter(function (s) { return !s.is_test || U.role; });
    if (!all.length) { host.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">No season yet.</p></section>'; return; }
    var want = null; try { want = sessionStorage.getItem('uhl-tl-season'); } catch (e) {}
    var s = all.filter(function (x) { return x.id === want; })[0] || all.filter(function (x) { return !x.is_test && x.signups_open; })[0] || all.filter(function (x) { return !x.is_test; })[0] || all[0];
    var items = (s.settings && Array.isArray(s.settings.timeline) && s.settings.timeline.length) ? s.settings.timeline : defaultTimeline(s);
    var today = new Date().toISOString().slice(0, 10);
    var fmt = function (d) { return new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }); };
    var nextIdx = -1; items.forEach(function (it, i) { if (nextIdx < 0 && !it.done && (!it.date || it.date >= today)) nextIdx = i; });
    host.innerHTML = (all.length > 1 ? '<div class="lg-sbar"><label class="lg-sw"><span>Season</span><select id="tl-season" aria-label="Season">' + all.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === s.id ? ' selected' : '') + '>' + (x.is_test ? 'TEST · ' : '') + esc(x.name) + '</option>'; }).join('') + '</select></label></div>' : '') +
      '<section class="ua-card tl-card"><div class="ua-status"><h2>' + esc(s.name) + '</h2><a class="ua-link" href="https://discord.gg/fSBU8FTW59" target="_blank" rel="noopener" style="margin-left:auto">Announcements in the Discord</a></div><ol class="tl">' + items.map(function (it, i) {
        var done = it.done || (it.date && it.date < today), next = i === nextIdx;
        return '<li class="' + (done ? 'done' : next ? 'next' : '') + '"><span class="tl-dot" aria-hidden="true"></span><div class="tl-body"><span class="tl-date">' + (it.date ? esc(fmt(it.date)) : 'To be announced') + (done ? ' · done' : next ? ' · up next' : '') + '</span><strong>' + esc(it.label) + '</strong>' + (it.note ? '<small>' + esc(it.note) + '</small>' : '') + '</div></li>';
      }).join('') + '</ol><p class="ua-fine" style="margin:0">Dates can move. Staff update this page as things are set.</p></section>';
    var sel = document.getElementById('tl-season'); if (sel) sel.onchange = function () { try { sessionStorage.setItem('uhl-tl-season', sel.value); } catch (e) {} timelinePage(); };
  }

  window.UHLLeague = { L: L, loadSeasons: loadSeasons, season: season, seasonBar: seasonBar, noSeason: noSeason, who: who, logo: logo, loadCareers: loadCareers, playerHref: playerHref };
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['timeline.html'] = timelinePage;
  window.UHLPages['draft.html'] = draftPage;
  window.UHLPages['rosters.html'] = rostersPage;
  window.UHLPages['team.html'] = teamPage;
  window.UHLPages['freeagents.html'] = freeAgentsPage;
  window.UHLPages['transactions.html'] = transactionsPage;
})();
