/* Isolated staff-only demo seasons. No production RPC calls or real identities. */
(function(){
'use strict';
var U=window.UHLLive;if(!U||!U.sb)return;
var esc=U.esc,sb=U.sb;
var states={};
function card(title,body){return '<section class="ua-card"><h2>'+esc(title)+'</h2>'+body+'</section>';}
function table(headers,rows){return '<div style="overflow-x:auto"><table class="plg-table" style="width:100%;border-collapse:collapse;text-align:left"><thead><tr>'+headers.map(function(x){return '<th style="padding:8px;border-bottom:1px solid #70809055">'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){return '<tr>'+row.map(function(x){return '<td style="padding:8px;border-bottom:1px solid #70809033">'+x+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
function e(v){return esc(v==null?'—':String(v));}
function opt(v,label,sel){return '<option value="'+e(v)+'"'+(String(v)===String(sel)?' selected':'')+'>'+e(label)+'</option>';}
function button(label,action,id){return '<button type="button" class="ua-btn ghost small" data-demo="'+e(action)+'" data-id="'+e(id)+'">'+e(label)+'</button>';}
function money(n){return n==null?'—':'$'+Number(n).toLocaleString('en-US');}
function playerName(p){return button(p.name,'profile',p.id);}
function avatar(p){var cols=['#2D6086','#567D46','#7752A8','#AD6A35','#476478'];return '<span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;border-radius:50%;height:34px;width:34px;background:'+cols[(p.template-1)%5]+';color:white;font-weight:bold">'+e(p.name.slice(0,2).toUpperCase())+'</span>';}
function logo(t,kind){return kind==='sixes'&&window.UHLLogo?window.UHLLogo(t.name,36):'<span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;background:'+(/^#[0-9a-f]{6}$/i.test(t.color)?t.color:'#476478')+';color:#fff;font-size:13px;font-weight:bold;border-radius:8px;width:40px;height:40px">'+e(t.abbr)+'</span>';}
async function rpc(name,args){var r=await sb.rpc(name,args||{});if(r.error)throw Error(r.error.message);return r.data;}
function compute(data){
 var teams={},players={};
 data.teams.forEach(function(t){teams[t.id]={gp:0,w:0,l:0,gf:0,ga:0,pts:0};});
 data.players.forEach(function(p){players[p.id]={gp:0,g:0,a:0,p:0,shots:0,ggp:0,sa:0,ga:0,saves:0,w:0};});
 data.games.forEach(function(g){
  if(g.home_score==null||g.away_score==null)return;
  [[g.home,g.home_score,g.away_score],[g.away,g.away_score,g.home_score]].forEach(function(x){var t=teams[x[0]];if(!t)return;t.gp++;t.gf+=x[1];t.ga+=x[2];if(x[1]>x[2]){t.w++;t.pts+=2;}else t.l++;});
  (g.box||[]).forEach(function(b){var p=players[b.player];if(!p)return;p.gp++;if(b.position==='G'){p.ggp++;p.sa+=b.sa;p.ga+=b.ga;p.saves+=b.saves;p.w+=b.win;}else{p.g+=b.goals;p.a+=b.assists;p.p+=b.goals+b.assists;p.shots+=b.shots;}});
 });
 return {teams:teams,players:players};
}
window.UHLDemoCompute=compute;
window.UHLDemoOpen=function(host,kind){
 if(!host)return;
 var s=states[kind]||(states[kind]={id:null,tab:'rosters',team:null,player:null,query:'',list:[],current:null,msg:'',err:''});
 function paint(){
  if(!host.isConnected)return;
  var h='<section class="ua-card"><div class="ua-note"><strong>STAFF DEMO ONLY</strong> · Fictional accounts, teams, stats and transactions. This is an isolated recording sandbox, not a live season or an end-to-end test of the normal league transaction engine.</div><form id="demo-create" class="ua-appform"><label class="ua-field">Demo name<input name="name" maxlength="80" required value="'+(kind==='plg'?'Pro League Demo':'UHL Sixes Demo')+'"></label><label class="ua-inline"><input name="populate" type="checkbox" checked> Generate four teams, rosters and games (unchecked: 60 free agents only)</label><button class="ua-btn" type="submit">Create populated demo</button></form>';
  if(s.list.length)h+='<label class="ua-field">Saved demos<select id="demo-select">'+s.list.map(function(d){return opt(d.id,d.name,s.id);}).join('')+'</select></label>';
  if(s.msg||s.err)h+='<div role="status" class="ua-note'+(s.err?' bad':'')+'">'+e(s.err||s.msg)+'</div>';
  h+='</section>';
  if(!s.current){host.innerHTML=h;wire();return;}
  var d=s.current.data,calc=compute(d),teams=d.teams,players=d.players,fa=players.filter(function(p){return p.team==null;});
  function teamName(id){var t=teams.find(function(t){return t.id===id;});return t?t.name:'Free agent';}
  function byQuery(p){return !s.query||[p.name,p.pos,p.platform].join(' ').toLowerCase().includes(s.query.toLowerCase());}
  h+=card(s.current.name,'<div class="ua-actions"><a class="ua-btn" href="'+(kind==='plg'?'proleague.html?view=rosters&event=demo-':'rosters.html?season=demo-')+s.current.id+'">Preview on league website</a>'+(kind==='sixes'?'<a class="ua-btn ghost" href="manager.html?season=demo-'+s.current.id+'#lineups">Set demo lineups</a><a class="ua-btn ghost" href="lineups.html?season=demo-'+s.current.id+'">Player availability</a>':'')+'</div><p class="ua-sub">'+players.length+' fictional players · '+teams.length+' teams · '+fa.length+' free agents · '+d.games.length+' games</p><div class="ua-actions">'+[['rosters','Rosters'],['free','Free agents'],['standings','Standings'],['schedule','Schedule'],['stats','Stats'],['profiles','Player profiles'],['tx','Transactions']].map(function(t){return '<button type="button" class="ua-btn'+(s.tab===t[0]?'':' ghost')+'" data-tab="'+t[0]+'">'+e(t[1])+'</button>';}).join('')+'</div><div class="ua-actions"><button class="ua-btn ghost small" id="demo-delete" type="button">Delete this demo</button></div>');
  if(s.tab==='rosters'){
   if(!teams.length)h+=card('Rosters','<p class="ua-sub">Players only demo. Create another demo with team population enabled.</p>');
   else {
    if(!teams.some(function(t){return t.id===s.team;}))s.team=teams[0].id;
    var team=teams.find(function(t){return t.id===s.team;}),roster=players.filter(function(p){return p.team===team.id;});
    h+=card('Manage a demo team','<label class="ua-field">Select team<select id="demo-team">'+teams.map(function(t){return opt(t.id,t.name,s.team);}).join('')+'</select></label><div style="display:flex;gap:12px;align-items:center">'+logo(team,kind)+'<strong>'+e(team.name)+'</strong><span>'+roster.length+' players</span></div>'+
      (kind==='sixes'?'<p class="ua-sub">Sample cap used: '+money(roster.reduce(function(sum,p){return sum+(p.contract||0);},0))+'</p>':'')+
      table(['Player','Position','Role'].concat(kind==='sixes'?['Contract']:[]).concat(['Action']),roster.map(function(p){return [playerName(p),e(p.pos),e(p.role)].concat(kind==='sixes'?[money(p.contract)]:[]).concat([p.role==='player'?button('Release','release',p.id):'—']);}))+
      (fa.length?'<form id="demo-sign" class="ua-appform"><label class="ua-field">Sign a fictional free agent<select name="player">'+fa.map(function(p){return opt(p.id,p.name+' · '+p.pos);}).join('')+'</select></label><button class="ua-btn" type="submit">Simulate signing</button></form>':''));
   }
  }
  if(s.tab==='free'||s.tab==='profiles'){
   h+=card(s.tab==='free'?'Free agent pool':'Player directory','<label class="ua-field">Find a dummy player<input type="search" id="demo-search" value="'+e(s.query)+'" placeholder="Gamertag or position"></label>'+
    table(['Player','Platform','Position','Team'],(s.tab==='free'?fa:players).filter(byQuery).map(function(p){return [playerName(p),e(p.platform),e(p.pos),e(teamName(p.team))];})));
  }
  if(s.tab==='standings')h+=card('Standings',table(['Team','GP','W','L','GF','GA','PTS'],teams.slice().sort(function(a,b){var x=calc.teams[a.id],y=calc.teams[b.id];return y.pts-x.pts||(y.gf-y.ga)-(x.gf-x.ga);}).map(function(t){var x=calc.teams[t.id];return [logo(t,kind)+' '+e(t.name),e(x.gp),e(x.w),e(x.l),e(x.gf),e(x.ga),e(x.pts)];})));
  if(s.tab==='schedule')h+=card('Schedule and results',table(['Game','Date','Away','Home','Result'],d.games.map(function(g){return [e(g.id),e(new Date(g.date).toLocaleString()),e(teamName(g.away)),e(teamName(g.home)),g.home_score==null?'<form data-demo-score="'+g.id+'" style="display:flex;align-items:center;gap:5px"><input type="number" min="0" max="20" required name="away" aria-label="Away score" style="width:60px"><span>–</span><input type="number" min="0" max="20" required name="home" aria-label="Home score" style="width:60px"><button class="ua-btn small" type="submit">Final</button></form>':e(g.away_score+' – '+g.home_score)+' '+button('Box score','box',g.id)];})));
  if(s.tab==='stats'){
   var sk=players.filter(function(p){return calc.players[p.id].gp-calc.players[p.id].ggp>0;}).sort(function(a,b){return calc.players[b.id].p-calc.players[a.id].p;});
   var gl=players.filter(function(p){return calc.players[p.id].ggp>0;}).sort(function(a,b){return calc.players[b.id].w-calc.players[a.id].w;});
   h+=card('Skaters',table(['Player','GP','G','A','PTS','SOG'],sk.map(function(p){var x=calc.players[p.id];return [playerName(p),e(x.gp-x.ggp),e(x.g),e(x.a),e(x.p),e(x.shots)];})))+
    card('Goalies',table(['Player','GP','W','SA','GA','SV%'],gl.map(function(p){var x=calc.players[p.id];return [playerName(p),e(x.ggp),e(x.w),e(x.sa),e(x.ga),e(x.sa?(100*x.saves/x.sa).toFixed(1)+'%':'—')];})));
  }
  if(s.tab==='tx')h+=card('Simulated transactions',table(['Date','Type','Detail'],d.transactions.slice().reverse().map(function(t){return [e(new Date(t.at).toLocaleString()),e(t.kind),e(t.detail)];})));
  if(s.player!=null){
   var p=players.find(function(x){return x.id===s.player;});
   if(p){var x=calc.players[p.id];h+=card('Dummy player profile', '<div style="display:flex;gap:12px;align-items:center">'+avatar(p)+'<h3>'+e(p.name)+'</h3>'+button('Close','close','')+'</div><p>'+e(p.platform)+' · '+e(p.pos)+' / '+e(p.secondary)+' · '+e(teamName(p.team))+'</p><p class="ua-sub">'+e(p.timezone)+' · '+e(p.availability.join(', '))+'</p>'+table(['Sample career GP','Sample career points','Demo event GP','Demo event points'],[[e(p.career_gp),e(p.career_points),e(x.gp),e(x.p)]])+table(['Game','Team at time of game','Position','G','A','Saves'],d.games.flatMap(function(g){return (g.box||[]).filter(function(b){return b.player===p.id;}).map(function(b){return [e(g.id),e(teamName(b.team)),e(b.position),e(b.goals),e(b.assists),e(b.saves)];});}))); }
  }
  if(s.box!=null){var g=d.games.find(function(x){return x.id===s.box;});if(g)h+=card('Game '+g.id+' box score',button('Close','closebox','')+table(['Player','Team','Pos','G','A','Saves'],g.box.map(function(b){var p=players.find(function(x){return x.id===b.player;});return [p?playerName(p):'—',e(teamName(b.team)),e(b.position),e(b.goals),e(b.assists),e(b.saves)];})));}
  host.innerHTML=h;wire();
 }
 async function load(){
  s.list=await rpc('uhl_demo_list',{p_league:kind})||[];
  if(!s.list.some(function(x){return String(x.id)===String(s.id);}))s.id=s.list.length?s.list[0].id:null;
  s.current=s.id?await rpc('uhl_demo_get',{p_id:s.id}):null;
 }
 async function perform(fn,msg){
  s.msg='';s.err='';
  try{await fn();await load();s.msg=msg||'Saved.';}catch(err){s.err=err.message||String(err);}
  paint();
 }
 function wire(){
  var f=host.querySelector('#demo-create');if(f)f.onsubmit=function(ev){ev.preventDefault();f.querySelector('button').disabled=true;perform(async function(){s.id=await rpc('uhl_demo_create',{p_league:kind,p_name:f.elements.name.value,p_populate:f.elements.populate.checked});s.player=null;s.box=null;s.team=null;s.query='';},'Demo created.');};
  var pick=host.querySelector('#demo-select');if(pick)pick.onchange=function(){s.id=Number(pick.value);s.player=null;s.box=null;s.team=null;s.query='';perform(async function(){},'Demo selected.');};
  host.querySelectorAll('[data-tab]').forEach(function(b){b.onclick=function(){s.tab=b.dataset.tab;s.player=null;s.box=null;s.query='';paint();};});
  var del=host.querySelector('#demo-delete');if(del)del.onclick=function(){if(confirm('Delete this fictional demo and all of its fixtures?'))perform(async function(){await rpc('uhl_demo_delete',{p_id:s.id});s.id=null;s.player=null;s.box=null;},'Demo deleted.');};
  var team=host.querySelector('#demo-team');if(team)team.onchange=function(){s.team=Number(team.value);paint();};
  var q=host.querySelector('#demo-search');if(q)q.oninput=function(){s.query=q.value;paint();var n=host.querySelector('#demo-search');n.focus();n.setSelectionRange(n.value.length,n.value.length);};
  var sign=host.querySelector('#demo-sign');if(sign)sign.onsubmit=function(ev){ev.preventDefault();perform(function(){return rpc('uhl_demo_move',{p_id:s.id,p_player:Number(sign.elements.player.value),p_team:s.team});},'Demo signing complete.');};
  host.querySelectorAll('[data-demo-score]').forEach(function(f){f.onsubmit=function(ev){ev.preventDefault();perform(function(){return rpc('uhl_demo_score',{p_id:s.id,p_game:Number(f.dataset.demoScore),p_home:Number(f.elements.home.value),p_away:Number(f.elements.away.value)});},'Demo result saved.');};});
  host.querySelectorAll('[data-demo]').forEach(function(b){b.onclick=function(){var id=Number(b.dataset.id);switch(b.dataset.demo){case 'profile':location.href='profile.html'+(kind==='plg'?'?league=pro':'')+'#demo-'+s.current.id+'-'+id;break;case 'close':s.player=null;paint();break;case 'box':location.href='game.html?'+(kind==='plg'?'league=pro&':'')+'id=demo-'+s.current.id+'-'+id;break;case 'closebox':s.box=null;paint();break;case 'release':if(confirm('Release this fictional player?'))perform(function(){return rpc('uhl_demo_move',{p_id:s.id,p_player:id,p_team:null});},'Demo release complete.');break;}};});
 }
 host.innerHTML=card('Demo seasons','Loading staff-only demos…');
 load().then(paint).catch(function(err){s.err=err.message||String(err);paint();});
};
})();