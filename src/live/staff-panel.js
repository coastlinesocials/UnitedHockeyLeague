/* UHL staff panel shell: the mockup's layout (sidebar groups, find a tool, overview) with live tools inside.
   Tools themselves live in live.js (signups, claims, positions) and live-more.js (applications, tickets, news, roles, security). */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var LEAD = ['lead', 'founder', 'commish'], SUPPORT = ['lead', 'founder', 'commish', 'staff'], POSTERS = ['lead', 'founder', 'commish', 'media'], ALL = ['lead', 'founder', 'commish', 'staff', 'media'];

  // [id, label, roles, live tool id or null (coming soon), description]
  var GROUPS = [
    ['', [['overview', 'Overview', ALL, 'overview', 'Everything that needs a staff decision, in one place.']]],
    ['SEASON', [
      ['signups', 'Season signups', ALL, 'signups', 'Everyone signed up for the season: positions, nights, status and spreadsheet download.'],
      ['season', 'Season creator', LEAD, 'seasonc', 'Set up a new season step by step. Nothing is public until you publish.'],
      ['schedule', 'Schedule creator', LEAD, 'schedc', 'Set the weeks, nights and weighting, generate, then fix conflicts.'],
      ['playoffs', 'Playoffs and bracket', LEAD, 'playoffsc', 'Set the format and series, build the bracket from standings, then publish it.'],
      ['settings', 'League settings', LEAD, 'settings', 'Turn league rules on and off without touching code.']]],
    ['TEAMS AND PLAYERS', [
      ['teams', 'Teams and management', LEAD, 'teamsc', 'Assign owners, GMs and AGMs, and set each team\'s EA club name.'],
      ['rosters', 'Rosters', SUPPORT, 'rostersc', 'Add players to any team, adjust contracts and fix mistakes, all logged.'],
      ['players', 'Player manager', SUPPORT, 'playersc', 'Edit any player: details, positions, contracts, history and discipline. Stats are read only.'],
      ['positions', 'Position changes', ALL, 'positions', 'Positions lock at signup. Approve or decline change requests.'],
      ['claims', 'Profile claims', ALL, 'claims', 'Returning players asking to be linked to their old UHL history.']]],
    ['TRANSACTIONS', [
      ['trades', 'Trade review', SUPPORT, 'tradesc', 'Trades between teams. With staff approval on, nothing moves until leadership approves.'],
      ['rosterreq', 'Roster requests', SUPPORT, 'rreqc', 'Release, IR, activation and training camp requests from team management.'],
      ['draftc', 'Draft control', SUPPORT, 'draftcc', 'Set the order, start the draft, pick for a team, undo, skip and finish.'],
      ['waiversc', 'Waivers', SUPPORT, 'waiverc', 'Players on waivers, claims, the priority order, and processing.'],
      ['biddingc', 'Bidding control', SUPPORT, 'bidc', 'Open a bidding window, see every bid, close it and sign the winners.'],
      ['transactions', 'Transactions', SUPPORT, 'txc', 'Every signing, pick, trade, release and front office move, in one log.']]],
    ['GAME NIGHT', [
      ['games', 'Game results', SUPPORT, 'gamesc', 'Disputes, missing results, forfeits and locks. Teams report their own scores.']]],
    ['PLAYERS AND SAFETY', [
      ['accounts', 'All accounts', LEAD, 'accounts', 'Everyone who has logged in with Discord: numbers, signup status, last seen, and bans.'],
      ['support', 'Support tickets', SUPPORT, 'tickets', 'Questions, complaints, disputes and reports from players and managers.'],
      ['discipline', 'Discipline', SUPPORT, 'disciplinec', 'Suspensions and warnings. A suspended player is blocked from lineups until served.'],
      ['nomgmt', 'No Management List', SUPPORT, 'nomgmtc', 'Players who can\'t own, GM or AGM. Enforced on every offer and appointment.'],
      ['security', 'Account security', LEAD, 'security', 'Catch duplicate and alt accounts: shared connections and brand new Discord accounts.']]],
    ['LEAGUE OFFICE', [
      ['apps', 'Applications', LEAD, 'apps', 'Review applications, and open or close each application form.'],
      ['staff', 'Staff and roles', ALL, 'roles', 'Who is on staff, and what each role can see and change.'],
      ['newsc', 'News and media posts', POSTERS, 'news', 'Post news, recaps, highlights and announcements to the site.'],
      ['rulesc', 'Rulebook editor', LEAD, 'rulesedc', 'Edit the public rulebook section by section.'],
      ['discord', 'Discord Bot Management', LEAD, 'discordc', 'Manage Discord roles, channels, announcements, schedules and delivery logs.']]]
  ];
  var ALLITEMS = []; GROUPS.forEach(function (g) { g[1].forEach(function (i) { ALLITEMS.push(i); }); });
  var P = { view: 'overview', q: '', open: {} };
  try { P.view = sessionStorage.getItem('uhl-sp-view') || 'overview'; } catch (e) {}

  function counts() {
    var st = U.staff || {}, more = window.UHLStaffCounts ? window.UHLStaffCounts() : {}, ops = window.UHLStaffCountsOps ? window.UHLStaffCountsOps() : {}, gm = window.UHLStaffCountsGames ? window.UHLStaffCountsGames() : {};
    return {
      signups: (st.rows || []).filter(function (r) { return r.status === 'pending'; }).length,
      positions: (st.preqs || []).filter(function (r) { return r.status === 'pending'; }).length,
      claims: (st.claims || []).filter(function (r) { return r.status === 'pending'; }).length,
      support: more.tickets || 0, apps: more.apps || 0, security: more.security || 0,
      trades: ops.trades || 0, rosterreq: ops.rosterreq || 0, games: gm.games || 0
    };
  }
  function item(id) { return ALLITEMS.filter(function (i) { return i[0] === id; })[0]; }
  function allowed(i) { return i[2].indexOf(U.role) >= 0; }

  function sidebar() {
    var c = counts(), q = P.q.toLowerCase(), cur = item(P.view) ? P.view : 'overview';
    var soon = [];
    var nav = GROUPS.map(function (g) {
      var items = g[1].filter(allowed);
      items.forEach(function (i) { if (!i[3]) soon.push(i[1]); });
      var live = items.filter(function (i) { return i[3] && (!q || (i[1] + ' ' + i[4]).toLowerCase().indexOf(q) >= 0); });
      if (!live.length) return '';
      var hasCur = live.some(function (i) { return i[0] === cur; });
      var open = !g[0] || !!q || (P.open[g[0]] !== undefined ? P.open[g[0]] : hasCur);
      var total = live.reduce(function (n, i) { return n + (c[i[0]] || 0); }, 0);
      var head = g[0] ? '<button type="button" class="sp-gh" data-g="' + esc(g[0]) + '" aria-expanded="' + open + '"><span>' + esc(g[0]) + '</span><span class="sp-gr">' + (!open && total ? '<i>' + total + '</i>' : '') + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" style="transform:rotate(' + (open ? 180 : 0) + 'deg)"><path d="m6 9 6 6 6-6"/></svg></span></button>' : '';
      return '<div class="sp-g">' + head + (open ? live.map(function (i) { var n = c[i[0]] || 0; return '<button type="button" class="sp-i" data-v="' + i[0] + '" aria-current="' + (i[0] === cur ? 'page' : 'false') + '"><span>' + esc(i[1]) + '</span>' + (n ? '<i>' + n + '</i>' : '') + '</button>'; }).join('') : '') + '</div>';
    }).join('');
    var p = U.profile || {};
    var seasons = (U.staff && U.staff.seasons) || [];
    return '<aside class="sp-side"><div class="sp-top"><span class="sp-k">STAFF PANEL</span>' +
      '<select aria-label="League and season" id="sp-season">' + (seasons.length ? seasons.map(function (s) { return '<option value="' + esc(s.id) + '"' + (U.staff.season === s.id ? ' selected' : '') + '>' + (s.is_test ? 'TEST · ' : 'NHL · ') + esc(s.name) + '</option>'; }).join('') : '<option>NHL · Season 9</option>') + '</select>' +
      '<label class="sp-find"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg><input id="sp-find" type="text" value="' + esc(P.q) + '" placeholder="Find a tool" aria-label="Find a tool" autocomplete="off"></label></div>' +
      '<nav aria-label="Staff tools" class="sp-nav">' + nav + (nav.replace(/<[^>]+>/g, '').trim() ? '' : '<span class="sp-soon">No tool matches that.</span>') + (soon.length && !q ? '<span class="sp-soon">Coming soon: ' + esc(soon.join(', ').toLowerCase().replace(/^./, function (x) { return x.toUpperCase(); })) + '</span>' : '') + '</nav>' +
      '<div class="sp-me">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<b>' + esc((p.gamertag || 'U').slice(0, 2).toUpperCase()) + '</b>') + '<span><strong>' + esc(p.gamertag || p.discord_name || '') + '</strong><small>' + esc(U.ROLE_NAME[U.role] || '') + '</small></span></div></aside>';
  }

  function overview() {
    var c = counts(), st = U.staff || {}, more = window.UHLStaffCounts ? window.UHLStaffCounts() : {};
    var can = function (id) { var i = item(id); return i && allowed(i); };
    var urgent = [], review = [], coming = [];
    if (can('security') && c.security) urgent.push(['Possible duplicate accounts', c.security + (c.security === 1 ? ' internet address is' : ' internet addresses are') + ' shared by more than one account', 'Check security', 'security']);
    if (can('support') && more.oldTickets) urgent.push([more.oldTickets + (more.oldTickets === 1 ? ' ticket has' : ' tickets have') + ' waited over a day', 'Players are waiting on a staff reply', 'Open tickets', 'support']);
    if (can('apps') && c.apps) review.push([c.apps + ' new ' + (c.apps === 1 ? 'application' : 'applications'), 'Management and staff applications from the Apply page', 'Open applications', 'apps']);
    if (can('support') && c.support) review.push([c.support + ' support ' + (c.support === 1 ? 'ticket needs' : 'tickets need') + ' a reply', 'Questions, disputes and reports', 'Open tickets', 'support']);
    if (can('trades') && c.trades) review.push([c.trades + (c.trades === 1 ? ' trade is' : ' trades are') + ' waiting on approval', 'Both teams agreed; nothing moves until leadership approves', 'Review trades', 'trades']);
    if (can('games') && c.games) urgent.push([c.games + (c.games === 1 ? ' game needs' : ' games need') + ' a staff look', 'Score disputes, or games with no result yet', 'Game results', 'games']);
    if (can('rosterreq') && c.rosterreq) review.push([c.rosterreq + ' roster ' + (c.rosterreq === 1 ? 'request' : 'requests'), 'Releases, IR and camp moves asked for by team management', 'Review', 'rosterreq']);
    if (c.claims) review.push([c.claims + ' profile ' + (c.claims === 1 ? 'claim' : 'claims') + ' to check', 'Players asking to be linked to their S1 to S8 history', 'Review claims', 'claims']);
    if (c.positions) review.push([c.positions + ' position change ' + (c.positions === 1 ? 'request' : 'requests'), 'Players asking to change positions they locked at signup', 'Review', 'positions']);
    if (c.signups) review.push([c.signups + ' ' + (c.signups === 1 ? 'signup' : 'signups') + ' pending review', 'Mark players draft or bidding eligible', 'Open signups', 'signups']);
    var season = (st.seasons || []).filter(function (s) { return s.id === st.season; })[0];
    var live = (st.rows || []).filter(function (r) { return r.status !== 'withdrawn'; }).length;
    if (season) coming.push([season.name + ' signups are ' + (season.signups_open ? 'open' : 'closed'), live + ' players signed up so far', 'View signups', 'signups']);
    var nTeams = (window.UHLSeasonTeams ? window.UHLSeasonTeams() : 0);
    if (can('season')) coming.push([nTeams ? nTeams + ' teams set for ' + (season ? season.name : 'the season') : 'No teams picked for ' + (season ? season.name : 'the season') + ' yet', nTeams ? 'Assign owners, GMs and AGMs next' : 'Pick the franchises in the Season creator', nTeams ? 'Teams and management' : 'Season creator', nTeams ? 'teams' : 'season']);
    coming.push(['Season 9 has an anticipated January 27, 2027 start', 'Build and publish the schedule once teams are set', can('schedule') ? 'Schedule creator' : '', can('schedule') ? 'schedule' : '']);
    var n = urgent.length + review.length;
    var block = function (title, cls, rows) {
      if (!rows.length) return '';
      return '<section class="ua-card sp-block"><div class="sp-bh ' + cls + '"><i></i>' + title + ' <span>' + rows.length + '</span></div>' + rows.map(function (r) {
        return '<div class="sp-row"><span><strong>' + esc(r[0]) + '</strong><small>' + esc(r[1]) + '</small></span>' + (r[2] ? '<button type="button" class="ua-btn ghost small" data-go="' + r[3] + '">' + esc(r[2]) + '</button>' : '') + '</div>';
      }).join('') + '</section>';
    };
    var qa = [['Post news', 'newsc'], ['Applications', 'apps'], ['Open tickets', 'support'], ['Signups', 'signups'], ['Profile claims', 'claims'], ['Staff and roles', 'staff']].filter(function (x) { return can(x[1]); });
    var weeks = Math.max(0, Math.round((new Date('2027-01-27T00:00:00') - Date.now()) / (7 * 86400000)));
    return '<div class="sp-title"><div><span class="sp-k">STAFF PANEL · NHL</span><h1>' + (n ? n + (n === 1 ? ' thing needs' : ' things need') + ' a decision' : 'All caught up') + '</h1><p>' + (urgent.length ? urgent.length + ' urgent. Start with those.' : n ? 'Nothing urgent. Work through the reviews when you can.' : 'Nothing waiting on staff right now.') + '</p></div><a href="index.html" class="ua-link">View public site</a></div>' +
      '<div class="sp-cols"><div class="sp-colmain">' + block('URGENT', 'bad', urgent) + block('TO REVIEW', 'acc', review) + block('COMING UP', 'mut', coming) + '</div>' +
      '<div class="sp-colside"><section class="ua-card"><h2>Quick actions</h2><div class="sp-qa">' + qa.map(function (x) { return '<button type="button" data-go="' + x[1] + '">' + esc(x[0]) + '</button>'; }).join('') + '</div></section>' +
      '<section class="ua-card"><h2>Season clock</h2><div class="sp-clock"><div class="sp-ch"><strong>NHL · ' + esc(season ? season.name : 'Season 9') + '</strong><span>' + (season && season.signups_open ? 'Signups open' : 'Preseason') + '</span></div><div class="sp-bar"><i style="width:' + Math.min(100, Math.max(6, 100 - weeks * 12)) + '%"></i></div><small>Target start January 27, 2027 · about ' + weeks + ' weeks away</small></div>' +
      '<div class="sp-clock"><div class="sp-ch"><strong>Signups</strong><span>' + live + ' players</span></div><small>' + (st.rows || []).filter(function (r) { return r.wants_mgmt && r.status !== 'withdrawn'; }).length + ' want to manage a team</small></div></section></div></div>';
  }

  function soonView(i) {
    return '<div class="sp-title"><div><span class="sp-k">STAFF PANEL · NHL</span><h1>' + esc(i[1]) + '</h1><p>' + esc(i[4]) + '</p></div></div><section class="ua-card"><span class="ua-badge off" style="align-self:flex-start">COMING SOON</span><p class="ua-sub">This tool is designed in the mockup and is on the build list. It goes live as the season pieces are wired to the database.</p></section>';
  }

  var discordTab = 'Overview';
  function discordView(host) {
    var tabs = ['Overview','Roles','Channels','Scheduled messages','Automations','Administration','Logs'];
    var state = null, jobs = [], settings = null, events = [], templates = [], automationStyles = [], adminJobs = [], teamMaps = [], linkedPlayers = [], setup = null, notice = '', loading = true;
    var testChannel = '1172590527070351401';
    function card(title,body) { return '<section class="ua-card" style="margin-top:12px"><h2>'+esc(title)+'</h2>'+body+'</section>'; }
    function para(t) {return '<p class="ua-sub">'+esc(t)+'</p>';}
    function online(){return state && Date.now()-Date.parse(state.heartbeat)<180000;}
    function channelOptions(){return (state && state.channels || []).filter(function(c){return c.sendable && (!state.dry_run || c.id===testChannel);}).map(function(c){return '<option value="'+esc(c.id)+'">#'+esc(c.name)+'</option>';}).join('');}
    function transactionPreview(){return card('Transaction formatting',para('Send a clearly labelled sample trade to the existing private test channel. Includes league branding, team logos and both sides of the trade. No league data is changed.')+'<button type="button" class="ua-btn" id="discord-preview-transaction" '+(!online()?'disabled':'')+'>Send sample trade to test channel</button>');}
    function automationForm(){
      if(!settings)return para('Waiting for automation settings.');
      var opts=(state&&state.channels||[]).filter(function(c){return c.sendable;}).map(function(c){return '<option value="'+esc(c.id)+'" '+(settings.transaction_channel===c.id?'selected':'')+'>#'+esc(c.name)+'</option>';}).join('');
      return '<form id="discord-automation"><div style="display:grid;gap:12px"><label><input name="registration" type="checkbox" '+(settings.registration_sync?'checked':'')+'> Automatic S9 Registered role</label><label><input name="transactions" type="checkbox" '+(settings.transaction_posts?'checked':'')+'> Public transaction announcements</label><label>Transactions channel <select name="channel"><option value="">Select channel</option>'+opts+'</select></label><label><input name="dms" type="checkbox" '+(settings.player_dms?'checked':'')+'> Player transaction and offer DMs</label><button type="submit" class="ua-btn" '+(!online()||state.dry_run?'disabled':'')+'>Save automation settings</button></div></form>'+para('Production automation requires a live bot and explicit activation. Dry run remains read-only for league roles and events.');
    }
    function roleDetails(p){return p&&Array.isArray(p.details)&&p.details.length?'<details style="margin-top:12px"><summary>View individual role changes and exceptions ('+p.details.length+')</summary>'+p.details.map(function(d){return '<div style="padding:8px 0;border-bottom:1px solid var(--line)"><strong>'+esc(d.player)+'</strong> '+(d.note?para(d.note):'')+(d.add.length?para('Add: '+d.add.join(', ')):'')+(d.remove.length?para('Remove: '+d.remove.join(', ')):'')+'</div>';}).join('')+'</details>':'';}
    function teamPreview(){var p=state&&state.team_preview;return !p||!p.at?para('Waiting for team role preview.'):para('Last check: '+new Date(p.at).toLocaleString())+para('Checked: '+p.checked+' · Would add: '+p.add+' · Would remove: '+p.remove+' · Missing members: '+p.missing+' · Unmapped teams: '+p.unmapped+' · Protected roles: '+p.protected+' · Failed: '+p.failed+' · Applied: '+p.applied)+roleDetails(p);}
    function teamControl(){return card('NHL team and management roles',teamPreview()+para('Uses existing NHL team roles, team management roles, NHL Owners and NHL (GM/AGM). Only linked accounts with Season 9 records are reconciled. Review the preview before enabling; prior-season roles in this mapped set may be removed.')+'<button class="ua-btn" id="discord-team-toggle" type="button" '+(!online()||state.dry_run||!settings?'disabled':'')+'>'+(settings&&settings.team_sync?'Disable team sync':'Enable team sync')+'</button>');}
    function preview(){var p=state&&state.registration_preview;if(!p||!p.at)return para('Waiting for first reconciliation preview.');return para('Last check: '+new Date(p.at).toLocaleString())+para('Checked: '+p.checked+' · Would add: '+p.add+' · Would remove: '+p.remove+' · Not in server: '+p.missing+' · Failed: '+p.failed+' · Applied: '+p.applied)+roleDetails(p);}
    function managementSetup(){var blocked=!online()||state.dry_run||(setup&&['pending','processing','completed'].includes(setup.status));return card('League Management setup',para('Create one private category with management-announcements, owner-chat, management-chat and trade-block. Staff access: League Staff, Board of Directors and Founders. NHL owners and GMs/AGMs have general management access; owner-chat is owners and staff only. Announcements are staff-posted.')+para(setup?'Latest request: '+setup.status+' · '+(setup.result||'Waiting for bot'):'No setup requested.')+'<button type="button" id="discord-management-setup" class="ua-btn" '+(blocked?'disabled':'')+'>Create management section</button>'+para('Requires live mode and confirmation. Existing matching channels are never overwritten. Discord administrators can bypass channel permissions.'));}
    var logoBase='https://raw.githubusercontent.com/coastlinesocials/UnitedHockeyLeague/main/site/';
    var logoNames=['anaheim-ducks','boston-bruins','buffalo-sabres','calgary-flames','carolina-hurricanes','chicago-blackhawks','colorado-avalanche','columbus-blue-jackets','dallas-stars','detroit-red-wings','edmonton-oilers','florida-panthers','los-angeles-kings','minnesota-wild','montreal-canadiens','nashville-predators','new-jersey-devils','new-york-islanders','new-york-rangers','ottawa-senators','philadelphia-flyers','pittsburgh-penguins','san-jose-sharks','seattle-kraken','st-louis-blues','tampa-bay-lightning','toronto-maple-leafs','utah-mammoth','vancouver-canucks','vegas-golden-knights','washington-capitals','winnipeg-jets'];
    function logoUrl(k){return k==='uhl'?logoBase+'logo.jpg':logoNames.includes(k)?logoBase+'logos/'+k+'.png':'';}
    function composer(){
      var opts=templates.map(function(t){return '<option value="'+esc(t.template_key)+'">'+esc(t.template_key)+'</option>';}).join('');
      var logos='<option value="">None</option><option value="uhl">UHL logo</option>'+logoNames.map(function(n){return '<option value="'+esc(n)+'">'+esc(n.replace(/-/g,' ').replace(/\b\w/g,function(c){return c.toUpperCase();}))+'</option>';}).join('');
      var fields=Array.from({length:5},function(_,i){return '<div style="display:grid;gap:6px;padding:8px 0"><label>Field '+(i+1)+' heading <input name="fieldName'+i+'" maxlength="256"></label><label>Field text <textarea name="fieldValue'+i+'" maxlength="1024" rows="2"></textarea></label><label><input name="fieldInline'+i+'" type="checkbox"> Inline field</label></div>';}).join('');
      return card('Discord embed builder','<form id="discord-compose"><div style="display:grid;gap:10px"><label>Saved template <select name="template"><option value="">Choose a template</option>'+opts+'</select></label><div class="ua-actions"><button type="button" class="ua-btn ghost small" id="discord-load-template">Load</button><button type="button" class="ua-btn ghost small" id="discord-save-template">Save as template</button><button type="button" class="ua-btn ghost small" id="discord-delete-template">Delete selected template</button></div><label>Destination <select name="channel" required><option value="">Select channel</option>'+channelOptions()+'</select></label><label>Title <input name="title" required maxlength="256" value="UHL Announcement"></label><label>Message <textarea name="body" required maxlength="4000" rows="4"></textarea></label><label>Embed colour <input name="colorPicker" type="color" value="#5bb4f0"> <input name="color" value="#5BB4F0" pattern="#[0-9A-Fa-f]{6}" maxlength="7" aria-label="HEX colour"></label><label>Author (UHL logo) <input name="author" maxlength="256" value="United Hockey League"></label><label>Thumbnail <select name="thumbnail">'+logos+'</select></label><label>Large image URL (HTTPS) <input name="image" type="url" maxlength="1000" placeholder="https://..."></label><details><summary>Additional fields (up to five)</summary>'+fields+'</details><label>Footer (UHL logo) <input name="footer" maxlength="1024" value="United Hockey League"></label><label><input name="timestamp" type="checkbox" checked> Show timestamp</label><div id="discord-embed-preview" aria-label="Embed preview"></div><label>Send at (local time; blank to send now) <input name="due" type="datetime-local"></label><label>Repeat <select name="repeat"><option value="">None</option><option value="24">Every 24 hours</option><option value="168">Every 7 days</option></select></label><button class="ua-btn" type="submit" '+(!online()?'disabled':'')+'>Queue message</button><button class="ua-btn ghost" type="button" id="discord-rich-test" '+(!online()?'disabled':'')+'>Send preview to test channel</button></div></form>'+para('No mentions are sent. The preview is approximate; Discord renders Markdown and inline fields itself. Recurrences use fixed elapsed hours.'));
    }
    function styleFrom(form){var f=new FormData(form),fields=[];for(var i=0;i<5;i++){var n=String(f.get('fieldName'+i)||'').trim(),v=String(f.get('fieldValue'+i)||'').trim();if(n||v)fields.push({name:n,value:v,inline:f.has('fieldInline'+i)});}return {color:String(f.get('color')||'#5BB4F0'),author:String(f.get('author')||''),footer:String(f.get('footer')||''),thumbnail:String(f.get('thumbnail')||''),image:String(f.get('image')||''),timestamp:f.has('timestamp'),fields:fields};}
    function validateEmbed(form){var f=new FormData(form),s=styleFrom(form),title=String(f.get('title')||''),body=String(f.get('body')||'');if(!title.trim()||!body.trim())throw Error('Title and message are required.');if(!/^#[0-9a-f]{6}$/i.test(s.color))throw Error('Enter a valid HEX colour.');if(s.image&&!/^https:\/\/[^\s]+$/.test(s.image))throw Error('Image must use HTTPS.');if(s.fields.some(function(x){return !x.name||!x.value;}))throw Error('Complete both parts of each field.');var count=title.length+body.length+s.author.length+s.footer.length+s.fields.reduce(function(n,x){return n+x.name.length+x.value.length;},0);if(count>6000)throw Error('Discord embeds allow 6000 characters in total.');return {f:f,s:s,title:title,body:body};}
    function drawEmbedPreview(form){var f=new FormData(form),s=styleFrom(form),thumb=logoUrl(s.thumbnail),color=/^#[0-9a-f]{6}$/i.test(s.color)?s.color:'#5BB4F0',img=/^https:\/\/[^\s]+$/.test(s.image)?s.image:'';var h='<div style="background:#313338;color:#f2f3f5;border-radius:8px;padding:12px;max-width:620px"><small style="color:#b5bac1">DISCORD PREVIEW</small><div style="background:#2b2d31;border-left:4px solid '+color+';padding:12px;border-radius:4px;margin-top:8px;overflow-wrap:anywhere;display:flow-root">'+(thumb?'<img alt="" src="'+esc(thumb)+'" style="width:76px;height:76px;object-fit:contain;float:right;margin:0 0 8px 12px">':'')+(s.author?'<div style="font-size:12px;display:flex;align-items:center;gap:6px"><img alt="" src="'+logoBase+'logo.jpg" style="width:20px;height:20px;border-radius:50%">'+esc(s.author)+'</div>':'')+'<h3 style="color:#fff;margin:8px 0">'+esc(String(f.get('title')||'Title'))+'</h3><div style="white-space:pre-wrap">'+esc(String(f.get('body')||'Your message'))+'</div>'+s.fields.map(function(x){return '<div style="margin-top:12px"><strong>'+esc(x.name)+'</strong><div style="white-space:pre-wrap">'+esc(x.value)+'</div></div>';}).join('')+(img?'<img alt="Image preview" src="'+esc(img)+'" style="max-width:100%;max-height:280px;object-fit:contain;margin-top:10px" referrerpolicy="no-referrer">':'')+'<div style="font-size:12px;color:#b5bac1;margin-top:12px;clear:both">'+esc(s.footer)+(s.timestamp?' · '+esc(new Date().toLocaleString()):'')+'</div></div></div>';form.querySelector('#discord-embed-preview').innerHTML=h;}
    function loadEmbedTemplate(form,t){var s=t.style||{};form.elements.title.value=t.title;form.elements.body.value=t.body;['color','author','footer','thumbnail','image'].forEach(function(k){form.elements[k].value=s[k]|| (k==='color'?'#5BB4F0':'');});form.elements.colorPicker.value=form.elements.color.value;form.elements.timestamp.checked=!!s.timestamp;for(var i=0;i<5;i++){var f=(s.fields||[])[i]||{};form.elements['fieldName'+i].value=f.name||'';form.elements['fieldValue'+i].value=f.value||'';form.elements['fieldInline'+i].checked=!!f.inline;}drawEmbedPreview(form);}
    function automationStyleForm(){var keys=[['transaction:trade','Trade announcement'],['transaction:roster','Roster transaction'],['transaction:draft','Draft announcement'],['transaction:bid','Bidding announcement'],['transaction:waiver','Waiver announcement'],['transaction:management','Management announcement'],['dm:registration','DM · Registration'],['dm:offer','DM · Management offer'],['dm:draft','DM · Draft'],['dm:bid','DM · Completed bidding'],['dm:trade','DM · Trade'],['dm:roster','DM · Roster update'],['dm:waiver','DM · Waiver'],['dm:bid_interest','DM · Bidding interest']];return '<form id="discord-auto-style" style="display:grid;gap:8px"><label>Message type <select name="key">'+keys.map(function(k){return '<option value="'+esc(k[0])+'">'+esc(k[1])+'</option>';}).join('')+'</select></label><label>Custom HEX colour (blank uses default) <input name="color" maxlength="7" placeholder="#3696D8"></label><label>Custom author (blank uses default) <input name="author" maxlength="256"></label><label>Additional footer text <input name="footer" maxlength="300"></label><div class="ua-actions"><button class="ua-btn" type="submit">Save style</button><button class="ua-btn ghost" type="button" id="discord-reset-style">Restore default</button></div></form>'+para('Actual transaction details, both trade logos, official references and test labels are preserved. Use the sample trade or own-account DM test to check the trade and offer styles.');}
    function dmWebsite(){return para(settings&&settings.dm_site_origin?'Player links use '+settings.dm_site_origin:'Website links not configured.')+'<button class="ua-btn ghost small" id="discord-dm-site" type="button">Use this website for DM links</button>';}
    function adminRoleOptions(){return '<option value="">Select role</option>'+((state&&state.roles)||[]).filter(function(r){return r.editable;}).map(function(r){return '<option value="'+esc(r.id)+'" data-name="'+esc(r.name)+'" data-color="'+esc(r.color||'#000000')+'">'+esc(r.name)+'</option>';}).join('');}
    function adminChannelOptions(categories){return '<option value="">'+(categories?'No parent category':'Select channel')+'</option>'+((state&&state.channels)||[]).filter(function(c){return categories?c.type===4:[0,4,5].includes(c.type);}).map(function(c){return '<option value="'+esc(c.id)+'">'+esc((c.type===4?'Category: ':'#')+c.name)+'</option>';}).join('');}
    function adminSelect(name,opts){return '<select name="'+name+'" data-searchable required>'+opts+'</select>';}
    function adminForm(action,title,fields){return card(title,'<form data-admin-action="'+action+'" style="display:grid;gap:9px">'+fields+'<button class="ua-btn" type="submit" '+(!online()||state.dry_run?'disabled':'')+'>Queue '+esc(title.toLowerCase())+'</button></form>');}
    function administration(){var roles=adminRoleOptions(),channels=adminChannelOptions(false);var roleFields='<label>Name <input name="name" maxlength="100" required></label><label>Colour <input name="color" type="color" value="#5bb4f0"></label>';var playerOptions='<option value="">Select a linked player</option>'+linkedPlayers.map(function(p){return '<option value="'+esc(p.discord_id)+'">'+esc(p.player)+'</option>';}).join('');var maps=teamMaps.map(function(m){return '<option value="'+esc(m.team_name)+'">'+esc(m.team_name)+'</option>';}).join('');var results=linkedPlayers.map(function(p){return para(p.player+' · Registration: '+(p.signup_status||'Not registered')+' · Teams: '+(p.teams||[]).join(', ')+' · Management: '+(p.management||[]).join(', '));}).join('');
      return card('Player lookup','<form id="discord-player-search" style="display:grid;gap:8px"><label>Gamertag or Discord name <input name="search" minlength="2" required></label><button type="submit" class="ua-btn">Search linked players</button></form>'+results+para('Lookup shows website status. Request Discord roles to view live server membership.'))+
      adminForm('member_lookup','Inspect Discord member','<label>Player '+adminSelect('member',playerOptions)+'</label>')+
      adminForm('member_role','Assign or remove role','<label>Player '+adminSelect('member',playerOptions)+'</label><label>Role '+adminSelect('role',roles)+'</label><label>Action <select name="mode"><option value="add">Add role</option><option value="remove">Remove role</option></select></label>'+para('Protected staff, automated team and management roles cannot be manually assigned here.'))+
      adminForm('role_create','Create role',roleFields+para('New roles have no server permissions and are not mentionable.'))+
      adminForm('role_edit','Edit role','<label>Role '+adminSelect('role',roles)+'</label>'+roleFields+para('Changes name and colour only. Protected roles are rejected by the bot.'))+
      adminForm('channel_create','Create channel or category','<label>Name <input name="name" maxlength="100" required></label><label>Type <select name="kind"><option value="text">Text channel</option><option value="category">Category</option></select></label><label>Parent category (text channels only) <select name="parent">'+adminChannelOptions(true)+'</select></label>'+para('New channels are private by default. League Staff, Board and Founders can access them.'))+
      adminForm('channel_rename','Rename channel','<label>Channel '+adminSelect('channel',channels)+'</label><label>New name <input name="name" maxlength="100" required></label>')+
      adminForm('channel_access','Change channel access','<label>Channel '+adminSelect('channel',channels)+'</label><label>Role '+adminSelect('role',roles+'<option value="everyone">Everyone (public access)</option>')+'</label><label>Access <select name="mode"><option value="read">View, no messages</option><option value="write">View and send</option><option value="deny">Deny view and send</option><option value="inherit">Clear view/send overrides</option></select></label>'+para('Only view/send permissions are changed. Other role overrides can affect access. Do not expose private staff information. League Management is protected.'))+
      adminForm('team_mapping','Change team role mapping','<label>Team <select name="team" required>'+maps+'</select></label><label>Player role '+adminSelect('player',roles)+'</label><label>Management role '+adminSelect('management',roles)+'</label>'+para('Disable team sync first. Old role assignments must be reviewed and cleaned up manually before enabling sync again.'))+
      adminForm('sync_now','Run role reconciliation',para('Requests a fresh server discovery and role reconciliation. Respects current automation switches.'))+
      card('Administration history',adminJobs.length?adminJobs.map(function(j){var r=j.result||{};return '<div style="padding:10px 0;border-bottom:1px solid var(--line)"><strong>'+esc(j.action)+' · '+esc(j.status)+'</strong>'+para(new Date(j.created_at).toLocaleString())+para(r.message||'Waiting for bot')+(r.roles?para(r.name+': '+r.roles.map(function(x){return x.name;}).join(', ')):'')+'</div>';}).join(''):para('No administration jobs yet.'));
    }
    function transactionTypes(){if(!settings)return para('Loading transaction settings.');var types=[['owner','Owner appointments'],['gm','GM appointments'],['agm','AGM appointments'],['management_change','Management position changes'],['management_remove','Management removals'],['trade','Completed trades'],['draft','Draft picks'],['draft_correction','Draft pick corrections'],['draft_status','Draft start and finish'],['bid','Bidding wins'],['bid_status','Bidding window announcements'],['signing','Roster signings'],['release','Releases'],['waiver_place','Waiver placements'],['waiver_claim','Waiver claims'],['waiver_clear','Waivers cleared'],['waiver_cancel','Waivers cancelled'],['ir','IR placement'],['activation','Roster activation (IR or camp)'],['camp','Training camp'],['roster_move','Other team moves'],['other','Unclassified transactions']];return '<form id="discord-transaction-types" style="display:grid;gap:8px">'+types.map(function(t){return '<label><input type="checkbox" name="type" value="'+esc(t[0])+'" '+((settings.transaction_types||[]).includes(t[0])?'checked':'')+'> '+esc(t[1])+'</label>';}).join('')+'<button class="ua-btn" type="submit">Save public transaction types</button></form>'+para('Independent of player DMs. Disabled types are not queued; pending disabled announcements are cancelled. Already processing messages may finish.');}
    function welcomeForm(){if(!settings)return para('Loading welcome settings.');var s=settings.welcome_style||{};var opts=(state&&state.channels||[]).filter(function(c){return c.sendable;}).map(function(c){return '<option value="'+esc(c.id)+'" '+(settings.welcome_channel===c.id?'selected':'')+'>#'+esc(c.name)+'</option>';}).join('');return '<form id="discord-welcome" style="display:grid;gap:10px"><label><input name="enabled" type="checkbox" '+(settings.welcome_enabled?'checked':'')+'> Welcome new Discord members</label><label>Welcome channel <select name="channel"><option value="">Select channel</option>'+opts+'</select></label><label>Title <input name="title" maxlength="240" required value="'+esc(settings.welcome_title||'Welcome to the UHL!')+'"></label><label>Message <textarea name="body" maxlength="3000" rows="7" required>'+esc(settings.welcome_body||'')+'</textarea></label><label>HEX colour <input name="color" value="'+esc(s.color||'#3696D8')+'" maxlength="7" pattern="#[0-9A-Fa-f]{6}"></label><label>Author <input name="author" maxlength="256" value="'+esc(s.author||'United Hockey League')+'"></label><label>Footer <input name="footer" maxlength="300" value="'+esc(s.footer||'United Hockey League')+'"></label><label>Thumbnail <select name="thumbnail"><option value="uhl" '+(s.thumbnail==='uhl'?'selected':'')+'>UHL logo</option><option value="" '+(!s.thumbnail?'selected':'')+'>None</option></select></label><div id="welcome-preview"></div><div class="ua-actions"><button class="ua-btn" type="submit">Save welcome settings</button><button class="ua-btn ghost" type="button" id="discord-test-welcome" '+(!online()?'disabled':'')+'>Send sample welcome</button></div></form>'+para('Member join detection: '+(state&&state.member_intent?'Enabled in bot':'Not enabled in bot')+'. Real welcomes require a live bot with Server Members Intent. Test sends only to the existing test channel. Website, registration and rules buttons use this site: '+location.origin+'.');}
    function dmControls(){if(!settings)return para('Waiting for DM settings.');var types=[['registration','Registration confirmation'],['offer','Management offers'],['draft','Draft selections and corrections'],['bid','Completed bidding results'],['trade','Completed trades'],['roster','Roster additions, releases and changes'],['waiver','Waiver updates'],['bid_interest','Generic bidding interest (optional, no confidential details)']];return '<form id="discord-dm-types" style="display:grid;gap:8px">'+types.map(function(t){return '<label><input type="checkbox" name="dmType" value="'+esc(t[0])+'" '+((settings.dm_types||[]).includes(t[0])?'checked':'')+'> '+esc(t[1])+'</label>';}).join('')+'<button type="submit" class="ua-btn">Save DM notification types</button><button type="button" id="discord-test-dm" class="ua-btn ghost" '+(!online()||state.dry_run?'disabled':'')+'>Send test DM to my account</button></form>'+para('The master player DM switch above must also be enabled for real events. Test messages only go to your linked account. Bidding interest does not disclose any team, amount, term or count.');}
    function jobRows(){return jobs.length?jobs.map(function(j){return '<div style="padding:10px 0;border-bottom:1px solid var(--line)"><strong>'+esc(j.title)+'</strong> · '+esc(j.status)+'<br><small>'+esc(new Date(j.due_at).toLocaleString())+' · '+esc(j.repeat_hours?'Every '+j.repeat_hours+' hours':'Once')+' · '+esc(j.result||'')+'</small> '+(j.status==='pending'?'<button type="button" class="ua-btn ghost small" data-cancel="'+esc(String(j.id))+'">Cancel</button>':'')+'</div>';}).join(''):para('No jobs recorded yet.');}
    function draw(){
      if(!host.isConnected)return;
      var content = '';
      if(discordTab==='Overview') content=card('Bot connection',para(loading?'Loading…':online()?'Online · last heartbeat '+new Date(state.heartbeat).toLocaleString():'Offline or heartbeat unavailable')+para(state?'Mode: '+(state.dry_run?'Dry run / test channel only':'Live manual delivery'):'Waiting for bot data.')+para('Discovered channels: '+(state&&state.channels||[]).length+' · Roles: '+(state&&state.roles||[]).length))+composer();
      if(discordTab==='Roles') content=card('Season 9 registration',para('S9 Registered (841370495478792212). Registered players without a team receive this role. Roster or management membership removes it. Team role assignment is controlled separately.')+preview())+teamControl()+card('Discovered Discord roles',(state&&state.roles||[]).map(function(r){return para(r.name+' · '+(r.editable?'Editable':'Protected or above bot')+' · '+r.id);}).join('')||para('Waiting for discovery.'));
      if(discordTab==='Channels') content=card('Discovered channels',(state&&state.channels||[]).map(function(c){return para('#'+c.name+' · '+(c.sendable?'Can send':'Not a sendable channel')+' · '+c.id);}).join('')||para('Waiting for discovery.'))+managementSetup();
      if(discordTab==='Scheduled messages')content=composer()+card('Scheduled and recent messages',jobRows());
      if(discordTab==='Automations')content=card('League automation settings',automationForm())+transactionPreview()+card('Public transaction types',transactionTypes())+card('Welcome and onboarding',welcomeForm())+card('Automated embed styles',automationStyleForm())+card('Player DM notifications',dmControls()+dmWebsite())+card('Registration synchronization preview',preview())+card('Safety controls',para('Only Season 9 production data is eligible. No historical notifications are backfilled. Team role creation and private team chats are not enabled.'));
      if(discordTab==='Administration')content=administration();
      if(discordTab==='Logs')content=card('Delivery history',jobRows()+para('Processing jobs without a result require operator review; they are not automatically resent.'))+card('League event deliveries',events.length?events.map(function(e){return para(e.title+' · '+e.kind+' · '+e.status+' · '+(e.result||''));}).join(''):para('No league events recorded.'));
      host.innerHTML='<section class="ua-card"><h2>Discord control centre</h2>'+para('Leadership only · explicit manual messages and scheduled delivery')+'<div class="ua-actions" role="group" aria-label="Discord management sections">'+tabs.map(function(t){return '<button type="button" class="ua-btn '+(t===discordTab?'':'ghost')+' small" data-discord-tab="'+esc(t)+'" aria-pressed="'+(t===discordTab)+'">'+esc(t)+'</button>';}).join('')+'<button type="button" class="ua-btn ghost small" id="discord-refresh">Refresh</button></div>'+ (notice?para(notice):'')+'</section>'+content;
      host.querySelectorAll('[data-discord-tab]').forEach(function(b){b.onclick=function(){discordTab=b.getAttribute('data-discord-tab');draw();};});
      host.querySelector('#discord-refresh').onclick=load;
      var tp=host.querySelector('#discord-preview-transaction');
      if(tp)tp.onclick=async function(){tp.disabled=true;try{var r=await sb.rpc('discord_preview_transaction');notice=r.error?r.error.message:'Sample trade queued for test channel.';await load();}catch(err){notice=String(err);draw();}};
      var setupButton=host.querySelector('#discord-management-setup');
      if(setupButton)setupButton.onclick=async function(){if(!confirm('Create the private League Management category and four channels on the live Discord server?'))return;setupButton.disabled=true;try{var r=await sb.rpc('discord_request_management_setup');notice=r.error?r.error.message:'Management section queued. Refresh to check the result.';await load();}catch(err){notice=String(err);draw();}};
      var teamButton=host.querySelector('#discord-team-toggle');
      if(teamButton)teamButton.onclick=async function(){if(!confirm(settings.team_sync?'Disable NHL team role synchronization?':'Enable NHL role synchronization? This can replace previous team roles for linked Season 9 participants.'))return;teamButton.disabled=true;try{var r=await sb.rpc('discord_set_team_sync',{p_enabled:!settings.team_sync});notice=r.error?r.error.message:'Team synchronization setting saved.';await load();}catch(err){notice=String(err);draw();}};
      var af=host.querySelector('#discord-automation');
      if(af)af.onsubmit=async function(e){e.preventDefault();if(!confirm('Save live Discord automation settings?'))return;var f=new FormData(af);af.querySelector('button').disabled=true;try{var r=await sb.rpc('discord_save_automations',{p_registration:f.has('registration'),p_transactions:f.has('transactions'),p_dms:f.has('dms'),p_channel:f.get('channel')||null});notice=r.error?r.error.message:'Automation settings saved.';await load();}catch(err){notice=String(err);draw();}};
      var search=host.querySelector('#discord-player-search');
      if(search)search.onsubmit=async function(e){e.preventDefault();var r=await sb.rpc('discord_find_linked_players',{p_search:new FormData(search).get('search')});notice=r.error?r.error.message:(r.data||[]).length+' linked players found.';linkedPlayers=r.data||[];draw();};
      host.querySelectorAll('select[data-searchable]').forEach(function(s){var inp=document.createElement('input');inp.type='search';inp.placeholder='Filter options';inp.setAttribute('aria-label','Filter '+s.name);s.parentNode.insertBefore(inp,s);inp.oninput=function(){var q=inp.value.toLowerCase();Array.from(s.options).forEach(function(o){o.hidden=!!o.value&&!o.text.toLowerCase().includes(q);});};});
      var roleEdit=host.querySelector('[data-admin-action="role_edit"]');if(roleEdit)roleEdit.elements.role.onchange=function(){var o=this.selectedOptions[0];if(o&&o.value){roleEdit.elements.name.value=o.dataset.name||'';roleEdit.elements.color.value=o.dataset.color||'#000000';}};
      var mappingForm=host.querySelector('[data-admin-action="team_mapping"]');if(mappingForm){function mapValues(){var m=teamMaps.find(function(x){return x.team_name===mappingForm.elements.team.value;});if(m){mappingForm.elements.player.value=m.player_role;mappingForm.elements.management.value=m.management_role;}}mapValues();mappingForm.elements.team.onchange=mapValues;}
      host.querySelectorAll('[data-admin-action]').forEach(function(f){f.onsubmit=async function(e){e.preventDefault();var action=f.dataset.adminAction,p=Object.fromEntries(new FormData(f));if(action==='team_mapping'&&settings.team_sync){alert('Disable team sync before editing mappings.');return;}if(!confirm('Run '+action.replace(/_/g,' ')+' on the live Discord server? '+(action==='channel_access'?'Check that this will not expose private information.':'')))return;var b=f.querySelector('button[type=submit]');b.disabled=true;try{var r=await sb.rpc('discord_request_admin',{p_action:action,p_payload:p});notice=r.error?r.error.message:'Administration job queued. Refresh to check result.';await load();}catch(err){notice=String(err);draw();}};});
      var tx=host.querySelector('#discord-transaction-types');
      if(tx)tx.onsubmit=async function(e){e.preventDefault();var r=await sb.rpc('discord_set_transaction_types',{p_types:new FormData(tx).getAll('type')});notice=r.error?r.error.message:'Public transaction preferences saved.';await load();};
      var wf=host.querySelector('#discord-welcome');
      if(wf){
        function welcomeData(){var f=new FormData(wf),s={color:String(f.get('color')),author:String(f.get('author')),footer:String(f.get('footer')),thumbnail:String(f.get('thumbnail')),timestamp:true};return {f:f,s:s};}
        function welcomePreview(){var d=welcomeData(),c=/^#[0-9a-f]{6}$/i.test(d.s.color)?d.s.color:'#3696D8';wf.querySelector('#welcome-preview').innerHTML='<div style="background:#2b2d31;color:#f2f3f5;border-left:4px solid '+c+';padding:12px;border-radius:4px;overflow-wrap:anywhere">'+(d.s.thumbnail?'<img alt="UHL" src="'+logoBase+'logo.jpg" style="width:65px;float:right;margin-left:8px">':'')+'<small>'+esc(d.s.author)+'</small><h3 style="color:white">'+esc(String(d.f.get('title')) )+'</h3><div style="white-space:pre-wrap">'+esc(String(d.f.get('body')))+'</div><p>'+esc(d.s.footer)+'</p><small>UHL Website · Register / My account · League Rules</small></div>';}
        welcomePreview();wf.addEventListener('input',welcomePreview);
        wf.onsubmit=async function(e){e.preventDefault();var d=welcomeData();if(!confirm('Save welcome settings and website link?'))return;var r=await sb.rpc('discord_save_welcome',{p_enabled:d.f.has('enabled'),p_channel:d.f.get('channel')||null,p_title:d.f.get('title'),p_body:d.f.get('body'),p_style:d.s,p_origin:location.origin});notice=r.error?r.error.message:'Welcome settings saved.';await load();};
        wf.querySelector('#discord-test-welcome').onclick=async function(){var d=welcomeData();if(!confirm('Send sample welcome to the private test channel?'))return;var r=await sb.rpc('discord_preview_welcome',{p_title:d.f.get('title'),p_body:d.f.get('body'),p_style:d.s,p_origin:location.origin});notice=r.error?r.error.message:'Welcome preview queued.';await load();};
      }
      var styleForm=host.querySelector('#discord-auto-style');
      if(styleForm){
        function showStyle(){var t=automationStyles.find(function(x){return x.template_key===styleForm.elements.key.value;}),s=t?t.style:{};['color','author','footer'].forEach(function(k){styleForm.elements[k].value=s[k]||'';});}
        showStyle();styleForm.elements.key.onchange=showStyle;
        styleForm.onsubmit=async function(e){e.preventDefault();var f=new FormData(styleForm),s={};['color','author','footer'].forEach(function(k){if(f.get(k))s[k]=String(f.get(k));});if(s.color&&!/^#[0-9a-f]{6}$/i.test(s.color)){alert('Invalid HEX colour');return;}var r=await sb.rpc('discord_save_automation_style',{p_key:f.get('key'),p_style:s});notice=r.error?r.error.message:'Automated message style saved.';await load();};
        styleForm.querySelector('#discord-reset-style').onclick=async function(){if(!confirm('Restore default style?'))return;var r=await sb.rpc('discord_reset_automation_style',{p_key:styleForm.elements.key.value});notice=r.error?r.error.message:'Default restored.';await load();};
      }
      var dmSite=host.querySelector('#discord-dm-site');
      if(dmSite)dmSite.onclick=async function(){if(!confirm('Use '+location.origin+' for player account links?'))return;var r=await sb.rpc('discord_set_dm_site_origin',{p_origin:location.origin});notice=r.error?r.error.message:'DM website links configured.';await load();};
      var dmForm=host.querySelector('#discord-dm-types');
      if(dmForm){dmForm.onsubmit=async function(e){e.preventDefault();var r=await sb.rpc('discord_set_dm_types',{p_types:new FormData(dmForm).getAll('dmType')});notice=r.error?r.error.message:'DM types saved.';await load();};dmForm.querySelector('#discord-test-dm').onclick=async function(){this.disabled=true;var r=await sb.rpc('discord_preview_dm');notice=r.error?r.error.message:'Private test DM queued. Check Discord.';await load();};}
      var form=host.querySelector('#discord-compose');
      if(form){
        drawEmbedPreview(form);
        form.addEventListener('input',function(e){if(e.target.name==='colorPicker')form.elements.color.value=e.target.value.toUpperCase();if(e.target.name==='color'&&/^#[0-9a-f]{6}$/i.test(e.target.value))form.elements.colorPicker.value=e.target.value;drawEmbedPreview(form);});
        async function queue(test){try{var d=validateEmbed(form),due=d.f.get('due'),repeat=d.f.get('repeat'),channel=test?testChannel:d.f.get('channel');if(!channel)throw Error('Choose a destination.');if(!confirm(test?'Send this preview to the private test channel?':'Queue this Discord message?'))return;var r=await sb.rpc('discord_queue_rich_message',{p_channel:channel,p_title:test?'[TEST] '+d.title.slice(0,249):d.title,p_body:d.body,p_due:test||!due?new Date().toISOString():new Date(due).toISOString(),p_repeat:test||!repeat?null:Number(repeat),p_style:d.s});if(r.error)throw Error(r.error.message);notice='Message queued. Refresh to check delivery.';await load();}catch(err){alert(err.message||String(err));}}
        form.onsubmit=function(e){e.preventDefault();void queue(false);};
        form.querySelector('#discord-rich-test').onclick=function(){void queue(true);};
        form.querySelector('#discord-load-template').onclick=function(){var t=templates.find(function(x){return x.template_key===form.elements.template.value;});if(t)loadEmbedTemplate(form,t);};
        form.querySelector('#discord-save-template').onclick=async function(){try{var d=validateEmbed(form),k=prompt('Template name',form.elements.template.value||'');if(!k||!k.trim())return;k=k.trim();if(templates.some(function(t){return t.template_key===k;})&&!confirm('Replace existing template?'))return;var r=await sb.rpc('discord_save_embed_template',{p_key:k,p_title:d.title,p_body:d.body,p_style:d.s});if(r.error)throw Error(r.error.message);notice='Template saved.';await load();}catch(err){alert(err.message||String(err));}};
        form.querySelector('#discord-delete-template').onclick=async function(){var k=form.elements.template.value;if(!k||!confirm('Delete this saved template?'))return;var r=await sb.rpc('discord_delete_embed_template',{p_key:k});notice=r.error?r.error.message:'Template deleted.';await load();};
      }
      host.querySelectorAll('[data-cancel]').forEach(function(b){b.onclick=async function(){if(!confirm('Cancel this pending occurrence and its future repeats?'))return;var r=await sb.rpc('discord_cancel_message',{p_id:Number(b.getAttribute('data-cancel'))});notice=r.error?r.error.message:r.data?'Cancelled.':'Already processing or completed.';await load();};});
    }
    async function load(){try{var results=await Promise.all([sb.from('discord_bot_state').select('*').maybeSingle(),sb.from('discord_message_jobs').select('*').order('id',{ascending:false}).limit(100),sb.from('discord_automation_settings').select('*').single(),sb.from('discord_league_events').select('*').order('id',{ascending:false}).limit(100),sb.from('discord_management_setup').select('*').order('id',{ascending:false}).limit(1),sb.from('discord_embed_templates').select('*').order('template_key'),sb.from('discord_automation_styles').select('*').order('template_key'),sb.from('discord_admin_jobs').select('*').order('id',{ascending:false}).limit(50),sb.from('discord_team_roles').select('*').order('team_name')]);state=results[0].data;jobs=results[1].data||[];settings=results[2].data;events=results[3].data||[];setup=(results[4].data||[])[0]||null;templates=results[5].data||[];automationStyles=results[6].data||[];adminJobs=results[7].data||[];teamMaps=results[8].data||[];var err=results.find(function(r){return r.error;});if(err)notice='Control database unavailable: '+err.error.message;}catch(e){notice=String(e);}loading=false;draw();}
    draw();void load();
  }

  function render() {
    var host = U.appHost();
    host.classList.add('sp-wide');
    if (!U.user) { host.innerHTML = U.loginCard('Staff panel', 'Log in with the Discord account that has a staff role.'); $('ua-login').onclick = U.login; return; }
    if (!U.role) { host.innerHTML = '<section class="ua-card"><h2>Staff only</h2><p class="ua-sub">This area is for UHL league staff. If you should have access, ask the Lead Founder to add your account.</p><div class="ua-actions"><a class="ua-btn" href="account.html">Go to my account</a></div></section>'; return; }
    var i = item(P.view);
    if (!i || !allowed(i)) { P.view = 'overview'; i = item('overview'); }
    host.innerHTML = '<div class="sp">' + sidebar() + '<main class="sp-main" id="sp-main"></main></div>';
    var main = $('sp-main');
    if (i[3] === 'overview') main.innerHTML = overview();
    else if (!i[3]) main.innerHTML = soonView(i);
    else {
      main.innerHTML = '<div class="sp-title"><div><span class="sp-k">STAFF PANEL · NHL</span><h1>' + esc(i[1]) + '</h1><p>' + esc(i[4]) + '</p></div></div><div id="sp-tool" class="sp-tool"></div>';
      if (i[0] === 'newsc' && window.UHLStaffNewsKind) window.UHLStaffNewsKind();
      if (i[0] === 'discord') discordView($('sp-tool'));
      else { U.staff.tab = i[3]; U.renderStaff(); }
    }
    wire();
  }

  function wire() {
    var host = U.appHost();
    host.querySelectorAll('[data-v],[data-go]').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-v') || b.getAttribute('data-go')); }; });
    host.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { var g = b.getAttribute('data-g'); P.open[g] = b.getAttribute('aria-expanded') !== 'true'; render(); }; });
    var f = $('sp-find');
    if (f) f.oninput = function () { P.q = f.value; var pos = f.selectionStart; render(); var nf = $('sp-find'); nf.focus(); nf.setSelectionRange(pos, pos); };
    var s = $('sp-season');
    if (s) s.onchange = async function () { U.staff.season = s.value; try { sessionStorage.setItem('uhl-sp-season', s.value); } catch (e) {} await U.loadStaff(); render(); };
  }
  async function go(v) {
    P.view = v; P.q = ''; try { sessionStorage.setItem('uhl-sp-view', v); } catch (e) {}
    // Fresh data every time a tool is opened, so new requests, trades and tickets show up
    var i = item(v), t = i && i[3] && (window.UHLStaffTabs || []).filter(function (x) { return x.id === i[3]; })[0];
    if (t && t.load) { try { await t.load(); } catch (e) { console.error(e); } }
    if (P.view !== v) return;
    render(); var m = $('sp-main'); if (m && window.innerWidth < 900) m.scrollIntoView({ block: 'start' });
  }

  window.UHLStaffMain = function () { return $('sp-tool'); };
  window.UHLStaffGo = go;
  window.UHLStaffRefresh = render;
  // Redraw just the sidebar (counts) without touching the open tool
  window.UHLStaffSidebarRefresh = function () { var old = U.appHost().querySelector('.sp-side'); if (!old) return; var tmp = document.createElement('div'); tmp.innerHTML = sidebar(); old.replaceWith(tmp.firstChild); wire(); };
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['admin.html'] = async function () { render(); };
})();
