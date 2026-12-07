/* UHL live site: Discord login, the header account menu, the My account signup form and the staff panel.
   Runs on every page after dc-lite.js. The publishable key is meant to be public; database rules protect the data. */
(function () {
  var SUPABASE_URL = 'https://omgqsfevnsiuumpzkzty.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_yLn_1A3aLrIQp5-6EUPCeQ_xJtWteKI';
  var DISCORD = 'https://discord.gg/fSBU8FTW59';

  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var NIGHTS = [['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday']];

  // ---------- Time zones ----------
  // B.C., Yukon, Alberta, the NWT, Manitoba and NW Ontario stopped changing clocks in 2026, and Saskatchewan and
  // Arizona never do. Those use fixed offsets so times are right even if a browser's time data is out of date.
  var TZ = {
    NT: ['America/St_Johns', 'NT', 'Newfoundland'],
    AT: ['America/Halifax', '', 'Atlantic (N.S., N.B., P.E.I.)'],
    ET: ['America/New_York', '', 'Eastern (Ontario, Quebec, US East)'],
    MB: ['Etc/GMT+5', 'MB', 'Manitoba and NW Ontario (year round)'],
    CT: ['America/Chicago', '', 'Central (US)'],
    SK: ['America/Regina', 'CST', 'Saskatchewan'],
    ABT: ['Etc/GMT+6', 'ABT', 'Alberta and the NWT (year round)'],
    MT: ['America/Denver', '', 'Mountain (US)'],
    AZ: ['America/Phoenix', 'MST', 'Arizona'],
    PCT: ['Etc/GMT+7', 'PCT', 'B.C. and Yukon (year round)'],
    PT: ['America/Los_Angeles', '', 'Pacific (US)']
  };
  function browserZone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } }
  function guessZone(z) {
    z = z == null ? browserZone() : z;
    if (/Vancouver|Whitehorse|Dawson|Fort_Nelson|Etc\/GMT\+7$/.test(z)) return 'PCT';
    if (/Edmonton|Yellowknife|Inuvik|Etc\/GMT\+6$/.test(z)) return 'ABT';
    if (/Winnipeg|Rainy_River|Etc\/GMT\+5$/.test(z)) return 'MB';
    if (/Regina|Swift_Current/.test(z)) return 'SK';
    if (/Phoenix/.test(z)) return 'AZ';
    if (/St_Johns/.test(z)) return 'NT';
    if (/Halifax|Moncton|Glace_Bay|Goose_Bay/.test(z)) return 'AT';
    if (/New_York|Toronto|Detroit|Montreal|Nipigon|Thunder_Bay|Iqaluit|Indiana|Kentucky/.test(z)) return 'ET';
    if (/Chicago|Rankin|Resolute|Menominee|North_Dakota|Mexico_City/.test(z)) return 'CT';
    if (/Denver|Boise|Cambridge_Bay/.test(z)) return 'MT';
    if (/Los_Angeles|Tijuana/.test(z)) return 'PT';
    return '';
  }
  var UHLTime = window.UHLTime = {
    TZ: TZ, guess: guessZone,
    // the viewer's zone code: their profile setting, or a guess from their device
    code: function () { var p = (window.UHLLive && window.UHLLive.profile) || {}, c = p.timezone === 'PT' && guessZone() === 'PCT' ? 'PCT' : p.timezone; return TZ[c] ? c : guessZone(); },
    // an IANA zone for Intl, or undefined to use the device's own clock
    zone: function (c) { c = c || UHLTime.code(); return TZ[c] ? TZ[c][0] : undefined; },
    label: function (d, c) { c = c || UHLTime.code(); if (TZ[c] && TZ[c][1]) return TZ[c][1]; try { return new Intl.DateTimeFormat('en-US', { timeZone: UHLTime.zone(c), timeZoneName: 'short' }).formatToParts(new Date(d)).filter(function (x) { return x.type === 'timeZoneName'; })[0].value; } catch (e) { return ''; } },
    time: function (d, c) { return new Date(d).toLocaleTimeString(undefined, { timeZone: UHLTime.zone(c), hour: 'numeric', minute: '2-digit' }) + ' ' + UHLTime.label(d, c); },
    when: function (d) { return new Date(d).toLocaleString(undefined, { timeZone: UHLTime.zone(), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    opts: function (o) { o = o || {}; o.timeZone = UHLTime.zone(); return o; }
  };
  var ZONES = Object.keys(TZ).map(function (k) { return [k, TZ[k][2]]; }).concat([['Other', 'Somewhere else']]);
  var STATUS = { pending: 'PENDING REVIEW', draft_eligible: 'DRAFT ELIGIBLE', bidding_eligible: 'BIDDING ELIGIBLE', signed: 'SIGNED', declined: 'NOT ACCEPTED', withdrawn: 'WITHDRAWN' };
  var ROLE_NAME = { lead: 'Lead Founder', founder: 'Founder', commish: 'NHL Commissioner', staff: 'League Staff', media: 'Media' };
  var DISCORD_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.7 19.7 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.6 19.6 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function page() { var p = location.pathname.split('/').pop() || 'index.html'; if (p.indexOf('.') < 0) p += '.html'; return p; }
  function $(id) { return document.getElementById(id); }

  var sb = null;
  try { sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch (e) { console.error('UHL: Supabase did not load', e); }
  var UHL = window.UHLLive = { sb: sb, user: null, profile: null, role: null, ready: null };
  // Fictional test players only live inside their own test season; lists and searches elsewhere leave them out.
  UHL.dropTestPlayers = async function (rows, key) {
    rows = rows || []; if (!rows.length || !sb) return rows;
    var r = await sb.from('test_players').select('user_id'); if (r.error || !(r.data || []).length) return rows;
    var t = {}; r.data.forEach(function (x) { t[x.user_id] = 1; });
    return rows.filter(function (x) { return !t[x[key || 'id']]; });
  };

  function login() {
    if (!sb) return;
    var back = location.origin + location.pathname;
    sb.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: back } });
  }
  UHL.login = login;

  async function loadMe() {
    UHL.user = null; UHL.profile = null; UHL.role = null;
    if (!sb) return;
    var res = await sb.auth.getSession();
    var session = res.data && res.data.session;
    if (!session) return;
    UHL.user = session.user;
    var p = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    UHL.profile = p.data || null;
    var r = await sb.from('staff').select('role').eq('user_id', session.user.id).maybeSingle();
    UHL.role = r.data ? r.data.role : null;
    try { var bn = await sb.from('bans').select('reason').eq('user_id', session.user.id).maybeSingle(); UHL.banned = bn.data || null; } catch (e) { UHL.banned = null; }
    try { var ts = await sb.from('team_staff').select('id').eq('user_id', session.user.id).limit(1); UHL.mgmt = !!(ts.data && ts.data.length); } catch (e) { UHL.mgmt = false; }
  }

  function displayName(p,uid,staffView) {
    p=p||{};
    var gt=String(p.gamertag||'').trim(),dn=String(p.discord_name||'').trim();
    var key=uid||p.id||p.user_id;
    return gt||dn||(staffView&&p.discord_id?String(p.discord_id):key?'Account '+String(key).slice(0,8):'Account unavailable');
  }
  UHL.displayName=displayName;

  // ---------- header account menu ----------

  // ---------- signups: everything a player can sign up for, for the menu and My account ----------
  async function loadSignupMenu() {
    if (!UHL.user) { UHL.signups = null; return; }
    var items = [];
    try {
      var sr = await sb.from('seasons').select('id, name, league').eq('signups_open', true).order('created_at', { ascending: false }).limit(1);
      var s = sr.data && sr.data[0];
      if (s) {
        var su = await sb.from('signups').select('status').eq('season_id', s.id).eq('user_id', UHL.user.id).maybeSingle();
        var st = su.data && su.data.status !== 'withdrawn' ? su.data.status : null;
        items.push({ key: 'nhl', league: 'UHL NHL', logo: 'logo.png', name: s.name, done: !!st, status: st ? (STATUS[st] || st).toLowerCase().replace(/^\w/, function (c) { return c.toUpperCase(); }) : 'Not signed up yet' });
      }
    } catch (e) {}
    try {
      var pl = await sb.rpc('plg_list');
      var open = (pl.data || []).filter(function (e) { return e.status === 'open'; });
      for (var i = 0; i < open.length; i++) {
        var e = open[i], v = await sb.rpc('plg_view', { p_event: e.id }), d = v.data || {};
        items.push({ key: 'pro-' + e.id, league: 'UHL Pro League', logo: 'proleague-logo.webp', name: e.name, done: !!d.registered, status: d.registered ? (d.my_team ? 'Registered · on a team' : 'Registered') : 'Not registered yet', event: e, view: d });
      }
    } catch (e) {}
    UHL.signups = items;
  }
  function renderAuth() {
    document.body.classList.toggle('uhl-is-staff', !!UHL.role);
    var host = $('uhl-auth');
    if (!host) return;
    if (!UHL.user) {
      host.innerHTML = '<button type="button" class="uhl-me uhl-login" id="uhl-login">' + DISCORD_ICON + '<span>Log in</span></button>';
      $('uhl-login').onclick = login;
    } else {
      var p = UHL.profile || {};
      var name = displayName(p,UHL.user.id,true);
      var SU = UHL.signups || [], todo = SU.filter(function (x) { return !x.done; });
      var suSub = !UHL.signups ? 'Seasons and events you can join' : todo.length ? (todo.length === 1 ? todo[0].name + ' is open: sign up now' : todo.length + ' signups open: sign up now') : SU.length ? SU.map(function (x) { return x.name + ': ' + x.status.toLowerCase(); }).join(' · ') : 'No signups open right now';
      var items = [['Signups', 'account.html?tab=signups', suSub, todo.length], ['My account', 'account.html?tab=profile', 'Your profile, links and history'], ['Apply', 'apply.html', 'Own, GM or join the staff'], ['Help and tickets', 'support.html', 'Questions, disputes and bug reports']];
      if (UHL.mgmt) items.splice(1, 0, ['Manager hub', 'manager.html', 'Run your team: roster, draft, bids, trades']);
      // staff panels: the one for the league you're in comes first
      var onPro = /^proleague/.test(page()), staffItems = [];
      if (UHL.role) staffItems.push([UHL.proStaff ? 'UHL NHL staff panel' : 'Staff panel', 'admin.html', ROLE_NAME[UHL.role] || 'League staff']);
      if (UHL.proStaff) staffItems[onPro ? 'unshift' : 'push'](['Pro League staff panel', 'proleague-staff.html', 'Pro League ' + (UHL.proStaff === 'admin' ? 'administrator' : 'staff')]);
      items = items.concat(staffItems);
      host.innerHTML = '<button type="button" class="uhl-me" data-dd="ddme" aria-expanded="false">' +
        (p.avatar_url ? '<img class="uhl-av" src="' + esc(p.avatar_url) + '" alt="">' : '<b class="uhl-av uhl-av-i" aria-hidden="true">' + esc(name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'ME') + '</b>') + '<span>' + esc(name) + '</span>' + (todo.length ? '<i class="uhl-me-dot" title="Signups are open"></i>' : '') +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
        '<div class="uhl-dd right" id="ddme" hidden>' + items.map(function (c) { return '<a href="' + c[1] + '"' + (c[3] ? ' class="uhl-dd-hot"' : '') + '><strong>' + esc(c[0]) + (c[3] ? ' <i class="uhl-dd-open">OPEN</i>' : '') + '</strong><span>' + esc(c[2]) + '</span></a>'; }).join('') +
        '<a href="#" id="uhl-logout"><strong>Log out</strong><span>' + esc(p.discord_name || '') + '</span></a></div>';
      $('uhl-logout').onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
    }
    // drawer (phone menu)
    var dr = $('uhl-drawer');
    if (dr) {
      var g = dr.querySelector('.uhl-dg-auth');
      if (!g) { g = document.createElement('div'); g.className = 'uhl-dg uhl-dg-auth'; dr.insertBefore(g, dr.firstChild); }
      g.innerHTML = UHL.user
        ? '<span>Signed in as ' + esc(displayName(UHL.profile,UHL.user.id,true)) + '</span><a href="account.html?tab=signups">Signups' + ((UHL.signups || []).some(function (x) { return !x.done; }) ? ' <i class="uhl-dd-open">OPEN</i>' : '') + '</a><a href="account.html?tab=profile">My account</a><a href="apply.html">Apply</a><a href="support.html">Help and tickets</a>' + (UHL.proStaff && /^proleague/.test(page()) ? '<a href="proleague-staff.html">Pro League staff panel</a>' : '') + (UHL.role ? '<a href="admin.html">' + (UHL.proStaff ? 'UHL NHL staff panel' : 'Staff panel') + '</a>' : '') + (UHL.proStaff && !/^proleague/.test(page()) ? '<a href="proleague-staff.html">Pro League staff panel</a>' : '') + '<a href="#" class="uhl-dlo">Log out</a>'
        : '<span>My UHL</span><a href="#" class="uhl-dli">Log in with Discord</a>';
      var li = g.querySelector('.uhl-dli'); if (li) li.onclick = function (e) { e.preventDefault(); login(); };
      var lo = g.querySelector('.uhl-dlo'); if (lo) lo.onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
    }
    if (UHL.user && window.UHLBell) window.UHLBell(host);
  }

  // ---------- a host for page apps, outside the template so re-renders never wipe it ----------
  function appHost() {
    var h = $('uhl-app');
    if (h) return h;
    h = document.createElement('div');
    h.id = 'uhl-app';
    h.className = 'ua';
    var root = $('dc-root');
    root.parentNode.insertBefore(h, root.nextSibling);
    return h;
  }


  function loginCard(title, text) {
    return '<section class="ua-card"><div class="ua-head"><h2>' + esc(title) + '</h2><p class="ua-sub">' + esc(text) + '</p></div>' +
      '<div class="ua-actions"><button class="ua-btn ua-discord" type="button" id="ua-login">' + DISCORD_ICON + 'Log in with Discord</button></div>' +
      '<p class="ua-fine">We use your Discord name, picture and ID for your UHL profile and team roles in the server. We never see your Discord password.</p></section>';
  }

  // ---------- Season 1 to 8 history: find and claim your old profile ----------
  var legacyCache = null;
  async function loadLegacy() {
    if (legacyCache) return legacyCache;
    var all = [];
    for (var from = 0; from < 20000; from += 1000) {
      var r = await sb.from('legacy_players').select('id, name, aka, seasons, last_team, claimed_by').order('id').range(from, from + 999);
      if (r.error) throw r.error;
      all = all.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
    }
    legacyCache = all;
    return all;
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function seasonsText(a) { return (a || []).map(function (s) { return s === '8-AHL' ? 'S8 AHL' : 'S' + s; }).join(', '); }
  function searchLegacy(list, q, limit) {
    var n = norm(q); if (n.length < 2) return [];
    var out = [];
    list.forEach(function (l) {
      var names = [l.name].concat(l.aka || []).map(norm), sc = 0;
      names.forEach(function (x) { if (x === n) sc = Math.max(sc, 3); else if (x.indexOf(n) === 0) sc = Math.max(sc, 2); else if (x.indexOf(n) >= 0 || (x.length > 3 && n.indexOf(x) >= 0)) sc = Math.max(sc, 1); });
      if (sc) out.push([sc, l]);
    });
    out.sort(function (a, b) { return b[0] - a[0] || a[1].name.localeCompare(b[1].name); });
    return out.slice(0, limit || 8).map(function (x) { return x[1]; });
  }

  var hist = { linked: [], claims: [], q: null, msg: '', err: '' };
  async function loadHistory() {
    hist.linked = []; hist.claims = [];
    if (!UHL.user) return;
    var a = await sb.from('legacy_players').select('id, name, aka, seasons, last_team').eq('claimed_by', UHL.user.id).order('claimed_at', { ascending: true, nullsFirst: false }).order('id');
    hist.linked = a.data || [];
    var c = await sb.from('profile_claims').select('id, status, created_at, legacy_id, legacy_players(id, name, seasons, last_team)').eq('user_id', UHL.user.id).order('created_at', { ascending: false });
    hist.claims = c.data || [];
  }

  function historyCard() {
    var pend = hist.claims.filter(function (c) { return c.status === 'pending'; });
    var dec = hist.claims.filter(function (c) { return c.status === 'declined'; }).slice(0, 2);
    var h = '<section class="ua-card" id="ua-hist"><div class="ua-head"><h2>Your UHL history</h2><p class="ua-sub">' +
      (hist.linked.length ? 'Your approved historical identities are combined into one career. Each link can still be reviewed separately by staff.' : 'Played in Seasons 1 to 8? Find your old player profile and link it to this account. Staff confirm every claim.') + '</p></div>';
    hist.linked.forEach(function (l) {
      h += '<div class="ua-hrow"><span><a href="player.html#' + esc(l.id) + '"><strong>' + esc(l.name) + '</strong></a><small>' + esc(seasonsText(l.seasons)) + (l.last_team ? ' · last with ' + esc(l.last_team) : '') + '</small></span><span class="ua-badge">LINKED</span><a class="ua-btn ghost small" href="player.html#' + esc(l.id) + '">View career</a></div>';
    });
    pend.forEach(function (c) {
      var l = c.legacy_players || {};
      h += '<div class="ua-hrow"><span><strong>' + esc(l.name || c.legacy_id) + '</strong><small>' + esc(seasonsText(l.seasons)) + '</small></span><span class="ua-badge off">WAITING FOR STAFF</span><button class="ua-btn ghost small" type="button" data-cancel="' + c.id + '">Cancel</button></div>';
    });
    dec.forEach(function (c) {
      var l = c.legacy_players || {};
      h += '<div class="ua-note">Staff couldn\'t confirm <strong>' + esc(l.name || c.legacy_id) + '</strong>. If that\'s you, message staff in the Discord.</div>';
    });
    if (hist.msg) h += '<div class="ua-note">' + esc(hist.msg) + '</div>';
    if (hist.err) h += '<div class="ua-note bad">' + esc(hist.err) + '</div>';
    h += '<div class="ua-field"><label for="ua-hq">' + (hist.linked.length ? 'Played under another name too? Search it' : 'Search your old gamertag') + '</label>' +
      '<input type="text" id="ua-hq" autocomplete="off" placeholder="Any name you played under in the UHL" value="' + esc(hist.q || '') + '"></div>' +
      '<div id="ua-hres" class="ua-hres"></div></section>';
    return h;
  }

  function wireHistory(rerender) {
    var input = $('ua-hq'); if (!input) return;
    var paint = function () {
      var box = $('ua-hres'); if (!box || !legacyCache) return;
      var p = UHL.profile || {};
      var q = hist.q, auto = false;
      if (q == null || q === '') { q = p.gamertag || p.discord_name || ''; auto = true; }
      var res = searchLegacy(legacyCache, q, auto ? 3 : 8);
      if (auto) res = res.filter(function (l) { return !l.claimed_by; });
      var open = {}; hist.claims.forEach(function (c) { if (c.status === 'pending') open[c.legacy_id] = 1; });
      if (!res.length) { box.innerHTML = (hist.q ? '<p class="ua-fine">No past players match that name. Try another spelling, or message staff in the Discord.</p>' : ''); return; }
      box.innerHTML = (auto ? '<span class="ua-lbl">Is this you?</span>' : '') + res.map(function (l) {
        var mine = l.claimed_by === UHL.user.id, taken = l.claimed_by && !mine;
        var act = mine ? '<span class="ua-badge">YOURS</span>' : open[l.id] ? '<span class="ua-badge off">CLAIM SENT</span>' : taken ? '<span class="ua-fine">Linked to another account</span>' : '<button class="ua-btn small" type="button" data-claim="' + esc(l.id) + '">That\'s me</button>';
        return '<div class="ua-hrow"><span><a href="player.html#' + esc(l.id) + '" target="_blank" rel="noopener"><strong>' + esc(l.name) + '</strong></a><small>' + esc(seasonsText(l.seasons)) + (l.last_team ? ' · ' + esc(l.last_team) : '') + ((l.aka || []).length ? ' · also played as ' + esc(l.aka.join(', ')) : '') + '</small></span>' + act + '</div>';
      }).join('');
    };
    input.oninput = function () { hist.q = input.value; paint(); };
    $('ua-hist').onclick = async function (e) {
      var b = e.target.closest('[data-claim]'), cb = e.target.closest('[data-cancel]');
      if (b) {
        b.disabled = true; b.textContent = 'Sending...';
        var r = await sb.from('profile_claims').insert({ user_id: UHL.user.id, legacy_id: b.getAttribute('data-claim') });
        hist.err = r.error ? (r.error.code === '23505' ? 'You already have a claim in for that profile.' : 'Could not send the claim: ' + r.error.message) : '';
        hist.msg = r.error ? '' : 'Claim sent. Staff will confirm it, usually within a day.';
        hist.q = null; legacyCache = null; await loadLegacy(); await loadHistory(); rerender();
      }
      if (cb) {
        cb.disabled = true;
        await sb.from('profile_claims').update({ status: 'cancelled' }).eq('id', Number(cb.getAttribute('data-cancel')));
        hist.msg = 'Claim cancelled.'; hist.err = ''; await loadHistory(); rerender();
      }
    };
    if (legacyCache) paint(); else loadLegacy().then(paint).catch(function () {});
  }

  // ---------- My account: Season 9 signup ----------
  var acct = { season: null, signup: null, msg: '', err: '' };

  var ROLE_T = { owner: 'Owner', gm: 'General Manager', agm: 'Assistant GM' };
  async function myOffers() {
    if (!UHL.user) return [];
    try { var r = await sb.from('offers').select('id, role, note, created_at, teams(name, abbr, seasons(name))').eq('user_id', UHL.user.id).eq('status', 'pending').order('created_at'); return r.data || []; } catch (e) { return []; }
  }
  function offersCard() {
    var list = acct.offers || [];
    if (!list.length && !acct.offerMsg) return '';
    var h = acct.offerMsg ? '<div class="ua-note' + (acct.offerBad ? ' bad' : '') + '">' + esc(acct.offerMsg) + '</div>' : '';
    acct.offerMsg = ''; acct.offerBad = false;
    return h + list.map(function (o) { var t = o.teams || {};
      return '<section class="ua-card of-card" id="offers"><div class="of-row">' + (window.UHLLogo ? '<span class="ss-logo" aria-hidden="true">' + window.UHLLogo(t.name || '', 44) + '</span>' : '') +
        '<span class="of-txt"><span class="ua-lbl">OFFER' + (t.seasons ? ' · ' + esc(t.seasons.name).toUpperCase() : '') + '</span><strong>' + esc(t.name || 'A team') + ' want you as ' + esc(ROLE_T[o.role] || o.role) + '</strong>' +
        (o.note ? '<small>“' + esc(o.note) + '”</small>' : '<small>Accepting names you to the role and puts you on the ' + esc(t.abbr || 'team') + ' roster.</small>') + '</span>' +
        '<span class="of-btns"><button class="ua-btn" type="button" data-offer="' + o.id + '" data-yes="1">Accept</button><button class="ua-btn ghost" type="button" data-offer="' + o.id + '">Decline</button></span></div></section>';
    }).join('');
  }
  function wireOffers() {
    appHost().querySelectorAll('[data-offer]').forEach(function (b) { b.onclick = async function () {
      var yes = !!b.getAttribute('data-yes');
      if (!yes && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to decline'; return; }
      b.disabled = true;
      var r = await sb.rpc('respond_offer', { oid: Number(b.getAttribute('data-offer')), accept: yes });
      if (r.error) { acct.offerMsg = r.error.message; acct.offerBad = true; }
      else acct.offerMsg = yes ? 'Accepted. Welcome to the front office. Staff can see it now, and it shows on the team page once the season is published.' : 'Declined. Staff have been told.';
      acct.offers = await myOffers(); renderAccount();
    }; });
  }

  async function loadAccount() {
    try { await loadSignupMenu(); renderAuth(); } catch (e) {}
    var sres = await sb.from('seasons').select('*').eq('signups_open', true).order('created_at', { ascending: false }).limit(1);
    acct.season = sres.data && sres.data[0] ? sres.data[0] : null;
    acct.signup = null;
    if (UHL.user && acct.season) {
      var su = await sb.from('signups').select('*').eq('season_id', acct.season.id).eq('user_id', UHL.user.id).maybeSingle();
      acct.signup = su.data || null;
    }
    acct.posReqs = [];
    if (UHL.user) { var prq = await sb.from('position_requests').select('*').eq('user_id', UHL.user.id).order('created_at', { ascending: false }).limit(5); acct.posReqs = prq.data || []; }
    acct.offers = await myOffers();
    var pref=await sb.rpc('discord_my_recruitment_preference'); acct.recruitment=pref.error?null:pref.data;
    await loadHistory();
    var cq = new URLSearchParams(location.search).get('claim');
    if (cq && hist.q == null) { try { var l0 = (await loadLegacy()).filter(function (x) { return x.id === cq; })[0]; if (l0) hist.q = l0.name; } catch (e) {} }
  }

  function posPickers(pre, prim, sec) {
    return '<div class="ua-field"><span class="ua-lbl" id="' + pre + 'ua-ml">' + (pre ? 'New main position' : 'Main position') + '</span><div class="ua-chips" role="radiogroup" aria-labelledby="' + pre + 'ua-ml">' +
      POS.map(function (x) { return '<label class="ua-chip pos"><input type="radio" name="' + pre + 'prim" value="' + x + '"' + (prim === x ? ' checked' : '') + '><span>' + x + '</span></label>'; }).join('') + '</div></div>' +
      '<div class="ua-field"><span class="ua-lbl" id="' + pre + 'ua-sl">Can also play</span><span class="ua-hint">Tick every other position you\'re happy to play. Goalies can tick skater spots too.</span><div class="ua-chips" role="group" aria-labelledby="' + pre + 'ua-sl">' +
      POS.map(function (x) { return '<label class="ua-chip pos"><input type="checkbox" name="' + pre + 'sec" value="' + x + '"' + (sec.indexOf(x) >= 0 && x !== prim ? ' checked' : '') + (x === prim ? ' disabled' : '') + '><span>' + x + '</span></label>'; }).join('') + '</div></div>';
  }
  function wirePickers(root, pre) {
    root.querySelectorAll('input[name=' + pre + 'prim]').forEach(function (r) { r.addEventListener('change', function () {
      root.querySelectorAll('input[name=' + pre + 'sec]').forEach(function (c) { c.disabled = c.value === r.value; if (c.disabled) c.checked = false; });
    }); });
  }
  function positionsLocked(p) {
    var pend = (acct.posReqs || []).filter(function (x) { return x.status === 'pending'; })[0];
    var last = (acct.posReqs || []).filter(function (x) { return x.status !== 'pending' && x.status !== 'cancelled'; })[0];
    var chips = function (main, also) { return '<span class="ua-pos-lg">' + esc(main || '') + '</span>' + ((also || []).length ? '<span class="ua-fine">Also plays ' + esc(also.join(', ')) + '</span>' : '<span class="ua-fine">No other positions</span>'); };
    var h = '<div class="ua-field" id="ua-posbox"><span class="ua-lbl">Positions</span><div class="ua-posline">' + chips(p.primary_pos, p.secondary_pos) + '</div>';
    if (pend) {
      h += '<div class="ua-note">Position change requested: <strong>' + esc(pend.primary_pos) + '</strong>' + (pend.secondary_pos.length ? ', also ' + esc(pend.secondary_pos.join(', ')) : '') + '. Waiting for staff. <button class="ua-btn ghost small" type="button" id="ua-pcancel">Cancel request</button></div>';
    } else {
      if (last && last.reviewed_at && (Date.now() - new Date(last.reviewed_at).getTime()) < 14 * 86400000) h += '<div class="ua-note' + (last.status === 'declined' ? ' bad' : '') + '">Your last position change request was ' + (last.status === 'approved' ? 'approved.' : 'declined. Message staff on Discord if you have questions.') + '</div>';
      h += '<span class="ua-hint">Positions are locked once you sign up, so teams can plan around them. Need a change? Send a request and staff will review it.</span>' +
        '<div><button class="ua-btn ghost small" type="button" id="ua-preq">Request a position change</button></div>' +
        '<div class="ua-preq" id="ua-preqform" hidden>' + posPickers('rq', '', []) +
        '<div class="ua-field"><label for="ua-preason">Why the change? <span style="font-weight:500;color:var(--uhl-muted)">(optional)</span></label><input type="text" id="ua-preason" maxlength="300" placeholder="e.g. switching to goalie this season"></div>' +
        '<div id="ua-pmsg"></div><div class="ua-actions"><button class="ua-btn small" type="button" id="ua-psend">Send request</button><button class="ua-btn ghost small" type="button" id="ua-pclose">Never mind</button></div></div>';
    }
    return h + '</div>';
  }
  function wirePositions() {
    var box = $('ua-posbox'); if (!box) return;
    var open = $('ua-preq'), form = $('ua-preqform');
    if (open) open.onclick = function () { form.hidden = false; open.hidden = true; };
    var close = $('ua-pclose'); if (close) close.onclick = function () { form.hidden = true; open.hidden = false; };
    if (form) wirePickers(form, 'rq');
    var send = $('ua-psend');
    if (send) send.onclick = async function () {
      var prim = (form.querySelector('input[name=rqprim]:checked') || {}).value;
      var sec = Array.prototype.map.call(form.querySelectorAll('input[name=rqsec]:checked'), function (c) { return c.value; });
      if (!prim) { $('ua-pmsg').innerHTML = '<div class="ua-note bad">Pick the main position you want.</div>'; return; }
      send.disabled = true; send.textContent = 'Sending...';
      var r = await sb.from('position_requests').insert({ user_id: UHL.user.id, primary_pos: prim, secondary_pos: sec, reason: $('ua-preason').value.trim() || null });
      if (r.error) { send.disabled = false; send.textContent = 'Send request'; $('ua-pmsg').innerHTML = '<div class="ua-note bad">' + esc(r.error.code === '23505' ? 'You already have a request waiting.' : 'Could not send: ' + r.error.message) + '</div>'; return; }
      await loadAccount(); renderAccount();
    };
    var cancel = $('ua-pcancel');
    if (cancel) cancel.onclick = async function () {
      var pend = acct.posReqs.filter(function (x) { return x.status === 'pending'; })[0];
      cancel.disabled = true;
      await sb.from('position_requests').update({ status: 'cancelled' }).eq('id', pend.id);
      await loadAccount(); renderAccount();
    };
  }

  var COUNTRIES = ['Canada', 'United States', 'United Kingdom', 'Other'];
  function acctTab() {
    if (acct.tab) return acct.tab;
    var qt = new URLSearchParams(location.search).get('tab');
    if (qt === 'signups' || qt === 'signup') return (acct.tab = 'signup');
    if (qt === 'profile' || qt === 'help') return (acct.tab = qt);
    try { var v = sessionStorage.getItem('uhl-acct-tab'); if (v) return v; } catch (e) {}
    if (new URLSearchParams(location.search).get('claim')) return 'profile';
    var su = acct.signup; return (acct.season && (!su || su.status === 'withdrawn')) ? 'signup' : 'profile';
  }
  function renderAccount() {
    var host = appHost();
    host.classList.add('acc-wide');
    var s = acct.season;
    if (!UHL.user) {
      host.innerHTML = '<div class="acc-pad">' + loginCard(s ? 'Sign up for ' + s.name : 'Get ready for Season 9', 'Your Discord account is your UHL account. No passwords, nothing new to remember. One Discord account per player.') + '</div>';
      $('ua-login').onclick = login;
      return;
    }
    var p = UHL.profile || {}, su = acct.signup, active = su && su.status !== 'withdrawn';
    var tab = acctTab();
    var plat = p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PlayStation' : 'Platform not set';
    var sub = [plat, p.primary_pos ? p.primary_pos + (p.secondary_pos && p.secondary_pos.length ? ' (also ' + p.secondary_pos.join(', ') + ')' : '') : '', active ? s.name + ': ' + (STATUS[su.status] || su.status).toLowerCase() : ''].filter(Boolean).join(' · ');
    var linked = (hist.linked || [])[0];
    var SUL = UHL.signups || [], suTodo = SUL.some(function (x) { return !x.done && x.key !== 'nhl'; }) || (s && !active);
    var tabs = [['profile', 'Profile'], ['signup', 'Signups'], ['help', 'Applications and tickets']];
    var hero = '<section class="acc-hero"><div class="acc-in"><div class="acc-id">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<b>' + esc((p.gamertag || p.discord_name || 'U').slice(0, 2).toUpperCase()) + '</b>') +
      '<span><span class="acc-k">MY ACCOUNT</span><h1>' + esc(displayName(p,UHL.user.id,true)) + '</h1><span class="acc-sub">' + esc(sub) + '</span></span>' +
      (linked ? '<a class="acc-career" href="player.html#' + esc(linked.id) + '">View my UHL career <span aria-hidden="true">→</span></a>' : '<span class="acc-links"><a class="acc-career" href="profile.html#' + esc(UHL.user.id) + '">View my profile <span aria-hidden="true">→</span></a><a class="acc-pub" href="#" data-atab-link="profile">Played before? Link your history</a></span>') + '</div>' +
      '<nav class="acc-tabs" aria-label="My account">' + tabs.map(function (x) { return '<button type="button" data-atab="' + x[0] + '" aria-current="' + (tab === x[0] ? 'page' : 'false') + '">' + esc(x[1]) + (x[0] === 'signup' && suTodo ? '<i>!</i>' : '') + '</button>'; }).join('') + '</nav></div></section>';
    var pick = signupPick();
    var body = tab === 'signup' ? signupsArea(p, s, su, active, pick) : tab === 'help' ? '<div id="acc-help"><section class="ua-card"><p class="ua-sub">Loading...</p></section></div>' : profileTab(p);
    var banNote = UHL.banned ? '<div class="ua-note bad">Your account is suspended from the UHL, so you can\'t sign up or apply right now. If you think this is a mistake, <a href="support.html">open a ticket</a> to appeal.</div>' : '';
    host.innerHTML = hero + '<div class="acc-body">' + banNote + offersCard() + body + (tab==='profile'&&acct.recruitment!==null&&acct.recruitment!==undefined?'<section class="ua-card"><h2>Discord recruitment reminders</h2><label class="ua-check"><input type="checkbox" id="ua-recruitment"'+(acct.recruitment?' checked':'')+'> Receive optional UHL season recruitment DMs</label><p class="ua-sub" id="ua-recruitment-result">You can turn these off at any time. Transaction notifications are separate.</p></section>':'') + '</div>';
    var recruitment=$('ua-recruitment');if(recruitment)recruitment.onchange=async function(){recruitment.disabled=true;var r=await sb.rpc('discord_my_recruitment_preference',{p_allowed:recruitment.checked});if(r.error){recruitment.checked=!!acct.recruitment;$('ua-recruitment-result').textContent=r.error.message;}else{acct.recruitment=r.data;$('ua-recruitment-result').textContent='Preference saved.';}recruitment.disabled=false;};
    wireOffers();
    var al = host.querySelector('[data-atab-link]'); if (al) al.onclick = function (e) { e.preventDefault(); acct.tab = 'profile'; renderAccount(); var hh = $('ua-hist'); if (hh) hh.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    host.querySelectorAll('[data-atab]').forEach(function (b) { b.onclick = function () { acct.tab = b.getAttribute('data-atab'); acct.msg = ''; acct.err = ''; try { sessionStorage.setItem('uhl-acct-tab', acct.tab); } catch (e) {} renderAccount(); }; });
    if (tab === 'profile') { wireHistory(renderAccount); wireDetails(); if (new URLSearchParams(location.search).get('claim') && $('ua-hist') && !acct.scrolled) { acct.scrolled = 1; $('ua-hist').scrollIntoView({ block: 'start' }); } }
    host.querySelectorAll('[data-supick]').forEach(function (b) { b.onclick = function () { acct.pick = b.getAttribute('data-supick'); acct.msg = ''; acct.err = ''; try { history.replaceState(null, '', 'account.html?tab=signups' + (acct.pick === 'nhl' ? '' : '&pick=' + acct.pick)); } catch (e) {} renderAccount(); }; });
    if (tab === 'signup' && s && pick === 'nhl') {
      var f = $('ua-form');
      wirePickers(f, ''); wirePositions();
      f.addEventListener('submit', function (e) { e.preventDefault(); saveAccount(); });
      var w = $('ua-withdraw'); if (w) w.onclick = withdraw;
    }
    if (tab === 'help') helpTab();
  }

  function profileTab(p) {
    var identityLocked=!!p.gaming_identity_locked;
    var zone = p.timezone || guessZone();
    var LINKS = [['xbox_gt', 'XBL', 'Xbox gamertag', p.platform === 'xbox' ? p.gamertag : ''], ['psn_id', 'PSN', 'PlayStation ID', p.platform === 'playstation' ? p.gamertag : ''], ['ea_id', 'EA', 'EA ID', 'Helps match your stats from EA'], ['twitch', 'TW', 'Twitch', 'Your channel name'], ['youtube', 'YT', 'YouTube', 'Channel handle, like @name'], ['x_handle', 'X', 'X (Twitter)', 'Handle, like @name']];
    var lk = (hist.linked || [])[0];
    var careerCard = lk ? '<a class="acc-careercard" href="player.html#' + esc(lk.id) + '"><span><span class="acc-k">YOUR UHL CAREER</span><strong>' + esc(lk.name) + '</strong><small>' + esc(seasonsText(lk.seasons)) + (lk.last_team ? ' · last with ' + esc(lk.last_team) : '') + (hist.linked.length > 1 ? ' · plus ' + (hist.linked.length - 1) + ' more linked' : '') + '</small></span><em>View career, records and awards →</em></a>' : '';
    return careerCard + '<section class="ua-card acc-pic">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<span class="acc-nopic">No Discord picture</span>') + '<span><h2>Profile picture</h2><p class="ua-sub">Comes from your Discord. Change your picture or name on Discord and it updates here the next time you log in.</p></span></section>' +
      '<div class="acc-cols"><form class="ua-card" id="ua-dform" novalidate><h2>Player details</h2>' +
      '<div class="ua-grid3"><div class="ua-field"><label for="ua-dgt">Gamertag (as it appears in EA)</label>' + ((p.gamertag || identityLocked) ? '<input type="text" id="ua-dgt" value="' + esc(p.gamertag) + '" readonly aria-readonly="true" class="ua-locked"><span class="ua-hint">Locked. <a href="support.html#gamertag">Request a change</a></span>' : '<input type="text" id="ua-dgt" maxlength="32" value="">') + '</div>' +
      '<div class="ua-field"><label for="ua-dpl">Platform</label><select id="ua-dpl"' + (identityLocked ? ' disabled' : '') + '><option value="">Choose one</option><option value="xbox"' + (p.platform === 'xbox' ? ' selected' : '') + '>Xbox</option><option value="playstation"' + (p.platform === 'playstation' ? ' selected' : '') + '>PlayStation</option></select></div>' +
      '<div class="ua-field"><label for="ua-dsh">Shoots</label><select id="ua-dsh"><option value="">Not set</option><option value="L"' + (p.shoots === 'L' ? ' selected' : '') + '>Left</option><option value="R"' + (p.shoots === 'R' ? ' selected' : '') + '>Right</option></select></div>' +
      '<div class="ua-field"><label for="ua-dnum">Preferred number</label><input type="text" inputmode="numeric" id="ua-dnum" maxlength="2" value="' + esc(p.jersey != null ? p.jersey : '') + '"></div>' +
      '<div class="ua-field"><label for="ua-dtz">Time zone</label><select id="ua-dtz"><option value="">Choose one</option>' + ZONES.map(function (z) { return '<option value="' + z[0] + '"' + (zone === z[0] ? ' selected' : '') + '>' + z[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="ua-field"><label for="ua-dco">Country</label><select id="ua-dco"><option value="">Choose one</option>' + COUNTRIES.map(function (c) { return '<option' + (p.country === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
      '</div>' +
      '<div class="ua-field"><label for="ua-dbio">Short bio (shown on your profile)</label><input type="text" id="ua-dbio" maxlength="300" value="' + esc(p.bio || '') + '"></div>' +
      '<div class="ua-note">Your gamertag is your name across the site, so only staff can change it once it\'s set. Your stats and history stay attached to your account either way.</div>' +
      '<div id="ua-dmsg" aria-live="polite"></div><div class="ua-actions" style="justify-content:flex-end"><button class="ua-btn" type="submit">Save changes</button></div></form>' +
      '<div class="acc-side"><form class="ua-card" id="ua-lform" novalidate><h2>Linked accounts</h2><p class="ua-sub" style="margin-top:-12px">These show on your public profile so people can find you.</p>' +
        '<div class="acc-conn"><b>DC</b><span><strong>Discord</strong><small>' + esc(p.discord_name || '') + '</small></span><em class="on">CONNECTED</em></div>' +
        LINKS.map(function (c) { var v = p[c[0]] || '', gaming = c[0] === 'xbox_gt' || c[0] === 'psn_id', main = gaming && !!c[3]; return '<label class="acc-conn acc-link"><b>' + c[1] + '</b><span><strong>' + esc(c[2]) + '</strong><input type="text" data-link="' + c[0] + '" maxlength="60"' + (identityLocked && gaming ? ' readonly aria-readonly="true" class="ua-locked"' : '') + ' value="' + esc(v) + '" placeholder="' + esc(c[3] || 'Not linked') + '" aria-label="' + esc(c[2]) + '"></span><em class="' + (v || main ? 'on' : '') + '">' + (identityLocked && gaming ? 'LOCKED' : v ? 'LINKED' : main ? 'MAIN' : 'ADD') + '</em></label>'; }).join('') +
        (identityLocked ? '<p class="ua-fine">Xbox Gamertag, PSN ID and platform are locked after registration. <a class="ua-link" href="support.html#gamertag">Request an identity change</a>.</p>' : '') +
        '<div id="ua-lmsg" aria-live="polite"></div><div class="ua-actions" style="justify-content:flex-end"><button class="ua-btn" type="submit">Save linked accounts</button></div></form>' + historyCard() + '</div></div>';
  }
  function wireDetails() {
    var lf = $('ua-lform');
    if (lf) lf.onsubmit = async function (e) {
      e.preventDefault();
      var row = {}; lf.querySelectorAll('[data-link]').forEach(function (i) { if(i.readOnly)return; var v = i.value.trim(); if (i.getAttribute('data-link') === 'twitch') v = v.replace(/^@/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, ''); row[i.getAttribute('data-link')] = v || null; });
      var b = lf.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Saving...';
      var r = await sb.from('profiles').update(row).eq('id', UHL.user.id);
      b.disabled = false; b.textContent = 'Save linked accounts';
      if (r.error) { $('ua-lmsg').innerHTML = '<div class="ua-note bad">Could not save: ' + esc(r.error.message) + '</div>'; return; }
      await loadMe(); renderAccount();
      var m3 = $('ua-lmsg'); if (m3) m3.innerHTML = '<div class="ua-note">Saved. They show on your profile now.</div>';
    };
    var f = $('ua-dform'); if (!f) return;
    f.onsubmit = async function (e) {
      e.preventDefault();
      var num = $('ua-dnum').value.trim(), gt = $('ua-dgt').value.trim(), msg = $('ua-dmsg');
      if (!gt) { msg.innerHTML = '<div class="ua-note bad">Add your gamertag.</div>'; return; }
      if (num && !/^\d{1,2}$/.test(num)) { msg.innerHTML = '<div class="ua-note bad">Number should be 0 to 99.</div>'; return; }
      var b = f.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Saving...';
      var upd = { platform: $('ua-dpl').value || null, shoots: $('ua-dsh').value || null, jersey: num === '' ? null : Number(num), timezone: $('ua-dtz').value || null, country: $('ua-dco').value || null, bio: $('ua-dbio').value.trim() || null };
      if ((UHL.profile || {}).gaming_identity_locked) delete upd.platform;
      if (!(UHL.profile || {}).gamertag && !(UHL.profile || {}).gaming_identity_locked) upd.gamertag = gt;
      var r = await sb.from('profiles').update(upd).eq('id', UHL.user.id);
      b.disabled = false; b.textContent = 'Save changes';
      if (r.error) { msg.innerHTML = '<div class="ua-note bad">' + esc(r.error.code === '23505' ? 'That gamertag is already registered. If it\'s yours, open a ticket and staff will sort it out.' : 'Could not save: ' + r.error.message) + '</div>'; return; }
      await loadMe(); renderAuth(); renderAccount();
      var m2 = $('ua-dmsg'); if (m2) m2.innerHTML = '<div class="ua-note">Saved.</div>';
    };
  }

  // which signup is showing: the link's pick, then the last choice, then the first one still to do
  function signupPick() {
    var list = signupList();
    if (!acct.pick) { var q = new URLSearchParams(location.search).get('pick'); if (q) acct.pick = q; }
    if (acct.pick && list.some(function (x) { return x.key === acct.pick; })) return acct.pick;
    var first = list.filter(function (x) { return !x.done; })[0] || list[0];
    return first ? first.key : 'nhl';
  }
  // the season loaded on My account is the source of truth for the UHL NHL card
  function signupList() {
    var s = acct.season, su = acct.signup, active = su && su.status !== 'withdrawn';
    var list = (UHL.signups || []).filter(function (x) { return x.key !== 'nhl'; });
    if (s) list.unshift({ key: 'nhl', league: 'UHL NHL', logo: 'logo.png', name: s.name, done: !!active, status: active ? (STATUS[su.status] || su.status).toLowerCase().replace(/^\w/, function (c) { return c.toUpperCase(); }) : 'Not signed up yet' });
    return list;
  }
  function signupsArea(p, s, su, active, pick) {
    var list = signupList();
    if (!list.length) return '<section class="ua-card su-none"><h2>No signups are open right now</h2><p class="ua-sub">New seasons and Pro League events show up here as soon as they open. We announce them in the Discord too.</p></section>';
    var cards = '<div class="su-pick" role="tablist" aria-label="Choose a signup">' + list.map(function (x) {
      return '<button type="button" role="tab" class="su-card' + (x.key === pick ? ' on' : '') + (x.key.indexOf('pro-') === 0 ? ' pro' : '') + '" data-supick="' + esc(x.key) + '" aria-selected="' + (x.key === pick) + '"><img src="' + x.logo + '" alt=""><span><small>' + esc(x.league.toUpperCase()) + '</small><strong>' + esc(x.name) + '</strong><em class="' + (x.done ? 'ok' : 'todo') + '">' + esc(x.done ? x.status : 'Open · ' + x.status.toLowerCase()) + '</em></span></button>';
    }).join('') + '</div>';
    var cur = list.filter(function (x) { return x.key === pick; })[0];
    var inner = !cur || cur.key === 'nhl' ? signupTab(p, s, su, active) : proSignup(cur);
    return '<div class="su-head"><h2>Signups</h2><p class="ua-sub">Everything you can sign up for, in one place. Pick one to see or change your signup.</p></div>' + cards + inner;
  }
  function proSignup(x) {
    var e = x.event || {}, d = x.view || {};
    var when = function (v) { return v ? new Date(v).toLocaleString(undefined, { timeZone: window.UHLTime ? UHLTime.zone() : undefined, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (window.UHLTime ? ' ' + UHLTime.label(v) : '') : 'To be announced'; };
    var facts = [['Registration closes', when(e.registration_deadline)], ['First games', e.first_game_date ? new Date(e.first_game_date + 'T12:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) : 'To be announced'], ['Teams so far', d.team_count != null ? String(d.team_count) : '–'], ['Players registered', d.player_count != null ? String(d.player_count) : '–']];
    return '<section class="ua-card su-pro"><div class="su-pro-h"><img src="proleague-logo.webp" alt=""><span><span class="acc-k">UHL PRO LEAGUE</span><h2>' + esc(x.name) + '</h2></span>' + (x.done ? '<span class="ua-badge ok">' + esc(x.status.toUpperCase()) + '</span>' : '') + '</div>' +
      '<p class="ua-sub">' + (x.done ? 'You\'re registered. Build or join a team, and answer offers, on the Pro League page.' : 'Pro League events run separately from the UHL NHL season, with open rosters and your own team. Registration and teams are handled on the Pro League page.') + '</p>' +
      '<dl class="su-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>' +
      '<div class="ua-actions"><a class="ua-btn su-pro-btn" href="proleague.html?event=' + encodeURIComponent(e.id) + '">' + (x.done ? 'Go to my Pro League page' : 'Register for ' + esc(x.name)) + ' <span aria-hidden="true">→</span></a><a class="ua-btn ghost" href="proleague.html?event=' + encodeURIComponent(e.id) + '&view=rules">Read the rules</a></div></section>';
  }

  function signupTab(p, s, su, active) {
    if (!s) return '<section class="ua-card"><h2>Signups are closed</h2><p class="ua-sub">We\'ll announce the next signup window in the Discord.</p></section>';
    var nights = su ? su.nights.filter(function (n) { return n === 'wed' || n === 'thu' || n === 'fri'; }) : ['wed', 'thu', 'fri'];
    var zone = p.timezone || guessZone(), prim = p.primary_pos || '', sec = p.secondary_pos || [];
    var locked = !!p.primary_pos, needBasics = !p.gamertag || !p.platform || !p.timezone;
    var html = '';
    if (active) html += '<section class="ua-card"><div class="ua-status"><h2>You\'re in for ' + esc(s.name) + '</h2><span class="ua-badge">' + esc(STATUS[su.status] || su.status) + '</span></div>' +
      '<p class="ua-sub">Signed up ' + new Date(su.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '. Staff review every signup; your status changes here when you\'re draft or bidding eligible. Season 9 is targeting a January 27, 2027 start. Draft and other dates are still to be announced.</p>' +
      (acct.msg ? '<div class="ua-note">' + esc(acct.msg) + '</div>' : '') + '</section>';
    html += '<form class="ua-card" id="ua-form" novalidate><div class="ua-head"><h2>' + (active ? 'Your signup' : 'Sign up for ' + esc(s.name)) + '</h2><p class="ua-sub">' + (active ? 'Update your nights or notes any time until signups close.' : 'Takes about a minute. Season 9 is targeting a January 27, 2027 start. Draft and other dates are still to be announced.') + '</p></div>' +
      (needBasics ? '<div class="ua-grid"><div class="ua-field"><label for="ua-gt">Gamertag or PSN ID</label><input type="text" id="ua-gt" maxlength="32" autocomplete="off" value="' + esc(p.gamertag || '') + '"' + ((p.gamertag || p.gaming_identity_locked) ? ' readonly class="ua-locked"' : '') + '><span class="ua-hint">' + (p.gamertag ? 'Locked. Staff can change it through a ticket.' : 'Use your exact EA name. It locks once saved.') + '</span></div>' +
        '<div class="ua-field"><span class="ua-lbl" id="ua-pl">Platform</span><div class="ua-chips" role="radiogroup" aria-labelledby="ua-pl">' + [['xbox', 'Xbox'], ['playstation', 'PlayStation']].map(function (o) { return '<label class="ua-chip"><input type="radio" name="plat" value="' + o[0] + '"' + (p.platform === o[0] ? ' checked' : '') + (p.gaming_identity_locked ? ' disabled' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="ua-field"><label for="ua-tz">Time zone</label><select id="ua-tz"><option value="">Choose one</option>' + ZONES.map(function (z) { return '<option value="' + z[0] + '"' + (zone === z[0] ? ' selected' : '') + '>' + z[1] + '</option>'; }).join('') + '</select></div></div>'
        : '<p class="ua-fine" style="margin:0">Signing up as <strong>' + esc(p.gamertag) + '</strong> on ' + (p.platform === 'xbox' ? 'Xbox' : 'PlayStation') + '. Your gamertag is locked; platform and time zone live on the Profile tab.</p>') +
      (locked ? positionsLocked(p) : posPickers('', prim, sec)) +
      '<div class="ua-field"><span class="ua-lbl" id="ua-nl">Game nights you can usually make</span><div class="ua-chips" role="group" aria-labelledby="ua-nl">' +
      NIGHTS.map(function (n) { return '<label class="ua-chip"><input type="checkbox" name="night" value="' + n[0] + '"' + (nights.indexOf(n[0]) >= 0 ? ' checked' : '') + '><span>' + n[1] + '</span></label>'; }).join('') +
      '</div><span class="ua-hint">Games are Wednesday, Thursday and Friday at 9:00, 9:30 and 10:00 PM ET (6:00, 6:30 and 7:00 PM PT).</span></div>' +
      '<label class="ua-check"><input type="checkbox" id="ua-mgmt"' + (su && su.wants_mgmt ? ' checked' : '') + '><span><strong>I\'d be interested in owning or managing a team</strong><br><span class="ua-fine">You can also apply on the Apply page.</span></span></label>' +
      '<div class="ua-field"><label for="ua-notes">Anything else? <span style="font-weight:500;color:var(--uhl-muted)">(optional)</span></label><textarea id="ua-notes" maxlength="500" placeholder="Past UHL teams, friends you play with, anything staff should know">' + esc(su ? su.notes || '' : '') + '</textarea></div>' +
      '<div id="ua-msg" aria-live="polite">' + (acct.err ? '<div class="ua-note bad">' + esc(acct.err) + '</div>' : (acct.msg && !active) ? '<div class="ua-note">' + esc(acct.msg) + '</div>' : '') + '</div>' +
      '<div class="ua-actions"><button class="ua-btn" id="ua-save" type="submit">' + (active ? 'Save changes' : 'Sign up for ' + esc(s.name)) + '</button>' +
      (active ? '<button class="ua-btn ghost" id="ua-withdraw" type="button">Withdraw my signup</button>' : '') + '</div></form>';
    return html;
  }

  async function helpTab() {
    var a = await sb.from('applications').select('id, status, created_at, app_forms(name)').eq('user_id', UHL.user.id).order('created_at', { ascending: false });
    var t = await sb.from('tickets').select('id, subject, status, updated_at').eq('user_id', UHL.user.id).order('updated_at', { ascending: false }).limit(5);
    var box = $('acc-help'); if (!box) return;
    var AS = { new: 'RECEIVED', reviewing: 'STAFF REVIEWING', interview: 'INTERVIEW', accepted: 'ACCEPTED', declined: 'NOT THIS TIME', withdrawn: 'WITHDRAWN' };
    var TS = { open: 'WAITING ON STAFF', waiting: 'STAFF REPLIED', closed: 'RESOLVED' };
    box.innerHTML = '<div class="acc-cols even"><section class="ua-card"><div class="ua-status"><h2>Applications</h2><a class="ua-btn small" href="apply.html" style="margin-left:auto">Apply</a></div>' +
      ((a.data || []).length ? a.data.map(function (x) { return '<div class="ua-hrow"><span><strong>' + esc((x.app_forms || {}).name || '') + '</strong><small>Sent ' + new Date(x.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</small></span><span class="ua-badge' + (x.status === 'declined' || x.status === 'withdrawn' ? ' off' : '') + '">' + (AS[x.status] || x.status) + '</span></div>'; }).join('') : '<p class="ua-sub">No applications yet. Want to own, manage or help run the league? Season 9 forms are open.</p>') + '</section>' +
      '<section class="ua-card"><div class="ua-status"><h2>Support tickets</h2><a class="ua-btn small" href="support.html" style="margin-left:auto">Open a ticket</a></div>' +
      ((t.data || []).length ? t.data.map(function (x) { return '<a class="ua-hrow acc-tk" href="support.html#t' + x.id + '"><span><strong>' + esc(x.subject) + '</strong><small>#' + x.id + ' · updated ' + new Date(x.updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</small></span><span class="ua-badge' + (x.status === 'closed' ? ' off' : '') + '">' + (TS[x.status] || x.status) + '</span></a>'; }).join('') : '<p class="ua-sub">No tickets. If something\'s wrong with your account, a game or a player, open one and staff will reply here.</p>') + '</section></div>';
  }

  function showErr(text) {
    acct.err = text; acct.msg = '';
    var m = $('ua-msg');
    if (m) { m.innerHTML = '<div class="ua-note bad">' + esc(text) + '</div>'; m.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  async function saveAccount() {
    var f = $('ua-form');
    var q = function (sel) { return f.querySelector(sel); };
    var P0 = UHL.profile || {};
    var gamertag = q('#ua-gt') ? q('#ua-gt').value.trim() : P0.gamertag;
    var platform = q('#ua-gt') ? (q('input[name=plat]:checked') || {}).value : P0.platform;
    var primary_pos = (q('input[name=prim]:checked') || {}).value;
    var secondary_pos = Array.prototype.map.call(f.querySelectorAll('input[name=sec]:checked'), function (c) { return c.value; });
    var timezone = q('#ua-tz') ? q('#ua-tz').value : P0.timezone;
    var nights = Array.prototype.map.call(f.querySelectorAll('input[name=night]:checked'), function (c) { return c.value; });
    var wants_mgmt = q('#ua-mgmt').checked;
    var notes = q('#ua-notes').value.trim() || null;
    if (!gamertag) return showErr('Add your gamertag or PSN ID.');
    if (!platform) return showErr('Pick your platform.');
    var locked = !!(UHL.profile && UHL.profile.primary_pos);
    if (!locked && !primary_pos) return showErr('Pick your main position.');
    if (!timezone) return showErr('Pick your time zone.');
    if (!nights.length) return showErr('Pick at least one game night you can make.');
    var btn = $('ua-save'); btn.disabled = true; btn.textContent = 'Saving...';
    var upd = { gamertag: gamertag, platform: platform, timezone: timezone };
    if (!locked) { upd.primary_pos = primary_pos; upd.secondary_pos = secondary_pos; }
    var pr = await sb.from('profiles').update(upd).eq('id', UHL.user.id);
    if (pr.error) { btn.disabled = false; btn.textContent = 'Try again'; return showErr(pr.error.code === '23505' ? 'That gamertag is already registered. If it\'s yours, message staff on Discord and we\'ll sort it out.' : 'Could not save your profile: ' + pr.error.message); }
    var fields = { nights: nights, wants_mgmt: wants_mgmt, notes: notes }, res;
    if (acct.signup) {
      if (acct.signup.status === 'withdrawn') fields.status = 'pending';
      res = await sb.from('signups').update(fields).eq('id', acct.signup.id).select().single();
    } else {
      res = await sb.from('signups').insert(Object.assign({ season_id: acct.season.id, user_id: UHL.user.id }, fields)).select().single();
    }
    if (res.error) { btn.disabled = false; btn.textContent = 'Try again'; return showErr('Could not save your signup: ' + res.error.message); }
    var wasNew = !acct.signup || acct.signup.status === 'withdrawn';
    acct.err = ''; acct.msg = wasNew ? 'You\'re signed up. See you on the ice.' : 'Saved.';
    await loadMe(); renderAuth(); await loadAccount(); renderAccount();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function withdraw() {
    var w = $('ua-withdraw');
    if (w.dataset.sure !== '1') { w.dataset.sure = '1'; w.textContent = 'Tap again to withdraw'; return; }
    w.disabled = true;
    var r = await sb.from('signups').update({ status: 'withdrawn' }).eq('id', acct.signup.id);
    if (r.error) return showErr('Could not withdraw: ' + r.error.message);
    acct.msg = 'Your signup is withdrawn. You can sign up again any time while signups are open.';
    await loadAccount(); renderAccount();
  }

  // ---------- Staff panel: Season 9 signups ----------
  var staff = { sort: 'original', rows: [], seasons: [], season: 's9', q: '', pos: '', status: '', mgmt: false, err: '', tab: 'signups', claims: [], linked: {}, cmsg: '', preqs: [] };
  var CAN_EDIT = ['lead', 'founder', 'commish', 'staff'];
  var CAN_SEASON = ['lead', 'founder', 'commish'];

  async function loadStaff() {
    var se = await sb.from('seasons').select('*').order('created_at', { ascending: false });
    staff.seasons = se.data || [];
    if (!staff.restored) { staff.restored = 1; try { var ss0 = sessionStorage.getItem('uhl-sp-season'); if (ss0) staff.season = ss0; } catch (e) {} }
    if (staff.seasons.length && !staff.seasons.some(function (x) { return x.id === staff.season; })) staff.season = (staff.seasons.filter(function (x) { return !x.is_test; })[0] || staff.seasons[0]).id;
    var r = await sb.from('signups').select('*, profiles(id, gamertag, discord_name, discord_id, discord_created, avatar_url, platform, primary_pos, secondary_pos, timezone)').eq('season_id', staff.season).order('created_at', { ascending: true });
    staff.err = r.error ? r.error.message : '';
    staff.rows = r.data || [];
    var c = await sb.from('profile_claims').select('id, status, note, created_at, reviewed_at, legacy_id, user_id, profiles!profile_claims_user_id_fkey(id, gamertag, discord_name, discord_id, avatar_url, discord_created), legacy_players(id, name, aka, seasons, last_team, claimed_by)').order('created_at', { ascending: false }).limit(200);
    staff.claims = c.data || [];
    var pq = await sb.from('position_requests').select('*, profiles!position_requests_user_id_fkey(id, gamertag, discord_name, discord_id, avatar_url)').order('created_at', { ascending: false }).limit(100);
    staff.preqs = pq.data || [];
    await Promise.all((window.UHLStaffTabs || []).filter(function (x) { return x.roles.indexOf(UHL.role) >= 0 && x.load; }).map(function (x) { return x.load().catch(function (e) { console.error(e); }); }));
    var lk = await sb.from('legacy_players').select('id, name, seasons, claimed_by').not('claimed_by', 'is', null);
    staff.linked = {};
    (lk.data || []).forEach(function (l) { (staff.linked[l.claimed_by] = staff.linked[l.claimed_by] || []).push(l); });
  }

  function renderClaims(canEdit) {
    var pend = staff.claims.filter(function (c) { return c.status === 'pending'; });
    var done = staff.claims.filter(function (c) { return c.status === 'approved' || c.status === 'declined'; }).slice(0, 30);
    var row = function (c, actions) {
      var p = c.profiles || {}, l = c.legacy_players || {};
      var young = p.discord_created && (Date.now() - new Date(p.discord_created).getTime()) < 90 * 86400000;
      return '<div class="ua-claim"><span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(displayName(p,c.user_id,true)) + '</strong><small>' + esc(p.discord_name || '') + (p.discord_created ? ' · Discord ' + age(p.discord_created) + ' old' : '') + '</small>' + (young ? '<small class="ua-flag">New Discord account</small>' : '') + '</span></span>' +
        '<span class="ua-arrow" aria-hidden="true">→</span>' +
        '<span class="ua-who"><span><a href="player.html#' + esc(l.id || c.legacy_id) + '" target="_blank" rel="noopener"><strong>' + esc(l.name || c.legacy_id) + '</strong></a><small>' + esc(seasonsText(l.seasons)) + (l.last_team ? ' · ' + esc(l.last_team) : '') + '</small>' + ((l.aka || []).length ? '<small>Also: ' + esc(l.aka.join(', ')) + '</small>' : '') + '</span></span>' +
        '<span class="ua-actions">' + actions + '</span></div>';
    };
    var h = '<section class="ua-card"><div class="ua-head"><h2>Profile claims</h2><p class="ua-sub">Players asking to link their Season 1 to 8 history to their account. Check the old name matches their Discord or gamertag before approving.</p></div>' +
      (staff.cmsg ? '<div class="ua-note">' + esc(staff.cmsg) + '</div>' : '') +
      (pend.length ? pend.map(function (c) { return row(c, canEdit ? '<button class="ua-btn small" type="button" data-rv="approved" data-id="' + c.id + '">Approve</button><button class="ua-btn ghost small" type="button" data-rv="declined" data-id="' + c.id + '">Decline</button>' : '<span class="ua-badge off">PENDING</span>'); }).join('')
        : '<p class="ua-sub">No claims waiting. New ones show up here as players link their history.</p>') + '</section>';
    if (done.length) h += '<section class="ua-card"><h2>Recently reviewed</h2>' + done.map(function (c) {
      return row(c, '<span class="ua-badge' + (c.status === 'approved' ? '' : ' off') + '">' + c.status.toUpperCase() + '</span>' + (canEdit && c.status === 'approved' ? '<button class="ua-btn ghost small" type="button" data-rv="declined" data-id="' + c.id + '">Unlink</button>' : ''));
    }).join('') + '</section>';
    return h;
  }

  function age(d) {
    if (!d) return '';
    var days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
    if (days < 30) return days + 'd';
    if (days < 365) return Math.floor(days / 30) + 'mo';
    return Math.floor(days / 365) + 'y';
  }

  function sortPlayerProfiles(a,b,mode) {
    var order=['C','LW','RW','LD','RD','G'];
    var na=displayName(a,a.id,true), nb=displayName(b,b.id,true);
    var name=(na?0:1)-(nb?0:1) || (mode==='za'?-1:1)*na.localeCompare(nb,undefined,{sensitivity:'base',numeric:true});
    if(mode==='pos'){var ap=order.indexOf(a.primary_pos),bp=order.indexOf(b.primary_pos);return (ap<0?99:ap)-(bp<0?99:bp)||name;}
    return name;
  }
  function filtered() {
    var q = staff.q.toLowerCase();
    return staff.rows.filter(function (r) {
      var p = r.profiles || {};
      if (q && ((p.gamertag || '') + ' ' + (p.discord_name || '')).toLowerCase().indexOf(q) < 0) return false;
      if (staff.pos && p.primary_pos !== staff.pos && (p.secondary_pos || []).indexOf(staff.pos) < 0) return false;
      if (staff.status && r.status !== staff.status) return false;
      if (staff.mgmt && !r.wants_mgmt) return false;
      return true;
    }).sort(function(a,b){return staff.sort==='original'?0:sortPlayerProfiles(a.profiles||{},b.profiles||{},staff.sort);});
  }

  function renderStaff() { if (window.UHLStaffRefresh) window.UHLStaffRefresh(); else renderStaffTool(); }
  function renderStaffTool() {
    var host = (window.UHLStaffMain && window.UHLStaffMain()) || appHost();
    var inShell = !!(window.UHLStaffMain && window.UHLStaffMain());
    if (!UHL.user) { host.innerHTML = loginCard('Staff panel', 'Log in with the Discord account that has a staff role.'); $('ua-login').onclick = login; return; }
    if (!UHL.role) { host.innerHTML = '<section class="ua-card"><h2>Staff only</h2><p class="ua-sub">This area is for UHL league staff. If you should have access, ask the Lead Founder to add your account.</p><div class="ua-actions"><a class="ua-btn" href="account.html">Go to my account</a></div></section>'; return; }
    var pendN = staff.claims.filter(function (c) { return c.status === 'pending'; }).length;
    var preqN = staff.preqs.filter(function (c) { return c.status === 'pending'; }).length;
    var extras = (window.UHLStaffTabs || []).filter(function (x) { return x.roles.indexOf(UHL.role) >= 0; });
    var tabList = [['signups', 'Season signups'], ['claims', 'Profile claims' + (pendN ? ' (' + pendN + ')' : '')], ['positions', 'Position changes' + (preqN ? ' (' + preqN + ')' : '')]]
      .concat(extras.map(function (x) { var n = x.count ? x.count() : 0; return [x.id, x.label + (n ? ' (' + n + ')' : '')]; }));
    var tabs = inShell ? '' : '<div class="ua-tabs" role="tablist">' + tabList.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (staff.tab === x[0]) + '" data-tab="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
    var wireTabs = function () {
      host.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { staff.tab = b.getAttribute('data-tab'); staff.cmsg = ''; renderStaff(); }; });
    };
    var ex = extras.filter(function (x) { return x.id === staff.tab; })[0];
    if (ex) { host.innerHTML = tabs + '<div id="ua-tabbody"></div>'; wireTabs(); ex.render($('ua-tabbody'), function () { renderStaff(); }); return; }
    if (staff.tab === 'positions') {
      var canE = CAN_EDIT.indexOf(UHL.role) >= 0;
      var pp = function (m, a) { return '<b class="ua-pos">' + esc(m || '?') + '</b>' + ((a || []).length ? ' <small>+ ' + esc(a.join(' ')) + '</small>' : ''); };
      var prow = function (q, actions) { var p = q.profiles || {};
        return '<div class="ua-claim"><span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(displayName(p,q.user_id,true)) + '</strong><small>' + esc(p.discord_name || '') + ' · ' + new Date(q.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</small>' + (q.reason ? '<small class="ua-notes">“' + esc(q.reason) + '”</small>' : '') + '</span></span>' +
          '<span class="ua-arrow" aria-hidden="true">→</span><div class="ua-pp"><div><em>Now</em>' + pp(q.from_primary, q.from_secondary) + '</div><div><em>Wants</em>' + pp(q.primary_pos, q.secondary_pos) + '</div></div><span class="ua-actions">' + actions + '</span></div>'; };
      var pend = staff.preqs.filter(function (q) { return q.status === 'pending'; }), done = staff.preqs.filter(function (q) { return q.status === 'approved' || q.status === 'declined'; }).slice(0, 20);
      host.innerHTML = tabs + '<section class="ua-card"><div class="ua-head"><h2>Position changes</h2><p class="ua-sub">Positions lock once a player signs up. Approving a request updates their positions right away.</p></div>' +
        (staff.cmsg ? '<div class="ua-note">' + esc(staff.cmsg) + '</div>' : '') +
        (pend.length ? pend.map(function (q) { return prow(q, canE ? '<button class="ua-btn small" type="button" data-pq="approved" data-id="' + q.id + '">Approve</button><button class="ua-btn ghost small" type="button" data-pq="declined" data-id="' + q.id + '">Decline</button>' : '<span class="ua-badge off">PENDING</span>'); }).join('') : '<p class="ua-sub">No position change requests waiting.</p>') + '</section>' +
        (done.length ? '<section class="ua-card"><h2>Recently reviewed</h2>' + done.map(function (q) { return prow(q, '<span class="ua-badge' + (q.status === 'approved' ? '' : ' off') + '">' + q.status.toUpperCase() + '</span>'); }).join('') + '</section>' : '');
      wireTabs();
      host.querySelectorAll('[data-pq]').forEach(function (b) { b.onclick = async function () {
        var st = b.getAttribute('data-pq');
        if (st === 'declined' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; }
        b.disabled = true;
        var r = await sb.from('position_requests').update({ status: st }).eq('id', Number(b.getAttribute('data-id')));
        staff.cmsg = r.error ? 'Could not update: ' + r.error.message : (st === 'approved' ? 'Approved. Their positions are updated.' : 'Declined.');
        await loadStaff(); renderStaff();
      }; });
      return;
    }
    if (staff.tab === 'claims') {
      host.innerHTML = tabs + renderClaims(CAN_EDIT.indexOf(UHL.role) >= 0);
      wireTabs();
      host.querySelectorAll('[data-rv]').forEach(function (b) { b.onclick = async function () {
        var st = b.getAttribute('data-rv');
        if (st === 'declined' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; }
        if (st === 'approved') {
          var claim = staff.claims.find(function (x) { return x.id === Number(b.getAttribute('data-id')); });
          var linked = claim && (staff.linked[claim.user_id] || []), target = claim && claim.legacy_players;
          if (linked && target && linked.some(function (x) { return x.id !== target.id && (x.seasons || []).some(function (s) { return (target.seasons || []).indexOf(s) >= 0; }); })) {
            if (!confirm('This account already has historical records in the same season. Confirm these identities belong to the same player and check for overlapping statistics before approving. Distinct imported stat lines will be retained. Continue?')) return;
          }
        }
        b.disabled = true;
        var r = await sb.from('profile_claims').update({ status: st }).eq('id', Number(b.getAttribute('data-id')));
        staff.cmsg = r.error ? 'Could not update: ' + r.error.message : (st === 'approved' ? 'Approved. Their history is now linked to their account.' : 'Done.');
        await loadStaff(); renderStaff();
      }; });
      return;
    }
    var rows = staff.rows, live = rows.filter(function (r) { return r.status !== 'withdrawn'; });
    var cnt = function (fn) { return live.filter(fn).length; };
    var season = staff.seasons.filter(function (x) { return x.id === staff.season; })[0];
    var canEdit = CAN_EDIT.indexOf(UHL.role) >= 0, canSeason = CAN_SEASON.indexOf(UHL.role) >= 0;
    var f = filtered();
    var tiles = [
      ['Signed up', live.length],
      ['Xbox', cnt(function (r) { return (r.profiles || {}).platform === 'xbox'; })],
      ['PlayStation', cnt(function (r) { return (r.profiles || {}).platform === 'playstation'; })],
      ['Want to manage', cnt(function (r) { return r.wants_mgmt; })]
    ].concat(POS.map(function (x) { return [x + ' main', cnt(function (r) { return (r.profiles || {}).primary_pos === x; })]; }));
    var nightCount = NIGHTS.map(function (n) { return n[1].slice(0, 3) + ' ' + cnt(function (r) { return (r.nights || []).indexOf(n[0]) >= 0; }); }).join(' · ');
    var html = tabs + '<section class="ua-card"><div class="ua-status"><h2>' + esc(season ? season.name : 'Season') + ' signups</h2>' +
      (season ? '<span class="ua-badge' + (season.signups_open ? '' : ' off') + '">' + (season.signups_open ? 'SIGNUPS OPEN' : 'SIGNUPS CLOSED') + '</span>' : '') +
      '<span class="ua-fine" style="margin-left:auto">You\'re ' + esc(ROLE_NAME[UHL.role]) + '</span></div>' +
      '<div class="ua-tiles">' + tiles.map(function (t) { return '<div class="ua-tile"><b>' + t[1] + '</b><span>' + esc(t[0]) + '</span></div>'; }).join('') + '</div>' +
      '<p class="ua-fine" style="margin:0">Can make: ' + esc(nightCount) + (rows.length - live.length ? ' · ' + (rows.length - live.length) + ' withdrawn' : '') + '</p>' +
      '<div class="ua-actions">' + (canSeason && season && !season.is_test ? '<button class="ua-btn ghost" type="button" id="ua-toggle">' + (season.signups_open ? 'Close signups' : 'Open signups') + '</button>' : '') +
      '<button class="ua-btn ghost" type="button" id="ua-csv">Download as spreadsheet (CSV)</button><button class="ua-btn ghost" type="button" id="ua-refresh">Refresh</button></div></section>';
    html += '<section class="ua-card"><div class="ua-filters">' +
      '<input type="text" id="ua-q" placeholder="Search gamertag or Discord name" value="' + esc(staff.q) + '" aria-label="Search signups">' +
      '<select id="ua-fsort" aria-label="Sort players"><option value="original"' + (staff.sort === 'original' ? ' selected' : '') + '>Signup date</option><option value="az"' + (staff.sort === 'az' ? ' selected' : '') + '>Name A–Z</option><option value="za"' + (staff.sort === 'za' ? ' selected' : '') + '>Name Z–A</option><option value="pos"' + (staff.sort === 'pos' ? ' selected' : '') + '>Primary position</option></select>' +
      '<select id="ua-fpos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (staff.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' +
      '<select id="ua-fst" aria-label="Status"><option value="">Any status</option>' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (staff.status === k ? ' selected' : '') + '>' + esc(STATUS[k].charAt(0) + STATUS[k].slice(1).toLowerCase()) + '</option>'; }).join('') + '</select>' +
      '<label class="ua-inline"><input type="checkbox" id="ua-fm"' + (staff.mgmt ? ' checked' : '') + '> Wants to manage</label></div>' +
      (staff.err ? '<div class="ua-note bad">' + esc(staff.err) + '</div>' : '') +
      (f.length ? '<div class="ua-tablewrap"><table class="ua-table"><thead><tr><th>Player</th><th>Platform</th><th>Pos</th><th>Also</th><th>Nights</th><th>TZ</th><th>History</th><th>Manage</th><th title="Discord account age">Discord</th><th>Signed up</th><th>Status</th></tr></thead><tbody>' +
        f.map(function (r) {
          var p = r.profiles || {}, young = p.discord_created && (Date.now() - new Date(p.discord_created).getTime()) < 90 * 86400000;
          return '<tr><td><span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(displayName(p,r.user_id,true)) + '</strong><small>' + esc(p.discord_name || '') + '</small>' + (r.notes ? '<small class="ua-notes" title="' + esc(r.notes) + '">“' + esc(r.notes) + '”</small>' : '') + '</span></span></td>' +
            '<td>' + (p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PS' : '') + '</td><td><b class="ua-pos">' + esc(p.primary_pos || '') + '</b></td><td>' + esc((p.secondary_pos || []).join(' ')) + '</td>' +
            '<td>' + esc((r.nights || []).map(function (n) { return n.charAt(0).toUpperCase() + n.slice(1); }).join(' ')) + '</td><td>' + esc(p.timezone || '') + '</td><td>' + (staff.linked[r.user_id] || []).map(function (l) { return '<a class="ua-link" href="player.html#' + esc(l.id) + '" target="_blank" rel="noopener">' + esc(l.name) + '</a>'; }).join(', ') + '</td><td>' + (r.wants_mgmt ? 'Yes' : '') + '</td>' +
            '<td' + (young ? ' class="ua-flag" title="Discord account under 90 days old"' : '') + '>' + age(p.discord_created) + '</td>' +
            '<td>' + new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</td>' +
            '<td>' + (canEdit ? '<select class="ua-st" data-id="' + r.id + '" aria-label="Status for ' + esc(p.gamertag || '') + '">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (r.status === k ? ' selected' : '') + '>' + esc(STATUS[k].charAt(0) + STATUS[k].slice(1).toLowerCase()) + '</option>'; }).join('') + '</select>' : esc(STATUS[r.status] || r.status)) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="ua-sub">' + (rows.length ? 'No signups match those filters.' : 'No signups yet. Share the site in the Discord to get things rolling.') + '</p>') +
      '<p class="ua-fine">Showing ' + f.length + ' of ' + rows.length + '. Discord ages under 90 days are flagged for a duplicate account check.</p></section>';
    host.innerHTML = html;
    wireTabs();
    var rerender = function () { var pos = $('ua-q') && $('ua-q').selectionStart; renderStaff(); var qi = $('ua-q'); if (qi && document.activeElement !== qi && pos != null) { qi.focus(); qi.setSelectionRange(pos, pos); } };
    $('ua-q').oninput = function () { staff.q = this.value; rerender(); };
    $('ua-fsort').onchange = function(){staff.sort=this.value;renderStaff();};
    $('ua-fpos').onchange = function () { staff.pos = this.value; renderStaff(); };
    $('ua-fst').onchange = function () { staff.status = this.value; renderStaff(); };
    $('ua-fm').onchange = function () { staff.mgmt = this.checked; renderStaff(); };
    $('ua-refresh').onclick = async function () { await loadStaff(); renderStaff(); };
    $('ua-csv').onclick = function () { downloadCsv(f); };
    var tg = $('ua-toggle');
    if (tg) tg.onclick = async function () {
      if (tg.dataset.sure !== '1') { tg.dataset.sure = '1'; tg.textContent = season.signups_open ? 'Tap again to close signups' : 'Tap again to open signups'; return; }
      var r = await sb.from('seasons').update({ signups_open: !season.signups_open }).eq('id', season.id);
      if (r.error) { staff.err = r.error.message; } await loadStaff(); renderStaff();
    };
    host.querySelectorAll('.ua-st').forEach(function (sel) { sel.onchange = async function () {
      sel.disabled = true;
      var r = await sb.from('signups').update({ status: sel.value }).eq('id', Number(sel.getAttribute('data-id')));
      if (r.error) { staff.err = 'Could not change status: ' + r.error.message; }
      await loadStaff(); renderStaff();
    }; });
  }

  function downloadCsv(rows) {
    var head = ['Gamertag', 'Discord name', 'Discord ID', 'Platform', 'Main position', 'Also plays', 'Nights', 'Time zone', 'Wants to manage', 'Notes', 'Status', 'Signed up', 'Discord account created'];
    var cell = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [head.map(cell).join(',')].concat(rows.map(function (r) {
      var p = r.profiles || {};
      return [p.gamertag, p.discord_name, p.discord_id, p.platform, p.primary_pos, (p.secondary_pos || []).join(' '), (r.nights || []).join(' '), p.timezone, r.wants_mgmt ? 'Yes' : 'No', r.notes, r.status, (r.created_at || '').slice(0, 10), (p.discord_created || '').slice(0, 10)].map(cell).join(',');
    }));
    var blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'uhl-' + staff.season + '-signups.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- player page: verified account badge, or a claim link ----------
  var badgeSeq = 0;
  async function playerBadge() {
    var seq = ++badgeSeq;
    var id = decodeURIComponent((location.hash || '').slice(1));
    var bar = $('uhl-claimbar');
    if (!id) { if (bar) bar.remove(); return; }
    var r = await sb.from('legacy_players').select('id, name, claimed_by, profiles(gamertag, discord_name, avatar_url, platform, ea_id, twitch, xbox_gt, psn_id, youtube, x_handle)').eq('id', id).maybeSingle();
    if (seq !== badgeSeq) return;
    var l = r.data;
    if (l && l.claimed_by) {
      var primary = await sb.from('legacy_players').select('id').eq('claimed_by', l.claimed_by).order('claimed_at', { ascending: true, nullsFirst: false }).order('id').limit(1);
      if (seq !== badgeSeq) return;
      if (!primary.error && primary.data && primary.data[0] && primary.data[0].id !== id) {
        location.replace(location.pathname + location.search + '#' + encodeURIComponent(primary.data[0].id)); return;
      }
    }
    bar = $('uhl-claimbar');
    if (!l) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'uhl-claimbar'; var root = $('dc-root'); root.parentNode.insertBefore(bar, root); }
    var p = l.profiles || {};
    window.UHLClaims = window.UHLClaims || {};
    if (l.claimed_by) {
      window.UHLClaims[l.id] = { uid: l.claimed_by, discord: p.discord_name || '', gamertag: p.gamertag || '', platform: p.platform || '', ea: p.ea_id || '', twitch: p.twitch || '', xbox: p.xbox_gt || '', psn: p.psn_id || '', youtube: p.youtube || '', x: p.x_handle || '' };
      var mine = UHL.user && UHL.user.id === l.claimed_by;
      bar.className = 'uhl-claimbar ok';
      if (window.UHLMergeTimeline) window.UHLMergeTimeline(l.id, l.claimed_by);
      bar.innerHTML = '<span class="in">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '') + '<span><b>Verified UHL account</b> ' + (mine ? 'This is your career, linked to your Discord.' : 'Linked to ' + esc(displayName(p,l.claimed_by,false)) + (p.gamertag && p.gamertag !== l.name ? ' · now plays as ' + esc(p.gamertag) : '')) + '</span></span>';
    } else {
      delete window.UHLClaims[l.id];
      if (window.UHLMergeTimeline) window.UHLMergeTimeline(l.id, null);
      bar.className = 'uhl-claimbar';
      bar.innerHTML = '<span class="in"><span><b>Is this you?</b> Link this career to your Discord account.</span><a href="account.html?claim=' + encodeURIComponent(l.id) + '">Claim this history</a></span>';
    }
    try { if (window.__uhlComp) window.__uhlComp.forceUpdate(); } catch (e) {}
  }

  UHL.esc = esc; UHL.$ = $; UHL.appHost = function () { return appHost(); }; UHL.loginCard = loginCard; UHL.login = login; UHL.ROLE_NAME = ROLE_NAME; UHL.age = function (d) { return age(d); }; UHL.page = page; UHL.staff = staff; UHL.renderStaffTool = function () { renderStaffTool(); }; UHL.renderStaff = function () { renderStaffTool(); }; UHL.loadStaff = loadStaff;

  // Pending offers show in the top bar on every page
  async function offerBar() {
    var list = await myOffers(); if (!list.length) return;
    var put = function () { var a = $('uhl-livebar'); if (!a) return false; var o = list[0], t = o.teams || {};
      a.href = 'account.html#offers'; a.classList.add('of-bar');
      a.innerHTML = '<b>OFFER</b><span>' + esc(t.name || 'A team') + ' want you as ' + esc(ROLE_T[o.role] || o.role) + (list.length > 1 ? '<i> · and ' + (list.length - 1) + ' more</i>' : '') + '</span><em>Review</em>'; return true; };
    if (!put()) setTimeout(put, 400);
  }

  // ---------- start ----------
  var startedOnce = false, starting = null;
  async function start() {
    if (starting) return starting;
    starting = (async function () {
    if (!sb) { var h0 = $('uhl-auth'); if (h0) h0.innerHTML = ''; return; }
    try { await loadMe(); } catch (e) { console.error(e); }
    renderAuth();
    if (UHL.user && page() !== 'account.html') loadSignupMenu().then(renderAuth, function () {});
    if (UHL.user) sb.rpc('plg_staff_access').then(function (r) { if (!r.error && r.data) { UHL.proStaff = r.data; renderAuth(); } }, function () {});
    // Approximate IP region for game-server recommendations; no raw IP is stored by this feature.
    // Refresh once per browser session, before rendering game recommendations.
    if (UHL.user) {
      try {
        var gdKey = 'uhl-gd-region-' + UHL.user.id;
        if (!sessionStorage.getItem(gdKey)) {
          var gdRes = await fetch('/api/game-day-region', {cache:'no-store'});
          if (gdRes.ok) {
            var gdLoc = await gdRes.json();
            if (Number.isFinite(gdLoc.lat) && Number.isFinite(gdLoc.lon)) {
              var gdSaved = await sb.rpc('gd_save_location', {p_lat:gdLoc.lat,p_lon:gdLoc.lon});
              if (!gdSaved.error) sessionStorage.setItem(gdKey,'1');
            }
          }
        }
      } catch(e) { /* Region unavailable: do not block the site. */ }
    }
    var pg = page();
    try {
      if (pg === 'account.html') { await loadAccount(); renderAccount(); }
      if (pg === 'admin.html') { if (UHL.role) await loadStaff(); if (!window.UHLStaffRefresh) renderStaff(); }
      if (UHL.user && pg !== 'account.html') offerBar();
      if (UHL.user) { try { if (!sessionStorage.getItem('uhl-seen')) { await sb.rpc('log_seen'); sessionStorage.setItem('uhl-seen', '1'); } } catch (e) {} }
      if (window.UHLPages && window.UHLPages[pg]) await window.UHLPages[pg]();
      if (pg === 'player.html') { playerBadge(); if (!window.__uhlBadgeHook) { window.__uhlBadgeHook = 1; window.addEventListener('hashchange', function () { playerBadge().catch(function () {}); }); } }
    } catch (e) {
      console.error(e);
      appHost().innerHTML = '<div class="ua-note bad">Could not reach the league database. Refresh in a minute, or let staff know on Discord.</div>';
    }
    })();
    try { await starting; } finally { starting = null; startedOnce = true; }
  }
  UHL.ready = new Promise(function (res) {
    var go = function () { if ($('uhl-top') && $('dc-root')) { start().then(res); } else setTimeout(go, 30); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  });
  if (sb) sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' && startedOnce && !UHL.user) setTimeout(start, 0); });
})();
