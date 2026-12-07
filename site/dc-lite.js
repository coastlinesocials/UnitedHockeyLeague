/* dc-lite: renders the UHL page templates (holes, sc-for, sc-if, events) with a tiny state model. */
(function () {
  var LEAGUES = [
    ['nhl', 'UHL NHL', 'NHL', 'The main league', /^NHL$/],
    ['ahl', 'UHL AHL', 'AHL', 'Development and farm league', /^AHL$/],
    ['evt', 'Lower Mainland Showdown', 'Event', 'Staff run tournament · custom teams', /staff events|custom/i]
  ];
  var SECTIONS = [['Overview', 'index.html'], ['Matchups', 'matchups.html'], ['Schedule', 'schedule.html'], ['Standings', 'standings.html'], ['Stats', 'stats.html'], ['Teams', 'team.html'], ['Rosters', 'rosters.html'], ['Draft', 'draft.html'], ['Bidding', 'bidding.html'], ['Free agents', 'freeagents.html'], ['Transactions', 'transactions.html'], ['Lineups', 'lineups.html']];
  var NAV = [
    ['News', 'news.html', [['News', 'news.html', 'Announcements, recaps and trades'], ['Media', 'media.html', 'Highlights, streams, graphics and podcasts'], ['Season timeline', 'timeline.html', 'Every key date for the season']]],
    ['Help', 'help.html', [['Help Centre', 'help.html', 'Player and management tutorials, videos and guides'], ['Help and tickets', 'support.html', 'Contact league staff']]],
    ['Rules', 'rules.html', [['Rulebook', 'rules.html', 'Every league rule, searchable'], ['Discipline log', 'discipline.html', 'Suspensions, warnings and fines']]],
    ['Players', 'players.html', [['Player archive', 'players.html', 'Search every UHL player, past and present'], ['Featured profile', 'player.html', 'Career, awards and records']]],
    ['History', 'records.html', [['Record book', 'records.html', 'League records, awards and champions'], ['Season archive', 'history.html', 'Rosters, drafts and trades by season'], ['Franchise history', 'franchises.html', 'Every team in UHL history']]]
  ];
  function curLeague() { if (LIVE) return LEAGUES.filter(function(l){ return l[0] === (isProPage() ? 'pro' : 'nhl'); })[0] || LEAGUES[0]; var v = 'nhl'; try { v = localStorage.getItem('uhl-league') || 'nhl'; } catch (e) {} return LEAGUES.filter(function (l) { return l[0] === v; })[0] || LEAGUES[0]; }
  function setLeague(id) { try { localStorage.setItem('uhl-league', id); } catch (e) {} }
  var MINE = [['My account', 'account.html', 'Profile and season sign ups'], ['Notifications', 'notifications.html', 'Games, offers, trades and replies'], ['Manager hub', 'manager.html', 'Trades, bids, draft and lineups'], ['Apply', 'apply.html', 'Management and staff applications'], ['Support', 'support.html', 'Tickets, questions and disputes'], ['Staff panel', 'admin.html', 'Run the league']];
  var LIVE = typeof window !== 'undefined' && !!window.UHL_LIVE;
  if (LIVE) { LEAGUES = [LEAGUES[0], ['pro', 'UHL Pro League', 'PRO', '6v6 esports · open roster events', /pro league/i]]; MINE = [['My account', 'account.html', 'Your profile and Season 9 signup'], ['Notifications', 'notifications.html', 'Offers, replies and roster moves'], ['Apply', 'apply.html', 'Own, GM or join the staff'], ['Help and tickets', 'support.html', 'Questions, disputes and bug reports'], ['Staff panel', 'admin.html', 'League staff only']]; }
  // Team marks: original crest badges in each club's colours. Drop a real file into TEAM_IMG to override one.
  var TEAMS = {
    'Anaheim Ducks': ['ANA', '#B5985A', '#F47A38'], 'Arizona Coyotes': ['ARI', '#8C2633', '#E2D6B5'], 'Boston Bruins': ['BOS', '#111111', '#FFB81C'], 'Buffalo Sabres': ['BUF', '#003087', '#FFB81C'],
    'Calgary Flames': ['CGY', '#C8102E', '#F1BE48'], 'Carolina Hurricanes': ['CAR', '#CE1126', '#A2AAAD'], 'Chicago Blackhawks': ['CHI', '#CF0A2C', '#111111'], 'Colorado Avalanche': ['COL', '#6F263D', '#236192'],
    'Columbus Blue Jackets': ['CBJ', '#002654', '#CE1126'], 'Dallas Stars': ['DAL', '#006847', '#8F8F8C'], 'Detroit Red Wings': ['DET', '#CE1126', '#FFFFFF'], 'Edmonton Oilers': ['EDM', '#041E42', '#FF4C00'],
    'Florida Panthers': ['FLA', '#C8102E', '#B9975B'], 'Los Angeles Kings': ['LAK', '#111111', '#A2AAAD'], 'Minnesota Wild': ['MIN', '#154734', '#DDCBA4'], 'Montreal Canadiens': ['MTL', '#AF1E2D', '#192168'],
    'Nashville Predators': ['NSH', '#041E42', '#FFB81C'], 'New Jersey Devils': ['NJD', '#CE1126', '#111111'], 'New York Islanders': ['NYI', '#00539B', '#F47D30'], 'New York Rangers': ['NYR', '#0038A8', '#CE1126'],
    'Ottawa Senators': ['OTT', '#C52032', '#C2912C'], 'Philadelphia Flyers': ['PHI', '#F74902', '#111111'], 'Pittsburgh Penguins': ['PIT', '#111111', '#FCB514'], 'San Jose Sharks': ['SJS', '#006D75', '#EA7200'],
    'Seattle Kraken': ['SEA', '#001628', '#99D9D9'], 'St. Louis Blues': ['STL', '#002F87', '#FCB514'], 'Tampa Bay Lightning': ['TBL', '#002868', '#FFFFFF'], 'Toronto Maple Leafs': ['TOR', '#00205B', '#FFFFFF'],
    'Utah Mammoth': ['UTA', '#090909', '#6CACE4'], 'Vancouver Canucks': ['VAN', '#00205B', '#00843D'], 'Vegas Golden Knights': ['VGK', '#333F42', '#B4975A'], 'Washington Capitals': ['WSH', '#041E42', '#C8102E'], 'Winnipeg Jets': ['WPG', '#041E42', '#7B303E'],
    'Abbotsford Canucks': ['ABB', '#00843D', '#00205B'], 'Bakersfield Condors': ['BAK', '#F47A38', '#041E42'], 'Belleville Senators': ['BEL', '#C52032', '#111111'], 'Bridgeport Islanders': ['BPT', '#00539B', '#F47D30'],
    'Calgary Wranglers': ['CGW', '#B01E2E', '#F1BE48'], 'Charlotte Checkers': ['CLT', '#C8102E', '#111111'], 'Chicago Wolves': ['CHW', '#5E6A71', '#C8102E'], 'Cleveland Monsters': ['CLE', '#1B5E34', '#F2A900'],
    'Coachella Valley Firebirds': ['CVF', '#0E7C86', '#D2541B'], 'Coachella Valley': ['CV', '#0E7C86', '#D2541B'], 'Colorado Eagles': ['CEG', '#6F263D', '#F2A900'], 'Grand Rapids Griffins': ['GRG', '#B5121B', '#111111'],
    'Hartford Wolf Pack': ['HFD', '#0D2240', '#C8102E'], 'Henderson Silver Knights': ['HSK', '#333F42', '#A2AAAD'], 'Hershey Bears': ['HER', '#5A3A22', '#C4A46B'], 'Iowa Wild': ['IOW', '#154734', '#C8102E'],
    'Laval Rocket': ['LAV', '#AF1E2D', '#192168'], 'Lehigh Valley Phantoms': ['LV', '#F74902', '#111111'], 'Manitoba Moose': ['MB', '#041E42', '#7B303E'], 'Milwaukee Admirals': ['MIL', '#0B3D91', '#C8102E'],
    'Ontario Reign': ['ONT', '#111111', '#A2AAAD'], 'Providence Bruins': ['PRO', '#111111', '#FFB81C'], 'Rochester Americans': ['ROC', '#C8102E', '#00205B'], 'Rockford IceHogs': ['RFD', '#CF0A2C', '#111111'],
    'San Diego Gulls': ['SD', '#F47A38', '#041E42'], 'San Jose Barracuda': ['SJB', '#006D75', '#EA7200'], 'Springfield Thunderbirds': ['SPR', '#002F87', '#FCB514'], 'Syracuse Crunch': ['SYR', '#002868', '#A2AAAD'],
    'Texas Stars': ['TEX', '#006847', '#111111'], 'Toronto Marlies': ['TOM', '#00205B', '#FFFFFF'], 'Tucson Roadrunners': ['TUC', '#8C2633', '#E2D6B5'], 'Utica Comets': ['UTI', '#006341', '#A2AAAD'], 'Wilkes-Barre/Scranton Penguins': ['WBS', '#111111', '#FCB514'],
    'Burnaby Blizzard': ['BBY', '#3D5A80', '#98C1D9'], 'Coquitlam Cobras': ['COQ', '#5B3E96', '#F2C14E'], 'Delta Dragons': ['DEL', '#2E7D4F', '#E9C46A'], 'Langley Lumberjacks': ['LAN', '#7A4E2D', '#E76F51'],
    'Lions Gate Lynx': ['LGL', '#B8641A', '#1D3557'], 'North Shore Nighthawks': ['NSN', '#2B2D42', '#8D99AE'], 'Richmond Riptide': ['RIC', '#0F6E9E', '#A8DADC'], 'Surrey Sentinels': ['SUR', '#8C2F39', '#E9C46A']
  };
  // Profile pictures: files staff have added, or one a player uploads from My account (kept in this browser until the real backend exists)
  var AVATARS = { xgoldenacesx: 'avatars/xgoldenacesx.png' };
  function avatarOf(key) { try { var v = localStorage.getItem('uhl-avatar:' + key); if (v) return v; } catch (e) {} return AVATARS[key] || ''; }
  if (typeof window !== 'undefined') window.UHLAvatar = avatarOf;
  var TEAM_IMG = {"Anaheim Ducks":"logos/anaheim-ducks.png","Arizona Coyotes":"logos/arizona-coyotes.png","Buffalo Sabres":"logos/buffalo-sabres.png","Boston Bruins":"logos/boston-bruins.png","Carolina Hurricanes":"logos/carolina-hurricanes.png","Calgary Flames":"logos/calgary-flames.png","Chicago Blackhawks":"logos/chicago-blackhawks.png","Washington Capitals":"logos/washington-capitals.png","Colorado Avalanche":"logos/colorado-avalanche.png","Dallas Stars":"logos/dallas-stars.png","Detroit Red Wings":"logos/detroit-red-wings.png","Edmonton Oilers":"logos/edmonton-oilers.png","Florida Panthers":"logos/florida-panthers.png","New York Islanders":"logos/new-york-islanders.png","Los Angeles Kings":"logos/los-angeles-kings.png","Minnesota Wild":"logos/minnesota-wild.png","Montreal Canadiens":"logos/montreal-canadiens.png","Nashville Predators":"logos/nashville-predators.png","New York Rangers":"logos/new-york-rangers.png","New Jersey Devils":"logos/new-jersey-devils.png","Ottawa Senators":"logos/ottawa-senators.png","Philadelphia Flyers":"logos/philadelphia-flyers.png","Pittsburgh Penguins":"logos/pittsburgh-penguins.png","Seattle Kraken":"logos/seattle-kraken.png","San Jose Sharks":"logos/san-jose-sharks.png","St. Louis Blues":"logos/st-louis-blues.png","Toronto Maple Leafs":"logos/toronto-maple-leafs.png","Tampa Bay Lightning":"logos/tampa-bay-lightning.png","Utah Mammoth":"logos/utah-mammoth.png","Vegas Golden Knights":"logos/vegas-golden-knights.png","Vancouver Canucks":"logos/vancouver-canucks.png","Winnipeg Jets":"logos/winnipeg-jets.png"};
  var BY_AB = {}; Object.keys(TEAMS).forEach(function (n) { if (!BY_AB[TEAMS[n][0]]) BY_AB[TEAMS[n][0]] = n; });
  BY_AB.UTC = 'Utica Comets'; BY_AB.HAR = 'Hartford Wolf Pack'; BY_AB.RIP = 'Richmond Riptide'; BY_AB.ORC = 'North Shore Nighthawks'; BY_AB.TID = 'Delta Dragons';
  function teamOf(key) { key = String(key || '').trim(); if (TEAMS[key]) return [key].concat(TEAMS[key]); var n = BY_AB[key.toUpperCase()]; if (n) return [n].concat(TEAMS[n]);
    var h = 0; for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0; var pal = [['#1D4E89', '#8EC9F2'], ['#7A1F2B', '#E9C46A'], ['#1F5E3B', '#C9E4CA'], ['#3B2F63', '#F2C14E'], ['#2B2D42', '#EF8354']][h % 5];
    var w = key.split(/\s+/); return [key, (w.length > 1 ? w[w.length - 1] : key).slice(0, 3).toUpperCase(), pal[0], pal[1]]; }

  // Shared team accent for light and dark surfaces. Preserve primary hue;
  // black/near-neutral brand primaries use the club's coloured secondary.
  function teamAccent(t) {
    t=typeof t==='string'?{name:t}:t||{};
    var name=String(t.name||'').trim().replace(/\s+/g,' '),known=Object.keys(TEAMS).find(function(k){return k.toLowerCase()===name.toLowerCase();});
    if(!known)known=BY_AB[name.toUpperCase()];
    var palette=known?TEAMS[known]:null,custom=typeof t.color==='string'&&/^#[0-9a-f]{6}$/i.test(t.color)?t.color:null;
    var primary=palette?palette[1]:custom||teamOf(name||t.abbr||'Team')[2],secondary=palette?palette[2]:null;
    function rgb(c){return [1,3,5].map(function(i){return parseInt(c.slice(i,i+2),16);});}
    function L(c){var v=c.map(function(x){x/=255;return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);});return .2126*v[0]+.7152*v[1]+.0722*v[2];}
    function ratio(a,b){a=L(a);b=L(b);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);}
    function hex(c){return '#'+c.map(function(x){return Math.round(x).toString(16).padStart(2,'0');}).join('');}
    // Bars and borders: keep the club's own hue. Lighten or darken in HSL so navy stays blue, not grey;
    // a black or grey primary hands over to a colourful secondary when the club has one, otherwise it goes silver.
    function sat(c){var mx=Math.max.apply(null,c),mn=Math.min.apply(null,c);return mx-mn;}
    function toHsl(c){var r=c[0]/255,g=c[1]/255,b=c[2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,h=0,s2=0,d=mx-mn;if(d){s2=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6;}return [h,s2,l];}
    function fromHsl(h,s2,l){function f(n){var k=(n+h*12)%12,a=s2*Math.min(l,1-l);return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));}return [f(0),f(8),f(4)];}
    function fit(c,bg,up,need){var hsl=toHsl(c);for(var i=0;i<=60;i++){var l=up?hsl[2]+(1-hsl[2])*i/60:hsl[2]*(1-i/60),x=fromHsl(hsl[0],hsl[1],l);if(ratio(x,bg)>=need)return x;}return up?[200,200,200]:[60,60,60];}
    var base=rgb(primary),sec=secondary?rgb(secondary):null,W=[255,255,255],D=[14,24,40];
    if((known==='Edmonton Oilers'||known==='Vancouver Canucks')&&sec)base=sec;
    var gray=sat(base)<30;
    if(gray&&sec&&sat(sec)>30){base=sec;gray=false;}
    if(gray&&sec)base=sec;
    // very dark club colours (navy, black) read as black bars: bring them up to a clear mid tone first
    var hb=toHsl(base);if(hb[2]<.4)base=fromHsl(hb[0],hb[1],gray?.55:.42);
    var light=fit(base,W,false,gray?2.6:3),dark=ratio(base,D)>=3?base:fit(base,D,true,gray?7:3.6);
    return 'light-dark('+hex(light)+','+hex(dark)+')';
  }

  function logoSvg(key, px) {
    var t = teamOf(key), ab = t[1], p = t[2], s2 = t[3], fs = ab.length > 2 ? 13.5 : 16;
    if (TEAM_IMG[t[0]]) return '<img class="uhl-logo-img" src="' + TEAM_IMG[t[0]] + '" alt="" width="' + px + '" height="' + px + '">';
    var light = /^#(F|E|D)/i.test(s2) ? '#0B1626' : '#FFFFFF';
    return '<svg class="uhl-crest" width="' + px + '" height="' + Math.round(px * 1.1) + '" viewBox="0 0 40 44" aria-hidden="true">' +
      '<path d="M5 2h30a3 3 0 0 1 3 3v16c0 11-8.2 17.6-18 21C10.2 38.6 2 32 2 21V5a3 3 0 0 1 3-3z" fill="' + p + '"/>' +
      '<path d="M7.5 5.5h25a1.5 1.5 0 0 1 1.5 1.5v14c0 8.6-6.2 14-14 17-7.8-3-14-8.4-14-17V7a1.5 1.5 0 0 1 1.5-1.5z" fill="none" stroke="' + s2 + '" stroke-width="1.6" opacity=".9"/>' +
      '<path d="M12 29.5l8 4 8-4" fill="none" stroke="' + s2 + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      (px < 20 ? '' : '<text x="20" y="' + (ab.length > 2 ? 22.5 : 23.5) + '" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-size="' + fs + '" letter-spacing=".3" fill="#FFFFFF">' + esc(ab) + '</text>') + '</svg>';
  }
  function decorate(rootEl) {
    var els = rootEl.querySelectorAll('[data-logo]');
    for (var i = 0; i < els.length; i++) { var e = els[i], k = e.getAttribute('data-logo'), px = Number(e.getAttribute('data-px')) || e.offsetWidth || 28;
      if (e.__lk === k + px) continue; e.__lk = k + px; e.innerHTML = logoSvg(k, px); e.setAttribute('title', teamOf(k)[0]); }
    var as = rootEl.querySelectorAll('a[href^="team.html#"], a[href^="franchises.html#"]');
    for (var j = 0; j < as.length; j++) { var a = as[j]; if (a.hasAttribute('data-nologo') || a.querySelector('[data-logo], .uhl-crest, .uhl-il') || a.closest('[data-nologo]')) continue;
      var row = a.closest('tr, li, [role="listitem"]'); if (row && row.querySelector('[data-logo]')) continue; var pe = a.parentElement, gp = pe && pe.parentElement; if ((pe && pe.querySelector(':scope > [data-logo]')) || (gp && gp.querySelector(':scope > [data-logo]'))) continue;
      var txt = (a.textContent || '').trim(); if (!TEAMS[txt] && !BY_AB[txt]) continue;
      var sp = document.createElement('span'); sp.className = 'uhl-il'; sp.innerHTML = logoSvg(txt, 18); a.insertBefore(sp, a.firstChild); }
  }
  if (typeof window !== 'undefined') { window.UHLTeam = teamOf; window.UHLLogo = logoSvg; window.UHLTeamAccent = teamAccent; }
  var NOTES = (typeof window !== 'undefined' && window.UHL_LIVE) ? [] : [
    ['n1', 'games', 'Two games tonight: Edmonton at 10:30, Seattle at 11:00 PM ET', 'You are in the lineup at C. Lineups lock at puck drop.', '2h', 'game.html'],
    ['n2', 'team', 'Lineup confirmed for Wednesday', 'Your GM set the lines for the Edmonton game.', '3h', 'lineups.html'],
    ['n3', 'offers', 'New contract offer from Toronto', '$2.4M for 2 seasons. Respond within 24 hours.', '5h', 'account.html'],
    ['n4', 'league', 'Trade approved: Calgary and Boston', 'HipCheckHank moves to Boston. Posted to transactions.', 'Yesterday', 'transactions.html'],
    ['n5', 'support', 'Staff replied to your ticket', 'Ticket #1042 (lag complaint) has a new reply.', 'Yesterday', 'support.html'],
    ['n6', 'team', 'DangleDan88 suspended for 1 game', 'He cannot be placed in Wednesday\'s lineup.', 'Jan 19', 'discipline.html'],
    ['n7', 'games', 'Week 5 schedule published', 'Vancouver plays 6 games: two a night Mon, Tue and Wed.', 'Jan 18', 'schedule.html'],
    ['n8', 'league', 'Entry draft starts Sunday at 7 PM ET', 'The board and eligible list are live.', 'Jan 17', 'draft.html']
  ];
  function readSet() { try { return JSON.parse(localStorage.getItem('uhl-read') || '{}') || {}; } catch (e) { return {}; } }
  function unread() { var r = readSet(); return NOTES.filter(function (n) { return !r[n[0]]; }).length; }
  if (typeof window !== 'undefined') { window.UHLNotes = NOTES; window.UHLReadSet = readSet; window.UHLMarkRead = function (ids) { var r = readSet(); ids.forEach(function (i) { r[i] = 1; }); try { localStorage.setItem('uhl-read', JSON.stringify(r)); } catch (e) {} var b = document.querySelector('.uhl-bell i'); var u = unread(); if (b) { b.textContent = u; b.hidden = !u; } }; }
  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };

  function parse(src) {
    var root = { tag: '#root', children: [] }, stack = [root];
    var re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;
    var last = 0, m;
    while ((m = re.exec(src))) {
      if (m.index > last) stack[stack.length - 1].children.push({ text: src.slice(last, m.index) });
      last = re.lastIndex;
      var tag = m[2], lower = tag.toLowerCase();
      if (m[1]) {
        for (var i = stack.length - 1; i > 0; i--) { if (stack[i].tag.toLowerCase() === lower) { stack.length = i; break; } }
        continue;
      }
      var node = { tag: tag, attrs: parseAttrs(m[3] || ''), children: [] };
      stack[stack.length - 1].children.push(node);
      if (!m[4] && !VOID[lower]) stack.push(node);
    }
    if (last < src.length) stack[stack.length - 1].children.push({ text: src.slice(last) });
    return root;
  }
  function parseAttrs(s) {
    var out = [], re = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g, m;
    while ((m = re.exec(s))) out.push([m[1], m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : null)]);
    return out;
  }

  function lookup(path, scopes) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false; if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^'.*'$|^".*"$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.'), head = parts[0], base;
    for (var i = 0; i < scopes.length; i++) { if (scopes[i] && Object.prototype.hasOwnProperty.call(scopes[i], head)) { base = scopes[i][head]; break; } }
    for (var j = 1; j < parts.length; j++) { if (base == null) return undefined; base = base[parts[j]]; }
    return base;
  }
  function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  function interp(str, scopes) { return str.replace(HOLE, function (_, p) { var v = lookup(p, scopes); return v == null ? '' : esc(v); }); }

  var handlers = [];
  function render(node, scopes) {
    if (node.text !== undefined) return interp(node.text, scopes);
    var tag = node.tag, lower = tag.toLowerCase();
    var kids = function (sc) { var h = ''; for (var i = 0; i < node.children.length; i++) h += render(node.children[i], sc); return h; };
    if (lower === '#root' || lower === 'x-dc') return kids(scopes);
    if (lower === 'helmet') return '';
    if (lower === 'sc-if') { var cond = attrHole(node, 'value', scopes); return cond ? kids(scopes) : ''; }
    if (lower === 'sc-for') {
      var list = attrHole(node, 'list', scopes) || [], as = attrRaw(node, 'as') || 'item', html = '';
      for (var k = 0; k < list.length; k++) { var sc = {}; sc[as] = list[k]; sc.$index = k; html += kids([sc].concat(scopes)); }
      return html;
    }
    var out = '<' + tag, evs = [];
    for (var a = 0; a < node.attrs.length; a++) {
      var name = node.attrs[a][0], val = node.attrs[a][1];
      if (/^hint-/.test(name)) continue;
      if (val === null) { out += ' ' + name; continue; }
      var whole = val.match(/^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/);
      if (/^on[A-Z]/.test(name)) {
        var fn = whole ? lookup(whole[1], scopes) : null;
        if (typeof fn === 'function') { handlers.push(fn); evs.push(name.slice(2).toLowerCase() + ':' + (handlers.length - 1)); }
        continue;
      }
      if (whole) {
        var v = lookup(whole[1], scopes);
        if (v === false || v == null) continue;
        if (v === true) { out += ' ' + name; continue; }
        out += ' ' + name + '="' + esc(v) + '"';
      } else out += ' ' + name + '="' + interp(val, scopes) + '"';
    }
    if (evs.length) out += ' data-dc-ev="' + evs.join(';') + '"';
    out += '>';
    if (VOID[lower]) return out;
    return out + kids(scopes) + '</' + tag + '>';
  }
  function attrRaw(node, n) { for (var i = 0; i < node.attrs.length; i++) if (node.attrs[i][0] === n) return node.attrs[i][1]; return null; }
  function attrHole(node, n, scopes) { var v = attrRaw(node, n); if (v == null) return undefined; var m = v.match(/^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/); return m ? lookup(m[1], scopes) : v; }

  function readDark() {
    try { var s = localStorage.getItem('uhl-dark'); if (s !== null) return s === '1'; } catch (e) {}
    return false; // light mode is the site default; the toggle remembers a viewer's choice
  }
  function applyTheme(dark) { document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light'); }

  var ICON = {
    chev: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>',
    moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path></svg>',
    sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>',
    menu: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg>',
    bell: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"></path><path d="M10.3 21a2 2 0 0 0 3.4 0"></path></svg>',
    user: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg>'
  };
  function here() { var p = location.pathname.split('/').pop() || 'index.html'; if (p.indexOf('.') < 0) p += '.html'; return p; }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function isOn(item) { var h = currentNavUrl(); if (item[1] === h) return true; return !!(item[2] && item[2].some(function (c) { return c[1] === h; })); }
  function menuHtml(id, items) {
    return '<div class="uhl-dd" id="' + id + '" hidden>' + items.map(function (c) { return '<a href="' + c[1] + '"' + (c[1] === currentNavUrl() ? ' aria-current="page"' : '') + '><strong>' + esc(c[0]) + '</strong><span>' + esc(c[2] || '') + '</span></a>'; }).join('') + '</div>';
  }
  function proHref(v) { return v==='overview'?'proleague.html':'proleague.html?view='+v; }
  var PRO_SECTIONS = [['Overview',proHref('overview')],['Matchups',proHref('matchups')],['Schedule',proHref('schedule')],['Standings',proHref('standings')],['Stats',proHref('stats')],['Power Rankings',proHref('rankings')],['Teams',proHref('teams')],['Rosters',proHref('rosters')],['Free agents',proHref('freeagents')],['Transactions',proHref('transactions')],['Lineups',proHref('lineups')]];
  var PRO_NAV = [['News',proHref('news'),[['News',proHref('news'),'League announcements and recaps'],['Media',proHref('media'),'Highlights and streams'],['Season timeline',proHref('timeline'),'Key dates']]],['Rules',proHref('rules'),[['Rulebook',proHref('rules'),'Pro League rules'],['Discipline log',proHref('discipline'),'Pro League disciplinary decisions']]],['Players',proHref('players'),[['Player directory',proHref('players'),'Pro League participants']]],['History',proHref('history'),[['Record book',proHref('records'),'All-time Pro League records'],['Season archive',proHref('history'),'Past seasons and events']]]];
  function currentNavUrl() { if (here()==='game.html' && isProPage()) return proHref('matchups'); if (!isProPage() || here()==='proleague-staff.html') return here(); var v=new URLSearchParams(location.search).get('view')||'overview'; return proHref(v); }
  // Pro League pages, plus NHL page templates opened for a Pro game (game.html?league=pro), keep the Pro header and footer
  function isProPage() { return LIVE && (['proleague.html','proleague-staff.html'].indexOf(here()) >= 0 || (here() === 'game.html' && /[?&]league=pro(&|$)/.test(location.search))); }
  function buildShell(rootEl) {
    if (document.getElementById('uhl-top')) return;
    var top = document.createElement('header');
    top.id = 'uhl-top';
    if(isProPage()) document.documentElement.classList.add('uhl-pro-context');
    var proPage = isProPage();
    var lg = curLeague();
    var sections=proPage?PRO_SECTIONS:SECTIONS, navItems=proPage?PRO_NAV:NAV, current=currentNavUrl();
    var inLeague = proPage || SECTIONS.some(function (x) { return x[1] === here(); });
    var nav = navItems.map(function (n, i) {
      if (!n[2]) return '<a class="uhl-nl" href="' + n[1] + '"' + (isOn(n) ? ' aria-current="page"' : '') + '>' + n[0] + '</a>';
      return '<div class="uhl-ni"><button type="button" class="uhl-nl" data-dd="dd' + i + '" aria-expanded="false"' + (isOn(n) ? ' data-on="1"' : '') + '>' + n[0] + ICON.chev + '</button>' + menuHtml('dd' + i, n[2]) + '</div>';
    }).join('');
    var badge = function(l) { return '<i class="uhl-lgb ' + l[0] + '"' + (l[0]==='pro' ? ' style="background:#173c29;color:#f1d187"' : '') + '>' + esc(l[2]) + '</i>'; };
    var lgMenu = '<div class="uhl-dd lg" id="ddlg" hidden><span class="uhl-ddh">Leagues</span>' + LEAGUES.map(function (l) {
      return '<button type="button" class="uhl-lgo" data-lg="' + l[0] + '"' + (l[0] === lg[0] ? ' aria-current="true"' : '') + '>' + badge(l) + '<span><strong>' + esc(l[1]) + '</strong><span>' + esc(l[3]) + '</span></span></button>';
    }).join('') + '</div>';
    var leagueBtn = '<div class="uhl-ni"><button type="button" class="uhl-lgbtn' + (inLeague ? ' on' : '') + '" data-dd="ddlg" aria-expanded="false">' + badge(lg) + '<span>' + esc(lg[1]) + '</span>' + ICON.chev + '</button>' + lgMenu + '</div>';
    if (LEAGUES.length === 1) leagueBtn = '<div class="uhl-ni"><a class="uhl-lgbtn' + (inLeague ? ' on' : '') + '" href="index.html" style="text-decoration:none"><i class="uhl-lgb ' + lg[0] + '">' + lg[2] + '</i><span>' + esc(lg[1]) + '</span></a></div>';
    var sub = '<div class="uhl-sub"><div class="uhl-sub-in"><span class="uhl-sub-t">' + badge(lg) + esc(lg[1]) + '</span><nav aria-label="' + esc(lg[1]) + '">' + sections.map(function (x) { return '<a href="' + x[1] + '"' + (x[1] === current ? ' aria-current="page"' : '') + '>' + x[0] + '</a>'; }).join('') + '</nav></div></div>';
    var drawer = '<div class="uhl-dg"><span>' + esc(lg[1]) + '</span>' + sections.map(function (x) { return '<a href="' + x[1] + '"' + (x[1] === current ? ' aria-current="page"' : '') + '>' + x[0] + '</a>'; }).join('') + '</div>' +
      (LEAGUES.length > 1 ? '<div class="uhl-dg"><span>Switch league</span>' + LEAGUES.map(function (l) { return '<a href="#" data-lg="' + l[0] + '"' + (l[0] === lg[0] ? ' aria-current="page"' : '') + '>' + esc(l[1]) + '</a>'; }).join('') + '</div>' : '') +
      navItems.map(function (n) { return '<div class="uhl-dg"><span>' + n[0] + '</span>' + (n[2] || [[n[0], n[1]]]).map(function (c) { return '<a href="' + c[1] + '"' + (c[1] === here() ? ' aria-current="page"' : '') + '>' + esc(c[0]) + '</a>'; }).join('') + '</div>'; }).join('') +
      '<div class="uhl-dg"><span>My UHL</span>' + MINE.map(function (c) { return '<a href="' + c[1] + '">' + c[0] + '</a>'; }).join('') + '<a href="#" id="uhl-theme2">Switch light or dark mode</a></div>';
    top.innerHTML = '<div class="uhl-top-in">' +
      (proPage ? '<a class="uhl-brand" href="proleague.html" aria-label="Pro League home"><span class="uhl-mark"><img src="proleague-logo.webp" alt=""></span><span class="uhl-word"><b>PRO LEAGUE</b><small>United Hockey League</small></span></a>' : '<a class="uhl-brand" href="index.html" aria-label="UHL home"><span class="uhl-mark"><img src="logo.png" alt=""></span><span class="uhl-word"><b>UHL</b><small>United Hockey League</small></span></a>') +
      '<nav class="uhl-nav" aria-label="Main">' + (leagueBtn + nav) + '</nav>' +
      '<div class="uhl-act">' +
        (LIVE ? '' : '<div class="uhl-ni"><button type="button" class="uhl-ib uhl-bell" data-dd="ddbell" aria-expanded="false" aria-label="Notifications">' + ICON.bell + '<i' + (unread() ? '' : ' hidden') + '>' + unread() + '</i></button>' +
          '<div class="uhl-dd right uhl-nd" id="ddbell" hidden><div class="uhl-ndh"><b>Notifications</b><button type="button" class="uhl-mark">Mark all read</button></div>' + NOTES.slice(0, 5).map(function (n) { var r = readSet()[n[0]]; return '<a href="' + n[5] + '" data-note="' + n[0] + '"' + (r ? '' : ' class="new"') + '><strong>' + esc(n[2]) + '</strong><span>' + esc(n[3]) + ' · ' + n[4] + '</span></a>'; }).join('') + '<a href="notifications.html" class="uhl-ndall"><strong>See all notifications</strong></a></div></div>') +
        '<button type="button" class="uhl-ib" id="uhl-theme" aria-label="Switch light or dark mode"></button>' +
        (LIVE ? '<div class="uhl-ni" id="uhl-auth"></div>' : '<div class="uhl-ni"><button type="button" class="uhl-me" data-dd="ddme" aria-expanded="false">' + ICON.user + '<span>My UHL</span>' + ICON.chev + '</button>' + menuHtml('ddme', MINE).replace('class="uhl-dd"', 'class="uhl-dd right"') + '</div>') +
        '<button type="button" class="uhl-ib uhl-burger" aria-label="Open menu" aria-expanded="false" aria-controls="uhl-drawer">' + ICON.menu + '</button>' +
      '</div></div>' + (inLeague ? sub : '') +
      '<div class="uhl-drawer" id="uhl-drawer" hidden>' + (drawer) + '</div>';
    document.body.insertBefore(top, document.body.firstChild);
    var foot = document.createElement('footer');
    foot.id = 'uhl-foot';
    foot.innerHTML = '<div class="uhl-foot-in"><div class="uhl-fb"><span class="uhl-mark sm"><img src="logo.png" alt=""></span><div><b>United Hockey League</b><small>EA NHL 6v6 esports since Season 1. Xbox and PlayStation.</small></div></div>' +
      '<div class="uhl-fc"><span>' + esc(curLeague()[1]) + '</span>' + SECTIONS.map(function (x) { return '<a href="' + x[1] + '">' + x[0] + '</a>'; }).join('') + '</div>' +
      NAV.filter(function (n) { return n[2]; }).map(function (n) { return '<div class="uhl-fc"><span>' + n[0] + '</span>' + n[2].map(function (c) { return '<a href="' + c[1] + '">' + c[0] + '</a>'; }).join('') + '</div>'; }).join('') +
      '<div class="uhl-fc"><span>My UHL</span>' + MINE.map(function (c) { return '<a href="' + c[1] + '">' + c[0] + '</a>'; }).join('') + '</div></div>' +
      '<div class="uhl-foot-base"><span>© 2026 United Hockey League</span><span>Not affiliated with EA Sports or the NHL.</span></div>';
    if (proPage) foot.innerHTML = '<div class="uhl-foot-in"><div class="uhl-fb"><span class="uhl-mark sm"><img src="proleague-logo.webp" alt=""></span><div><b>UHL Pro League</b><small>Open roster EA NHL competition.</small></div></div><div class="uhl-fc"><span>Pro League</span><a href="proleague.html">Overview</a><a href="proleague-staff.html">Staff portal</a></div><div class="uhl-fc"><span>United Hockey League</span><a href="index.html">UHL NHL</a><a href="account.html">My account</a><a href="support.html">Help and tickets</a></div></div><div class="uhl-foot-base"><span>© 2026 United Hockey League</span><span>Not affiliated with EA Sports or the NHL.</span></div>';
    document.body.appendChild(foot);
    function closeAll(except) {
      var bs = top.querySelectorAll('[data-dd]');
      for (var i = 0; i < bs.length; i++) { if (bs[i] === except) continue; bs[i].setAttribute('aria-expanded', 'false'); var m = document.getElementById(bs[i].getAttribute('data-dd')); if (m) m.hidden = true; }
    }
    top.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-dd]');
      if (b) { ev.stopPropagation(); var m = document.getElementById(b.getAttribute('data-dd')); var open = m.hidden || (Date.now() - (b.__hov || 0) < 600); closeAll(b); m.hidden = !open; b.setAttribute('aria-expanded', String(open)); return; }
      var lb = ev.target.closest('[data-lg]');
      if (lb) { ev.preventDefault(); if (LIVE) { var target = lb.getAttribute('data-lg') === 'pro' ? 'proleague.html' : 'index.html'; if (here() === target) { closeAll(); } else location.href = target; return; } setLeague(lb.getAttribute('data-lg')); if (SECTIONS.some(function (x) { return x[1] === here(); })) location.reload(); else location.href = 'index.html'; return; }
      var bg = ev.target.closest('.uhl-burger');
      if (bg) { var d = document.getElementById('uhl-drawer'); d.hidden = !d.hidden; bg.setAttribute('aria-expanded', String(!d.hidden)); return; }
      var nt = ev.target.closest('[data-note]'); if (nt) window.UHLMarkRead([nt.getAttribute('data-note')]);
      if (ev.target.closest('.uhl-mark')) { ev.stopPropagation(); window.UHLMarkRead(NOTES.map(function (n) { return n[0]; })); var ns = top.querySelectorAll('.uhl-nd a.new'); for (var q = 0; q < ns.length; q++) ns[q].classList.remove('new'); if (window.__uhlComp) window.__uhlComp.forceUpdate(); return; }
      if (ev.target.closest('#uhl-theme, #uhl-theme2') && window.__uhlComp) { ev.preventDefault(); }
      if (ev.target.closest('#uhl-theme, #uhl-theme2') && window.__uhlComp) { var c = window.__uhlComp; c.setState({ dark: !(c.state && c.state.dark) }); }
    });
    top.addEventListener('mouseover', function (ev) {
      if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;
      var b = ev.target.closest('.uhl-nav [data-dd]');
      if (b && b.getAttribute('aria-expanded') !== 'true') { closeAll(); var m = document.getElementById(b.getAttribute('data-dd')); m.hidden = false; b.setAttribute('aria-expanded', 'true'); b.__hov = Date.now(); }
    });
    top.addEventListener('mouseleave', function () { closeAll(); });
    document.addEventListener('click', function () { closeAll(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closeAll(); var d = document.getElementById('uhl-drawer'); if (d) d.hidden = true; } });
  }
  var syncing = false;
  function syncLeague(rootEl) {
    var lg = curLeague(), groups = rootEl.querySelectorAll('[role="group"][aria-label="League"]');
    for (var i = 0; i < groups.length; i++) {
      var bs = groups[i].querySelectorAll('button');
      if (!bs.length) continue;
      for (var j = 0; j < bs.length; j++) {
        if (lg[4].test((bs[j].textContent || '').trim()) && bs[j].getAttribute('aria-pressed') !== 'true' && !syncing) { syncing = true; bs[j].click(); setTimeout(function () { syncing = false; }, 50); }
      }
      groups[i].style.display = 'none';
      var bar = groups[i].closest('.uhl-pagebar');
      if (bar && !Array.prototype.some.call(bar.children, function (c) { return c.style.display !== 'none'; })) bar.style.display = 'none';
    }
  }
  var TICK = {
    nhl: [['FINAL', 'VAN', 4, 'EDM', 2, ''], ['FINAL', 'BOS', 3, 'TOR', 4, 'OT'], ['FINAL', 'SEA', 1, 'CGY', 5, ''], ['FINAL', 'MTL', 2, 'COL', 3, 'SO'], ['FINAL', 'CHI', 6, 'DAL', 3, ''], ['FINAL', 'NSH', 2, 'SJS', 0, ''],
      ['10:30 PM', 'EDM', '8-3-1', 'VAN', '9-2-1', ''], ['10:30 PM', 'TOR', '7-4-1', 'BOS', '6-5-1', ''], ['10:30 PM', 'CGY', '7-3-2', 'SEA', '7-4-1', ''], ['11:00 PM', 'SEA', '7-4-1', 'VAN', '9-2-1', ''], ['11:00 PM', 'MTL', '5-6-1', 'EDM', '8-3-1', ''], ['11:00 PM', 'BOS', '6-5-1', 'CGY', '7-3-2', '']],
    ahl: [['FINAL', 'HER', 5, 'UTC', 2, ''], ['FINAL', 'SJB', 3, 'HAR', 2, 'OT'], ['FINAL', 'GRG', 4, 'BEL', 1, ''], ['10:30 PM', 'BEL', '4-6-0', 'HER', '8-2-0', ''], ['10:30 PM', 'UTC', '5-5-0', 'SJB', '7-2-1', ''], ['11:00 PM', 'HER', '8-2-0', 'UTC', '5-5-0', ''], ['11:00 PM', 'SJB', '7-2-1', 'BEL', '4-6-0', '']],
    evt: [['FINAL', 'RIP', 6, 'ORC', 4, ''], ['FINAL', 'TID', 2, 'SUR', 3, 'OT'], ['7:30 PM', 'ORC', '2-1-0', 'TID', '1-2-0', ''], ['8:10 PM', 'SUR', '2-0-1', 'RIP', '3-0-0', '']]
  };
  function buildTicker() {
    if (isProPage()) {
      if (document.getElementById('plg-livebar')) return;
      var p = document.createElement('a');
      p.id = 'plg-livebar';
      p.className = 'uhl-live-bar plg-live-bar';
      p.href = 'proleague.html';
      p.innerHTML = '<b>STARTING SOON</b><span>Mondays &amp; Tuesdays at 9:00 PM EST</span><em>Stay tuned for more information</em>';
      document.body.insertBefore(p, document.body.firstChild);
      return;
    }
    if (LIVE) { if (document.getElementById('uhl-livebar')) return; var a = document.createElement('a'); a.id = 'uhl-livebar'; a.className = 'uhl-live-bar'; a.href = 'account.html?tab=signups'; a.innerHTML = '<b>SEASON 9</b><span>Signups are open<i> · Anticipated start January 27, 2027 · Games Wed, Thu and Fri at 9:00, 9:30 and 10:00 PM ET</i></span><em>Sign up</em>'; document.body.insertBefore(a, document.body.firstChild); return; }
    if (document.getElementById('uhl-tick')) return;
    var lg = curLeague(), list = TICK[lg[0]] || [];
    var item = function (g) {
      var fin = g[0] === 'FINAL', aw = fin && g[2] > g[4], hw = fin && g[4] > g[2];
      return '<a class="uhl-tg' + (fin ? '' : ' up') + '" href="' + (fin ? 'game.html' : 'matchups.html') + '"><span class="uhl-tr' + (aw ? ' w' : '') + '">' + logoSvg(g[1], 14) + '<b>' + g[1] + '</b><em>' + g[2] + '</em></span><span class="uhl-tr' + (hw ? ' w' : '') + '">' + logoSvg(g[3], 14) + '<b>' + g[3] + '</b><em>' + g[4] + '</em></span><span class="uhl-ts">' + g[0] + (g[5] ? ' / ' + g[5] : '') + '</span></a>';
    };
    var finals = list.filter(function (g) { return g[0] === 'FINAL'; }), up = list.filter(function (g) { return g[0] !== 'FINAL'; });
    var run = '<span class="uhl-tl">Last night</span>' + finals.map(item).join('') + (up.length ? '<span class="uhl-tl">Tonight</span>' + up.map(item).join('') : '');
    var t = document.createElement('div');
    t.id = 'uhl-tick';
    t.setAttribute('role', 'region');
    t.setAttribute('aria-label', lg[1] + ' scores');
    t.innerHTML = '<a class="uhl-tbadge" href="matchups.html"><i class="uhl-lgb ' + lg[0] + '">' + lg[2] + '</i><span>Scores</span></a><div class="uhl-tv"><div class="uhl-tt">' + run + '<span aria-hidden="true" class="uhl-tdup">' + run + '</span></div></div><button type="button" class="uhl-tp" aria-label="Pause scores" aria-pressed="false"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"></path></svg></button>';
    document.body.insertBefore(t, document.body.firstChild);
    var tt = t.querySelector('.uhl-tt');
    tt.style.animationDuration = Math.max(25, list.length * 6) + 's';
    t.querySelector('.uhl-tp').addEventListener('click', function () { var p = t.classList.toggle('paused'); this.setAttribute('aria-pressed', String(p)); this.setAttribute('aria-label', p ? 'Play scores' : 'Pause scores'); this.innerHTML = p ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z"></path></svg>' : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"></path></svg>'; });
  }
  function syncShell(dark) {
    var t = document.getElementById('uhl-theme');
    if (t) { t.innerHTML = dark ? ICON.sun : ICON.moon; t.setAttribute('title', dark ? 'Light mode' : 'Dark mode'); }
  }
  // team names in sample pages point at the matching team page
  function fixLinks(rootEl) {
    var as = rootEl.querySelectorAll('a[href="team.html"]');
    for (var i = 0; i < as.length; i++) {
      var t = (as[i].textContent || '').replace(/\s+/g, ' ').trim().replace(/^(vs|at|@)\s+/i, '');
      if (/^[A-Z][A-Za-z.]+( [A-Z][A-Za-z.]+){1,3}$/.test(t)) as[i].setAttribute('href', 'team.html#' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    }
  }

  // Back link: a small trail of pages visited in this tab, so you can always get back to where you came from
  var TRAIL_KEY = 'uhl-trail';
  function trailGet() { try { return JSON.parse(sessionStorage.getItem(TRAIL_KEY) || '[]') || []; } catch (e) { return []; } }
  function trailPut(t) { try { sessionStorage.setItem(TRAIL_KEY, JSON.stringify(t.slice(-30))); } catch (e) {} }
  // the full address, so tools and views on one page (?tool=games, ?view=standings) count as separate steps
  function curUrl() { return here() + (location.search || '') + (location.hash || ''); }
  function trailStep() {
    var t = trailGet(), u = curUrl();
    if (t.length && t[t.length - 1].u === u) { /* reload */ }
    else if (t.length > 1 && t[t.length - 2].u === u) t.pop();
    else t.push({ u: u, t: '' });
    trailPut(t); drawBack();
  }
  function trailLabel() {
    var h = document.querySelector('#dc-root h1'), t = trailGet();
    if (!t.length) return;
    var txt = h ? (h.textContent || '').replace(/\s+/g, ' ').trim() : document.title.replace(/^UHL\s*/, '');
    if (here() === 'admin.html') txt = 'Staff panel';
    if (here() === 'proleague-staff.html') txt = 'Pro League staff panel';
    if (here() === 'index.html') txt = 'Home';
    if (txt.length > 40) txt = txt.slice(0, 38) + '…';
    t[t.length - 1].t = txt; trailPut(t);
  }
  function drawBack() {
    var bar = document.getElementById('uhl-back'); if (!bar) return;
    var t = trailGet(), prev = t.length > 1 ? t[t.length - 2] : null;
    // Home is a starting point, not somewhere you drill into, so it never shows a back button
    // staff panels have their own sidebar, so they never show it either
    if (!prev || here() === 'index.html' || here() === 'admin.html' || here() === 'proleague-staff.html') { bar.hidden = true; return; }
    bar.hidden = false;
    var a = bar.querySelector('a'); a.setAttribute('href', prev.u); a.querySelector('span').innerHTML = prev.t ? 'Back to <b>' + String(prev.t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }) + '</b>' : 'Back';
  }
  function buildBack() {
    if (document.getElementById('uhl-back')) return;
    var b = document.createElement('div'); b.id = 'uhl-back'; b.hidden = true;
    b.innerHTML = '<div class="uhl-back-in"><a href="#"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M15 18l-6-6 6-6"></path></svg><span>Back</span></a></div>';
    var root = document.getElementById('dc-root'); root.parentNode.insertBefore(b, root);
    b.querySelector('a').addEventListener('click', function (ev) {
      var t = trailGet(); if (t.length < 2) return; ev.preventDefault();
      t.pop(); var dest = t[t.length - 1].u; t.pop(); trailPut(t);
      var cur = here(); if (dest.split('#')[0] === cur) { location.hash = dest.split('#')[1] || ''; if (!dest.split('#')[1]) location.reload(); } else location.href = dest;
    });
    window.addEventListener('hashchange', function () { trailStep(); setTimeout(trailLabel, 700); });
  }
  function boot() {
    var tplEl = document.getElementById('dc-template'), logicEl = document.getElementById('dc-logic'), rootEl = document.getElementById('dc-root');
    var tree = parse(tplEl.textContent);
    var defs = {}; try { defs = JSON.parse(logicEl.getAttribute('data-props') || '{}'); } catch (e) {}
    var props = {}; Object.keys(defs).forEach(function (k) { if (k.charAt(0) !== '$' && defs[k] && 'default' in defs[k]) props[k] = defs[k]['default']; });
    var dark = readDark(); props.dark = dark; applyTheme(dark);
    var queued = false, comp;
    var Comp = window.__DCComponent;
    comp = new Comp(props);
    comp.__draw = function () { if (!queued) { queued = true; setTimeout(function () { queued = false; draw(); }, 0); } };
    comp.props = props;
    comp.state = { dark: dark };
    function draw() {
      handlers = [];
      var vals = comp.renderVals() || {};
      var ae = document.activeElement, fid = ae && ae.id && rootEl.contains(ae) ? ae.id : null, s0 = null, s1 = null;
      try { s0 = ae.selectionStart; s1 = ae.selectionEnd; } catch (e) {}
      rootEl.innerHTML = render(tree, [vals]);
      if (fid) { var fe = document.getElementById(fid); if (fe) { fe.focus(); try { if (s0 != null) fe.setSelectionRange(s0, s1); } catch (e) {} } }
      var els = rootEl.querySelectorAll('[data-dc-ev]');
      for (var i = 0; i < els.length; i++) {
        els[i].getAttribute('data-dc-ev').split(';').forEach(function (pair) {
          var bits = pair.split(':'), fn = handlers[Number(bits[1])];
          this.addEventListener(bits[0], function (ev) { if (this.tagName === 'A' && this.getAttribute('href') === '#') ev.preventDefault(); fn(ev); });
        }, els[i]);
      }
      fixLinks(rootEl);
      decorate(rootEl);
      syncLeague(rootEl);
      syncShell(!!(comp.state && comp.state.dark));
    }
    window.__uhlComp = comp;
    buildShell(rootEl);
    buildTicker();
    buildBack();
    trailStep();
    draw();
    setTimeout(trailLabel, 900);
    if (typeof comp.componentDidMount === 'function') comp.componentDidMount();
    document.addEventListener('click', function (ev) { var a = ev.target.closest && ev.target.closest('a[href="#"]'); if (a) ev.preventDefault(); });
  }
  function DCLogic(p) { this.props = p; this.state = undefined; }
  DCLogic.prototype.setState = function (o) {
    var prev = this.state || {};
    var next = typeof o === 'function' ? o(prev) : o;
    this.state = Object.assign({}, prev, next);
    if (next && 'dark' in next && typeof document !== 'undefined') { applyTheme(!!next.dark); try { localStorage.setItem('uhl-dark', next.dark ? '1' : '0'); } catch (e) {} }
    if (this.__draw) this.__draw();
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__draw) this.__draw(); };
  if (typeof window !== 'undefined') window.DCLogic = DCLogic;
  if (typeof module !== 'undefined') { module.exports = { parse: parse, render: render, DCLogic: DCLogic }; return; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();


/* Approved historical aliases: combine on read, never modify the imported source. */
(function () {
  function mergeHistory(d, groups) {
    if (!d || !d.players || !Array.isArray(groups)) return d;
    const P = d.players, aliases = Object.create(null);
    const own = (k) => Object.prototype.hasOwnProperty.call(P, k);
    const order = (sid) => parseFloat(sid) + (String(sid).endsWith('AHL') ? 0.5 : 0);
    // Preserve repeats within one original identity; suppress identical rows
    // across identities, not legitimate distinct stints in the same season.
    function rows(ids, field) {
      const out = [], seen = new Map();
      ids.forEach(id => {
        const local = new Map();
        (P[id][field] || []).forEach(row => {
          const k = JSON.stringify(row), n = (local.get(k) || 0) + 1;
          local.set(k, n);
          if (n > (seen.get(k) || 0)) out.push(row);
        });
        local.forEach((n,k) => seen.set(k, Math.max(n, seen.get(k) || 0)));
      });
      return out;
    }
    for (const group of groups) {
      if (!Array.isArray(group)) continue;
      const ids = [...new Set(group.filter(k => typeof k === 'string' && own(k) && !aliases[k]))];
      if (ids.length < 2) continue;
      const primary = ids[0], p = Object.assign({}, P[primary]);
      p.aka = [...new Set(ids.flatMap(id => [P[id].n].concat(P[id].aka || [])).filter(n => n && n !== p.n))];
      for (const f of ['s','st','d','t','gl','ea']) {
        p[f] = rows(ids, f);
        if (f !== 'ea') p[f].sort((a,b) => order(a[0])-order(b[0]));
      }
      // The game log has actual game IDs; avoid a second line for the same
      // player/game/side/stat type even if two imported aliases disagree.
      const games = new Set();
      p.gl = p.gl.filter(r => {
        const k = JSON.stringify(r.slice(0,4));
        if (games.has(k)) return false;
        games.add(k); return true;
      });
      P[primary] = p;
      for (const id of ids) {
        aliases[id] = primary;
        if (id === primary) continue;
        delete P[id];
        // Old links and direct lookups continue to work; enumeration and
        // league/franchise leaderboards count only the canonical identity.
        Object.defineProperty(P, id, {value:p,enumerable:false,configurable:true});
      }
    }
    const key = (id) => aliases[id] || id;
    // Historical names on roster/draft rows are deliberately preserved.
    (d.seasons || []).forEach(s => {
      (s.teams || []).forEach(t => {
        (t.roster || []).forEach(r => {r[0] = key(r[0]);});
        (t.mgmt || []).forEach(r => {r[2] = key(r[2]);});
      });
      (s.draft || []).forEach(r => {r[4] = key(r[4]);});
    });
    const awards = new Map();
    d.awards = (d.awards || []).filter(a => {
      const original = a[4];
      if (!original || !aliases[original]) return true;
      a[4] = key(original);
      const k = JSON.stringify([a[0],a[1],a[2],a[4],a[5],a[6]]);
      if (awards.has(k) && awards.get(k) !== original) return false;
      awards.set(k, original); return true;
    });
    d.__legacyAliases = aliases;
    delete d.__uhl;
    return d;
  }
  window.UHLMergeHistory = mergeHistory;
  window.UHLLoadHistory = async function () {
    const response = await fetch('history.json');
    if (!response.ok) throw Error('History archive unavailable');
    const data = await response.json();
    const live = window.UHLLive;
    if (!live || !live.sb) return data; // Offline mockup.
    try {
      const result = await live.sb.rpc('legacy_career_groups');
      if (result.error) throw result.error;
      return mergeHistory(data, result.data);
    } catch (e) {
      console.warn('Historical aliases could not be loaded', e);
      return data; // Read-only archive remains accessible during outage/rollout.
    }
  };
})();
