/* UHL staff panel: Discord bot management.
   Leadership only. Every button here only queues work in the database (discord_* tables and rpcs);
   the bot on the droplet picks it up. The bot itself lives in discord-bot/. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;

  var TEST_CHANNEL = '1172590527070351401';
  var REG_ROLE = '841370495478792212';
  var LOGOS = ['anaheim-ducks', 'boston-bruins', 'buffalo-sabres', 'calgary-flames', 'carolina-hurricanes', 'chicago-blackhawks', 'colorado-avalanche', 'columbus-blue-jackets', 'dallas-stars', 'detroit-red-wings', 'edmonton-oilers', 'florida-panthers', 'los-angeles-kings', 'minnesota-wild', 'montreal-canadiens', 'nashville-predators', 'new-jersey-devils', 'new-york-islanders', 'new-york-rangers', 'ottawa-senators', 'philadelphia-flyers', 'pittsburgh-penguins', 'san-jose-sharks', 'seattle-kraken', 'st-louis-blues', 'tampa-bay-lightning', 'toronto-maple-leafs', 'utah-mammoth', 'vancouver-canucks', 'vegas-golden-knights', 'washington-capitals', 'winnipeg-jets'];
  var TX_GROUPS = [
    ['Front office', [['owner', 'Owner appointments'], ['gm', 'GM appointments'], ['agm', 'AGM appointments'], ['management_change', 'Management position changes'], ['management_remove', 'Management removals']]],
    ['Trades and draft', [['trade', 'Completed trades'], ['draft', 'Draft picks'], ['draft_correction', 'Draft pick corrections'], ['draft_status', 'Draft start and finish']]],
    ['Bidding', [['bid', 'Bidding wins'], ['bid_status', 'Bidding window opens and closes']]],
    ['Rosters', [['signing', 'Signings'], ['release', 'Releases'], ['ir', 'IR placements'], ['activation', 'Activations (IR or camp)'], ['camp', 'Training camp'], ['roster_move', 'Other team moves']]],
    ['Waivers', [['waiver_place', 'Placed on waivers'], ['waiver_claim', 'Waiver claims'], ['waiver_clear', 'Cleared waivers'], ['waiver_cancel', 'Waivers cancelled']]],
    ['Other', [['other', 'Anything else']]]
  ];
  var DM_TYPES = [['registration', 'Signup confirmed', 'When their Season 9 signup goes through'], ['offer', 'Management offers', 'Owner, GM and AGM offers'], ['draft', 'Drafted', 'Draft picks and corrections'], ['bid', 'Bidding results', 'When a bid they were in is decided'], ['trade', 'Traded', 'When they are part of a completed trade'], ['roster', 'Roster changes', 'Signings, releases and other moves'], ['waiver', 'Waivers', 'Placed, claimed or cleared'], ['bid_interest', 'Bidding interest', 'A heads up that a team is interested. Never says who or how much']];
  var STYLE_KEYS = [['transaction:trade', 'Trade post'], ['transaction:roster', 'Roster move post'], ['transaction:draft', 'Draft post'], ['transaction:bid', 'Bidding post'], ['transaction:waiver', 'Waiver post'], ['transaction:management', 'Front office post'], ['dm:registration', 'DM: signup confirmed'], ['dm:offer', 'DM: management offer'], ['dm:draft', 'DM: drafted'], ['dm:bid', 'DM: bidding result'], ['dm:trade', 'DM: traded'], ['dm:roster', 'DM: roster change'], ['dm:waiver', 'DM: waivers'], ['dm:bid_interest', 'DM: bidding interest']];
  var REMINDERS = {
    game_night: ['Game night', 'Before the first game of each game night. Uses the published schedule.'],
    lineup: ['Lineups due', 'Reminds team management to set lineups before game night.'],
    puck_drop: ['Season puck drop', 'Before the first published regular season game.'],
    bid_close: ['Bidding closes', 'Before each open bidding window closes.'],
    registration_close: ['Signups close', 'You set the date and time below.'],
    draft_start: ['Draft starts', 'You set the date and time below.']
  };
  var REMINDER_ORDER = ['game_night', 'lineup', 'puck_drop', 'bid_close', 'registration_close', 'draft_start'];
  var LEADS = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [180, '3 hours'], [360, '6 hours'], [720, '12 hours'], [1440, '1 day'], [2880, '2 days'], [4320, '3 days'], [10080, '1 week']];
  var ADMIN_NAMES = { member_lookup: 'Check member', member_role: 'Change member role', role_create: 'Create role', role_edit: 'Edit role', channel_create: 'Create channel', channel_rename: 'Rename channel', channel_access: 'Change channel access', team_mapping: 'Team role mapping', sync_now: 'Run role sync' };
  var TABS = [['overview', 'Overview'], ['announce', 'Announcements'], ['campaign', 'DM Campaigns'], ['commands', 'Slash Commands'], ['auto', 'Automations'], ['reminders', 'Reminders'], ['roles', 'Roles and sync'], ['nicknames','Nicknames'], ['moderation','Moderation'], ['server', 'Server tools'], ['activity', 'Activity']];

  // view state survives redraws and reloads within the session
  var V = { tab: 'overview', notice: null, draft: null, logFilter: 'all', roleQ: '', chanQ: '', found: null, styleKey: 'transaction:trade', welcomeDraft: null };
  try { V.tab = sessionStorage.getItem('uhl-dbm-tab') || 'overview'; } catch (e) {}
  var D = {};

  // ---------- helpers ----------
  function online() { return !!(D.state && D.state.heartbeat && Date.now() - Date.parse(D.state.heartbeat) < 180000); }
  function live() { return online() && !D.state.dry_run; }
  function ago(ts) {
    if (!ts) return 'never';
    var s = Math.round((Date.now() - Date.parse(ts)) / 1000), f = s < 0, a = Math.abs(s);
    var t = a < 45 ? 'just now' : a < 5400 ? Math.round(a / 60) + ' min' : a < 129600 ? Math.round(a / 3600) + ' hr' : Math.round(a / 86400) + ' days';
    return t === 'just now' ? t : f ? 'in ' + t : t + ' ago';
  }
  function when(ts) { return ts ? new Date(ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; }
  function leadText(m) { m = Number(m) || 0; var hit = LEADS.filter(function (l) { return l[0] === m; })[0]; if (hit) return hit[1]; var h = Math.floor(m / 60), r = m % 60; return (h ? h + ' hr ' : '') + (r ? r + ' min' : ''); }
  function channels() { return (D.state && D.state.channels) || []; }
  function roles() { return (D.state && D.state.roles) || []; }
  function chanName(id) { var c = channels().filter(function (x) { return x.id === id; })[0]; return c ? '#' + c.name : id ? 'Unknown channel' : 'No channel'; }
  function roleName(id) { var r = roles().filter(function (x) { return x.id === id; })[0]; return r ? r.name : id || 'Not set'; }
  function chanOpts(sel, opts) {
    opts = opts || {};
    var list = channels().filter(function (c) { return opts.kinds ? opts.kinds.indexOf(c.type) >= 0 : c.sendable; });
    if (opts.testOnly) list = list.filter(function (c) { return c.id === TEST_CHANNEL; });
    return '<option value="">' + esc(opts.blank || 'Choose a channel') + '</option>' + list.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc((c.type === 4 ? 'Category: ' : '#') + c.name) + (c.id === TEST_CHANNEL ? ' (test)' : '') + '</option>'; }).join('');
  }
  function roleOpts(sel, extra) { return '<option value="">Choose a role</option>' + roles().filter(function (r) { return r.editable; }).map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === sel ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + (extra || ''); }
  // previews use the site's own copies of the logos; the bot uses the GitHub copies
  function logoUrl(k) { return k === 'uhl' ? 'logo.jpg' : LOGOS.indexOf(k) >= 0 ? 'logos/' + k + '.png' : ''; }
  function title(t) { return t.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function sw(name, on, label, hint, dis) {
    return '<label class="dbm-sw' + (dis ? ' dis' : '') + '"><input type="checkbox" role="switch" name="' + name + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '><span class="dbm-swt" aria-hidden="true"></span><span class="dbm-swl"><strong>' + esc(label) + '</strong>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</span></label>';
  }
  function pill(on, a, b) { return '<span class="dbm-pill ' + (on ? 'on' : 'off') + '">' + esc(on ? a || 'On' : b || 'Off') + '</span>'; }
  function status(s) {
    var m = { held: ['Awaiting approval', 'muted'], pending: ['Queued', 'wait'], processing: ['Sending', 'wait'], sent: ['Sent', 'good'], completed: ['Done', 'good'], failed: ['Failed', 'bad'], cancelled: ['Cancelled', 'muted'] }[s] || [s || 'Unknown', 'muted'];
    return '<span class="dbm-st ' + m[1] + '">' + esc(m[0]) + '</span>';
  }
  function card(t, body, sub, right) { return '<section class="ua-card dbm-card"><div class="dbm-ch"><div><h2>' + esc(t) + '</h2>' + (sub ? '<p class="ua-sub">' + esc(sub) + '</p>' : '') + '</div>' + (right || '') + '</div>' + body + '</section>'; }
  function field(label, inner, hint) { return '<div class="ua-field"><label>' + esc(label) + '</label>' + inner + (hint ? '<span class="ua-hint">' + esc(hint) + '</span>' : '') + '</div>'; }
  function why(needLive) { return !online() ? 'The bot is offline. Start it on the server, then refresh.' : needLive && D.state.dry_run ? 'The bot is in test mode. Switch it to live mode on the server first.' : ''; }
  function needs(needLive) { var w = why(needLive); return w ? ' disabled title="' + esc(w) + '"' : ''; }
  function stats(p, keys) { return '<div class="dbm-stats">' + keys.map(function (k) { return '<div class="dbm-stat' + (k[2] && p[k[0]] ? ' ' + k[2] : '') + '"><b>' + esc(String(p[k[0]] || 0)) + '</b><span>' + esc(k[1]) + '</span></div>'; }).join('') + '</div>'; }
  function changes(p) {
    if (!p || !Array.isArray(p.details) || !p.details.length) return '';
    return '<details class="dbm-more"><summary>See each player (' + p.details.length + ')</summary><div class="dbm-list">' + p.details.map(function (d) {
      return '<div class="dbm-row"><span><strong>' + esc(d.player) + '</strong><small>' + esc([d.add && d.add.length ? 'Add ' + d.add.join(', ') : '', d.remove && d.remove.length ? 'Remove ' + d.remove.join(', ') : '', d.note || ''].filter(Boolean).join(' · ')) + '</small></span></div>';
    }).join('') + '</div></details>';
  }
  // light Discord markdown for previews: bold, italic, underline, strike, code, links
  function md(t) {
    return esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<u>$1</u>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function embed(e) {
    var color = /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '#5BB4F0', thumb = logoUrl(e.thumbnail || ''), img = /^https:\/\/\S+$/.test(e.image || '') ? e.image : '';
    return '<div class="dbm-dc"><div class="dbm-emb" style="border-left-color:' + color + '">' + (thumb ? '<img class="dbm-thumb" alt="" src="' + esc(thumb) + '">' : '') +
      (e.author ? '<div class="dbm-auth"><img alt="" src="logo.jpg">' + esc(e.author) + '</div>' : '') +
      '<div class="dbm-et">' + esc(e.title || 'Title') + '</div><div class="dbm-eb">' + md(e.body || 'Your message') + '</div>' +
      (e.fields && e.fields.length ? '<div class="dbm-ef">' + e.fields.map(function (f) { return '<div' + (f.inline ? ' class="in"' : '') + '><b>' + esc(f.name) + '</b><span>' + md(f.value) + '</span></div>'; }).join('') + '</div>' : '') +
      (img ? '<img class="dbm-img" alt="" src="' + esc(img) + '" referrerpolicy="no-referrer">' : '') +
      ((e.footer || e.timestamp) ? '<div class="dbm-foot">' + esc(e.footer || '') + (e.footer && e.timestamp ? ' · ' : '') + (e.timestamp ? 'Today at ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '') + '</div>' : '') + '</div></div>';
  }

  // in-page confirm instead of browser pop ups
  function ask(msg, ok, danger) {
    return new Promise(function (res) {
      var o = document.createElement('div');
      o.className = 'dbm-modal';
      o.innerHTML = '<div class="dbm-dlg" role="alertdialog" aria-modal="true" aria-labelledby="dbm-q"><p id="dbm-q">' + esc(msg) + '</p><div class="ua-actions"><button type="button" class="ua-btn' + (danger ? ' dbm-danger' : '') + '" data-a="1">' + esc(ok || 'Yes, go ahead') + '</button><button type="button" class="ua-btn ghost" data-a="0">Cancel</button></div></div>';
      document.body.appendChild(o);
      var done = function (v) { o.remove(); document.removeEventListener('keydown', key); res(v); };
      var key = function (e) { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', key);
      o.onclick = function (e) { var b = e.target.closest('[data-a]'); if (b) done(b.getAttribute('data-a') === '1'); else if (e.target === o) done(false); };
      o.querySelector('[data-a="1"]').focus();
    });
  }
  function textAsk(msg, val) {
    return new Promise(function (res) {
      var o = document.createElement('div');
      o.className = 'dbm-modal';
      o.innerHTML = '<form class="dbm-dlg ua"><label for="dbm-ti" style="font-weight:700">' + esc(msg) + '</label><input type="text" id="dbm-ti" maxlength="80" value="' + esc(val || '') + '"><div class="ua-actions"><button class="ua-btn" type="submit">Save</button><button type="button" class="ua-btn ghost" data-x>Cancel</button></div></form>';
      document.body.appendChild(o);
      var f = o.querySelector('form'), i = o.querySelector('input');
      i.focus(); i.select();
      f.onsubmit = function (e) { e.preventDefault(); o.remove(); res(i.value.trim()); };
      o.querySelector('[data-x]').onclick = function () { o.remove(); res(''); };
    });
  }

  // run an rpc, show the result as a notice, reload
  async function act(btn, rpc, args, okMsg) {
    if (btn) btn.disabled = true;
    V.notice = null;
    try {
      var r = await sb.rpc(rpc, args || {});
      if (r.error) throw r.error;
      V.notice = { ok: true, text: typeof okMsg === 'function' ? okMsg(r.data) : okMsg };
      await load();
      return r;
    } catch (e) {
      V.notice = { ok: false, text: friendly(e.message || String(e)) };
      if (btn) btn.disabled = false;
      paint();
      return null;
    }
  }
  function friendly(m) {
    var map = { 'Live bot required': 'The bot needs to be online and in live mode for this.', 'Live bot required to enable automations': 'The bot needs to be online and in live mode to turn this on.', 'Leadership only': 'Only the Lead Founder, Founders and the Commissioner can do this.', 'Identical request already pending': 'That exact request is already waiting for the bot.', 'Channel unavailable or bot offline': 'That channel isn\'t available, or the bot is offline.', 'Use the live HTTPS website': 'Do this from unitedhockeyleague.net, not a test copy.' };
    return map[m] || m;
  }

  // ---------- data ----------
  async function load() {
    try {
      var q = await Promise.all([
        sb.from('discord_bot_state').select('*').maybeSingle(),
        sb.from('discord_message_jobs').select('*').order('id', { ascending: false }).limit(100),
        sb.from('discord_automation_settings').select('*').maybeSingle(),
        sb.from('discord_league_events').select('*').order('id', { ascending: false }).limit(100),
        sb.from('discord_management_setup').select('*').order('id', { ascending: false }).limit(1),
        sb.from('discord_embed_templates').select('*').order('template_key'),
        sb.from('discord_automation_styles').select('*').order('template_key'),
        sb.from('discord_admin_jobs').select('*').order('id', { ascending: false }).limit(50),
        sb.from('discord_team_roles').select('*').order('team_name'),
        sb.from('discord_reminder_rules').select('*').order('key'),
        sb.rpc('discord_preview_reminders'),
        sb.from('seasons').select('id,name').eq('is_test',false).eq('signups_open',true),
        sb.from('discord_dm_campaigns').select('*,discord_dm_recipients(id,discord_id,status,result,batch_no,approved_at)').order('id',{ascending:false}).limit(20),
        sb.from('discord_slash_commands').select('*').order('name'),
        sb.from('discord_slash_usage').select('*'),
        sb.from('discord_slash_sync').select('*').maybeSingle(),
        sb.from('discord_plg_jobs').select('id,event_id,kind,title,status,created_at,result').order('id',{ascending:false}).limit(30),
        sb.from('discord_nickname_jobs').select('*').order('id',{ascending:false}).limit(20),
        sb.from('discord_nickname_runs').select('*').order('id',{ascending:false}).limit(20),
        sb.from('discord_moderation_runs').select('*').order('id',{ascending:false}).limit(20),
        sb.from('discord_role_campaign_previews').select('*').order('id',{ascending:false}).limit(5)
      ]);
      D = { state: q[0].data, jobs: q[1].data || [], settings: q[2].data, events: q[3].data || [], setup: (q[4].data || [])[0] || null, templates: q[5].data || [], styles: q[6].data || [], admin: q[7].data || [], maps: q[8].data || [], rules: q[9].data || [], upcoming: q[10].data || [], campaignSeasons:q[11].data||[], campaigns:q[12].data||[], commands:q[13].data||[], commandUsage:q[14].data||[], commandSync:q[15].data||{}, plgJobs:q[16].data||[], nicknameJobs:q[17].data||[], nicknameRuns:q[18].data||[], moderationRuns:q[19].data||[], roleCampaignPreviews:q[20].data||[], loaded: true };
      var bad = q.filter(function (r) { return r.error; })[0];
      if (bad) V.notice = { ok: false, text: 'Some bot data could not load: ' + bad.error.message };
    } catch (e) { V.notice = { ok: false, text: String(e) }; D.loaded = true; }
    paint();
  }

  // ---------- header ----------
  function header() {
    var s = D.state, on = online();
    var mode = !s || !on ? '' : s.dry_run ? '<span class="dbm-pill warn">Test mode</span>' : '<span class="dbm-pill on">Live</span>';
    var line = !D.loaded ? 'Checking the bot…' : !s ? 'The bot has never checked in. Start it on the server.' : on ? 'Checked in ' + ago(s.heartbeat) + (s.dry_run ? '. Test mode: messages only go to #' + (chanName(TEST_CHANNEL).slice(1)) + ' and nothing on the server changes.' : '.') : 'Last checked in ' + ago(s.heartbeat) + '. Restart it on the server; buttons that need the bot are turned off until it\'s back.';
    return '<section class="ua-card dbm-head"><div class="dbm-hl"><span class="dbm-dot ' + (on ? 'on' : D.loaded ? 'off' : '') + '" aria-hidden="true"></span><div><strong>' + (!D.loaded ? 'UHL bot' : on ? 'UHL bot is online' : 'UHL bot is offline') + '</strong> ' + mode + '<p class="ua-sub">' + esc(line) + '</p></div></div>' +
      '<div class="dbm-hr"><span class="ua-fine">' + channels().length + ' channels · ' + roles().length + ' roles</span><button type="button" class="ua-btn ghost small" id="dbm-refresh">Refresh</button></div></section>' +
      '<nav class="dbm-tabs" role="tablist" aria-label="Discord sections">' + TABS.map(function (t) { var n = t[0] === 'activity' ? problems().length : 0; return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (V.tab === t[0]) + '">' + esc(t[1]) + (n ? '<i>' + n + '</i>' : '') + '</button>'; }).join('') + '</nav>' +
      (V.notice ? '<div class="dbm-note ' + (V.notice.ok ? 'good' : 'bad') + '" role="status"><span>' + esc(V.notice.text) + '</span><button type="button" aria-label="Dismiss" id="dbm-x">×</button></div>' : '');
  }

  // ---------- overview ----------
  function problems() {
    var week = Date.now() - 7 * 864e5, out = [];
    (D.jobs || []).forEach(function (j) { if (j.status === 'failed' && Date.parse(j.created_at) > week) out.push(['Message', j.title, j.result, j.created_at]); if (j.status === 'processing' && j.claimed_at && Date.now() - Date.parse(j.claimed_at) > 6e5) out.push(['Message stuck sending', j.title, 'Check the bot; it won\'t be resent automatically.', j.claimed_at]); });
    (D.events || []).forEach(function (e) { if (e.status === 'failed' && Date.parse(e.created_at) > week) out.push(['League post', e.title, e.result, e.created_at]); });
    (D.admin || []).forEach(function (a) { if (a.status === 'failed' && Date.parse(a.created_at) > week) out.push(['Server change', ADMIN_NAMES[a.action] || a.action, (a.result || {}).message, a.created_at]); });
    return out;
  }
  function overview() {
    var s = D.settings || {}, rulesOn = D.rules.filter(function (r) { return r.enabled; }).length;
    var tiles = [
      ['Signup role', s.registration_sync, 'Gives registered players without a team the S9 Registered role.', 'roles'],
      ['Team roles', s.team_sync, 'Keeps team and management roles in line with the site.', 'roles'],
      ['Transaction posts', s.transaction_posts, s.transaction_posts ? 'Posting ' + (s.transaction_types || []).length + ' kinds of moves to ' + chanName(s.transaction_channel) + '.' : 'Signings, trades and moves posted to a public channel.', 'auto'],
      ['Player DMs', s.player_dms, s.player_dms ? (s.dm_types || []).length + ' kinds of DMs switched on.' : 'Private messages to players about their own moves.', 'auto'],
      ['Welcome DM', s.welcome_enabled, 'A private hello when someone joins the server.', 'auto'],
      ['Reminders', rulesOn > 0, rulesOn + ' of ' + D.rules.length + ' reminders on.', 'reminders']
    ];
    var tl = '<div class="dbm-tiles">' + tiles.map(function (t) { return '<button type="button" class="dbm-tile" data-tab="' + t[3] + '"><span class="dbm-tt"><strong>' + esc(t[0]) + '</strong>' + pill(t[1]) + '</span><small>' + esc(t[2]) + '</small></button>'; }).join('') + '</div>';
    var pr = problems(), warn = [];
    if (D.loaded && !online()) warn.push(['Bot offline', 'Nothing will send until it checks in again.']);
    if (s.welcome_enabled && D.state && !D.state.member_intent) warn.push(['Welcome DMs can\'t send', 'Turn on Server Members Intent for the bot in the Discord developer portal, then restart it.']);
    var att = warn.concat(pr.slice(0, 5).map(function (p) { return [p[0] + ': ' + p[1], (p[2] || '') + ' · ' + ago(p[3])]; }));
    var attention = card('Needs attention', att.length ? '<div class="dbm-list">' + att.map(function (a) { return '<div class="dbm-row bad"><span><strong>' + esc(a[0]) + '</strong><small>' + esc(a[1]) + '</small></span></div>'; }).join('') + '</div>' + (pr.length > 5 ? '<button type="button" class="ua-btn ghost small" data-tab="activity" data-filter="problems">See all ' + pr.length + '</button>' : '') : '<p class="ua-sub">Nothing needs attention.</p>');
    var next = D.jobs.filter(function (j) { return j.status === 'pending'; }).map(function (j) { return [j.due_at, j.title, chanName(j.channel_id) + (j.repeat_hours ? ' · repeats every ' + (j.repeat_hours === 168 ? 'week' : j.repeat_hours === 24 ? 'day' : j.repeat_hours + ' hours') : '')]; })
      .concat(D.upcoming.filter(function (r) { return r.enabled && Date.parse(r.send_at) > Date.now(); }).map(function (r) { return [r.send_at, r.title, 'Reminder']; }))
      .sort(function (a, b) { return Date.parse(a[0]) - Date.parse(b[0]); }).slice(0, 6);
    var coming = card('Coming up', next.length ? '<div class="dbm-list">' + next.map(function (n) { return '<div class="dbm-row"><span class="dbm-when">' + esc(when(n[0])) + '</span><span><strong>' + esc(n[1]) + '</strong><small>' + esc(n[2]) + '</small></span></div>'; }).join('') + '</div>' : '<p class="ua-sub">No scheduled messages or reminders.</p>');
    var quick = card('Quick actions', '<div class="ua-actions"><button type="button" class="ua-btn" data-tab="announce">Write an announcement</button><button type="button" class="ua-btn ghost" id="dbm-testdm"' + needs(true) + '>Send me a test DM</button><button type="button" class="ua-btn ghost" id="dbm-sampletrade"' + needs() + '>Sample trade to #' + esc(chanName(TEST_CHANNEL).slice(1)) + '</button></div>' + (why() ? '<p class="ua-hint">' + esc(why()) + '</p>' : ''));
    return card('What\'s switched on', tl, 'Tap any of these to change it.') + '<div class="dbm-cols">' + attention + coming + '</div>' + quick;
  }

  // ---------- announcements ----------
  function blankDraft() { return { template: '', channel: '', title: 'UHL Announcement', body: '', color: '#5BB4F0', author: 'United Hockey League', footer: 'United Hockey League', thumbnail: 'uhl', image: '', timestamp: true, fields: [], timing: 'now', due: '', repeat: '' }; }
  function editableAnnouncement(j) {
    var p = j.presentation || {};
    return j.status === 'pending' && !j.welcome_key && !j.reminder_key && !('type' in p) && !('preview' in p);
  }
  function draftFromJob(j) {
    var p = (j.presentation || {}).custom || {}, t = new Date(j.due_at);
    var local = new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0,16);
    return Object.assign(blankDraft(), { editing: j.id, channel: j.channel_id, title: j.title, body: j.body,
      color: p.color || '#5BB4F0', author: p.author || '', footer: p.footer || '', thumbnail: p.thumbnail || '',
      image: p.image || '', timestamp: !!p.timestamp, fields: (p.fields || []).map(function(f){return {name:f.name,value:f.value,inline:!!f.inline};}),
      timing: 'later', due: local, repeat: j.repeat_hours == null ? '' : String(j.repeat_hours) });
  }
  function announce() {
    var d = V.draft || (V.draft = blankDraft()), testOnly = D.state && D.state.dry_run;
    var tpl = !d.editing && D.templates.length ? '<div class="dbm-tpl"><select id="dbm-tplsel" aria-label="Saved templates"><option value="">Start from a saved template…</option>' + D.templates.map(function (t) { return '<option value="' + esc(t.template_key) + '"' + (d.template === t.template_key ? ' selected' : '') + '>' + esc(t.template_key) + '</option>'; }).join('') + '</select>' + (d.template ? '<button type="button" class="ua-btn ghost small" id="dbm-tpldel">Delete template</button>' : '') + '</div>' : '';
    var fields = d.fields.map(function (f, i) { return '<div class="dbm-fld"><input type="text" data-f="name" data-i="' + i + '" maxlength="256" placeholder="Heading" value="' + esc(f.name) + '"><textarea data-f="value" data-i="' + i + '" maxlength="1024" rows="2" placeholder="Text">' + esc(f.value) + '</textarea><div class="dbm-fldr"><label class="dbm-mini"><input type="checkbox" data-f="inline" data-i="' + i + '"' + (f.inline ? ' checked' : '') + '> Side by side</label><button type="button" class="dbm-lnk" data-rmf="' + i + '">Remove</button></div></div>'; }).join('');
    var thumbs = '<option value="">No thumbnail</option><option value="uhl"' + (d.thumbnail === 'uhl' ? ' selected' : '') + '>UHL logo</option>' + LOGOS.map(function (n) { return '<option value="' + n + '"' + (d.thumbnail === n ? ' selected' : '') + '>' + esc(title(n)) + '</option>'; }).join('');
    var form = '<form id="dbm-compose" class="dbm-compose" novalidate>' + tpl +
      field('Post to', '<select name="channel" required>' + chanOpts(d.channel, { testOnly: testOnly }) + '</select>', testOnly ? 'Test mode: only the test channel is available.' : '') +
      field('Title', '<input type="text" name="title" maxlength="256" value="' + esc(d.title) + '">') +
      field('Message', '<textarea name="body" maxlength="4000" rows="6" placeholder="What do you want to tell the league?">' + esc(d.body) + '</textarea>', '**bold**, *italic*, __underline__ and [links](https://…) work. Nobody gets pinged.') +
      '<details class="dbm-more"' + (d.fields.length ? ' open' : '') + '><summary>Extra sections (' + d.fields.length + ' of 5)</summary>' + fields + (d.fields.length < 5 ? '<button type="button" class="ua-btn ghost small" id="dbm-addf">Add a section</button>' : '') + '</details>' +
      '<details class="dbm-more"><summary>Look and feel</summary><div class="dbm-g2">' +
      field('Colour', '<div class="dbm-color"><input type="color" name="colorPicker" value="' + esc(/^#[0-9a-f]{6}$/i.test(d.color) ? d.color.toLowerCase() : '#5bb4f0') + '" aria-label="Pick a colour"><input type="text" name="color" maxlength="7" value="' + esc(d.color) + '" aria-label="Colour code"></div>') +
      field('Thumbnail', '<select name="thumbnail">' + thumbs + '</select>') +
      field('Top line', '<input type="text" name="author" maxlength="256" value="' + esc(d.author) + '">', 'Shown next to the UHL logo. Leave blank to hide.') +
      field('Bottom line', '<input type="text" name="footer" maxlength="1024" value="' + esc(d.footer) + '">') +
      field('Big image link', '<input type="text" name="image" maxlength="1000" placeholder="https://…" value="' + esc(d.image) + '">', 'Must start with https://') +
      '<label class="dbm-mini" style="align-self:end"><input type="checkbox" name="timestamp"' + (d.timestamp ? ' checked' : '') + '> Show the time it was sent</label></div></details>' +
      '<div class="ua-field"><span class="ua-lbl">When</span><div class="dbm-seg" role="radiogroup"><label><input type="radio" name="timing" value="now"' + (d.editing ? ' disabled' : '') + (d.timing === 'now' ? ' checked' : '') + '><span>Send now</span></label><label><input type="radio" name="timing" value="later"' + (d.timing === 'later' ? ' checked' : '') + '><span>Schedule</span></label></div></div>' +
      (d.timing === 'later' ? '<div class="dbm-g2">' + field('Date and time (your time)', '<input type="datetime-local" name="due" value="' + esc(d.due) + '">') + field('Repeat', '<select name="repeat"><option value="">Just once</option><option value="24"' + (d.repeat === '24' ? ' selected' : '') + '>Every day</option><option value="168"' + (d.repeat === '168' ? ' selected' : '') + '>Every week</option><optgroup label="Custom hourly interval">' + Array.from({length:167},function(_,i){return i+1;}).filter(function(n){return n!==24;}).map(function(n){return '<option value="'+n+'"'+(String(n)===d.repeat?' selected':'')+'>Every '+n+(n===1?' hour':' hours')+'</option>';}).join('') + '</optgroup></select>') + '</div>' : '') +
      '<div class="ua-actions"><button type="submit" class="ua-btn"' + needs() + '>' + (d.editing ? 'Save changes' : d.timing === 'later' ? 'Schedule it' : 'Send it') + '</button><button type="button" class="ua-btn ghost" id="dbm-test"' + needs() + '>Test in #' + esc(chanName(TEST_CHANNEL).slice(1)) + '</button><button type="button" class="ua-btn ghost" id="dbm-savetpl">Save as template</button><button type="button" class="dbm-lnk" id="dbm-clear">' + (d.editing ? 'Discard edits' : 'Start over') + '</button></div>' + (why() ? '<p class="ua-hint">' + esc(why()) + '</p>' : '') + '</form>';
    var mine = D.jobs.filter(function (j) { return !j.welcome_key && !j.reminder_key; });
    var pend = mine.filter(function (j) { return j.status === 'pending'; }), done = mine.filter(function (j) { return j.status !== 'pending'; }).slice(0, 10);
    var row = function (j) { return '<div class="dbm-row"><span class="dbm-when">' + esc(when(j.status === 'pending' ? j.due_at : j.finished_at || j.due_at)) + '</span><span><strong>' + esc(j.title) + '</strong><small>' + esc(chanName(j.channel_id) + (j.repeat_hours ? ' · repeats every ' + (j.repeat_hours === 168 ? 'week' : j.repeat_hours === 24 ? 'day' : j.repeat_hours + ' hours') : '') + (j.result && j.status === 'failed' ? ' · ' + j.result : '')) + '</small></span>' + status(j.status) + (editableAnnouncement(j) ? '<button type="button" class="ua-btn ghost small" data-edit-announcement="' + esc(String(j.id)) + '">Edit</button>' : '') + (j.status === 'pending' ? '<button type="button" class="ua-btn ghost small" data-cancel="' + j.id + '">Cancel</button>' : '') + '</div>'; };
    return '<div class="dbm-split"><section class="ua-card dbm-card"><div class="dbm-ch"><h2>' + (d.editing ? 'Edit scheduled announcement' : 'New announcement') + '</h2></div>' + (d.editing ? '<p class="ua-hint">Saving updates the existing scheduled message and future repeats. Previously sent messages are unchanged.</p>' : '') + form + '</section><aside class="dbm-prev"><span class="dbm-k">PREVIEW</span><div id="dbm-preview">' + embed(d) + '</div><p class="ua-hint">Close to what Discord shows. Discord has the final say on spacing.</p></aside></div>' +
      card('Scheduled', pend.length ? '<div class="dbm-list">' + pend.map(row).join('') + '</div>' : '<p class="ua-sub">Nothing scheduled.</p>') +
      card('Recently sent', done.length ? '<div class="dbm-list">' + done.map(row).join('') + '</div>' : '<p class="ua-sub">Nothing sent yet.</p>', '', '<button type="button" class="ua-btn ghost small" data-tab="activity" data-filter="messages">Full history</button>');
  }
  function readDraft(form) {
    var d = V.draft, f = form.elements;
    ['channel', 'title', 'body', 'author', 'footer', 'thumbnail', 'image'].forEach(function (k) { if (f[k]) d[k] = f[k].value; });
    if (f.color) d.color = f.color.value.trim().toUpperCase();
    if (f.timestamp) d.timestamp = f.timestamp.checked;
    if (f.timing) d.timing = form.querySelector('[name=timing]:checked').value;
    if (f.due) d.due = f.due.value;
    if (f.repeat) d.repeat = f.repeat.value;
    form.querySelectorAll('[data-f]').forEach(function (el) { var x = d.fields[+el.getAttribute('data-i')]; if (x) x[el.getAttribute('data-f')] = el.type === 'checkbox' ? el.checked : el.value; });
  }
  function styleOf(d) { return { color: d.color, author: d.author, footer: d.footer, thumbnail: d.thumbnail, image: d.image.trim(), timestamp: !!d.timestamp, fields: d.fields.filter(function (x) { return x.name.trim() || x.value.trim(); }).map(function (x) { return { name: x.name.trim(), value: x.value.trim(), inline: !!x.inline }; }) }; }
  function checkDraft(d) {
    var s = styleOf(d);
    if (!d.title.trim() || !d.body.trim()) return 'Add a title and a message.';
    if (!/^#[0-9a-f]{6}$/i.test(s.color)) return 'The colour needs to look like #5BB4F0.';
    if (s.image && !/^https:\/\/\S+$/.test(s.image)) return 'The big image link has to start with https://';
    if (s.fields.some(function (x) { return !x.name || !x.value; })) return 'Each extra section needs a heading and some text.';
    var n = d.title.length + d.body.length + s.author.length + s.footer.length + s.fields.reduce(function (a, x) { return a + x.name.length + x.value.length; }, 0);
    if (n > 6000) return 'Discord allows 6,000 characters in total. This has ' + n + '.';
    return '';
  }
  function wireAnnounce(host) {
    var form = host.querySelector('#dbm-compose');
    if (!form) return;
    var prev = host.querySelector('#dbm-preview');
    host.querySelectorAll('[data-edit-announcement]').forEach(function(b){
      b.onclick = async function(){
        var j = D.jobs.find(function(x){return String(x.id)===b.getAttribute('data-edit-announcement');});
        if(!j || !editableAnnouncement(j))return;
        readDraft(form);
        if(V.draft.editing === j.id)return;
        if((V.draft.editing || V.draft.body.trim()) && !await ask('Discard the current draft and edit this scheduled message?', 'Edit message'))return;
        V.draft = draftFromJob(j); V.notice = null; paint();
        var composer = host.querySelector('#dbm-compose'); if(composer)composer.scrollIntoView({block:'start',behavior:'smooth'});
      };
    });
    form.addEventListener('input', function (e) {
      if (e.target.name === 'colorPicker') form.elements.color.value = e.target.value.toUpperCase();
      if (e.target.name === 'color' && /^#[0-9a-f]{6}$/i.test(e.target.value)) form.elements.colorPicker.value = e.target.value.toLowerCase();
      readDraft(form); prev.innerHTML = embed(V.draft);
    });
    form.addEventListener('change', function (e) { if (e.target.name === 'timing') { readDraft(form); paint(); } });
    var add = host.querySelector('#dbm-addf'); if (add) add.onclick = function () { readDraft(form); V.draft.fields.push({ name: '', value: '', inline: false }); paint(); };
    host.querySelectorAll('[data-rmf]').forEach(function (b) { b.onclick = function () { readDraft(form); V.draft.fields.splice(+b.getAttribute('data-rmf'), 1); paint(); }; });
    host.querySelector('#dbm-clear').onclick = async function () { if (await ask(V.draft.editing ? 'Discard unsaved edits? The scheduled message will stay unchanged.' : 'Clear this announcement and start over?', V.draft.editing ? 'Discard edits' : 'Clear it')) { V.draft = blankDraft(); paint(); } };
    var sel = host.querySelector('#dbm-tplsel');
    if (sel) sel.onchange = function () {
      var t = D.templates.filter(function (x) { return x.template_key === sel.value; })[0]; if (!t) return;
      var s = t.style || {}, keep = V.draft.channel;
      V.draft = Object.assign(blankDraft(), { template: t.template_key, channel: keep, title: t.title, body: t.body, color: s.color || '#5BB4F0', author: s.author || '', footer: s.footer || '', thumbnail: s.thumbnail || '', image: s.image || '', timestamp: !!s.timestamp, fields: (s.fields || []).map(function (f) { return { name: f.name, value: f.value, inline: !!f.inline }; }) });
      paint();
    };
    var del = host.querySelector('#dbm-tpldel');
    if (del) del.onclick = async function () { var k = V.draft.template; if (!k || !await ask('Delete the template "' + k + '"?', 'Delete', true)) return; V.draft.template = ''; act(del, 'discord_delete_embed_template', { p_key: k }, 'Template deleted.'); };
    host.querySelector('#dbm-savetpl').onclick = async function () {
      readDraft(form); var err = checkDraft(V.draft); if (err) { V.notice = { ok: false, text: err }; paint(); return; }
      var k = await textAsk('Name this template', V.draft.template); if (!k) return;
      if (D.templates.some(function (t) { return t.template_key === k; }) && k !== V.draft.template && !await ask('A template called "' + k + '" already exists. Replace it?', 'Replace')) return;
      V.draft.template = k;
      act(null, 'discord_save_embed_template', { p_key: k, p_title: V.draft.title, p_body: V.draft.body, p_style: styleOf(V.draft) }, 'Template "' + k + '" saved.');
    };
    async function send(test) {
      readDraft(form);
      var d = V.draft, err = checkDraft(d), ch = test ? TEST_CHANNEL : d.channel;
      if (!err && !ch) err = 'Choose a channel to post to.';
      var due = !test && d.timing === 'later' ? (d.due ? new Date(d.due) : null) : new Date();
      if (!err && !due) err = 'Pick a date and time, or choose Send now.';
      if (!err && !test && d.timing === 'later' && due < new Date()) err = 'That time has already passed.';
      if (err) { V.notice = { ok: false, text: err }; paint(); return; }
      if (d.editing && !test) {
        if(d.timing !== 'later' || !due || !Number.isFinite(due.getTime())){V.notice={ok:false,text:'Choose a valid future schedule.'};paint();return;}
        if(!await ask('Save changes to "' + d.title + '" for ' + when(due) + ' in ' + chanName(ch) + '?', 'Save changes'))return;
        var updated = await act(form.querySelector('[type=submit]'), 'discord_edit_scheduled_message', {p_id:d.editing,p_channel:ch,p_title:d.title,p_body:d.body,p_due:due.toISOString(),p_repeat:d.repeat ? Number(d.repeat) : null,p_style:styleOf(d)}, 'Scheduled message updated.');
        if(updated){V.draft=blankDraft();paint();}
        return;
      }
      if (!test && !await ask(d.timing === 'later' ? 'Schedule "' + d.title + '" for ' + when(due) + ' in ' + chanName(ch) + '?' : 'Post "' + d.title + '" in ' + chanName(ch) + ' now?', d.timing === 'later' ? 'Schedule' : 'Post it')) return;
      var r = await act(null, 'discord_queue_rich_message', { p_channel: ch, p_title: test ? '[TEST] ' + d.title.slice(0, 249) : d.title, p_body: d.body, p_due: due.toISOString(), p_repeat: test || d.timing !== 'later' || !d.repeat ? null : Number(d.repeat), p_style: styleOf(d) }, test ? 'Test sent to ' + chanName(TEST_CHANNEL) + '. It shows up within a minute.' : d.timing === 'later' ? 'Scheduled for ' + when(due) + '.' : 'Sent to the bot. It posts within a minute.');
      if (r && !test) { V.draft = blankDraft(); paint(); }
    }
    form.onsubmit = function (e) { e.preventDefault(); send(false); };
    host.querySelector('#dbm-test').onclick = function () { send(true); };
  }

  // ---------- automations ----------
  function automations() {
    var s = D.settings; if (!s) return card('Automations', '<p class="ua-sub">' + (D.loaded ? 'Automation settings are missing from the database.' : 'Loading…') + '</p>');
    var types = s.transaction_types || [], dms = s.dm_types || [];
    var tx = '<form id="dbm-tx" class="dbm-form">' + sw('on', s.transaction_posts, 'Post transactions publicly', 'Moves are posted as soon as they happen on the site.', !live() && !s.transaction_posts) +
      field('Channel', '<select name="channel">' + chanOpts(s.transaction_channel) + '</select>') +
      '<div class="dbm-groups">' + TX_GROUPS.map(function (g) { var all = g[1].every(function (t) { return types.indexOf(t[0]) >= 0; }); return '<fieldset><legend><label class="dbm-mini"><input type="checkbox" data-all' + (all ? ' checked' : '') + '> <b>' + esc(g[0]) + '</b></label></legend>' + g[1].map(function (t) { return '<label class="dbm-mini"><input type="checkbox" name="type" value="' + t[0] + '"' + (types.indexOf(t[0]) >= 0 ? ' checked' : '') + '> ' + esc(t[1]) + '</label>'; }).join('') + '</fieldset>'; }).join('') + '</div>' +
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save</button><button type="button" class="ua-btn ghost" id="dbm-sampletrade"' + needs() + '>Sample trade to #' + esc(chanName(TEST_CHANNEL).slice(1)) + '</button></div><p class="ua-hint">Turning a type off also cancels any of those posts still waiting to go out.</p></form>';
    var dm = '<form id="dbm-dm" class="dbm-form">' + sw('on', s.player_dms, 'Send players DMs', 'Only about their own moves. Players can\'t reply to the bot.', !live() && !s.player_dms) +
      '<div class="dbm-checks">' + DM_TYPES.map(function (t) { return '<label class="ua-check"><input type="checkbox" name="type" value="' + t[0] + '"' + (dms.indexOf(t[0]) >= 0 ? ' checked' : '') + '><span><strong>' + esc(t[1]) + '</strong><br><span class="ua-hint">' + esc(t[2]) + '</span></span></label>'; }).join('') + '</div>' +
      '<p class="ua-hint">Links in DMs open ' + esc(s.dm_site_origin || 'nothing yet') + '.' + (s.dm_site_origin !== location.origin ? ' <button type="button" class="dbm-lnk" id="dbm-origin">Use ' + esc(location.origin) + '</button>' : '') + '</p>' +
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save</button><button type="button" class="ua-btn ghost" id="dbm-testdm"' + needs(true) + '>Send me a test DM</button></div></form>';
    var w = V.welcomeDraft || (V.welcomeDraft = { enabled: !!s.welcome_enabled, title: s.welcome_title || 'Welcome to the UHL!', body: s.welcome_body || '', color: (s.welcome_style || {}).color || '#3696D8', author: (s.welcome_style || {}).author || 'United Hockey League', footer: (s.welcome_style || {}).footer || 'United Hockey League', thumbnail: (s.welcome_style || {}).thumbnail === '' ? '' : 'uhl' });
    var intent = D.state && !D.state.member_intent ? '<div class="dbm-note bad"><span>The bot can\'t see new members yet. Turn on Server Members Intent in the Discord developer portal and restart the bot, or welcomes won\'t send.</span></div>' : '';
    var wel = '<div class="dbm-split tight"><form id="dbm-wel" class="dbm-form">' + intent + sw('enabled', w.enabled, 'Welcome new members by DM', 'Private only. Includes buttons to the website, signup and rules.') +
      field('Title', '<input type="text" name="title" maxlength="240" value="' + esc(w.title) + '">') +
      field('Message', '<textarea name="body" maxlength="3000" rows="7">' + esc(w.body) + '</textarea>') +
      '<details class="dbm-more"><summary>Look and feel</summary><div class="dbm-g2">' + field('Colour', '<input type="text" name="color" maxlength="7" value="' + esc(w.color) + '">') + field('Thumbnail', '<select name="thumbnail"><option value="uhl"' + (w.thumbnail === 'uhl' ? ' selected' : '') + '>UHL logo</option><option value=""' + (!w.thumbnail ? ' selected' : '') + '>None</option></select>') + field('Top line', '<input type="text" name="author" maxlength="256" value="' + esc(w.author) + '">') + field('Bottom line', '<input type="text" name="footer" maxlength="300" value="' + esc(w.footer) + '">') + '</div></details>' +
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save</button><button type="button" class="ua-btn ghost" id="dbm-testwel"' + needs() + '>Send it to me</button></div></form><aside class="dbm-prev"><span class="dbm-k">PREVIEW</span><div id="dbm-welprev">' + embed({ title: w.title, body: w.body, color: w.color, author: w.author, footer: w.footer, thumbnail: w.thumbnail }) + '</div></aside></div>';
    var custom = D.styles.map(function (x) { return x.template_key; });
    var cur = (D.styles.filter(function (x) { return x.template_key === V.styleKey; })[0] || {}).style || {};
    var sty = '<form id="dbm-style" class="dbm-form"><div class="dbm-g2">' + field('Message', '<select name="key">' + STYLE_KEYS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === V.styleKey ? ' selected' : '') + '>' + esc(k[1]) + (custom.indexOf(k[0]) >= 0 ? ' (customised)' : '') + '</option>'; }).join('') + '</select>') +
      field('Colour', '<input type="text" name="color" maxlength="7" placeholder="Default" value="' + esc(cur.color || '') + '">') + field('Top line', '<input type="text" name="author" maxlength="256" placeholder="Default" value="' + esc(cur.author || '') + '">') + field('Extra bottom line text', '<input type="text" name="footer" maxlength="300" value="' + esc(cur.footer || '') + '">') + '</div>' +
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save style</button>' + (custom.indexOf(V.styleKey) >= 0 ? '<button type="button" class="ua-btn ghost" id="dbm-stylereset">Back to default</button>' : '') + '</div><p class="ua-hint">Only the look changes. Names, teams, logos and the details of each move always stay.</p></form>';
    return card('Transaction posts', tx, 'Public posts when players sign, get traded, drafted or move teams.', pill(s.transaction_posts)) +
      card('Player DMs', dm, 'Private messages to the players involved.', pill(s.player_dms)) +
      card('Welcome DM', wel, 'Sent when someone joins the UHL Discord.', pill(s.welcome_enabled)) +
      card('Message styles', sty, 'Colour and wording around automatic posts and DMs.');
  }
  function wireAuto(host) {
    var s = D.settings; if (!s) return;
    var save = function (o) { return { p_registration: o.reg !== undefined ? o.reg : !!s.registration_sync, p_transactions: o.tx !== undefined ? o.tx : !!s.transaction_posts, p_dms: o.dms !== undefined ? o.dms : !!s.player_dms, p_channel: o.ch !== undefined ? o.ch : s.transaction_channel || null }; };
    var tx = host.querySelector('#dbm-tx');
    if (tx) {
      tx.querySelectorAll('[data-all]').forEach(function (a) { a.onchange = function () { a.closest('fieldset').querySelectorAll('[name=type]').forEach(function (c) { c.checked = a.checked; }); }; });
      tx.querySelectorAll('[name=type]').forEach(function (c) { c.onchange = function () { var fs = c.closest('fieldset'); fs.querySelector('[data-all]').checked = Array.prototype.every.call(fs.querySelectorAll('[name=type]'), function (x) { return x.checked; }); }; });
      tx.onsubmit = async function (e) {
        e.preventDefault();
        var on = tx.elements.on.checked, ch = tx.elements.channel.value || null, typ = Array.prototype.filter.call(tx.querySelectorAll('[name=type]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
        if (on && !ch) { V.notice = { ok: false, text: 'Choose the channel to post in.' }; paint(); return; }
        if (on && !s.transaction_posts && !await ask('Start posting transactions publicly in ' + chanName(ch) + '?', 'Turn on')) return;
        var b = tx.querySelector('[type=submit]'); b.disabled = true;
        var r1 = await sb.rpc('discord_save_automations', save({ tx: on, ch: ch }));
        var r2 = r1.error ? r1 : await sb.rpc('discord_set_transaction_types', { p_types: typ });
        V.notice = r2.error ? { ok: false, text: friendly(r2.error.message) } : { ok: true, text: on ? 'Saved. Transactions post to ' + chanName(ch) + '.' : 'Saved. Transaction posts are off.' };
        await load();
      };
    }
    var dm = host.querySelector('#dbm-dm');
    if (dm) dm.onsubmit = async function (e) {
      e.preventDefault();
      var on = dm.elements.on.checked, typ = Array.prototype.filter.call(dm.querySelectorAll('[name=type]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      if (on && !s.player_dms && !await ask('Start sending players DMs about their moves?', 'Turn on')) return;
      var b = dm.querySelector('[type=submit]'); b.disabled = true;
      var r1 = await sb.rpc('discord_save_automations', save({ dms: on }));
      var r2 = r1.error ? r1 : await sb.rpc('discord_set_dm_types', { p_types: typ });
      V.notice = r2.error ? { ok: false, text: friendly(r2.error.message) } : { ok: true, text: on ? 'Saved. ' + typ.length + ' kinds of DMs are on.' : 'Saved. Player DMs are off.' };
      await load();
    };
    var og = host.querySelector('#dbm-origin'); if (og) og.onclick = function () { act(og, 'discord_set_dm_site_origin', { p_origin: location.origin }, 'DM links now open ' + location.origin + '.'); };
    var wf = host.querySelector('#dbm-wel');
    if (wf) {
      var readW = function () { var f = wf.elements; V.welcomeDraft = { enabled: f.enabled.checked, title: f.title.value, body: f.body.value, color: f.color.value.trim(), author: f.author.value, footer: f.footer.value, thumbnail: f.thumbnail.value }; return V.welcomeDraft; };
      var styleW = function (w) { return { color: w.color, author: w.author, footer: w.footer, thumbnail: w.thumbnail }; };
      var checkW = function (w) { return !w.title.trim() || !w.body.trim() ? 'The welcome needs a title and a message.' : !/^#[0-9a-f]{6}$/i.test(w.color) ? 'The colour needs to look like #3696D8.' : ''; };
      wf.addEventListener('input', function () { var w = readW(); host.querySelector('#dbm-welprev').innerHTML = embed(w); });
      wf.onsubmit = async function (e) {
        e.preventDefault(); var w = readW(), err = checkW(w); if (err) { V.notice = { ok: false, text: err }; paint(); return; }
        if (w.enabled && !s.welcome_enabled && !await ask('Start sending this welcome to everyone who joins?', 'Turn on')) return;
        var r = await act(wf.querySelector('[type=submit]'), 'discord_save_welcome', { p_enabled: w.enabled, p_channel: null, p_title: w.title, p_body: w.body, p_style: styleW(w), p_origin: location.origin }, 'Welcome saved.');
        if (r) V.welcomeDraft = null;
      };
      var tw = host.querySelector('#dbm-testwel');
      if (tw) tw.onclick = function () { var w = readW(), err = checkW(w); if (err) { V.notice = { ok: false, text: err }; paint(); return; } act(tw, 'discord_preview_welcome', { p_title: w.title, p_body: w.body, p_style: styleW(w), p_origin: location.origin }, 'Sample welcome sent to your DMs.'); };
    }
    var st = host.querySelector('#dbm-style');
    if (st) {
      st.elements.key.onchange = function () { V.styleKey = st.elements.key.value; paint(); };
      st.onsubmit = function (e) {
        e.preventDefault(); var f = st.elements, o = {};
        ['color', 'author', 'footer'].forEach(function (k) { if (f[k].value.trim()) o[k] = f[k].value.trim(); });
        if (o.color && !/^#[0-9a-f]{6}$/i.test(o.color)) { V.notice = { ok: false, text: 'The colour needs to look like #3696D8.' }; paint(); return; }
        act(st.querySelector('[type=submit]'), 'discord_save_automation_style', { p_key: f.key.value, p_style: o }, 'Style saved.');
      };
      var rs = host.querySelector('#dbm-stylereset');
      if (rs) rs.onclick = async function () { if (await ask('Put this message back to the default look?', 'Reset')) act(rs, 'discord_reset_automation_style', { p_key: V.styleKey }, 'Back to the default look.'); };
    }
  }

  // ---------- reminders ----------
  function reminders() {
    var local = function (v) { if (!v) return ''; var d = new Date(v); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
    var byKey = {}; D.rules.forEach(function (r) { byKey[r.key] = r; });
    var rows = REMINDER_ORDER.filter(function (k) { return byKey[k]; }).concat(D.rules.map(function (r) { return r.key; }).filter(function (k) { return REMINDER_ORDER.indexOf(k) < 0; })).map(function (k) {
      var r = byKey[k], info = REMINDERS[k] || [k, ''], manual = k === 'registration_close' || k === 'draft_start';
      var leads = LEADS.some(function (l) { return l[0] === r.lead_minutes; }) ? LEADS : LEADS.concat([[r.lead_minutes, leadText(r.lead_minutes)]]).sort(function (a, b) { return a[0] - b[0]; });
      return '<form class="dbm-rem" data-rem="' + esc(k) + '"><div class="dbm-remh">' + sw('enabled', r.enabled, info[0], info[1]) + '</div><div class="dbm-remf">' +
        field('Post in', '<select name="channel">' + chanOpts(r.channel_id) + '</select>') +
        field('How early', '<select name="lead">' + leads.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === r.lead_minutes ? ' selected' : '') + '>' + esc(l[1]) + ' before</option>'; }).join('') + '</select>') +
        (manual ? field('Date and time (your time)', '<input type="datetime-local" name="event" value="' + esc(local(r.event_at)) + '">') : '') +
        '<button type="submit" class="ua-btn small">Save</button></div></form>';
    }).join('');
    var up = D.upcoming.slice().sort(function (a, b) { return Date.parse(a.send_at) - Date.parse(b.send_at); });
    var list = up.length ? '<div class="dbm-list">' + up.map(function (r) { var past = Date.parse(r.send_at) < Date.now(); return '<div class="dbm-row' + (r.enabled ? '' : ' dim') + '"><span class="dbm-when">' + esc(when(r.send_at)) + '</span><span><strong>' + esc(r.title) + '</strong><small>For ' + esc(when(r.event_at)) + (past ? ' · too late to send this one' : '') + '</small></span>' + pill(r.enabled && !past, 'Will send', past ? 'Missed' : 'Off') + '</div>'; }).join('') + '</div>' : '<p class="ua-sub">Nothing to remind about yet. Publish the schedule, set the signup or draft dates above, or open a bidding window.</p>';
    return card('Reminders', '<div class="dbm-rems">' + (rows || '<p class="ua-sub">No reminders set up in the database.</p>') + '</div>', 'Automatic posts before league events. Discord shows the event time in each member\'s own time zone.') +
      card('Coming up', list, 'What the bot will post next, in your time zone.');
  }
  function wireReminders(host) {
    host.querySelectorAll('[data-rem]').forEach(function (f) {
      f.onsubmit = async function (e) {
        e.preventDefault();
        var key = f.getAttribute('data-rem'), on = f.elements.enabled.checked, ch = f.elements.channel.value, ev = f.elements.event ? f.elements.event.value : '';
        if (on && !ch) { V.notice = { ok: false, text: 'Choose a channel for "' + (REMINDERS[key] || [key])[0] + '".' }; paint(); return; }
        if (on && f.elements.event && !ev) { V.notice = { ok: false, text: 'Set the date and time for "' + REMINDERS[key][0] + '".' }; paint(); return; }
        act(f.querySelector('[type=submit]'), 'discord_save_reminder', { p_key: key, p_enabled: on, p_channel: ch || null, p_lead: Number(f.elements.lead.value), p_event: ev ? new Date(ev).toISOString() : null }, '"' + (REMINDERS[key] || [key])[0] + '" ' + (on ? 'is on.' : 'is off.'));
      };
    });
  }

  // ---------- roles and sync ----------
  function rolesTab() {
    var s = D.settings || {}, st = D.state || {};
    var rp = st.registration_preview, tp = st.team_preview;
    var reg = '<form id="dbm-reg" class="dbm-form">' + sw('on', s.registration_sync, 'Keep the S9 Registered role up to date', 'Registered players without a team get it. Joining a roster or management removes it.', !live() && !s.registration_sync) + '<div class="ua-actions"><button type="submit" class="ua-btn">Save</button></div></form>' +
      (rp && rp.at ? '<p class="ua-hint">Last check ' + esc(ago(rp.at)) + '</p>' + stats(rp, [['checked', 'Checked'], ['add', 'To add'], ['remove', 'To remove'], ['missing', 'Not in server', 'warn'], ['failed', 'Failed', 'bad'], ['applied', 'Changed']]) + changes(rp) : '<p class="ua-sub">The bot hasn\'t checked yet.</p>');
    var mapRows = D.maps.length ? '<div class="dbm-list">' + D.maps.map(function (m) { return '<div class="dbm-row"><span><strong>' + esc(m.team_name) + '</strong><small>Players: ' + esc(roleName(m.player_role)) + ' · Management: ' + esc(roleName(m.management_role)) + '</small></span></div>'; }).join('') + '</div>' : '<p class="ua-sub">No team roles mapped.</p>';
    var mapForm = s.team_sync ? '<p class="ua-hint">Turn team sync off to change which roles go with each team.</p>' : '<details class="dbm-more"><summary>Change a team\'s roles</summary><form class="dbm-form" data-admin="team_mapping"><div class="dbm-g3">' + field('Team', '<select name="team" required><option value="">Choose a team</option>' + D.maps.map(function (m) { return '<option>' + esc(m.team_name) + '</option>'; }).join('') + '</select>') + field('Player role', '<select name="player" required>' + roleOpts() + '</select>') + field('Management role', '<select name="management" required>' + roleOpts() + '</select>') + '</div><div class="ua-actions"><button type="submit" class="ua-btn"' + needs(true) + '>Save mapping</button></div><p class="ua-hint">Clean up old role holders by hand before turning sync back on.</p></form></details>';
    var team = (tp && tp.at ? '<p class="ua-hint">Last check ' + esc(ago(tp.at)) + '</p>' + stats(tp, [['checked', 'Checked'], ['add', 'To add'], ['remove', 'To remove'], ['missing', 'Not in server', 'warn'], ['unmapped', 'Teams not mapped', 'warn'], ['protected', 'Protected'], ['failed', 'Failed', 'bad'], ['applied', 'Changed']]) + changes(tp) : '<p class="ua-sub">The bot hasn\'t checked yet.</p>') +
      '<div class="ua-actions"><button type="button" class="ua-btn' + (s.team_sync ? ' ghost' : '') + '" id="dbm-teamsync"' + needs(true) + '>' + (s.team_sync ? 'Turn team sync off' : 'Turn team sync on') + '</button><button type="button" class="ua-btn ghost" id="dbm-syncnow"' + needs(true) + '>Check everyone now</button></div>' +
      '<p class="ua-hint">Uses the team roles below plus NHL Owners and NHL (GM/AGM). Only Season 9 accounts linked to Discord are touched. Look over "To remove" before turning it on.</p><h3 class="dbm-h3">Team roles</h3>' + mapRows + mapForm;
    var q = V.roleQ.toLowerCase(), rl = roles().filter(function (r) { return !q || r.name.toLowerCase().indexOf(q) >= 0; });
    var server = '<input type="text" id="dbm-roleq" placeholder="Find a role" value="' + esc(V.roleQ) + '" aria-label="Find a role"><div class="dbm-chips">' + rl.map(function (r) { return '<span class="dbm-role' + (r.editable ? '' : ' lock') + '" title="' + esc(r.editable ? 'The bot can manage this role' : 'Above the bot or protected') + '"><i style="background:' + esc(r.color && r.color !== '#000000' ? r.color : '#99AAB5') + '"></i>' + esc(r.name) + (r.editable ? '' : ' 🔒') + (r.id === REG_ROLE ? ' · signup role' : '') + '</span>'; }).join('') + '</div><p class="ua-hint">🔒 means the role sits above the bot or is protected, so the bot can\'t change it.</p>';
    var pp = st.plg_preview || {}, pe = s.plg_event_id == null ? '' : String(s.plg_event_id);
    var options = '<option value="">Staff and channels only</option>' + (pp.events || []).map(function (e) { return '<option value="' + esc(e.id) + '"' + (String(e.id) === pe ? ' selected' : '') + '>' + esc(e.name + ' (' + e.status + ')') + '</option>'; }).join('');
    if (pe && !(pp.events || []).some(function (e) { return String(e.id) === pe; })) options += '<option value="' + esc(pe) + '" selected>Previous event #' + esc(pe) + '</option>';
    var plg = '<p class="ua-sub">Separate Pro League roles and private channels. Select a real active event to sync team roles; leave blank to set up staff and channels only. Test events must never be selected.</p>' +
      '<form id="dbm-plg-event" class="dbm-form">' + field('Active Pro League event', '<select name="event"' + (s.plg_sync ? ' disabled' : '') + '>' + options + '</select>') + '<div class="ua-actions"><button type="submit" class="ua-btn ghost"' + (s.plg_sync ? ' disabled' : needs(true)) + '>Save event for preview</button></div></form>' +
      (pp.at ? '<p class="ua-hint">Last check ' + esc(ago(pp.at)) + '</p>' + (pp.error ? '<p class="ua-hint">' + esc(pp.error) + '</p>' : '') + stats(pp, [['checked','Checked'],['add','To add'],['remove','To remove'],['missing','Not in server','warn'],['failed','Failed','bad'],['applied','Changed']]) + changes(pp) + '<details class="dbm-more"><summary>Role and channel plan</summary><div class="dbm-list">' + (pp.resources || []).map(function (line) { return '<div class="dbm-row">' + esc(line) + '</div>'; }).join('') + '</div></details>' : '<p class="ua-sub">Waiting for the bot preview.</p>') +
      '<div class="ua-actions"><button type="button" class="ua-btn" id="dbm-plgsync"' + (!s.plg_sync && (!pp.ready || !live()) ? ' disabled' : '') + '>' + (s.plg_sync ? 'Turn Pro League sync off' : 'Enable Pro League sync') + '</button><button type="button" class="ua-btn ghost" id="dbm-plgcheck"' + needs(true) + '>Refresh preview now</button></div><p class="ua-hint">Pro League Staff sits immediately beneath League Staff. All other Pro League roles sit below UHL team and management roles. Enabling creates only mapped Pro League resources. Disabling leaves existing roles and channels in place.</p>';
    var plgMessages = '<form id="dbm-plg-notices" class="dbm-form">' +
      sw('posts',s.plg_posts,'Pro League transaction announcements','Confirmed signings, management appointments and releases only.',false) +
      sw('dms',s.plg_dms,'Pro League offer and roster DMs','Private offers, accepted offers and release notices. No historical backfill.',false) +
      sw('recruit',s.plg_recruit_enabled,'Public looking for team channel','Creates #pro-league-l4-team outside the private Pro League category.',false) +
      field('Main server category', '<select name="parent">' + chanOpts(s.plg_recruit_parent || '', {kinds:[4],blank:'No category (server root)'}) + '</select>', 'Choose the public community category. Existing channels are not moved.') +
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save Pro League messaging</button></div></form>' +
      '<p class="ua-hint">Role sync must be enabled; messages only run for the selected real active event. The new transactions channel is provisioned in the private Pro League category.</p>' +
      '<h3 class="dbm-h3">Recent Pro League deliveries</h3>' + ((D.plgJobs||[]).length?'<div class="dbm-list">'+D.plgJobs.map(function(j){return '<div class="dbm-row"><span><strong>'+esc(j.title)+'</strong><small>'+esc(j.kind+' · '+when(j.created_at)+(j.result?' · '+j.result:''))+'</small></span>'+status(j.status)+'</div>';}).join('')+'</div>':'<p class="ua-sub">No deliveries yet.</p>');
    return card('Signup role', reg, 'S9 Registered', pill(s.registration_sync)) + card('Team and management roles', team, '', pill(s.team_sync)) + card('Pro League Discord', plg, '', pill(s.plg_sync)) + card('Pro League messaging & recruitment',plgMessages,'',pill(s.plg_posts||s.plg_dms)) + card('Server roles', server, roles().length + ' roles found on the server.');
  }

  // ---------- server tools ----------
  function serverTab() {
    var found = V.found;
    var res = found === null ? '' : !found.length ? '<p class="ua-sub">No linked accounts match.</p>' : '<div class="dbm-list">' + found.map(function (p) {
      return '<div class="dbm-row dbm-player"><span><strong>' + esc(p.player) + '</strong><small>' + esc(['Signup: ' + (p.signup_status || 'not signed up'), (p.teams || []).length ? 'Team: ' + p.teams.join(', ') : '', (p.management || []).length ? 'Management: ' + p.management.join(', ') : ''].filter(Boolean).join(' · ')) + '</small></span>' +
        '<form class="dbm-inl" data-admin="member_role" data-member="' + esc(p.discord_id) + '"><select name="role" required aria-label="Role">' + roleOpts() + '</select><select name="mode" aria-label="Add or remove"><option value="add">Add</option><option value="remove">Remove</option></select><button type="submit" class="ua-btn small"' + needs(true) + '>Go</button></form>' +
        '<button type="button" class="ua-btn ghost small" data-lookup="' + esc(p.discord_id) + '"' + needs(true) + '>Check in Discord</button></div>';
    }).join('') + '</div>';
    var player = '<form id="dbm-find" class="dbm-inl wide"><input type="text" name="q" minlength="2" required placeholder="Gamertag or Discord name" aria-label="Find a player" value="' + esc(V.findQ || '') + '"><button type="submit" class="ua-btn">Find</button></form>' + res + '<p class="ua-hint">Team, signup and management roles are handled by the automatic sync and can\'t be added here.</p>';
    var cq = (V.chanQ || '').toLowerCase(), cl = channels().filter(function (c) { return !cq || c.name.toLowerCase().indexOf(cq) >= 0; });
    var chlist = '<input type="text" id="dbm-chanq" placeholder="Find a channel" value="' + esc(V.chanQ) + '" aria-label="Find a channel"><div class="dbm-list dbm-scroll">' + cl.map(function (c) { return '<div class="dbm-row"><span><strong>' + esc((c.type === 4 ? '▸ ' : '#') + c.name) + '</strong><small>' + esc(c.type === 4 ? 'Category' : c.sendable ? 'The bot can post here' : 'The bot can\'t post here') + (c.id === TEST_CHANNEL ? ' · test channel' : '') + '</small></span></div>'; }).join('') + '</div>';
    var tool = function (action, label, inner, hint, extra) { return '<details class="dbm-tool"><summary>' + esc(label) + '</summary><form class="dbm-form" data-admin="' + action + '">' + inner + '<div class="ua-actions"><button type="submit" class="ua-btn"' + needs(true) + '>' + esc(extra || label) + '</button></div>' + (hint ? '<p class="ua-hint">' + esc(hint) + '</p>' : '') + '</form></details>'; };
    var nameCol = field('Name', '<input type="text" name="name" maxlength="100" required>') + field('Colour', '<input type="color" name="color" value="#5bb4f0">');
    var roleTools = tool('role_create', 'Create a role', '<div class="dbm-g2">' + nameCol + '</div>', 'New roles have no permissions and can\'t be pinged.') +
      tool('role_edit', 'Rename or recolour a role', '<div class="dbm-g3">' + field('Role', '<select name="role" required>' + roleOpts() + '</select>') + nameCol + '</div>', 'Protected roles are refused by the bot.', 'Save role');
    var chanTools = tool('channel_create', 'Create a channel', '<div class="dbm-g3">' + field('Name', '<input type="text" name="name" maxlength="100" required>') + field('Type', '<select name="kind"><option value="text">Text channel</option><option value="category">Category</option></select>') + field('Inside category', '<select name="parent">' + chanOpts('', { kinds: [4], blank: 'None' }) + '</select>') + '</div>', 'New channels are private: only League Staff, Board and Founders can see them until you change access.') +
      tool('channel_rename', 'Rename a channel', '<div class="dbm-g2">' + field('Channel', '<select name="channel" required>' + chanOpts('', { kinds: [0, 4, 5] }) + '</select>') + field('New name', '<input type="text" name="name" maxlength="100" required>') + '</div>', '', 'Rename') +
      tool('channel_access', 'Change who can see a channel', '<div class="dbm-g3">' + field('Channel', '<select name="channel" required>' + chanOpts('', { kinds: [0, 4, 5] }) + '</select>') + field('Role', '<select name="role" required>' + roleOpts('', '<option value="everyone">Everyone</option>') + '</select>') + field('Access', '<select name="mode"><option value="read">Can read, can\'t post</option><option value="write">Can read and post</option><option value="deny">Can\'t see it</option><option value="inherit">Reset to category default</option></select>') + '</div>', 'Only seeing and posting change. Other overrides can still affect access. League Management channels are protected.', 'Change access');
    var stp = D.setup, done = stp && ['pending', 'processing', 'completed'].indexOf(stp.status) >= 0;
    var mgmt = '<p class="ua-sub">Creates one private category with #management-announcements, #owner-chat, #management-chat and #trade-block. Staff see all of it; owners, GMs and AGMs get management access; #owner-chat is owners and staff only; only staff post announcements.</p>' +
      (stp ? '<div class="dbm-row"><span><strong>Last request</strong><small>' + esc(when(stp.created_at || stp.requested_at) + (stp.result ? ' · ' + stp.result : '')) + '</small></span>' + status(stp.status) + '</div>' : '') +
      '<div class="ua-actions"><button type="button" class="ua-btn" id="dbm-mgmt"' + (done ? ' disabled title="Already requested"' : needs(true)) + '>Create the management section</button></div><p class="ua-hint">Existing channels with the same names are never overwritten. Discord admins can see everything regardless.</p>';
    var hist = D.admin.slice(0, 8);
    var log = hist.length ? '<div class="dbm-list">' + hist.map(adminRow).join('') + '</div>' : '<p class="ua-sub">No server changes yet.</p>';
    return card('Find a player', player, 'Linked website accounts. Add or remove a Discord role, or check what they have right now.') +
      '<div class="dbm-cols">' + card('Roles', roleTools) + card('Channels', chanTools + '<h3 class="dbm-h3">On the server</h3>' + chlist) + '</div>' +
      card('Management section', mgmt) + card('Recent server changes', log, '', '<button type="button" class="ua-btn ghost small" data-tab="activity" data-filter="server">Full history</button>');
  }
  function adminRow(a) {
    var r = a.result || {}, p = a.payload || {};
    var what = [p.name, p.role ? roleName(p.role) : '', p.channel ? chanName(p.channel) : '', p.team].filter(Boolean).join(' · ');
    return '<div class="dbm-row"><span class="dbm-when">' + esc(when(a.created_at)) + '</span><span><strong>' + esc(ADMIN_NAMES[a.action] || a.action) + (what ? ': ' + what : '') + '</strong><small>' + esc(r.message || (a.status === 'pending' ? 'Waiting for the bot' : '')) + (r.roles ? ' · ' + esc(r.name + ': ' + r.roles.map(function (x) { return x.name; }).join(', ')) : '') + '</small></span>' + status(a.status) + '</div>';
  }
  function wireServer(host) {
    var fd = host.querySelector('#dbm-find');
    if (fd) fd.onsubmit = async function (e) { e.preventDefault(); V.findQ = fd.elements.q.value; var r = await sb.rpc('discord_find_linked_players', { p_search: V.findQ }); if (r.error) { V.notice = { ok: false, text: friendly(r.error.message) }; } else V.found = r.data || []; paint(); };
    host.querySelectorAll('[data-lookup]').forEach(function (b) { b.onclick = function () { act(b, 'discord_request_admin', { p_action: 'member_lookup', p_payload: { member: b.getAttribute('data-lookup') } }, 'Asked the bot. Their current roles show under Recent server changes in a moment.'); }; });
    var mg = host.querySelector('#dbm-mgmt');
    if (mg) mg.onclick = async function () { if (await ask('Create the private League Management category and its four channels on the server?', 'Create it')) act(mg, 'discord_request_management_setup', {}, 'Requested. The bot builds it within a minute.'); };
  }
  function wireAdminForms(host) {
    host.querySelectorAll('form[data-admin]').forEach(function (f) {
      f.onsubmit = async function (e) {
        e.preventDefault();
        var action = f.getAttribute('data-admin'), p = Object.fromEntries(new FormData(f));
        if (f.getAttribute('data-member')) p.member = f.getAttribute('data-member');
        var label = ADMIN_NAMES[action] || action;
        var msg = action === 'member_role' ? (p.mode === 'add' ? 'Give ' : 'Take ') + roleName(p.role) + (p.mode === 'add' ? ' to ' : ' from ') + ((V.found || []).filter(function (x) { return x.discord_id === p.member; })[0] || {}).player + '?' :
          action === 'channel_access' ? 'Change access to ' + chanName(p.channel) + ' for ' + (p.role === 'everyone' ? 'everyone' : roleName(p.role)) + '? Make sure nothing private is exposed.' : label + ' on the live Discord server?';
        if (!await ask(msg, 'Do it', action === 'channel_access' && p.role === 'everyone')) return;
        act(f.querySelector('[type=submit]'), 'discord_request_admin', { p_action: action, p_payload: p }, label + ' sent to the bot. Check Recent server changes for the result.');
      };
    });
  }
  function wireRoles(host) {
    var s = D.settings || {};
    var rg = host.querySelector('#dbm-reg');
    if (rg) rg.onsubmit = async function (e) { e.preventDefault(); var on = rg.elements.on.checked; if (on && !s.registration_sync && !await ask('Start giving and removing the S9 Registered role automatically?', 'Turn on')) return; act(rg.querySelector('[type=submit]'), 'discord_save_automations', { p_registration: on, p_transactions: !!s.transaction_posts, p_dms: !!s.player_dms, p_channel: s.transaction_channel || null }, on ? 'Signup role sync is on.' : 'Signup role sync is off.'); };
    var pn=host.querySelector('#dbm-plg-notices');
    if(pn)pn.onsubmit=async function(e){e.preventDefault();var a=pn.elements;if(!await ask('Save Pro League messaging and recruitment settings? Enabled recruitment creates a public channel.','Save'))return;await act(pn.querySelector('[type=submit]'),'discord_save_plg_messages',{p_posts:a.posts.checked,p_dms:a.dms.checked,p_recruit:a.recruit.checked,p_parent:a.parent.value||null},'Saved. The bot will reconcile channels and deliver new eligible notices.');};
    var pf = host.querySelector('#dbm-plg-event');
    if (pf) pf.onsubmit = async function (e) { e.preventDefault(); if (s.plg_sync) return; var value = pf.elements.event.value; await act(pf.querySelector('[type=submit]'), 'discord_plg_select', { p_event: value ? Number(value) : null }, 'Event saved. Refresh the preview before enabling.'); };
    var ps = host.querySelector('#dbm-plgsync');
    if (ps) ps.onclick = async function () { if (!await ask(s.plg_sync ? 'Pause Pro League role synchronization? Existing roles and channels stay in place.' : 'Create or reconcile the mapped Pro League roles and private channels using the displayed preview?', s.plg_sync ? 'Turn off' : 'Enable')) return; act(ps, 'discord_set_plg_sync', { p_enabled: !s.plg_sync }, s.plg_sync ? 'Pro League sync paused.' : 'Pro League sync enabled. Check the next bot preview.'); };
    var pc = host.querySelector('#dbm-plgcheck');
    if (pc) pc.onclick = function () { act(pc, 'discord_request_admin', { p_action:'sync_now', p_payload:{} }, 'Preview requested. Refresh in a minute.'); };
    var ts = host.querySelector('#dbm-teamsync');
    if (ts) ts.onclick = async function () { if (!await ask(s.team_sync ? 'Turn team role sync off? Roles stay as they are.' : 'Turn team role sync on? Players can lose old team roles from the mapped set.', s.team_sync ? 'Turn off' : 'Turn on', !s.team_sync)) return; act(ts, 'discord_set_team_sync', { p_enabled: !s.team_sync }, s.team_sync ? 'Team sync is off.' : 'Team sync is on.'); };
    var sn = host.querySelector('#dbm-syncnow');
    if (sn) sn.onclick = function () { act(sn, 'discord_request_admin', { p_action: 'sync_now', p_payload: {} }, 'The bot is checking everyone. Refresh in a minute.'); };
    var rq = host.querySelector('#dbm-roleq');
    if (rq) rq.oninput = function () { V.roleQ = rq.value; paint(); var n = document.getElementById('dbm-roleq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  }

  // ---------- activity ----------
  function activity() {
    var rows = [];
    D.jobs.forEach(function (j) { rows.push({ k: 'messages', t: j.created_at, title: j.title, sub: (j.welcome_key ? 'Welcome DM' : j.reminder_key ? 'Reminder · ' + chanName(j.channel_id) : chanName(j.channel_id)) + (j.result ? ' · ' + j.result : ''), st: j.status, id: j.status === 'pending' ? j.id : null }); });
    D.events.forEach(function (e) { rows.push({ k: 'events', t: e.created_at, title: e.title, sub: (e.recipient ? 'DM to a player' : 'Transaction post') + ' · ' + e.kind + (e.result ? ' · ' + e.result : ''), st: e.status }); });
    D.admin.forEach(function (a) { rows.push({ k: 'server', a: a, t: a.created_at, st: a.status }); });
    rows.sort(function (a, b) { return Date.parse(b.t) - Date.parse(a.t); });
    var f = V.logFilter, show = rows.filter(function (r) { return f === 'all' || (f === 'problems' ? r.st === 'failed' : r.k === f); }).slice(0, 80);
    var chips = [['all', 'Everything'], ['messages', 'Messages'], ['events', 'Automatic posts and DMs'], ['server', 'Server changes'], ['problems', 'Problems']].map(function (c) { return '<button type="button" data-filter="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + esc(c[1]) + '</button>'; }).join('');
    return card('Activity', '<div class="dbm-filt" role="group" aria-label="Show">' + chips + '</div>' + (show.length ? '<div class="dbm-list">' + show.map(function (r) {
      if (r.a) return adminRow(r.a);
      return '<div class="dbm-row"><span class="dbm-when">' + esc(when(r.t)) + '</span><span><strong>' + esc(r.title) + '</strong><small>' + esc(r.sub) + '</small></span>' + status(r.st) + (r.id ? '<button type="button" class="ua-btn ghost small" data-cancel="' + r.id + '">Cancel</button>' : '') + '</div>';
    }).join('') + '</div>' : '<p class="ua-sub">Nothing here.</p>'), 'The last 100 of each kind. Anything stuck on "Sending" isn\'t resent automatically; check the bot.');
  }

  // ---------- paint and wiring ----------
  var HOST = null;

  var AUDIENCES=[['manual','Manual Discord IDs (unregistered, no team)'],['linked_not_registered','Linked account, not registered, no team'],['linked_free_agent','Registered, not on a team'],['linked_no_team','All linked accounts without a team'],['unlinked','No linked UHL website account'],['history_verified','Verified historical profile, not registered or rostered'],['all_opted_in','All opted-in recipients']];
  var C={audience:'manual',ids:'',evidence:'',title:'Season registration reminder',body:'',color:'#5BB4F0',season:'',preview:null};
  var RC={season:'',audience:'all_opted_in',include:[],exclude:[],title:'',body:'',color:'#5BB4F0',previewId:null,initialized:false};
  function roleCampaignReady(){return online()&&D.state.member_intent&&Date.now()-Date.parse(D.state.role_campaign_capability_at)<180000;}
  function roleCampaignPanel(){
    if(!RC.season&&D.campaignSeasons.length)RC.season=D.campaignSeasons[0].id;
    var latest=(D.roleCampaignPreviews||[])[0];
    if(!RC.initialized){RC.initialized=true;if(latest&&latest.status!=='used'){RC.previewId=latest.id;RC.season=latest.season_id;RC.audience=latest.audience;RC.include=latest.include_roles||[];RC.exclude=latest.exclude_roles||[];}}
    var p=(D.roleCampaignPreviews||[]).find(function(x){return String(x.id)===String(RC.previewId);});
    var r=p&&p.result||{},ready=roleCampaignReady(),usable=p&&p.status==='completed'&&Date.now()-Date.parse(p.finished_at)<900000&&(r.recipients||[]).length>0;
    var rs=roles().filter(function(x){return x.name!=='@everyone';}).slice().sort(function(a,b){return a.name.localeCompare(b.name);});
    function pick(name,arr){return '<select name="'+name+'" multiple size="5">'+rs.map(function(x){return '<option value="'+esc(x.id)+'"'+(arr.indexOf(x.id)>=0?' selected':'')+'>'+esc(x.name)+'</option>';}).join('')+'</select>';}
    var form='<form id="dc-role-campaign" class="dbm-form">'+
      field('Season','<select name="season">'+D.campaignSeasons.map(function(x){return '<option value="'+esc(x.id)+'"'+(RC.season===x.id?' selected':'')+'>'+esc(x.name)+'</option>';}).join('')+'</select>')+
      field('Website audience','<select name="audience">'+AUDIENCES.filter(function(x){return x[0]!=='manual';}).map(function(x){return '<option value="'+esc(x[0])+'"'+(RC.audience===x[0]?' selected':'')+'>'+esc(x[1])+'</option>';}).join('')+'</select>')+
      field('Require all selected Discord roles',pick('include',RC.include),'Optional. Ctrl-click or Cmd-click to select multiple roles.')+
      field('Exclude any selected Discord role',pick('exclude',RC.exclude),'Select Verified here to find eligible members without that role.')+
      '<p class="ua-hint">Only members with recorded permission to receive recruitment DMs can be included. Existing opt-outs and contact cooldowns are respected.</p>'+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost" id="dc-role-preview"'+(!ready?' disabled':'')+'>Preview role audience</button></div>'+
      field('Title','<input name="title" maxlength="256" value="'+esc(RC.title)+'" required>')+
      field('Message','<textarea name="body" maxlength="3500" rows="5" required>'+esc(RC.body)+'</textarea>')+
      field('Colour','<input name="color" type="color" value="'+esc(RC.color)+'">')+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost" id="dc-role-test"'+needs(true)+'>Test DM to me</button><button type="submit" class="ua-btn"'+(!usable?' disabled':'')+'>Save campaign without sending</button></div></form>';
    var preview='';
    if(p){preview='<div class="ua-note">'+esc(p.status==='completed'?'Preview complete':p.status==='used'?'Campaign saved':p.status==='failed'?(r.error||'Preview failed'):'Preview requested; refresh to view results.')+'</div>';
      if(p.status==='completed')preview+='<p class="ua-fine">Require: '+esc((p.include_roles||[]).map(roleName).join(', ')||'None')+' · Exclude: '+esc((p.exclude_roles||[]).map(roleName).join(', ')||'None')+'</p>'+
      stats(r,[['matching','Server members matching roles'],['eligible','Eligible opted-in recipients']])+
      (r.limited?'<p class="ua-note">Preview limited to 1,000 eligible recipients.</p>':'')+
      '<details class="dbm-more"><summary>Eligible recipient list ('+(r.recipients||[]).length+')</summary><div class="dbm-list">'+(r.recipients||[]).map(function(x){return '<div class="dbm-row"><span><strong>'+esc(x.name)+'</strong><small>'+esc(x.id)+'</small></span></div>';}).join('')+'</div></details>'+
      (!usable?'<p class="ua-fine">No eligible recipients or preview expired. Request another preview if needed.</p>':'');
    }
    return card('Role audience and manual batches',(!ready?'<p class="ua-note">Role preview requires the updated bot and Server Members Intent.</p>':'')+form+preview,'Saved recipients stay held until leadership explicitly approves a batch of up to 20. No automatic next batch.');
  }
  function roleCampaignHistory(c){
    var rows=c.discord_dm_recipients||[],counts={};rows.forEach(function(x){counts[x.status]=(counts[x.status]||0)+1;});
    var outstanding=(counts.pending||0)+(counts.processing||0),held=counts.held||0,active=!c.cancelled_at&&(outstanding||held);
    return '<details class="dbm-more"'+(active?' open':'')+'><summary>'+esc(c.title)+' · '+esc(c.cancelled_at?'Cancelled':c.paused?'Paused':active?'Active':'Finished')+' · '+esc(String(rows.length))+' recipients</summary>'+
      '<p class="ua-fine">Require: '+esc((c.include_roles||[]).map(roleName).join(', ')||'None')+' · Exclude: '+esc((c.exclude_roles||[]).map(roleName).join(', ')||'None')+'</p>'+
      stats(counts,[['held','Awaiting approval'],['pending','Queued'],['processing','Sending'],['sent','Sent'],['failed','Failed'],['skipped','Skipped'],['cancelled','Cancelled']])+
      (active?'<div class="ua-actions">'+(held&&!outstanding&&!c.paused?'<button type="button" class="ua-btn small" data-role-batch="'+c.id+'" data-limit="'+Math.min(held,20)+'"'+(!roleCampaignReady()?' disabled':needs(true))+'>Approve next '+Math.min(held,20)+'</button>':'')+
      '<button type="button" class="ua-btn ghost small" data-role-pause="'+c.id+'" data-paused="'+(!c.paused)+'">'+(c.paused?'Resume':'Pause')+'</button>'+
      '<button type="button" class="ua-btn ghost small" data-campaign-cancel="'+c.id+'">Cancel remaining</button></div>':'')+
      '<details class="dbm-more"><summary>Recipient history</summary><div class="dbm-list">'+rows.map(function(x){return '<div class="dbm-row"><span>'+esc(x.discord_id)+'<small>'+esc((x.batch_no?'Batch '+x.batch_no+' · ':'')+(x.result||''))+'</small></span>'+status(x.status)+'</div>';}).join('')+'</div></details></details>';
  }
  function wireRoleCampaign(host){
    var f=host.querySelector('#dc-role-campaign');if(!f)return;
    function read(){['season','audience','title','body','color'].forEach(function(k){RC[k]=f.elements[k].value;});['include','exclude'].forEach(function(k){RC[k]=Array.from(f.elements[k].selectedOptions).map(function(x){return x.value;});});}
    function fail(e){V.notice={ok:false,text:e.message||String(e)};paint();}
    f.oninput=function(e){read();if(['season','audience','include','exclude'].indexOf(e.target.name)>=0){RC.previewId=null;f.querySelector('[type=submit]').disabled=true;}};
    host.querySelector('#dc-role-preview').onclick=async function(){read();if(!RC.include.length&&!RC.exclude.length){fail(Error('Choose at least one role.'));return;}
      var r=await act(this,'discord_request_role_campaign_preview',{p_season:RC.season,p_audience:RC.audience,p_include:RC.include,p_exclude:RC.exclude},'Role preview requested. Refresh to view eligible members.');
      if(r){RC.previewId=r.data;paint();}
    };
    host.querySelector('#dc-role-test').onclick=async function(){read();if(!f.reportValidity())return;await act(this,'discord_queue_campaign_audience',{p_season:RC.season,p_audience:RC.audience,p_ids:[],p_title:RC.title,p_body:RC.body,p_color:RC.color,p_test:true},'Test DM queued to your account only.');};
    f.onsubmit=async function(e){e.preventDefault();read();if(!RC.previewId)return;
      if(!await ask('Save this previewed audience as a held campaign? No recruitment DMs will be sent until you approve a batch.','Save campaign'))return;
      var r=await act(f.querySelector('[type=submit]'),'discord_save_role_campaign',{p_preview:Number(RC.previewId),p_title:RC.title,p_body:RC.body,p_color:RC.color},'Campaign saved. Approve the first batch when ready.');
      if(r){RC.previewId=null;paint();}
    };
    host.querySelectorAll('[data-role-batch]').forEach(function(btn){btn.onclick=async function(){var n=Number(btn.dataset.limit);
      if(!await ask('Approve up to '+n+' eligible recipients for this batch? The next batch will stay held until separately approved.','Approve batch',true))return;
      await act(btn,'discord_approve_role_campaign_batch',{p_campaign:Number(btn.dataset.roleBatch),p_limit:n},function(n){return n+' recipients approved. Refresh to view delivery.';});
    };});
    host.querySelectorAll('[data-role-pause]').forEach(function(btn){btn.onclick=async function(){var paused=btn.dataset.paused==='true';
      if(!await ask(paused?'Pause remaining deliveries? A DM already in flight may finish.':'Resume the currently approved batch only?','Confirm'))return;
      await act(btn,'discord_pause_role_campaign',{p_campaign:Number(btn.dataset.rolePause),p_paused:paused},paused?'Campaign paused.':'Campaign resumed.');
    };});
  }

  function campaign(){
    if(!C.season&&D.campaignSeasons.length)C.season=D.campaignSeasons[0].id;
    var eligible=(C.preview||[]).filter(function(x){return !x.reason;});
    var form='<form id="dbm-campaign" class="dbm-form">'+
      field('Season','<select name="season" required>'+D.campaignSeasons.map(function(s){return '<option value="'+esc(s.id)+'"'+(C.season===s.id?' selected':'')+'>'+esc(s.name)+'</option>';}).join('')+'</select>')+
      field('Audience','<select name="audience">'+AUDIENCES.map(function(x){return '<option value="'+esc(x[0])+'"'+(C.audience===x[0]?' selected':'')+'>'+esc(x[1])+'</option>';}).join('')+'</select>','Automatically select up to 100 eligible opted-in members. Linked means signed in to the website through Discord; historical verification is separate.')+
      field('Discord user IDs','<textarea name="ids" rows="5" placeholder="One Discord ID per line">'+esc(C.ids)+'</textarea>','Used for manual selection and recording documented permission. Automatic audiences do not require pasted IDs.')+
      field('Prior permission record','<textarea name="evidence" rows="2" maxlength="500" placeholder="Where and when these players agreed to recruitment DMs">'+esc(C.evidence)+'</textarea>','Use actual documented permission. An earlier DM or previous season participation does not establish permission.')+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost" id="dc-import">Record documented permission</button></div>'+
      field('Title','<input name="title" maxlength="256" value="'+esc(C.title)+'" required>')+
      field('Message','<textarea name="body" rows="7" maxlength="3500" required>'+esc(C.body)+'</textarea>')+
      field('Colour','<input type="color" name="color" value="'+esc(C.color)+'">')+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost" id="dc-preview">Preview recipients</button><button type="button" class="ua-btn ghost" id="dc-test"'+needs(true)+'>Test DM to me</button><button type="submit" class="ua-btn"'+(!eligible.length?' disabled':needs(true))+'>Queue '+eligible.length+' DMs</button></div></form>';
    var preview=C.preview?card('Recipient preview','<div class="dbm-list">'+C.preview.map(function(x){return '<div class="dbm-row"><span><strong>'+esc(x.player)+'</strong><small>'+esc(x.discord_id)+'</small></span>'+esc(x.reason||'Eligible (membership checked at delivery)')+'</div>';}).join('')+'</div>',eligible.length+' eligible of '+C.preview.length+(C.audience!=='manual'?' · up to 100 per campaign':'')):'';
    var history=card('Campaign history',(D.campaigns||[]).map(function(c){if(c.manual_batches)return roleCampaignHistory(c);var rows=c.discord_dm_recipients||[],counts={};rows.forEach(function(r){counts[r.status]=(counts[r.status]||0)+1;});return '<details class="dbm-more"><summary>'+esc(c.title)+' · '+esc((AUDIENCES.find(function(a){return a[0]===(c.audience||'manual');})||['','Manual'])[1])+' · '+esc(when(c.created_at))+' · '+esc(Object.keys(counts).map(function(k){return counts[k]+' '+k;}).join(', '))+'</summary>'+ (counts.pending?'<button class="ua-btn ghost small" data-campaign-cancel="'+c.id+'">Cancel remaining</button>':'')+'<div class="dbm-list">'+rows.map(function(r){return '<div class="dbm-row"><span>'+esc(r.discord_id)+'<small>'+esc(r.result||'')+'</small></span>'+status(r.status)+'</div>';}).join('')+'</div></details>';}).join('')||'<p class="ua-sub">No campaigns yet.</p>');
    return roleCampaignPanel()+'<div class="dbm-split"><section class="ua-card dbm-card"><h2>New recruitment campaign</h2>'+form+'</section><aside class="dbm-prev"><span class="dbm-k">MESSAGE PREVIEW</span><div id="dc-embed">'+embed({title:C.title,body:C.body,color:C.color,author:'United Hockey League',thumbnail:'uhl',footer:'Manage recruitment messages in My account at unitedhockeyleague.net/account.html',timestamp:true})+'</div></aside></div>'+preview+history;
  }
  function wireCampaign(host){
    var f=host.querySelector('#dbm-campaign');if(!f)return;
    function read(){['audience','ids','evidence','title','body','color','season'].forEach(function(k){C[k]=f.elements[k].value;});}
    function ids(){return Array.from(new Set(C.ids.split(/[\s,;]+/).filter(Boolean)));}
    function validate(){var a=ids();if(!a.length||a.length>100||a.some(function(x){return !/^\d{15,20}$/.test(x);}))throw Error('Enter 1 to 100 valid Discord user IDs.');return a;}
    function args(test){return {p_season:C.season,p_audience:C.audience,p_ids:[],p_title:C.title,p_body:C.body,p_color:C.color,p_test:test};}
    function fail(e){V.notice={ok:false,text:e.message||String(e)};paint();}
    f.oninput=function(e){read();if(e.target.name==='ids'||e.target.name==='season'||e.target.name==='audience'){C.preview=null;f.querySelector('[type=submit]').disabled=true;f.querySelector('[type=submit]').textContent='Preview recipients first';}host.querySelector('#dc-embed').innerHTML=embed({title:C.title,body:C.body,color:C.color,author:'United Hockey League',thumbnail:'uhl',footer:'Manage recruitment messages in My account at unitedhockeyleague.net/account.html',timestamp:true});};
    host.querySelector('#dc-import').onclick=async function(){read();try{var a=validate();if(C.evidence.trim().length<12)throw Error('Document the prior permission first.');if(!await ask('Confirm that every listed person explicitly agreed to recruitment DMs and that you have a record of that permission. Existing opt-outs will not be overwritten.','Record permission'))return;C.preview=null;await act(this,'discord_import_recruitment_permission',{p_ids:a,p_evidence:C.evidence},function(n){return n+' new permission records saved. Preview recipients again.';});}catch(e){fail(e);}};
    host.querySelector('#dc-preview').onclick=async function(){read();this.disabled=true;try{var r=await sb.rpc('discord_preview_campaign_audience',{p_season:C.season,p_audience:C.audience,p_ids:C.audience==='manual'?validate():[]});if(r.error)throw r.error;C.preview=r.data||[];V.notice=null;paint();}catch(e){fail(e);}};
    host.querySelector('#dc-test').onclick=async function(){read();if(!f.reportValidity()&&(!C.title||!C.body))return;try{await act(this,'discord_queue_campaign_audience',args(true),'Test DM queued to your linked Discord account only.');}catch(e){fail(e);}};
    f.onsubmit=async function(e){e.preventDefault();read();try{var a=(C.preview||[]).filter(function(x){return !x.reason;}).map(function(x){return x.discord_id;});if(!a.length)throw Error('Preview recipients first.');if(!await ask('Queue this recruitment DM to '+a.length+' eligible players? Eligibility and membership are checked again before delivery.','Queue campaign',true))return;var p=args(false);p.p_ids=a;C.preview=null;await act(f.querySelector('[type=submit]'),'discord_queue_campaign_audience',p,'Campaign queued. Refresh to view delivery results.');}catch(e){fail(e);}};
    host.querySelectorAll('[data-campaign-cancel]').forEach(function(b){b.onclick=async function(){if(await ask('Cancel all unsent messages in this campaign?','Cancel remaining',true))await act(b,'discord_cancel_campaign',{p_id:Number(b.getAttribute('data-campaign-cancel'))},function(n){return n+' pending deliveries cancelled.';});};});
  }


  var SCMD=null;
  var CMD_ACTIONS={rosters:'Team rosters',stats:'Player statistics',ticket:'Support ticket',signup:'Registration',standings:'Standings',schedule:'Schedule',results:'Results',freeagents:'Free agents',profile:'Player profile',rulebook:'Rulebook',help:'Command help',custom:'Custom information'};
  var CMD_ARG={rosters:'team',stats:'player',schedule:'team',results:'team',freeagents:'position',profile:'player'};
  function commandDefaults(){return {name:'',description:'',action:'custom',title:'',body:'',color:'#5BB4F0',link:'',audience:'everyone',private:true,enabled:true,channel_ids:[],argument_required:false};}
  function commandTab(){
    var c=SCMD||commandDefaults(),rows=D.commands||[],us=D.commandUsage||[],sync=D.commandSync||{};
    function sel(n,items,v){return '<select name="'+n+'">'+items.map(function(x){return '<option value="'+esc(x[0])+'"'+(x[0]===v?' selected':'')+'>'+esc(x[1])+'</option>';}).join('')+'</select>';}
    function input(n,max){return '<input type="text" name="'+n+'" maxlength="'+max+'" value="'+esc(c[n]||'')+'">';}
    var form='<form id="dbm-command" class="ua-appform">'+
      field('Command name',input('name',32),'Lowercase letters, numbers, underscores and hyphens. No slash needed.')+
      field('Description',input('description',100))+
      field('Action',sel('action',Object.keys(CMD_ACTIONS).map(function(k){return [k,CMD_ACTIONS[k]];}),c.action),'Live actions use published league data. Custom returns your own text and link.')+
      field('Argument', '<span id="cmd-arg">'+esc(CMD_ARG[c.action]||'None')+'</span><label class="ua-inline"><input type="checkbox" name="argument_required"'+(c.argument_required?' checked':'')+'> Require argument</label>')+
      field('Embed title',input('title',256))+
      field('Embed message','<textarea name="body" rows="5" maxlength="1800">'+esc(c.body||'')+'</textarea>')+
      field('Colour','<input name="color" type="color" value="'+esc(c.color)+'">')+
      field('Website link (optional)',input('link',300),'Official UHL website links only.')+
      field('Who can use it',sel('audience',[['everyone','Everyone'],['players','Registered players'],['management','Team management'],['staff','League staff']],c.audience))+
      field('Response visibility',sel('visibility',[['private','Private (only the person using it)'],['public','Public in the channel']],c.private?'private':'public'),'Ticket, registration and profile commands always stay private.')+
      field('Allowed channel IDs (optional)','<textarea name="channels" rows="2">'+esc((c.channel_ids||[]).join('\n'))+'</textarea>','Blank means all channels. Paste Discord channel IDs separated by spaces or new lines.')+
      '<label class="ua-inline"><input type="checkbox" name="enabled"'+(c.enabled?' checked':'')+'> Enabled</label>'+
      '<div class="ua-actions"><button class="ua-btn" type="submit">Save command</button><button class="ua-btn ghost" type="button" id="cmd-new">New command</button></div></form>';
    return card('Slash Commands','<div class="ua-actions"><button class="ua-btn ghost small" id="cmd-sync"'+needs(true)+'>Sync with Discord</button></div><p class="ua-fine">'+esc(sync.error?'Sync error: '+sync.error:sync.synced_at?'Last synchronized '+when(sync.synced_at):'Waiting for bot synchronization')+'</p>'+rows.map(function(r){var u=us.find(function(x){return x.command_id===r.id;})||{};return '<div class="dbm-row"><span><strong>/'+esc(r.name)+'</strong><small>'+esc(CMD_ACTIONS[r.action])+' · '+(r.private?'Private':'Public')+' · '+(u.uses||0)+' uses · '+(u.failures||0)+' unsuccessful</small></span><span class="ua-actions"><button type="button" class="ua-btn ghost small" data-cmd-edit="'+r.id+'">Edit</button><button type="button" class="ua-btn ghost small" data-cmd-toggle="'+r.id+'">'+(r.enabled?'Disable':'Enable')+'</button><button type="button" class="ua-btn ghost small" data-cmd-delete="'+r.id+'">Delete</button></span></div>';}).join(''),'Changes synchronize automatically. All new commands are private by default.')+
      '<div class="dbm-split"><section class="ua-card dbm-card"><h2>'+ (c.id?'Edit /'+esc(c.name):'Create command')+'</h2>'+form+'</section><aside class="dbm-prev"><span class="dbm-k">PRIVATE RESPONSE PREVIEW</span><div id="cmd-embed">'+embed({title:c.title,body:c.body||'Live data will appear here.',color:c.color,author:'United Hockey League',thumbnail:'uhl',footer:'Official UHL Bot'})+'</div><p class="ua-fine" id="cmd-vis">'+(c.private?'Only the person using this command can see the response.':'Visible in the channel.')+'</p><button type="button" class="ua-btn ghost small" id="cmd-test">Preview live data</button><div id="cmd-test-output"></div></aside></div>';
  }
  function wireCommands(host){
    var f=host.querySelector('#dbm-command');if(!f)return;
    function read(){var c=Object.assign({},SCMD||commandDefaults());['name','description','action','title','body','color','link','audience'].forEach(function(k){c[k]=f.elements[k].value.trim();});c.private=f.elements.visibility.value==='private'||['ticket','signup','profile'].includes(c.action);c.enabled=f.elements.enabled.checked;c.argument_required=!!CMD_ARG[c.action]&&f.elements.argument_required.checked;c.channel_ids=Array.from(new Set(f.elements.channels.value.split(/[\s,]+/).filter(Boolean)));return c;}
    function update(){SCMD=read();var forced=['ticket','signup','profile'].includes(SCMD.action);f.elements.visibility.value=SCMD.private?'private':'public';f.elements.visibility.disabled=forced;f.elements.argument_required.disabled=!CMD_ARG[SCMD.action];if(!CMD_ARG[SCMD.action])f.elements.argument_required.checked=false;host.querySelector('#cmd-arg').textContent=CMD_ARG[SCMD.action]||'None';host.querySelector('#cmd-embed').innerHTML=embed({title:SCMD.title,body:SCMD.body||'Live data will appear here.',color:SCMD.color,author:'United Hockey League',thumbnail:'uhl',footer:'Official UHL Bot'});host.querySelector('#cmd-vis').textContent=SCMD.private?'Only the person using this command can see the response.':'Visible in the channel.';}
    async function done(r,msg){if(r.error){V.notice={ok:false,text:r.error.message};paint();return;}V.notice={ok:true,text:msg};await load();}
    f.oninput=update;update();
    f.onsubmit=async function(e){e.preventDefault();var c=read(),id=c.id;delete c.id;delete c.updated_at;c.link=c.link||null;if(!/^[a-z0-9_-]{1,32}$/.test(c.name)||!c.title||!c.description||c.channel_ids.some(function(x){return !/^\d{15,20}$/.test(x);})){V.notice={ok:false,text:'Enter a valid command name, description, title and channel IDs.'};paint();return;}if(!c.private&&!await ask('Make this command response visible to everyone in the channel?','Save public command'))return;var b=f.querySelector('[type=submit]');b.disabled=true;var r=await (id?sb.from('discord_slash_commands').update(c).eq('id',id):sb.from('discord_slash_commands').insert(c)).select().single();if(!r.error)SCMD=r.data;await done(r,'Command saved. Discord will synchronize automatically.');};
    host.querySelector('#cmd-new').onclick=function(){SCMD=commandDefaults();paint();};
    host.querySelector('#cmd-sync').onclick=function(){act(this,'discord_request_slash_sync',{},'Synchronization requested. Refresh shortly to check status.');};
    host.querySelectorAll('[data-cmd-edit]').forEach(function(b){b.onclick=function(){SCMD=Object.assign({},D.commands.find(function(x){return x.id===Number(b.dataset.cmdEdit);}));paint();host.querySelector('#dbm-command').scrollIntoView({block:'start'});};});
    host.querySelectorAll('[data-cmd-toggle]').forEach(function(b){b.onclick=async function(){var c=D.commands.find(function(x){return x.id===Number(b.dataset.cmdToggle);});b.disabled=true;await done(await sb.from('discord_slash_commands').update({enabled:!c.enabled}).eq('id',c.id),'Command updated.');};});
    host.querySelectorAll('[data-cmd-delete]').forEach(function(b){b.onclick=async function(){var id=Number(b.dataset.cmdDelete);if(!await ask('Delete this command from Discord?','Delete',true))return;if(SCMD&&SCMD.id===id)SCMD=null;await done(await sb.from('discord_slash_commands').delete().eq('id',id),'Command deleted.');};});
    host.querySelector('#cmd-test').onclick=async function(){var c=read(),out=host.querySelector('#cmd-test-output');if(['custom','ticket','rulebook','help'].includes(c.action)){out.textContent='Preview shown above. No live query required.';return;}out.textContent='Loading published data…';var r=await sb.rpc('discord_preview_slash_data',{p_action:c.action});out.textContent=r.error?r.error.message:r.data.message||((r.data.season||'')+' · '+(r.data.rows||[]).length+' matching records. Run the command in Discord to see the formatted response.');};
  }

  // ---------- nickname synchronization ----------
  var NICK={search:'',players:[],selected:''};
  function nicknameDetails(r) {
    r=r||{};
    return '<div class="dbm-stats">'+[['checked','Checked'],['matched','Already matched'],['changes','Differences'],['applied','Updated'],['missing','Not in server'],['skipped','Skipped'],['failed','Failed']].map(function(x){return '<div class="dbm-stat"><b>'+esc(String(r[x[0]]||0))+'</b><span>'+esc(x[1])+'</span></div>';}).join('')+'</div>'+
      (r.error?'<p class="ua-note bad">'+esc(r.error)+'</p>':'')+
      ((r.details||[]).length?'<details class="dbm-more" open><summary>Member details ('+r.details.length+')</summary><div class="dbm-list">'+r.details.map(function(x){return '<div class="dbm-row"><span><strong>'+esc(x.after||x.before||x.id)+'</strong><small>Discord ID '+esc(x.id)+' · '+esc(x.before||'No nickname')+' → '+esc(x.after||'Unchanged')+(x.note?' · '+esc(x.note):'')+'</small></span><span class="ua-badge">'+esc(x.status)+'</span></div>';}).join('')+'</div></details>':'')+
      (r.omitted?'<p class="ua-fine">'+esc(String(r.omitted))+' additional details omitted from this report.</p>':'');
  }
  function nicknamesTab(){
    var s=D.settings||{},b=D.state||{},p=b.nickname_preview||{},ex=s.nickname_exempt_roles||[],cap=online()&&b.nickname_supported&&Date.now()-Date.parse(b.nickname_capability_at)<180000&&b.member_intent,canApply=cap&&!b.dry_run&&b.nickname_manage_permission,enabled=!!s.nickname_sync;
    var rs=roles().filter(function(r){return r.id;});
    var settings='<form id="dbm-nick-settings" class="ua-appform">'+sw('enabled',enabled,'Automatic nickname synchronization','Checks linked players every two minutes and when they rejoin Discord.',!canApply&&!enabled)+
      field('Exempt roles','<div class="dbm-list">'+rs.map(function(r){return '<label class="ua-inline"><input type="checkbox" name="exempt" value="'+esc(r.id)+'"'+(ex.indexOf(r.id)>=0?' checked':'')+'> '+esc(r.name)+'</label>';}).join('')+ex.filter(function(id){return !rs.some(function(r){return r.id===id;});}).map(function(id){return '<label class="ua-inline"><input type="checkbox" name="exempt" value="'+esc(id)+'" checked> Unknown role '+esc(id)+'</label>';}).join('')+'</div>','Members with any selected role are skipped. Server owner, bots, banned and test accounts are never changed.')+
      '<div class="ua-actions"><button type="submit" class="ua-btn">Save settings</button></div></form>';
    var readiness='<p class="ua-fine">'+esc(!online()?'Bot offline':(!b.nickname_supported||!(Date.now()-Date.parse(b.nickname_capability_at)<180000))?'Nickname worker not reporting; deploy or restart the bot':!b.member_intent?'Server Members Intent is required':!b.nickname_manage_permission?'Bot lacks Manage Nicknames':b.dry_run?'Bot is in dry run; previews only':'Bot ready. Its role must also be above the member’s highest role.')+'</p>';
    var controls='<form id="dbm-nick-search" class="ua-appform">'+field('Find a linked player','<input name="query" type="text" minlength="2" maxlength="80" value="'+esc(NICK.search)+'" placeholder="Gamertag, Discord name or Discord ID">')+'<button type="submit" class="ua-btn ghost small">Search</button></form>'+
      (NICK.players.length?field('Player','<select id="dbm-nick-player"><option value="">Choose a player</option>'+NICK.players.map(function(x){return '<option value="'+esc(x.discord_id)+'"'+(NICK.selected===x.discord_id?' selected':'')+'>'+esc(x.player)+' · '+esc(x.discord_id)+'</option>';}).join('')+'</select>'):'')+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost small" data-nick-job="one-preview"'+(!cap||!NICK.selected?' disabled':'')+'>Preview player</button><button type="button" class="ua-btn small" data-nick-job="one-apply"'+(!canApply||!enabled||!NICK.selected?' disabled':'')+'>Sync player</button></div>'+
      '<div class="ua-actions"><button type="button" class="ua-btn ghost" data-nick-job="all-preview"'+(!cap?' disabled':'')+'>Preview everyone</button><button type="button" class="ua-btn" data-nick-job="all-apply"'+(!canApply||!enabled?' disabled':'')+'>Sync everyone now</button></div><p class="ua-fine">Previews do not change Discord. Applying requires automatic synchronization to be enabled. Refresh this panel to see results.</p>';
    var jobs=(D.nicknameJobs||[]).map(function(j){var r=j.result||{};return '<div class="dbm-row"><span><strong>'+esc((j.preview?'Preview ':'Sync ')+(j.discord_id||'everyone'))+'</strong><small>#'+esc(String(j.id))+' · '+esc(when(j.created_at))+' · '+esc(r.error||((r.applied||0)+' updated, '+(r.failed||0)+' failed'))+'</small></span>'+status(j.status)+'</div>';}).join('');
    var logs=(D.nicknameRuns||[]).map(function(j){var r=j.result||{};return '<details class="dbm-more"><summary>'+esc(when(j.created_at))+' · '+esc(j.source)+' · '+esc(r.preview?'Preview':(r.applied||0)+' updated')+' · '+esc(String(r.failed||0))+' failed'+(r.error?' · Error':'')+'</summary>'+nicknameDetails(r)+'</details>';}).join('');
    return card('Nickname settings',readiness+settings,'The website is the source of truth. Xbox Gamertag takes priority; otherwise use PSN ID. If neither is available, keep the current Discord name.')+
      card('Preview and synchronize',controls,'Check a single player or all linked members.')+
      card('Most recent scan',p.at?'<p class="ua-fine">'+esc(when(p.at))+' · '+(p.preview?'Preview only':'Applied scan')+(p.target?' · '+esc(p.target):' · Everyone')+'</p>'+nicknameDetails(p):'<p class="ua-sub">No nickname scan yet.</p>')+
      card('Recent requests',jobs||'<p class="ua-sub">No requests yet.</p>')+
      card('Recent nickname activity',logs||'<p class="ua-sub">No changes or failures recorded yet.</p>','Manual runs, changes and failures are retained for 30 days.');
  }
  function wireNicknames(host){
    var f=host.querySelector('#dbm-nick-settings');
    if(f)f.onsubmit=async function(e){
      e.preventDefault();
      var enabled=f.elements.enabled.checked,ex=Array.from(f.querySelectorAll('[name=exempt]:checked')).map(function(x){return x.value;});
      if(enabled&&!(D.settings||{}).nickname_sync&&!await ask('Enable automatic nickname changes for linked Discord members? Preview everyone first to check the results.','Enable synchronization',true))return;
      await act(f.querySelector('[type=submit]'),'discord_save_nickname_settings',{p_enabled:enabled,p_exempt_roles:ex},'Nickname settings saved.');
    };
    var search=host.querySelector('#dbm-nick-search');
    if(search)search.onsubmit=async function(e){
      e.preventDefault();NICK.search=search.elements.query.value.trim();NICK.selected='';
      try{var r=await sb.rpc('discord_find_linked_players',{p_search:NICK.search});if(r.error)throw r.error;NICK.players=r.data||[];V.notice=NICK.players.length?null:{ok:false,text:'No linked players found.'};}catch(err){V.notice={ok:false,text:err.message||String(err)};}paint();
    };
    var player=host.querySelector('#dbm-nick-player');if(player)player.onchange=function(){NICK.selected=player.value;paint();};
    host.querySelectorAll('[data-nick-job]').forEach(function(btn){btn.onclick=async function(){
      var key=btn.dataset.nickJob,preview=key.endsWith('preview'),id=key.startsWith('one')?NICK.selected:null;
      if(key.startsWith('one')&&!id)return;
      if(!preview&&!await ask('Synchronize '+(id?'this linked player':'all eligible linked members')+' with the website now?','Synchronize',true))return;
      await act(btn,'discord_request_nickname_sync',{p_discord_id:id,p_preview:preview},'Nickname request queued. Refresh to see the result.');
    };});
  }

  function moderationReport(r){
    r=r||{};
    return stats(r,[['checked','Checked'],['planned','Planned'],['applied','Applied'],['failed','Failed'],['skipped','Skipped']])+
      (r.error?'<p class="ua-note bad">'+esc(r.error)+'</p>':'')+
      '<div class="dbm-list">'+(r.details||[]).map(function(x){return '<div class="dbm-row"><span><strong>'+esc(x.kind)+' · '+esc(x.id)+'</strong><small>'+esc(x.note)+'</small></span><span class="ua-badge">'+esc(x.status)+'</span></div>';}).join('')+'</div>'+
      (r.omitted?'<p class="ua-fine">'+esc(String(r.omitted))+' further details omitted.</p>':'');
  }
  function moderationTab(){
    var s=D.settings||{},b=D.state||{},ready=online()&&Date.now()-Date.parse(b.moderation_capability_at)<180000,liveReady=ready&&!b.dry_run;
    var form='<form id="dbm-mod-settings" class="ua-appform">'+
      sw('mutes',s.moderation_mutes,'Discord mute synchronization','Apply website Discord mutes as native timeouts; expiry is automatic.',!(liveReady&&b.moderation_timeout_permission)&&!s.moderation_mutes)+
      sw('bans',s.moderation_bans,'Discord ban synchronization','New league bans after activation can also ban a Discord member. Only bot-owned bans are lifted.',!(liveReady&&b.moderation_ban_permission)&&!s.moderation_bans)+
      '<p class="ua-hint">Turning a switch off pauses bot changes; it does not lift active sanctions. Existing manual Discord sanctions are preserved. Website game suspensions are not Discord timeouts.</p><div class="ua-actions"><button type="submit" class="ua-btn">Save moderation settings</button><button type="button" class="ua-btn ghost" id="dbm-mod-preview"'+(!ready?' disabled':'')+'>Preview moderation</button></div></form>';
    var readiness='<p class="ua-fine">'+esc(!ready?'Moderation worker offline or not deployed':b.dry_run?'Dry run: previews only':'Moderation worker online')+' · Moderate Members: '+(b.moderation_timeout_permission?'Yes':'No')+' · Ban Members: '+(b.moderation_ban_permission?'Yes':'No')+'</p>';
    function report(r){return r&&r.at?'<p class="ua-fine">'+esc(when(r.at))+'</p>'+moderationReport(r):'<p class="ua-sub">No report yet.</p>';}
    var history=(D.moderationRuns||[]).map(function(x){return '<details class="dbm-more"><summary>'+esc(when(x.created_at))+' · '+(x.preview?'Preview':'Sync')+' · '+esc(String((x.result||{}).applied||0))+' applied · '+esc(String((x.result||{}).failed||0))+' failed</summary>'+moderationReport(x.result)+'</details>';}).join('');
    return card('Discord moderation',readiness+form,'Issue and lift sanctions in the existing Staff Panel Discipline tool. Bot permissions and hierarchy still apply.')+
      card('Latest preview',report(b.moderation_preview),'Preview is read-only; ban activation is forward-only.')+
      card('Latest automatic scan',report(b.moderation_latest))+
      card('Moderation activity',history||'<p class="ua-sub">No activity yet.</p>','Recent changes and failures retained for 30 days.');
  }
  function wireModeration(host){
    var f=host.querySelector('#dbm-mod-settings');if(!f)return;
    f.onsubmit=async function(e){e.preventDefault();var m=f.elements.mutes.checked,b=f.elements.bans.checked,s=D.settings||{};
      if(b&&!s.moderation_bans&&!await ask('Enable Discord server bans for new website league bans? Existing bans will not be backfilled. A bot-owned ban will be lifted when the website ban is lifted.','Enable server bans',true))return;
      if(m&&!s.moderation_mutes&&!await ask('Enable Discord timeouts for active website mutes with an exact expiry? Existing unrelated timeouts will not be overwritten.','Enable mutes',true))return;
      await act(f.querySelector('[type=submit]'),'discord_save_moderation',{p_mutes:m,p_bans:b},'Moderation settings saved.');
    };
    host.querySelector('#dbm-mod-preview').onclick=function(){act(this,'discord_request_moderation_preview',{},'Preview requested. Refresh shortly to review results.');};
  }

  function paint() {
    var host = HOST; if (!host || !host.isConnected) return;
    var y = window.scrollY;
    var body = !D.loaded ? '<section class="ua-card"><p class="ua-sub">Loading the bot…</p></section>' :
      V.tab === 'commands' ? commandTab() : V.tab === 'campaign' ? campaign() : V.tab === 'announce' ? announce() : V.tab === 'auto' ? automations() : V.tab === 'reminders' ? reminders() : V.tab === 'roles' ? rolesTab() : V.tab === 'nicknames' ? nicknamesTab() : V.tab === 'moderation' ? moderationTab() : V.tab === 'server' ? serverTab() : V.tab === 'activity' ? activity() : overview();
    host.innerHTML = '<div class="dbm">' + header() + '<div class="dbm-body" role="tabpanel">' + body + '</div></div>';
    window.scrollTo(0, y);
    host.querySelector('#dbm-refresh').onclick = function () { V.notice = null; D.loaded = false; paint(); load(); };
    var x = host.querySelector('#dbm-x'); if (x) x.onclick = function () { V.notice = null; paint(); };
    host.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { V.tab = b.getAttribute('data-tab'); if (b.getAttribute('data-filter')) V.logFilter = b.getAttribute('data-filter'); V.notice = null; try { sessionStorage.setItem('uhl-dbm-tab', V.tab); } catch (e) {} paint(); var t = host.querySelector('.dbm-tabs'); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView({ block: 'start' }); }; });
    host.querySelectorAll('.dbm-filt [data-filter]').forEach(function (b) { b.onclick = function () { V.logFilter = b.getAttribute('data-filter'); paint(); }; });
    host.querySelectorAll('[data-cancel]').forEach(function (b) { b.onclick = async function () { if (await ask('Cancel this message? If it repeats, the repeats stop too.', 'Cancel it', true)) act(b, 'discord_cancel_message', { p_id: Number(b.getAttribute('data-cancel')) }, function (ok) { return ok ? 'Cancelled.' : 'Too late: it was already sending or sent.'; }); }; });
    var td = host.querySelector('#dbm-testdm'); if (td) td.onclick = function () { act(td, 'discord_preview_dm', {}, 'Test DM sent to your Discord.'); };
    var tt = host.querySelector('#dbm-sampletrade'); if (tt) tt.onclick = function () { act(tt, 'discord_preview_transaction', {}, 'Sample trade sent to ' + chanName(TEST_CHANNEL) + '. Nothing in the league changed.'); };
    var cq = host.querySelector('#dbm-chanq'); if (cq) cq.oninput = function () { V.chanQ = cq.value; paint(); var n = document.getElementById('dbm-chanq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    if (V.tab === 'announce') wireAnnounce(host);
    if (V.tab === 'campaign') {wireCampaign(host);wireRoleCampaign(host);}
    if (V.tab === 'commands') wireCommands(host);
    if (V.tab === 'auto') wireAuto(host);
    if (V.tab === 'reminders') wireReminders(host);
    if (V.tab === 'roles') wireRoles(host);
    if (V.tab === 'nicknames') wireNicknames(host);
    if (V.tab === 'moderation') wireModeration(host);
    if (V.tab === 'server') wireServer(host);
    wireAdminForms(host);
  }

  window.UHLDiscordView = function (host) { HOST = host; V.found = null; paint(); load(); };
})();
