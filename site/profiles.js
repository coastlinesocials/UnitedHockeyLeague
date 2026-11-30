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
    if (!uid) { delete window.UHLLiveMoves[legacyId]; return; }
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

  async function profilePage() {
    var host = U.appHost();
    host.classList.add('acc-wide');
    var id = decodeURIComponent((location.hash || '').slice(1));
    if (!id && U.user) id = U.user.id;
    if (!id) { host.innerHTML = '<div class="acc-pad"><section class="ua-card"><h2>Player profiles</h2><p class="ua-sub">Pick a player from a roster, the free agent list or the <a class="ua-link" href="players.html">player archive</a>.</p></section></div>'; return; }
    var pr = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url, platform, primary_pos, secondary_pos, shoots, jersey, country, bio, twitch, ea_id, xbox_gt, psn_id, youtube, x_handle, created_at').eq('id', id).maybeSingle();
    var p = pr.data;
    if (!p) { host.innerHTML = '<div class="acc-pad"><section class="ua-card"><h2>Player not found</h2><p class="ua-sub">That profile doesn\'t exist. Try the <a class="ua-link" href="players.html">player archive</a>.</p></section></div>'; return; }
    // Players with UHL history live on their career page, which carries everything
    var lg = await sb.from('legacy_players').select('id').eq('claimed_by', id).limit(1);
    if (lg.data && lg.data[0]) { location.replace('player.html#' + encodeURIComponent(lg.data[0].id)); return; }
    var res = await Promise.all([timeline(id), sb.rpc('player_season', { uid: id }), sb.from('profile_names').select('gamertag, changed_at').eq('user_id', id).order('changed_at', { ascending: false }).limit(10)]);
    var rows = res[0], now = (res[1].data || [])[0], names = res[2].data || [];
    var mine = U.user && U.user.id === id;
    var name = p.gamertag || p.discord_name || 'Player';
    document.title = name + ' · UHL';
    var pos = p.primary_pos ? p.primary_pos + ((p.secondary_pos || []).length ? ' · also ' + p.secondary_pos.join(', ') : '') : 'Position not set';
    var plat = p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PlayStation' : '';
    var sub = [pos, plat, p.shoots ? 'Shoots ' + p.shoots : '', p.jersey != null && p.jersey !== '' ? '#' + p.jersey : '', p.country || ''].filter(Boolean).join(' · ');
    var team = now && now.team_name;
    var hero = '<section class="acc-hero"><div class="acc-in"><div class="acc-id">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<b>' + esc(name.slice(0, 2).toUpperCase()) + '</b>') +
      '<span><span class="acc-k">PLAYER PROFILE' + (team ? ' · ' + esc(team.toUpperCase()) : '') + '</span><h1>' + esc(name) + '</h1><span class="acc-sub">' + esc(sub) + '</span></span>' +
      (mine ? '<a class="acc-pub" href="account.html">Edit my profile</a>' : '') + '</div></div></section>';
    var tiles = [
      ['SEASON', now ? esc(now.season_name) : 'Not signed up', now ? esc(STATUS[now.status] || now.status) : 'Hasn\'t signed up for the current season'],
      ['TEAM', team ? (window.UHLLogo ? '<span class="pf-logo">' + window.UHLLogo(team, 22) + '</span>' : '') + esc(team) : 'None yet', team ? (now.roster_status === 'ir' ? 'Injured reserve' : now.roster_status === 'camp' ? 'Training camp' : 'Active roster') : 'Rosters fill through the draft and bidding'],
      ['POSITION', p.primary_pos ? esc(POS_NAME[p.primary_pos] || p.primary_pos) : 'Not set', (p.secondary_pos || []).length ? 'Can also play ' + esc(p.secondary_pos.join(', ')) : 'No secondary positions'],
      ['ON THE SITE SINCE', p.created_at ? esc(day(p.created_at)) : 'Recently', names.length ? names.length + ' gamertag change' + (names.length === 1 ? '' : 's') : 'Same gamertag since joining']
    ];
    var body = '<div class="pf-tiles">' + tiles.map(function (t) { return '<div class="pf-tile"><span>' + t[0] + '</span><strong>' + t[1] + '</strong><small>' + t[2] + '</small></div>'; }).join('') + '</div>' +
      '<div class="pf-grid"><section class="ua-card pf-main"><h2>Career timeline</h2><p class="ua-sub" style="margin-top:-10px">Everything that happens to this player: moves, contracts, titles, awards and discipline.</p>' + tlHtml(rows) + '</section>' +
      '<aside class="pf-side">' + accountsCard(p) +
        '<section class="ua-card"><h2>About</h2>' + (p.bio ? '<p class="pf-bio">' + esc(p.bio) + '</p>' : '<p class="ua-sub">' + (mine ? 'Add a short bio on <a class="ua-link" href="account.html">My account</a>.' : 'No bio yet.') + '</p>') +
          '<dl class="pf-dl">' + [['Platform', plat], ['Shoots', p.shoots], ['Number', p.jersey != null && p.jersey !== '' ? '#' + p.jersey : ''], ['Country', p.country]].filter(function (x) { return x[1]; }).map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + (x[0] === 'Twitch' ? x[1] : esc(x[1])) + '</dd>'; }).join('') + '</dl></section>' +
        (names.length ? '<section class="ua-card"><h2>Past gamertags</h2>' + names.map(function (n) { return '<div class="pf-name"><span>' + esc(n.gamertag) + '</span><small>until ' + esc(day(n.changed_at)) + '</small></div>'; }).join('') + '</section>' : '') +
        '<section class="ua-card"><h2>UHL history</h2><p class="ua-sub" style="margin:0">' + (mine ? 'Played in Seasons 1 to 8? <a class="ua-link" href="account.html?claim=1">Link your history</a> and your stats, records held, awards and old transactions join this profile.' : 'No Season 1 to 8 career linked. Stats and records held show here once Season 9 games are played.') + '</p></section>' +
      '</aside></div>';
    setTimeout(function () { host.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { var v = b.getAttribute('data-copy'), done = function () { b.textContent = 'Copied'; }; try { navigator.clipboard.writeText(v).then(done, done); } catch (e) { done(); } }; }); }, 0);
    host.innerHTML = hero.replace('acc-hero', 'acc-hero pf-hero') + '<div class="acc-body pf-body">' + body + '</div>';
  }

  window.UHLPages = window.UHLPages || {};
  window.UHLPages['profile.html'] = profilePage;
  if (!window.__uhlPfHash) { window.__uhlPfHash = 1; window.addEventListener('hashchange', function () { if (U.page() === 'profile.html') profilePage(); }); }
})();
