/* UHL live site: Discord login, the header account menu, the My account signup form and the staff panel.
   Runs on every page after dc-lite.js. The publishable key is meant to be public; database rules protect the data. */
(function () {
  var SUPABASE_URL = 'https://omgqsfevnsiuumpzkzty.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_yLn_1A3aLrIQp5-6EUPCeQ_xJtWteKI';
  var DISCORD = 'https://discord.gg/fSBU8FTW59';

  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var NIGHTS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday']];
  var ZONES = [['ET', 'Eastern (ET)'], ['CT', 'Central (CT)'], ['MT', 'Mountain (MT)'], ['PT', 'Pacific (PT)'], ['AT', 'Atlantic (AT)'], ['NT', 'Newfoundland (NT)'], ['Other', 'Somewhere else']];
  var STATUS = { pending: 'PENDING REVIEW', draft_eligible: 'DRAFT ELIGIBLE', bidding_eligible: 'BIDDING ELIGIBLE', signed: 'SIGNED', declined: 'NOT ACCEPTED', withdrawn: 'WITHDRAWN' };
  var ROLE_NAME = { lead: 'Lead Founder', founder: 'Founder', commish: 'NHL Commissioner', staff: 'League Staff', media: 'Media' };
  var DISCORD_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.7 19.7 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.6 19.6 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function page() { return location.pathname.split('/').pop() || 'index.html'; }
  function $(id) { return document.getElementById(id); }

  var sb = null;
  try { sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch (e) { console.error('UHL: Supabase did not load', e); }
  var UHL = window.UHLLive = { sb: sb, user: null, profile: null, role: null, ready: null };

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
  }

  // ---------- header account menu ----------
  function renderAuth() {
    var host = $('uhl-auth');
    if (!host) return;
    if (!UHL.user) {
      host.innerHTML = '<button type="button" class="uhl-me uhl-login" id="uhl-login">' + DISCORD_ICON + '<span>Log in</span></button>';
      $('uhl-login').onclick = login;
    } else {
      var p = UHL.profile || {};
      var name = p.gamertag || p.discord_name || 'My UHL';
      var items = [['My account', 'account.html', 'Your profile and Season 9 signup']];
      if (UHL.role) items.push(['Staff panel', 'admin.html', ROLE_NAME[UHL.role] || 'League staff']);
      host.innerHTML = '<button type="button" class="uhl-me" data-dd="ddme" aria-expanded="false">' +
        (p.avatar_url ? '<img class="uhl-av" src="' + esc(p.avatar_url) + '" alt="">' : '') + '<span>' + esc(name) + '</span>' +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
        '<div class="uhl-dd right" id="ddme" hidden>' + items.map(function (c) { return '<a href="' + c[1] + '"><strong>' + esc(c[0]) + '</strong><span>' + esc(c[2]) + '</span></a>'; }).join('') +
        '<a href="#" id="uhl-logout"><strong>Log out</strong><span>' + esc(p.discord_name || '') + '</span></a></div>';
      $('uhl-logout').onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
    }
    // drawer (phone menu)
    var dr = $('uhl-drawer');
    if (dr) {
      var g = dr.querySelector('.uhl-dg-auth');
      if (!g) { g = document.createElement('div'); g.className = 'uhl-dg uhl-dg-auth'; dr.insertBefore(g, dr.firstChild); }
      g.innerHTML = UHL.user
        ? '<span>Signed in as ' + esc((UHL.profile || {}).gamertag || (UHL.profile || {}).discord_name || '') + '</span><a href="account.html">My account</a>' + (UHL.role ? '<a href="admin.html">Staff panel</a>' : '') + '<a href="#" class="uhl-dlo">Log out</a>'
        : '<span>My UHL</span><a href="#" class="uhl-dli">Log in with Discord</a>';
      var li = g.querySelector('.uhl-dli'); if (li) li.onclick = function (e) { e.preventDefault(); login(); };
      var lo = g.querySelector('.uhl-dlo'); if (lo) lo.onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
    }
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

  function guessZone() {
    try {
      var z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (/New_York|Toronto|Detroit|Montreal|Indiana|Kentucky/.test(z)) return 'ET';
      if (/Chicago|Winnipeg|Regina|Mexico_City/.test(z)) return 'CT';
      if (/Denver|Edmonton|Phoenix|Boise/.test(z)) return 'MT';
      if (/Los_Angeles|Vancouver/.test(z)) return 'PT';
      if (/Halifax|Moncton/.test(z)) return 'AT';
      if (/St_Johns/.test(z)) return 'NT';
    } catch (e) {}
    return '';
  }

  function loginCard(title, text) {
    return '<section class="ua-card"><div class="ua-head"><h2>' + esc(title) + '</h2><p class="ua-sub">' + esc(text) + '</p></div>' +
      '<div class="ua-actions"><button class="ua-btn ua-discord" type="button" id="ua-login">' + DISCORD_ICON + 'Log in with Discord</button></div>' +
      '<p class="ua-fine">We use your Discord name, picture and ID for your UHL profile and team roles in the server. We never see your Discord password.</p></section>';
  }

  // ---------- My account: Season 9 signup ----------
  var acct = { season: null, signup: null, msg: '', err: '' };

  async function loadAccount() {
    var sres = await sb.from('seasons').select('*').eq('signups_open', true).order('created_at', { ascending: false }).limit(1);
    acct.season = sres.data && sres.data[0] ? sres.data[0] : null;
    acct.signup = null;
    if (UHL.user && acct.season) {
      var su = await sb.from('signups').select('*').eq('season_id', acct.season.id).eq('user_id', UHL.user.id).maybeSingle();
      acct.signup = su.data || null;
    }
  }

  function renderAccount() {
    var host = appHost();
    var s = acct.season;
    if (!UHL.user) {
      host.innerHTML = loginCard(s ? 'Sign up for ' + s.name : 'Get ready for Season 9', 'Your Discord account is your UHL account. No passwords, nothing new to remember. One Discord account per player.');
      $('ua-login').onclick = login;
      return;
    }
    if (!s) {
      host.innerHTML = '<section class="ua-card"><h2>You\'re logged in</h2><p class="ua-sub">Signups aren\'t open right now. We\'ll announce the next window in the Discord.</p></section>';
      return;
    }
    var p = UHL.profile || {}, su = acct.signup, active = su && su.status !== 'withdrawn';
    var nights = su ? su.nights.filter(function (n) { return n === 'mon' || n === 'tue' || n === 'wed'; }) : ['mon', 'tue', 'wed'];
    var zone = p.timezone || guessZone(), prim = p.primary_pos || '', sec = p.secondary_pos || [];
    var html = '';
    if (active) {
      html += '<section class="ua-card"><div class="ua-status"><h2>You\'re in for ' + esc(s.name) + '</h2><span class="ua-badge">' + esc(STATUS[su.status] || su.status) + '</span></div>' +
        '<p class="ua-sub">Signed up ' + new Date(su.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '. Staff review every signup; your status changes here when you\'re draft or bidding eligible. You can update your details below until signups close.</p>' +
        (acct.msg ? '<div class="ua-note">' + esc(acct.msg) + '</div>' : '') + '</section>';
    }
    html += '<form class="ua-card" id="ua-form" novalidate><div class="ua-head"><h2>' + (active ? 'Your details' : 'Sign up for ' + esc(s.name)) + '</h2><p class="ua-sub">Takes about a minute. Use the gamertag you play under in EA NHL.</p></div>' +
      '<div class="ua-grid"><div class="ua-field"><label for="ua-gt">Gamertag or PSN ID</label><input type="text" id="ua-gt" maxlength="32" autocomplete="off" value="' + esc(p.gamertag || '') + '"></div>' +
      '<div class="ua-field"><span class="ua-lbl" id="ua-pl">Platform</span><div class="ua-chips" role="radiogroup" aria-labelledby="ua-pl">' +
      [['xbox', 'Xbox'], ['playstation', 'PlayStation']].map(function (o) { return '<label class="ua-chip"><input type="radio" name="plat" value="' + o[0] + '"' + (p.platform === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></div></div>' +
      '<div class="ua-field"><span class="ua-lbl" id="ua-ml">Main position</span><div class="ua-chips" role="radiogroup" aria-labelledby="ua-ml">' +
      POS.map(function (x) { return '<label class="ua-chip pos"><input type="radio" name="prim" value="' + x + '"' + (prim === x ? ' checked' : '') + '><span>' + x + '</span></label>'; }).join('') + '</div></div>' +
      '<div class="ua-field"><span class="ua-lbl" id="ua-sl">Can also play</span><span class="ua-hint">Tick every other position you\'re happy to play. Goalies can tick skater spots too.</span><div class="ua-chips" role="group" aria-labelledby="ua-sl">' +
      POS.map(function (x) { return '<label class="ua-chip pos"><input type="checkbox" name="sec" value="' + x + '"' + (sec.indexOf(x) >= 0 && x !== prim ? ' checked' : '') + (x === prim ? ' disabled' : '') + '><span>' + x + '</span></label>'; }).join('') + '</div></div>' +
      '<div class="ua-grid"><div class="ua-field"><label for="ua-tz">Time zone</label><select id="ua-tz"><option value="">Choose one</option>' +
      ZONES.map(function (z) { return '<option value="' + z[0] + '"' + (zone === z[0] ? ' selected' : '') + '>' + z[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="ua-field"><span class="ua-lbl" id="ua-nl">Game nights you can usually make</span><div class="ua-chips" role="group" aria-labelledby="ua-nl">' +
      NIGHTS.map(function (n) { return '<label class="ua-chip"><input type="checkbox" name="night" value="' + n[0] + '"' + (nights.indexOf(n[0]) >= 0 ? ' checked' : '') + '><span>' + n[1] + '</span></label>'; }).join('') +
      '</div><span class="ua-hint">Games are Monday, Tuesday and Wednesday at 10:30 and 11:00 PM ET (7:30 and 8:00 PM PT).</span></div></div>' +
      '<label class="ua-check"><input type="checkbox" id="ua-mgmt"' + (su && su.wants_mgmt ? ' checked' : '') + '><span><strong>I\'d be interested in owning or managing a team</strong><br><span class="ua-fine">Staff will reach out about applications.</span></span></label>' +
      '<div class="ua-field"><label for="ua-notes">Anything else? <span style="font-weight:500;color:var(--uhl-muted)">(optional)</span></label><textarea id="ua-notes" maxlength="500" placeholder="Past UHL teams, friends you play with, anything staff should know">' + esc(su ? su.notes || '' : '') + '</textarea></div>' +
      '<div id="ua-msg" aria-live="polite">' + (acct.err ? '<div class="ua-note bad">' + esc(acct.err) + '</div>' : (acct.msg && !active) ? '<div class="ua-note">' + esc(acct.msg) + '</div>' : '') + '</div>' +
      '<div class="ua-actions"><button class="ua-btn" id="ua-save" type="submit">' + (active ? 'Save changes' : 'Sign up for ' + esc(s.name)) + '</button>' +
      (active ? '<button class="ua-btn ghost" id="ua-withdraw" type="button">Withdraw my signup</button>' : '') + '</div></form>';
    host.innerHTML = html;
    var f = $('ua-form');
    f.querySelectorAll('input[name=prim]').forEach(function (r) { r.addEventListener('change', function () {
      f.querySelectorAll('input[name=sec]').forEach(function (c) { c.disabled = c.value === r.value; if (c.disabled) c.checked = false; });
    }); });
    f.addEventListener('submit', function (e) { e.preventDefault(); saveAccount(); });
    var w = $('ua-withdraw'); if (w) w.onclick = withdraw;
  }

  function showErr(text) {
    acct.err = text; acct.msg = '';
    var m = $('ua-msg');
    if (m) { m.innerHTML = '<div class="ua-note bad">' + esc(text) + '</div>'; m.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  async function saveAccount() {
    var f = $('ua-form');
    var q = function (sel) { return f.querySelector(sel); };
    var gamertag = q('#ua-gt').value.trim();
    var platform = (q('input[name=plat]:checked') || {}).value;
    var primary_pos = (q('input[name=prim]:checked') || {}).value;
    var secondary_pos = Array.prototype.map.call(f.querySelectorAll('input[name=sec]:checked'), function (c) { return c.value; });
    var timezone = q('#ua-tz').value;
    var nights = Array.prototype.map.call(f.querySelectorAll('input[name=night]:checked'), function (c) { return c.value; });
    var wants_mgmt = q('#ua-mgmt').checked;
    var notes = q('#ua-notes').value.trim() || null;
    if (!gamertag) return showErr('Add your gamertag or PSN ID.');
    if (!platform) return showErr('Pick your platform.');
    if (!primary_pos) return showErr('Pick your main position.');
    if (!timezone) return showErr('Pick your time zone.');
    if (!nights.length) return showErr('Pick at least one game night you can make.');
    var btn = $('ua-save'); btn.disabled = true; btn.textContent = 'Saving...';
    var pr = await sb.from('profiles').update({ gamertag: gamertag, platform: platform, primary_pos: primary_pos, secondary_pos: secondary_pos, timezone: timezone }).eq('id', UHL.user.id);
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
  var staff = { rows: [], seasons: [], season: 's9', q: '', pos: '', status: '', mgmt: false, err: '' };
  var CAN_EDIT = ['lead', 'founder', 'commish', 'staff'];
  var CAN_SEASON = ['lead', 'founder', 'commish'];

  async function loadStaff() {
    var se = await sb.from('seasons').select('*').order('created_at', { ascending: false });
    staff.seasons = se.data || [];
    if (staff.seasons.length && !staff.seasons.some(function (x) { return x.id === staff.season; })) staff.season = staff.seasons[0].id;
    var r = await sb.from('signups').select('*, profiles(gamertag, discord_name, discord_id, discord_created, avatar_url, platform, primary_pos, secondary_pos, timezone)').eq('season_id', staff.season).order('created_at', { ascending: true });
    staff.err = r.error ? r.error.message : '';
    staff.rows = r.data || [];
  }

  function age(d) {
    if (!d) return '';
    var days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
    if (days < 30) return days + 'd';
    if (days < 365) return Math.floor(days / 30) + 'mo';
    return Math.floor(days / 365) + 'y';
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
    });
  }

  function renderStaff() {
    var host = appHost();
    if (!UHL.user) { host.innerHTML = loginCard('Staff panel', 'Log in with the Discord account that has a staff role.'); $('ua-login').onclick = login; return; }
    if (!UHL.role) { host.innerHTML = '<section class="ua-card"><h2>Staff only</h2><p class="ua-sub">This area is for UHL league staff. If you should have access, ask the Lead Founder to add your account.</p><div class="ua-actions"><a class="ua-btn" href="account.html">Go to my account</a></div></section>'; return; }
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
    var html = '<section class="ua-card"><div class="ua-status"><h2>' + esc(season ? season.name : 'Season') + ' signups</h2>' +
      (season ? '<span class="ua-badge' + (season.signups_open ? '' : ' off') + '">' + (season.signups_open ? 'SIGNUPS OPEN' : 'SIGNUPS CLOSED') + '</span>' : '') +
      '<span class="ua-fine" style="margin-left:auto">You\'re ' + esc(ROLE_NAME[UHL.role]) + '</span></div>' +
      '<div class="ua-tiles">' + tiles.map(function (t) { return '<div class="ua-tile"><b>' + t[1] + '</b><span>' + esc(t[0]) + '</span></div>'; }).join('') + '</div>' +
      '<p class="ua-fine" style="margin:0">Can make: ' + esc(nightCount) + (rows.length - live.length ? ' · ' + (rows.length - live.length) + ' withdrawn' : '') + '</p>' +
      '<div class="ua-actions">' + (canSeason && season ? '<button class="ua-btn ghost" type="button" id="ua-toggle">' + (season.signups_open ? 'Close signups' : 'Open signups') + '</button>' : '') +
      '<button class="ua-btn ghost" type="button" id="ua-csv">Download as spreadsheet (CSV)</button><button class="ua-btn ghost" type="button" id="ua-refresh">Refresh</button></div></section>';
    html += '<section class="ua-card"><div class="ua-filters">' +
      '<input type="text" id="ua-q" placeholder="Search gamertag or Discord name" value="' + esc(staff.q) + '" aria-label="Search signups">' +
      '<select id="ua-fpos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (staff.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' +
      '<select id="ua-fst" aria-label="Status"><option value="">Any status</option>' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (staff.status === k ? ' selected' : '') + '>' + esc(STATUS[k].charAt(0) + STATUS[k].slice(1).toLowerCase()) + '</option>'; }).join('') + '</select>' +
      '<label class="ua-inline"><input type="checkbox" id="ua-fm"' + (staff.mgmt ? ' checked' : '') + '> Wants to manage</label></div>' +
      (staff.err ? '<div class="ua-note bad">' + esc(staff.err) + '</div>' : '') +
      (f.length ? '<div class="ua-tablewrap"><table class="ua-table"><thead><tr><th>Player</th><th>Platform</th><th>Pos</th><th>Also</th><th>Nights</th><th>TZ</th><th>Manage</th><th title="Discord account age">Discord</th><th>Signed up</th><th>Status</th></tr></thead><tbody>' +
        f.map(function (r) {
          var p = r.profiles || {}, young = p.discord_created && (Date.now() - new Date(p.discord_created).getTime()) < 90 * 86400000;
          return '<tr><td><span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(p.gamertag || '(no gamertag)') + '</strong><small>' + esc(p.discord_name || '') + '</small>' + (r.notes ? '<small class="ua-notes" title="' + esc(r.notes) + '">“' + esc(r.notes) + '”</small>' : '') + '</span></span></td>' +
            '<td>' + (p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PS' : '') + '</td><td><b class="ua-pos">' + esc(p.primary_pos || '') + '</b></td><td>' + esc((p.secondary_pos || []).join(' ')) + '</td>' +
            '<td>' + esc((r.nights || []).map(function (n) { return n.charAt(0).toUpperCase() + n.slice(1); }).join(' ')) + '</td><td>' + esc(p.timezone || '') + '</td><td>' + (r.wants_mgmt ? 'Yes' : '') + '</td>' +
            '<td' + (young ? ' class="ua-flag" title="Discord account under 90 days old"' : '') + '>' + age(p.discord_created) + '</td>' +
            '<td>' + new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</td>' +
            '<td>' + (canEdit ? '<select class="ua-st" data-id="' + r.id + '" aria-label="Status for ' + esc(p.gamertag || '') + '">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (r.status === k ? ' selected' : '') + '>' + esc(STATUS[k].charAt(0) + STATUS[k].slice(1).toLowerCase()) + '</option>'; }).join('') + '</select>' : esc(STATUS[r.status] || r.status)) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="ua-sub">' + (rows.length ? 'No signups match those filters.' : 'No signups yet. Share the site in the Discord to get things rolling.') + '</p>') +
      '<p class="ua-fine">Showing ' + f.length + ' of ' + rows.length + '. Discord ages under 90 days are flagged for a duplicate account check.</p></section>';
    host.innerHTML = html;
    var rerender = function () { var pos = $('ua-q') && $('ua-q').selectionStart; renderStaff(); var qi = $('ua-q'); if (qi && document.activeElement !== qi && pos != null) { qi.focus(); qi.setSelectionRange(pos, pos); } };
    $('ua-q').oninput = function () { staff.q = this.value; rerender(); };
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

  // ---------- start ----------
  async function start() {
    if (!sb) { var h0 = $('uhl-auth'); if (h0) h0.innerHTML = ''; return; }
    try { await loadMe(); } catch (e) { console.error(e); }
    renderAuth();
    var pg = page();
    try {
      if (pg === 'account.html') { await loadAccount(); renderAccount(); }
      if (pg === 'admin.html') { if (UHL.role) await loadStaff(); renderStaff(); }
    } catch (e) {
      console.error(e);
      appHost().innerHTML = '<div class="ua-note bad">Could not reach the league database. Refresh in a minute, or let staff know on Discord.</div>';
    }
  }
  UHL.ready = new Promise(function (res) {
    var go = function () { if ($('uhl-top') && $('dc-root')) { start().then(res); } else setTimeout(go, 30); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  });
  if (sb) sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' && !UHL.user) setTimeout(start, 0); });
})();
