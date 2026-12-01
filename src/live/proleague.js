/* UHL Pro League — isolated self-service open-roster events. */
(function(){
'use strict';
var U=window.UHLLive;if(!U||!U.sb)return;
var sb=U.sb,esc=U.esc,staffPage=U.page()==='proleague-staff.html',BRAND='UHL Pro League';
if(!staffPage&&U.page()!=='proleague.html')return;
var E=[],V=null,access=null,staffRows=[],staffResults=[],selected=null,notice='',error=false,host;
var positions=['C','LW','RW','LD','RD','G'];
var days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
function date(x){return new Date(x).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});}
function tz(z){return {'America/Toronto':'ET','America/Vancouver':'PT','America/Chicago':'CT'}[z]||z;}
function time(t){var a=t.split(':'),h=Number(a[0]);return (h%12||12)+':'+a[1]+(h>=12?' PM':' AM');}
function field(n,html){return '<label class="ua-field"><span class="plg-label">'+esc(n)+'</span>'+html+'</label>';}
function card(title,html){return '<section class="ua-card"><h2>'+esc(title)+'</h2>'+html+'</section>';}
function badge(s){return '<span class="plg-status">'+esc(s.replace(/_/g,' '))+'</span>';}
function button(label,action,value,ghost){return '<button class="ua-btn'+(ghost?' ghost':'')+'" type="button" data-plg="'+action+'" data-value="'+esc(value==null?'':value)+'">'+esc(label)+'</button>';}
function opt(list,value){return list.map(function(x){return '<option value="'+esc(x[0])+'"'+(String(x[0])===String(value)?' selected':'')+'>'+esc(x[1])+'</option>';}).join('');}
function pos(value){return '<select name="position" required><option value="">Select position</option>'+opt(positions.map(function(p){return [p,p];}),value)+'</select>';}
function profile(p){return '<a class="ua-link" href="profile.html#'+encodeURIComponent(p.id)+'">'+esc(p.name)+'</a>';}
function crest(t){if(t.logo_path){var src=sb.storage.from('plg-logos').getPublicUrl(t.logo_path).data.publicUrl;return '<img class="plg-crest" src="'+esc(src)+'" alt="" loading="lazy">';}return '<div class="plg-crest plg-placeholder">'+esc(t.abbr||'PL')+'</div>';}
function headline(){return '<section class="plg-hero"><div><span class="plg-k">UNITED HOCKEY LEAGUE · OPEN ROSTER COMPETITION</span><h1>'+BRAND+(staffPage?' Staff':'')+'</h1><p>'+(staffPage?'Event operations, registration, roster readiness and staff access.':'Build your own team. Recruit your roster. Compete for prizes in planned 6v6 esports events.')+'</p>'+(!staffPage&&!V?'<div class="plg-launch"><strong>6V6 ESPORTS · COMING SOON</strong><span class="plg-prize-title">Buy-in &amp; Prize Pool Events</span><span>Target game nights: Mondays and Tuesdays · 9:00 PM ET</span></div>':'')+'<div class="plg-pills"><span>Custom teams</span><span>Direct roster offers</span><span>No salary cap</span></div></div><div class="plg-mark"><img src="proleague-logo.webp" alt="UHL Pro League" width="220" height="220" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden>PL</span></div></section><nav class="plg-nav"><a href="proleague.html"'+(!staffPage?' aria-current="page"':'')+'>Pro League</a>'+(access?'<a href="proleague-staff.html"'+(staffPage?' aria-current="page"':'')+'>Pro League Staff</a>':'')+'<a href="index.html">UHL home</a></nav>';}
async function rpc(name,args){var r=await sb.rpc(name,args||{});if(r.error)throw Error(r.error.message);return r.data;}
async function refresh(){
 try{
 access=U.user?await rpc('plg_staff_access'):null;
 E=await rpc('plg_list')||[];
 if(!staffPage)E=E.filter(function(e){return e.status!=='draft';});
 if(!E.some(function(e){return String(e.id)===String(selected);}))selected=E.length?E[0].id:null;
 V=selected?await rpc('plg_view',{p_event:Number(selected)}):null;
 if(staffPage&&access==='admin')staffRows=await rpc('plg_staff_list')||[];
 }catch(e){notice=e.message;error=true;}
 render();
}
function eventSelect(){return E.length?field('Event','<select id="plg-event">'+opt(E.map(function(e){return [e.id,e.name+' · '+e.status];}),selected)+'</select>'):'';}
function status(e){return e.status==='open'&&Date.now()>=Date.parse(e.registration_deadline)?'deadline reached':e.status;}
function available(e){return e.status==='open'&&Date.now()<Date.parse(e.registration_deadline);}
function overview(){
 if(!V)return card('How Pro League works','<h3>Bring your own club. Build your own roster.</h3><p class="ua-sub">Planned team buy-ins and cash prize pools, with prize distribution to winning team owners. Entry fees, prize amounts and the first event date are to be announced. Registration is closed; paid events are subject to approval.</p><div class="plg-feature"><div><b>01</b><strong>Create your team</strong><span>Choose a name, club and logo.</span></div><div><b>02</b><strong>Recruit players</strong><span>Send management and roster offers.</span></div><div><b>03</b><strong>Compete</strong><span>Ready teams advance to the schedule.</span></div></div>');
 var e=V.event,open=available(e);
 return card(e.name,'<div class="plg-row">'+badge(status(e))+'<span class="ua-fine">Registration deadline: '+esc(date(e.registration_deadline))+'</span></div><div class="plg-feature"><div><b>'+V.team_count+' / '+e.team_limit+'</b><span>Teams</span></div><div><b>'+V.player_count+'</b><span>Registered players</span></div><div><b>'+e.roster_min+'–'+e.roster_max+'</b><span>Roster size</span></div></div><p class="ua-sub">'+esc(e.game_days.map(function(d){return days[d-1];}).join(' / '))+' · '+esc(time(e.game_time))+' '+esc(tz(e.timezone))+' · No salaries or contracts.</p>'+
 (open&&!U.user?U.loginCard('Register for this event','Log in with Discord to join Pro League.'):open&&U.user&&!V.registered?'<form id="plg-join" class="ua-appform">'+field('Event position',pos((U.profile||{}).primary_pos))+'<button class="ua-btn" type="submit">Register for event</button><p class="ua-fine">Your existing UHL account is used. This does not register you for NHL or AHL.</p></form>':V.registered?'<p class="ua-fine">You are registered for this event.</p>':'<p class="ua-fine">Registration is not open.</p>')+
 (open&&V.registered&&!V.my_team?button('Create my team','create',''):''));
}
function teamCard(t,manage){var e=V.event,open=available(e),mine=String(t.id)===String(V.my_team),owner=mine&&V.my_role==='owner',mg=mine&&['owner','gm','agm'].includes(V.my_role);var ready=t.status!=='draft'&&t.roster.length>=e.roster_min;
 var html='<div class="plg-teamhead">'+crest(t)+'<div><h3>'+esc(t.name||'Your new team')+'</h3><p class="ua-sub">'+esc(t.club_name||'EA club name required')+'</p></div>'+badge(t.status)+'</div><div class="plg-progress"><i style="width:'+Math.min(100,t.roster.length/e.roster_min*100)+'%"></i></div><p class="ua-fine">'+t.roster.length+' / '+e.roster_min+' required · '+(ready?'Minimum reached':'Not yet ready')+'</p>'+
 t.roster.map(function(p){return '<div class="plg-row plg-person"><span>'+profile(p)+' <small>'+esc(p.pos||'')+'</small></span><span>'+esc(p.role.toUpperCase())+'</span>'+(manage&&owner&&open&&p.role!=='owner'?button('Release','release',p.id,true):'')+'</div>';}).join('');
 if(manage&&owner&&open)html+='<form id="plg-team-form" class="ua-appform">'+field('Team name','<input type="text" name="name" required maxlength="60" value="'+esc(t.name||'')+'">')+field('Abbreviation','<input type="text" name="abbr" required minlength="2" maxlength="4" value="'+esc(t.abbr||'')+'">')+field('EA club name (required)','<input type="text" name="club" required maxlength="60" value="'+esc(t.club_name||'')+'">')+field('Optional logo (PNG, JPEG or WebP, maximum 2 MB)','<input type="file" name="logo" accept="image/png,image/jpeg,image/webp">')+'<button class="ua-btn" type="submit">Save team details</button></form>';
 if(manage&&mg&&open&&t.status==='ready')html+='<form id="plg-offer" class="ua-appform"><h3>Recruit players</h3>'+field('Find registered free agent','<input type="text" id="plg-filter" placeholder="Search player or position"><select name="player" required><option value="">Select a player</option>'+opt(V.free_agents.map(function(p){return [p.id,p.name+' · '+(p.pos||'')];}))+'</select>')+field('Offer role','<select name="role">'+opt([['player','Player']].concat(owner&&e.allow_management?[['gm','General manager'],['agm','Assistant GM']]:[]))+'</select>')+'<button type="submit" class="ua-btn">Send offer</button></form>';
 return card(manage?'My team':'Team',html);
}
function offers(){
 if(!V||!U.user||!V.offers.length)return '';
 var open=available(V.event);
 return card('Pending offers',V.offers.map(function(o){var incoming=String(o.user_id)===String(U.user.id);return '<div class="plg-row plg-person"><span><strong>'+esc(incoming?o.team_name:o.player)+'</strong><small> · '+esc(o.role.toUpperCase())+'</small></span>'+(open?(incoming?button('Accept','accept',o.id)+button('Decline','decline',o.id,true):button('Withdraw','withdraw',o.id,true)):'')+'</div>';}).join(''));
}
function games(){if(!V||!V.games.length)return '';var teams={};V.teams.forEach(function(t){teams[t.id]=t.name;});return card(V.event.status==='published'?'Schedule':'Schedule preview',V.games.map(function(g){return '<div class="plg-row plg-person"><span>Round '+g.round+' · '+esc(teams[g.away_id]||'Team')+' at '+esc(teams[g.home_id]||'Team')+'</span><span class="ua-fine">'+esc(date(g.starts_at))+'</span></div>';}).join(''));}
function eventForm(){
 return card('Create event','<p class="ua-sub">New events begin as private drafts. Opening registration is a separate action.</p><form id="plg-admin-create" class="ua-appform">'+field('Event name','<input name="name" type="text" required maxlength="80" placeholder="Event name">')+field('Registration deadline (your device time)','<input name="deadline" type="datetime-local" required>')+field('First possible game date','<input name="start" type="date" required>')+'<div class="plg-fields">'+field('Minimum players','<input name="min" type="number" min="2" max="30" value="6" required>')+field('Maximum players','<input name="max" type="number" min="2" max="30" value="12" required>')+field('Maximum teams','<input name="limit" type="number" min="2" max="64" value="32" required>')+'</div>'+field('Game nights','<div class="plg-days">'+days.map(function(d,i){return '<label><input type="checkbox" name="day" value="'+(i+1)+'"'+(i<2?' checked':'')+'> '+d.slice(0,3)+'</label>';}).join('')+'</div>')+'<div class="plg-fields">'+field('Puck drop','<input name="time" type="time" value="21:00" required>')+field('Schedule timezone','<select name="timezone">'+opt([['America/Toronto','Eastern'],['America/Vancouver','Pacific'],['America/Chicago','Central']],'America/Toronto')+'</select>')+'</div>'+field('Release restriction','<select name="release">'+opt([['none','Allow rejoining'],['same_team','Cannot return to releasing team'],['event','Cannot join any team again']],'same_team')+'</select>')+'<label class="ua-inline"><input type="checkbox" name="management" checked> Allow GM and AGM offers</label><button class="ua-btn" type="submit">Create draft event</button></form>');
}
function staffAccess(){if(access!=='admin')return '';return card('Pro League staff','<p class="ua-sub">Separate from UHL staff permissions. UHL leadership can assign or remove these roles. Discord roles will be connected later.</p>'+staffRows.map(function(s){return '<div class="plg-row plg-person"><span>'+esc(s.name)+' · '+esc(s.role)+'</span>'+button('Remove','staffremove',s.user_id,true)+'</div>';}).join('')+'<form id="plg-staff-search" class="ua-appform">'+field('Find an account','<input name="query" type="text" minlength="2" required placeholder="Gamertag or Discord name">')+'<button class="ua-btn ghost" type="submit">Search</button></form>'+(staffResults.length?'<form id="plg-staff-assign" class="ua-appform">'+field('Account','<select name="user">'+opt(staffResults.map(function(p){return [p.id,p.name];}))+'</select>')+field('Pro League role','<select name="role">'+opt([['staff','Pro League Staff'],['admin','Pro League Administrator']],'staff')+'</select>')+'<button class="ua-btn" type="submit">Assign role</button></form>':''));
}
function adminEvent(){
 if(!V)return '';var e=V.event;
 return card('Event operations','<div class="plg-row">'+badge(status(e))+'<span>'+V.team_count+' teams · '+V.player_count+' players</span></div><p class="ua-sub">Roster validation excludes incomplete teams and generates a single round robin. Staff review the schedule before publication.</p>'+
 (access==='admin'&&e.status==='draft'?button('Open registration','open',''):access==='admin'&&e.status==='open'?'<p class="ua-fine">Finalize is available after '+esc(date(e.registration_deadline))+'.</p>'+(Date.now()>=Date.parse(e.registration_deadline)?button('Validate teams and generate schedule','finalize',''):''):access==='admin'&&e.status==='locked'&&V.games.length?button('Publish schedule','publish',''):'')+
 V.teams.map(function(t){return '<div class="plg-row plg-person"><span>'+esc(t.name||'Unnamed team')+' · '+t.roster.length+' / '+e.roster_min+'</span>'+badge(t.status)+'</div>';}).join(''));
}
function render(){
 if(!host)return;host.className='ua ua-wide2 plg';
 var content=headline()+(notice?'<div class="ua-note'+(error?' bad':'')+'" role="status">'+esc(notice)+'</div>':'');
 if(staffPage){
 if(!U.user)content+=U.loginCard('Pro League Staff','Sign in to access the staff portal.');
 else if(!access)content+=card('Access restricted','<p class="ua-sub">You do not have a Pro League staff assignment.</p>');
 else content+=eventSelect()+adminEvent()+games()+(access==='admin'?eventForm()+staffAccess():'');
 }else{
 content+=eventSelect()+overview();
 if(V){var mine=V.teams.find(function(t){return String(t.id)===String(V.my_team);});content+=offers()+(mine?teamCard(mine,true):'')+games();var teams=V.teams.filter(function(t){return t.status!=='draft'&&(!mine||t.id!==mine.id);});if(teams.length)content+='<h2>Teams</h2><div class="plg-grid">'+teams.map(function(t){return teamCard(t,false);}).join('')+'</div>';}
 }
 host.innerHTML=content;wire();
}
async function perform(fn,msg){notice='';error=false;try{await fn();notice=msg||'Saved.';}catch(e){notice=e.message;error=true;}await refresh();}
function wire(){
 var $=function(s){return host.querySelector(s);},e=V&&V.event,base=function(){return {p_event:e.id};},bind=function(id,fn,msg){var f=$(id);if(f)f.onsubmit=function(ev){ev.preventDefault();if(!f.reportValidity())return;var b=f.querySelector('[type=submit]');if(b)b.disabled=true;perform(function(){return fn(f);},msg);};};
 var login=$('#ua-login');if(login)login.onclick=U.login;
 var picker=$('#plg-event');if(picker)picker.onchange=function(){selected=Number(picker.value);refresh();};
 bind('#plg-join',function(f){return rpc('plg_join',Object.assign(base(),{p_position:f.elements.position.value}));},'Registered for event.');
 bind('#plg-team-form',async function(f){var logo=f.elements.logo.files[0],path=null;if(logo){if(logo.size>2097152||!['image/png','image/jpeg','image/webp'].includes(logo.type))throw Error('Choose a PNG, JPEG or WebP up to 2 MB.');var ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[logo.type];path=U.user.id+'/'+V.my_team+'/'+crypto.randomUUID()+'.'+ext;var r=await sb.storage.from('plg-logos').upload(path,logo,{contentType:logo.type});if(r.error)throw Error(r.error.message);}try{await rpc('plg_save_team',Object.assign(base(),{p_team:V.my_team,p_name:f.elements.name.value,p_abbr:f.elements.abbr.value,p_club:f.elements.club.value,p_logo:path}));}catch(err){if(path)await sb.storage.from('plg-logos').remove([path]);throw err;}},'Team details saved.');
 var filter=$('#plg-filter');if(filter)filter.oninput=function(){var q=filter.value.toLowerCase().trim();$('#plg-offer').elements.player.innerHTML='<option value="">Select a player</option>'+opt(V.free_agents.filter(function(p){return (p.name+' '+p.pos).toLowerCase().includes(q);}).map(function(p){return [p.id,p.name+' · '+p.pos];}));};
 bind('#plg-offer',function(f){return rpc('plg_offer',Object.assign(base(),{p_team:V.my_team,p_user:f.elements.player.value,p_role:f.elements.role.value}));},'Offer sent.');
 bind('#plg-admin-create',async function(f){var a=f.elements,ds=Array.from(f.querySelectorAll('[name=day]:checked')).map(function(x){return Number(x.value);});if(!ds.length)throw Error('Choose at least one game night.');selected=await rpc('plg_admin_create',{p_name:a.name.value,p_deadline:new Date(a.deadline.value).toISOString(),p_start:a.start.value,p_min:Number(a.min.value),p_max:Number(a.max.value),p_limit:Number(a.limit.value),p_release:a.release.value,p_days:ds,p_time:a.time.value,p_timezone:a.timezone.value,p_management:a.management.checked});},'Draft event created.');
 bind('#plg-staff-search',async function(f){staffResults=await rpc('plg_staff_search',{p_query:f.elements.query.value});},'Search completed.');
 bind('#plg-staff-assign',function(f){return rpc('plg_staff_set',{p_user:f.elements.user.value,p_role:f.elements.role.value});},'Staff assignment saved.');
 host.querySelectorAll('[data-plg]').forEach(function(b){b.onclick=function(){var k=b.dataset.plg,v=b.dataset.value;var confirmations={release:'Release this player? The configured reacquisition rule will apply.',finalize:'Close registration, disqualify incomplete teams and generate the schedule?',publish:'Publish this schedule publicly?',open:'Open this event for registration?',staffremove:'Remove this Pro League staff assignment?'};if(confirmations[k]&&!confirm(confirmations[k]))return;b.disabled=true;
 perform(async function(){if(k==='create')return rpc('plg_create_team',base());if(k==='accept'||k==='decline')return rpc('plg_respond',Object.assign(base(),{p_offer:Number(v),p_accept:k==='accept'}));if(k==='release')return rpc('plg_release',Object.assign(base(),{p_team:V.my_team,p_user:v}));if(k==='withdraw')return rpc('plg_withdraw_offer',Object.assign(base(),{p_offer:Number(v)}));if(k==='staffremove')return rpc('plg_staff_set',{p_user:v,p_role:null});if(['open','finalize','publish'].includes(k))return rpc('plg_'+k,base());},k==='create'?'Your team has been created. Complete the team details below.':'Saved.');
 };});
}
window.UHLPages=window.UHLPages||{};
window.UHLPages[U.page()]=function(){host=U.appHost();host.innerHTML=headline()+'<section class="ua-card">Loading Pro League…</section>';return refresh();};
})();
