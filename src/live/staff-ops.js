/* UHL staff tools for league operations: Draft control, Bidding control, Trade review, Roster requests, Transactions log. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var LEAD = ['lead', 'founder', 'commish'], SUPPORT = ['lead', 'founder', 'commish', 'staff'];
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];
  var money = function (n) { return n == null ? '' : '$' + Number(n).toLocaleString('en-US'); };
  var short = function (n) { return n == null ? '' : '$' + (Number(n) / 1e6).toFixed(1) + 'M'; };
  var logo = function (name, px) { return window.UHLLogo ? '<span class="ss-logo" aria-hidden="true">' + window.UHLLogo(name, px || 24) + '</span>' : ''; };
  var when = function (d) { return window.UHLTime ? window.UHLTime.when(d) : new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var isLead = function () { return LEAD.indexOf(U.role) >= 0; };
  var person = function (p) { p = p || {}; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</strong><small>' + esc([p.primary_pos, p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PS' : ''].filter(Boolean).join(' · ')) + '</small></span></span>'; };
  function flash(o) { var h = (o.msg ? '<div class="ua-note">' + esc(o.msg) + '</div>' : '') + (o.err ? '<div class="ua-note bad">' + esc(o.err) + '</div>' : ''); o.msg = o.err = ''; return h; }
  function sure(b, label) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; b.textContent = label || 'Tap again to confirm'; return false; }
  async function teamsMap(sid) { var r = await sb.from('teams').select('id, name, abbr').eq('season_id', sid).order('name'); var m = {}; (r.data || []).forEach(function (t) { m[t.id] = t; }); return { list: r.data || [], by: m }; }
  function seasonName() { var s = (U.staff.seasons || []).filter(function (x) { return x.id === U.staff.season; })[0]; return s ? s.name : ''; }
  async function run(o, fn, args, ok) { var r = await sb.rpc(fn, args); if (r.error) { o.err = r.error.message; return false; } if (ok) o.msg = typeof ok === 'function' ? ok(r.data) : ok; setTimeout(function () { if (window.UHLStaffOpsCounts) window.UHLStaffOpsCounts(true); }, 50); return true; }

  // ---------------- Draft control ----------------
  var D = { draft: null, picks: [], teams: { list: [], by: {} }, order: null, rounds: 12, snake: true, pool: [], q: '', pos: '' };
  async function loadDraft() {
    D.teams = await teamsMap(U.staff.season);
    var d = await sb.from('drafts').select('*').eq('season_id', U.staff.season).order('id', { ascending: false }).limit(1);
    D.draft = (d.data || [])[0] || null;
    D.picks = []; D.pool = [];
    if (D.draft) {
      var p = await sb.from('draft_picks').select('*, profiles!draft_picks_user_id_fkey(id, gamertag, avatar_url, primary_pos, discord_name)').eq('draft_id', D.draft.id).order('overall');
      D.picks = p.data || [];
      if (D.draft.status !== 'done') { var pl = await sb.rpc('draft_pool', { did: D.draft.id }); D.pool = pl.data || []; }
      D.rounds = D.draft.rounds; D.snake = D.draft.snake;
    }
    if (!D.order || D.order.some(function (id) { return !D.teams.by[id]; }) || D.order.length !== D.teams.list.length) {
      var first = D.picks.filter(function (x) { return x.round === 1; }).sort(function (a, b) { return a.pick - b.pick; }).map(function (x) { return x.original_team_id || x.team_id; });
      D.order = first.length === D.teams.list.length ? first : D.teams.list.map(function (t) { return t.id; });
    }
  }
  function board(picks, by) {
    var rounds = {}; picks.forEach(function (p) { (rounds[p.round] = rounds[p.round] || []).push(p); });
    return '<div class="dc-board">' + Object.keys(rounds).map(function (r) {
      return '<div class="dc-round"><span class="dc-rh">ROUND ' + r + '</span>' + rounds[r].map(function (p) { var t = by[p.team_id] || {}, pl = p.profiles;
        return '<div class="dc-pick' + (D.draft && D.draft.current_overall === p.overall ? ' now' : '') + (pl ? ' done' : '') + '"><b>' + p.overall + '</b>' + logo(t.name, 18) + '<span class="dc-t">' + esc(t.abbr || '?') + (p.original_team_id && p.original_team_id !== p.team_id ? '<small title="Traded pick">via ' + esc((by[p.original_team_id] || {}).abbr || '') + '</small>' : '') + '</span><span class="dc-p">' + (pl ? esc(pl.gamertag) + ' <small>' + esc(pl.primary_pos || '') + '</small>' : (D.draft && D.draft.current_overall === p.overall ? '<em>On the clock</em>' : '')) + '</span></div>'; }).join('') + '</div>';
    }).join('') + '</div>';
  }
  function poolList(prefix) {
    var list = D.pool.filter(function (p) { return (!D.pos || p.primary_pos === D.pos || (p.secondary_pos || []).indexOf(D.pos) >= 0) && (!D.q || (p.gamertag || '').toLowerCase().indexOf(D.q.toLowerCase()) >= 0); });
    return '<div class="ua-filters"><input type="text" id="' + prefix + '-q" placeholder="Search available players" value="' + esc(D.q) + '" aria-label="Search available players"><select id="' + prefix + '-pos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (x) { return '<option' + (D.pos === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
      (list.length ? '<div class="dc-pool">' + list.slice(0, 60).map(function (p) { return '<div class="ua-hrow">' + person(p) + '<span class="ua-fine">' + esc((p.secondary_pos || []).join(' ')) + '</span><button class="ua-btn small" type="button" data-draft="' + p.user_id + '">Draft</button></div>'; }).join('') + '</div>' : '<p class="ua-sub" style="margin:0">' + (D.pool.length ? 'No one matches.' : 'No one left to draft. Players need a draft eligible signup (test seasons can use anyone with a gamertag).') + '</p>');
  }
  function wirePool(el, rerender, prefix, pickId, after) {
    var q = $(prefix + '-q'), tm;
    if (q) q.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { D.q = q.value; var pos = q.selectionStart; rerender(); var n = $(prefix + '-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200); };
    var ps = $(prefix + '-pos'); if (ps) ps.onchange = function () { D.pos = ps.value; rerender(); };
    el.querySelectorAll('[data-draft]').forEach(function (b) { b.onclick = async function () { if (!sure(b, 'Tap to confirm')) return; b.disabled = true; await after(b.getAttribute('data-draft')); }; });
  }
  function renderDraft(el, rerender) {
    var d = D.draft, by = D.teams.by;
    if (!D.teams.list.length) { el.innerHTML = '<section class="ua-card"><h2>No teams yet</h2><p class="ua-sub">Pick this season\'s teams in the Season creator first.</p></section>'; return; }
    var lead = isLead();
    var html = flash(D);
    if (!d || d.status === 'setup') {
      html += '<section class="ua-card"><h2>' + (d ? 'Draft order' : 'Set up the draft') + '</h2><p class="ua-sub" style="margin-top:-10px">First round order, top pick first. ' + (D.snake ? 'Snake: the order flips every other round.' : 'Straight: the same order every round.') + '</p>' +
        '<ol class="dc-order">' + D.order.map(function (id, i) { var t = by[id] || {}; return '<li>' + logo(t.name, 22) + '<span>' + esc(t.name || '') + '</span>' + (lead ? '<button type="button" class="ua-btn ghost small" data-up="' + i + '" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>↑</button><button type="button" class="ua-btn ghost small" data-down="' + i + '" aria-label="Move down"' + (i === D.order.length - 1 ? ' disabled' : '') + '>↓</button>' : '') + '</li>'; }).join('') + '</ol>' +
        (lead ? '<div class="ua-grid3"><div class="ua-field"><label for="dc-rounds">Rounds</label><input type="text" inputmode="numeric" id="dc-rounds" value="' + D.rounds + '"></div><div class="ua-field"><label for="dc-snake">Format</label><select id="dc-snake"><option value="1"' + (D.snake ? ' selected' : '') + '>Snake</option><option value="0"' + (!D.snake ? ' selected' : '') + '>Straight</option></select></div><div class="ua-field"><label>&nbsp;</label><button class="ua-btn ghost" type="button" id="dc-shuffle">Random order</button></div></div>' +
          '<div class="ua-actions"><button class="ua-btn" type="button" id="dc-save">' + (d ? 'Update the draft order' : 'Create the draft') + '</button>' + (d ? '<button class="ua-btn" type="button" id="dc-start" style="margin-left:auto">Start the draft</button>' : '') + '</div>' : '<p class="ua-fine">Leadership sets up and starts the draft.</p>') + '</section>';
      if (d) html += '<section class="ua-card"><div class="ua-status"><h2>Preview</h2><a class="ua-link" href="draft.html" target="_blank" rel="noopener" style="margin-left:auto">Public draft board</a></div>' + board(D.picks, by) + '</section>';
    } else {
      var cur = D.picks.filter(function (p) { return p.overall === d.current_overall; })[0], ct = cur ? by[cur.team_id] || {} : {};
      var made = D.picks.filter(function (p) { return p.user_id; }).length;
      html += '<section class="ua-card dc-live"><div class="ua-status"><h2>' + esc(d.name) + '</h2><span class="ua-badge' + (d.status === 'live' ? '' : ' off') + '">' + d.status.toUpperCase() + '</span><span class="ua-fine" style="margin-left:auto">' + made + ' of ' + D.picks.length + ' picks made</span></div>' +
        (cur && d.status !== 'done' ? '<div class="dc-clock">' + logo(ct.name, 44) + '<span><span class="ua-lbl">ON THE CLOCK</span><strong>' + esc(ct.name || '') + '</strong><small>Round ' + cur.round + ', pick ' + cur.pick + ' · ' + cur.overall + ' overall</small></span></div>' : '') +
        (lead ? '<div class="ua-actions">' + (d.status === 'live' ? '<button class="ua-btn ghost" type="button" data-dc="pause">Pause</button>' : d.status === 'paused' ? '<button class="ua-btn" type="button" data-dc="resume">Resume</button>' : '') +
          (d.status !== 'done' ? '<button class="ua-btn ghost" type="button" data-dc="skip">Skip this pick</button>' : '') + '<button class="ua-btn ghost" type="button" data-dc="undo">Undo last pick</button>' + (d.status !== 'done' ? '<button class="ua-btn ghost" type="button" data-dc="finish">Finish the draft</button>' : '') + '<a class="ua-link" href="draft.html" target="_blank" rel="noopener" style="margin-left:auto;align-self:center">Public draft board</a></div>' : '') + '</section>';
      if (cur && d.status !== 'done') html += '<section class="ua-card"><h2>Pick for the ' + esc(ct.name || '') + '</h2><p class="ua-sub" style="margin-top:-10px">Their owner, GM or AGM can pick from the Manager hub. Staff can also pick for them here.</p>' + poolList('dc') + '</section>';
      html += '<section class="ua-card"><h2>Board</h2>' + board(D.picks, by) + '</section>';
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-up')); var o = D.order; o.splice(i - 1, 0, o.splice(i, 1)[0]); rerender(); }; });
    el.querySelectorAll('[data-down]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-down')); var o = D.order; o.splice(i + 1, 0, o.splice(i, 1)[0]); rerender(); }; });
    var sh = $('dc-shuffle'); if (sh) sh.onclick = function () { for (var i = D.order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = D.order[i]; D.order[i] = D.order[j]; D.order[j] = t; } rerender(); };
    var rs = $('dc-rounds'); if (rs) rs.onchange = function () { D.rounds = Math.max(1, Math.min(30, Number(rs.value.replace(/\D/g, '')) || 12)); };
    var sn = $('dc-snake'); if (sn) sn.onchange = function () { D.snake = sn.value === '1'; rerender(); };
    var sv = $('dc-save'); if (sv) sv.onclick = async function () { D.rounds = Math.max(1, Math.min(30, Number(($('dc-rounds').value || '').replace(/\D/g, '')) || 12)); if (await run(D, 'draft_setup', { sid: U.staff.season, team_order: D.order, nrounds: D.rounds, is_snake: D.snake }, 'Draft order saved: ' + D.rounds + ' rounds, ' + (D.snake ? 'snake' : 'straight') + '.')) { } await loadDraft(); rerender(); };
    var st = $('dc-start'); if (st) st.onclick = async function () { if (!sure(st, 'Tap again to start: the first team goes on the clock')) return; await run(D, 'draft_control', { did: D.draft.id, act: 'start' }, 'The draft is live.'); await loadDraft(); rerender(); };
    el.querySelectorAll('[data-dc]').forEach(function (b) { b.onclick = async function () { var a = b.getAttribute('data-dc'); if ((a === 'undo' || a === 'finish' || a === 'skip') && !sure(b)) return; await run(D, 'draft_control', { did: D.draft.id, act: a }, { pause: 'Paused.', resume: 'Back on.', skip: 'Skipped. That pick stays open; staff can fill it later.', undo: 'Last pick undone. That player is back in the pool.', finish: 'Draft finished.' }[a]); await loadDraft(); rerender(); }; });
    var cur2 = d && D.picks.filter(function (p) { return p.overall === d.current_overall; })[0];
    wirePool(el, rerender, 'dc', cur2 && cur2.id, async function (uid) { await run(D, 'draft_pick', { pid: cur2.id, uid: uid }, 'Pick in.'); await loadDraft(); rerender(); });
  }

  // ---------------- Bidding control ----------------
  var B = { windows: [], bids: [], teams: { by: {} } };
  async function loadBidding() {
    B.teams = await teamsMap(U.staff.season);
    var w = await sb.from('bid_windows').select('*').eq('season_id', U.staff.season).order('id', { ascending: false });
    B.windows = w.data || []; B.bids = [];
    var cur = B.windows[0];
    B.live = null; if (cur && cur.live) { var lv = await sb.rpc('auction_staff', { wid: cur.id }); B.live = lv.data || []; var wr = await sb.from('bid_windows').select('*').eq('id', cur.id).maybeSingle(); if (wr.data) B.windows[0] = cur = wr.data; }
    if (cur && !cur.live) { var b = await sb.from('bids').select('*, profiles!bids_user_id_fkey(id, gamertag, avatar_url, primary_pos, platform, discord_name)').eq('window_id', cur.id).order('amount', { ascending: false }); B.bids = b.data || []; }
  }
  function renderBidding(el, rerender) {
    var cur = B.windows[0], lead = isLead(), by = B.teams.by, html = flash(B);
    if (!cur || cur.status === 'processed') {
      var canOpen = lead || (U.staff.seasons || []).some(function (x) { return x.id === U.staff.season && x.is_test; });
      var dflt = new Date(Date.now() + 2 * 864e5); dflt.setMinutes(0, 0, 0); var dl = new Date(dflt.getTime() - dflt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      html += '<section class="ua-card"><h2>Open live bidding</h2><p class="ua-sub" style="margin-top:-10px">An open auction per player. Each player\'s clock starts at his first bid and never resets, except a bid near the end pushes it back out. When a clock hits zero he signs to the leader for 1 season. Players nobody bids on stay free agents.</p>' +
        (canOpen ? '<div class="ua-grid3"><div class="ua-field"><label for="bc-name">Name</label><input type="text" id="bc-name" value="Free agent bidding"></div><div class="ua-field"><label for="bc-min">Opening bid ($)</label><input type="text" inputmode="numeric" id="bc-min" value="500000"></div><div class="ua-field"><label for="bc-step">Bid step ($)</label><input type="text" inputmode="numeric" id="bc-step" value="250000"></div></div>' +
          '<div class="ua-grid3"><div class="ua-field"><label for="bc-clock">Clock after first bid (hours)</label><input type="text" inputmode="decimal" id="bc-clock" value="12"></div><div class="ua-field"><label for="bc-snipe">Late bid window (minutes)</label><input type="text" inputmode="numeric" id="bc-snipe" value="15"><small class="ua-fine">A bid this close to the end...</small></div><div class="ua-field"><label for="bc-reset">...resets the clock to (minutes)</label><input type="text" inputmode="numeric" id="bc-reset" value="15"></div></div>' +
          '<div class="ua-grid3"><div class="ua-field"><label for="bc-close">First bids close (your time)</label><input type="datetime-local" id="bc-close" value="' + dl + '"><small class="ua-fine">After this no new player can get a first bid; running clocks still finish.</small></div></div><div class="ua-actions"><button class="ua-btn" type="button" id="bc-open">Open live bidding</button></div>' : '<p class="ua-fine">Leadership opens and processes bidding.</p>') + '</section>';
    }
    if (cur && cur.live) {
      var lv = B.live || [], running = lv.filter(function (l) { return l.status === 'live'; }), firstOpen = cur.status === 'open' && Date.now() < Date.parse(cur.closes_at), isTest = (U.staff.seasons || []).some(function (x) { return x.id === U.staff.season && x.is_test; });
      html += '<section class="ua-card"><div class="ua-status"><h2>' + esc(cur.name) + '</h2><span class="ua-badge' + (cur.status === 'processed' ? ' off' : '') + '">' + (cur.status === 'processed' ? 'OVER' : firstOpen ? 'LIVE' : 'CLOCKS RUNNING') + '</span><span class="ua-fine" style="margin-left:auto">Opening ' + money(cur.min_bid) + ' · steps ' + money(cur.increment) + ' · ' + (cur.clock_minutes / 60) + 'h clock · last ' + cur.snipe_minutes + ' min resets to ' + cur.reset_minutes + '</span></div>' +
        '<p class="ua-sub" style="margin:0">' + (firstOpen ? 'First bids close ' + when(cur.closes_at) + '. ' : '') + running.length + ' clock' + (running.length === 1 ? '' : 's') + ' running · ' + lv.filter(function (l) { return l.status === 'signed'; }).length + ' signed. Staff see the teams; everyone else only sees amounts. <a class="ua-link" href="bidding.html">Public board</a></p>' +
        (cur.status !== 'processed' ? '<div class="ua-actions">' + (firstOpen && (lead || isTest) ? '<button class="ua-btn ghost" type="button" id="bc-endnow">Close first bids now</button>' : '') + (isTest ? '<button class="ua-btn" type="button" id="bc-finish">Test season: run every clock out now</button>' : '') + '</div>' : '') +
        (lv.length ? lv.map(function (l) { var t = l.leader || {}; return '<div class="bc-player"><span class="bc-ln"><b>' + esc(l.name) + '</b><small>' + (l.status === 'live' ? 'ends ' + when(l.ends_at) : l.status === 'signed' ? 'signed' : 'ended') + ' · ' + l.bids + ' bid' + (l.bids === 1 ? '' : 's') + '</small></span><div class="bc-bids">' + (l.history || []).slice(0, 6).map(function (h, i) { var tt = by[Object.keys(by).filter(function (k) { return by[k].abbr === h.team; })[0]] || {}; return '<span class="bc-bid' + (i === 0 ? (l.status === 'signed' ? ' won' : ' top') : '') + '">' + logo(tt.name, 16) + esc(h.team) + ' <b>' + short(h.amount) + '</b></span>'; }).join('') + '</div></div>'; }).join('') : '<p class="ua-fine">No bids yet.</p>') + '</section>';
    }
    if (cur && !cur.live) {
      var byPlayer = {}; B.bids.filter(function (b) { return b.status !== 'withdrawn'; }).forEach(function (b) { (byPlayer[b.user_id] = byPlayer[b.user_id] || { p: b.profiles, bids: [] }).bids.push(b); });
      var players = Object.keys(byPlayer).map(function (k) { return byPlayer[k]; }).sort(function (a, b) { return b.bids[0].amount - a.bids[0].amount; });
      html += '<section class="ua-card"><div class="ua-status"><h2>' + esc(cur.name) + '</h2><span class="ua-badge' + (cur.status === 'open' ? '' : ' off') + '">' + cur.status.toUpperCase() + '</span><span class="ua-fine" style="margin-left:auto">Min ' + money(cur.min_bid) + (cur.closes_at ? ' · closes ' + when(cur.closes_at) : '') + '</span></div>' +
        '<p class="ua-sub" style="margin:0">' + players.length + ' player' + (players.length === 1 ? '' : 's') + ' with bids. Only staff see every bid; each team only sees its own.</p>' +
        (lead && cur.status !== 'processed' ? '<div class="ua-actions">' + (cur.status === 'open' ? '<button class="ua-btn ghost" type="button" id="bc-closew">Close bidding (no new bids)</button>' : '') + '<button class="ua-btn" type="button" id="bc-process">Process: highest bids win</button></div>' : '') +
        (players.length ? players.map(function (x) { return '<div class="bc-player">' + person(x.p) + '<div class="bc-bids">' + x.bids.map(function (b, i) { var t = by[b.team_id] || {}; return '<span class="bc-bid' + (b.status === 'won' ? ' won' : b.status === 'lost' ? ' lost' : i === 0 ? ' top' : '') + '">' + logo(t.name, 16) + esc(t.abbr || '') + ' <b>' + short(b.amount) + '</b> · ' + b.seasons + 'y' + (b.status !== 'active' ? ' · ' + b.status : '') + '</span>'; }).join('') + '</div></div>'; }).join('') : '<p class="ua-fine">No bids yet.</p>') + '</section>';
    }
    if (B.windows.length > 1) html += '<section class="ua-card"><h2>Past windows</h2>' + B.windows.slice(1).map(function (w) { return '<div class="ss-log"><span>' + esc(w.name) + ' · ' + w.status + '</span><small>' + when(w.created_at) + '</small></div>'; }).join('') + '</section>';
    el.innerHTML = html;
    var num = function (id) { return Number(($(id).value || '0').replace(/[^\d.]/g, '')) || 0; };
    var op = $('bc-open'); if (op) op.onclick = async function () { var c = $('bc-close').value; if (!c) { B.err = 'Pick when first bids close.'; rerender(); return; } await run(B, 'open_live_bidding', { sid: U.staff.season, wname: $('bc-name').value.trim(), opening: num('bc-min'), step: num('bc-step'), clock_mins: Math.round(num('bc-clock') * 60), snipe_mins: num('bc-snipe'), reset_mins: num('bc-reset'), ends: new Date(c).toISOString() }, 'Live bidding is open. Every team\'s management got a notification.'); await loadBidding(); rerender(); };
    var en = $('bc-endnow'); if (en) en.onclick = async function () { if (!sure(en, 'Tap again: no more first bids')) return; await run(B, 'auction_end_now', { wid: cur.id }, 'First bids are closed. Running clocks still finish.'); await loadBidding(); rerender(); };
    var fi = $('bc-finish'); if (fi) fi.onclick = async function () { if (!sure(fi, 'Tap again: sign every leader now')) return; await run(B, 'auction_finish_test', { wid: cur.id }, function (n) { return n + ' player' + (n === 1 ? '' : 's') + ' signed to the leading team.'; }); await loadBidding(); rerender(); };
    var cl = $('bc-closew'); if (cl) cl.onclick = async function () { if (!sure(cl)) return; await run(B, 'close_bid_window', { wid: cur.id }, 'Closed. No new bids; process when you\'re ready.'); await loadBidding(); rerender(); };
    var pr = $('bc-process'); if (pr) pr.onclick = async function () { if (!sure(pr, 'Tap again: sign the winning bids')) return; await run(B, 'process_bids', { wid: cur.id }, function (n) { return 'Processed: ' + n + ' player' + (n === 1 ? '' : 's') + ' signed. Teams were notified.'; }); await loadBidding(); rerender(); };
  }

  // ---------------- Trade review ----------------
  var T = { trades: [], items: [], teams: { by: {} }, show: 'open' };
  async function loadTrades() {
    var dd=await sb.rpc('uhl_compliance_view',{sid:U.staff.season});T.compliance=dd.data||{};
    T.teams = await teamsMap(U.staff.season);
    var t = await sb.from('trades').select('*').eq('season_id', U.staff.season).order('created_at', { ascending: false }).limit(100);
    T.trades = t.data || []; T.items = [];
    var ids = T.trades.map(function (x) { return x.id; });
    if (ids.length) { var i = await sb.from('trade_items').select('*, profiles(id, gamertag, avatar_url, primary_pos, discord_name), draft_picks(round, pick, overall)').in('trade_id', ids); T.items = i.data || []; }
  }
  function tradeSides(tr, items, by) {
    var side = function (tid) { var its = items.filter(function (i) { return i.trade_id === tr.id && i.from_team === tid; });
      return '<div class="tr-side"><span class="tr-h">' + logo((by[tid] || {}).name, 20) + esc((by[tid] || {}).name || '') + ' send</span>' + (its.length ? its.map(function (i) { return '<span class="tr-it">' + (i.user_id ? esc(window.UHLLive.displayName(i.profiles,i.user_id,true)) + ' <small>' + esc((i.profiles || {}).primary_pos || '') + '</small>' : 'Round ' + (i.draft_picks || {}).round + ' pick <small>' + (i.draft_picks || {}).overall + ' overall</small>') + '</span>'; }).join('') : '<span class="ua-fine">Nothing</span>') + '</div>'; };
    return '<div class="tr-sides">' + side(tr.from_team) + '<span class="tr-x" aria-hidden="true">⇄</span>' + side(tr.to_team) + '</div>';
  }
  var TSTAT = { proposed: 'Waiting on the other team', accepted: 'Waiting on staff', completed: 'Completed', declined: 'Declined', cancelled: 'Cancelled', vetoed: 'Not approved' };
  function renderTrades(el, rerender) {
    var by = T.teams.by, lead = isLead();
    var list = T.trades.filter(function (t) { return T.show === 'all' || (T.show === 'open' ? (t.status === 'accepted' || t.status === 'proposed') : t.status === T.show); });
    el.innerHTML = flash(T) + '<section class="ua-card"><div class="ua-status"><h2>' + T.trades.filter(function (t) { return t.status === 'accepted'; }).length + ' waiting on staff</h2><select id="tr-show" style="margin-left:auto;width:auto" aria-label="Show">' + [['open', 'Open'], ['completed', 'Completed'], ['all', 'Everything']].map(function (o) { return '<option value="' + o[0] + '"' + (T.show === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<p class="ua-sub" style="margin:0">Trades come from the Manager hub. When staff approval is on (League settings), accepted trades wait here; approval and processing are separate for main UHL.</p></section>' +
      (list.length ? list.map(function (tr) {
        return '<section class="ua-card tr-card"><div class="ua-status"><strong>' + esc((by[tr.from_team] || {}).abbr || '') + ' ⇄ ' + esc((by[tr.to_team] || {}).abbr || '') + '</strong><span class="ua-badge' + (tr.status === 'completed' ? '' : ' off') + '">' + esc(tr.approved_for_processing&&tr.status==='accepted'?'Pending processing':TSTAT[tr.status] || tr.status).toUpperCase() + '</span><span class="ua-fine" style="margin-left:auto">' + when(tr.created_at) + '</span></div>' + tradeSides(tr, T.items, by) +
          (tr.note ? '<p class="ua-fine" style="margin:0">Note: ' + esc(tr.note) + '</p>' : '') + (tr.review_note ? '<p class="ua-fine" style="margin:0">Staff: ' + esc(tr.review_note) + '</p>' : '') +
          (lead && tr.status === 'accepted' && !tr.approved_for_processing ? '<div class="ua-actions"><input type="text" data-tnote="' + tr.id + '" placeholder="Note to both teams (optional)" style="flex:1;min-width:200px"><button class="ua-btn" type="button" data-tok="' + tr.id + '">Approve</button><button class="ua-btn ghost" type="button" data-tno="' + tr.id + '">Veto</button></div>' : '') +
          (lead&&tr.status==='accepted'&&tr.approved_for_processing?'<div class="ua-actions"><button class="ua-btn" type="button" data-tprocess="'+tr.id+'"'+((T.compliance.deadlines||{}).trade_open?'':' disabled')+'>Process approved trade</button><span class="ua-fine">'+((T.compliance.deadlines||{}).trade_open?'Processing window open':'Processing window closed')+'</span></div>':'')+
          ((tr.status === 'proposed' || tr.status === 'accepted') ? '<div class="ua-actions"><button class="ua-btn ghost small" type="button" data-tcan="' + tr.id + '">Cancel this trade</button></div>' : '') + '</section>';
      }).join('') : '<section class="ua-card"><p class="ua-sub" style="margin:0">Nothing here.</p></section>');
    $('tr-show').onchange = function () { T.show = this.value; rerender(); };
    el.querySelectorAll('[data-tok],[data-tno]').forEach(function (b) { b.onclick = async function () { var ok = b.hasAttribute('data-tok'), id = Number(b.getAttribute(ok ? 'data-tok' : 'data-tno')); if (!sure(b, ok ? 'Tap again to approve' : 'Tap again to veto')) return; await run(T, 'review_trade', { trid: id, approve: ok, why: (el.querySelector('[data-tnote="' + id + '"]') || {}).value || null }, ok ? 'Approved. Main UHL trades wait for the processing window.' : 'Vetoed. Both teams were told.'); await loadTrades(); rerender(); }; });
    el.querySelectorAll('[data-tprocess]').forEach(function(b){b.onclick=async function(){if(!sure(b,'Tap to process trade'))return;await run(T,'uhl_process_trade',{trid:Number(b.dataset.tprocess)},'Trade processed.');await loadTrades();rerender();};});
    el.querySelectorAll('[data-tcan]').forEach(function (b) { b.onclick = async function () { if (!sure(b)) return; await run(T, 'cancel_trade', { trid: Number(b.getAttribute('data-tcan')) }, 'Cancelled.'); await loadTrades(); rerender(); }; });
  }

  // ---------------- Roster requests ----------------
  var R = { rows: [], teams: { by: {} } };
  var RK = { release: 'Release from camp to free agency', ir: 'Injured reserve', activate: 'Activate', camp: 'Send to training camp (through waivers)', other: 'Other' };
  async function loadReqs() {
    R.teams = await teamsMap(U.staff.season);
    var ids = R.teams.list.map(function (t) { return t.id; }); R.rows = [];
    if (ids.length) { var r = await sb.from('roster_requests').select('*, profiles!roster_requests_user_id_fkey(id, gamertag, avatar_url, primary_pos, platform, discord_name)').in('team_id', ids).order('created_at', { ascending: false }).limit(100); R.rows = r.data || []; }
  }
  function renderReqs(el, rerender) {
    var by = R.teams.by, open = R.rows.filter(function (r) { return r.status === 'pending'; }), done = R.rows.filter(function (r) { return r.status !== 'pending'; });
    el.innerHTML = flash(R) + '<section class="ua-card"><h2>' + open.length + ' waiting</h2><p class="ua-sub" style="margin-top:-10px">Team management asks here to release a player, use IR, activate, or move someone to camp. Approving makes the change and logs it.</p>' +
      (open.length ? open.map(function (q) { var t = by[q.team_id] || {}; return '<div class="ua-hrow rq-row">' + person(q.profiles) + '<span class="ds-what"><strong>' + logo(t.name, 16) + ' ' + esc(t.abbr || '') + ': ' + esc(RK[q.kind] || q.kind) + '</strong>' + (q.note ? '<small>' + esc(q.note) + '</small>' : '') + '<small>' + when(q.created_at) + '</small></span><span class="rq-act"><input type="text" data-rnote="' + q.id + '" placeholder="Note (optional)"><button class="ua-btn small" type="button" data-rok="' + q.id + '">Approve</button><button class="ua-btn ghost small" type="button" data-rno="' + q.id + '">Decline</button></span></div>'; }).join('') : '<p class="ua-fine">Nothing waiting.</p>') + '</section>' +
      (done.length ? '<section class="ua-card"><h2>Recent decisions</h2>' + done.slice(0, 30).map(function (q) { var t = by[q.team_id] || {}; return '<div class="ss-log"><span>' + esc(t.abbr || '') + ' · ' + esc(window.UHLLive.displayName(q.profiles,q.user_id,true)) + ' · ' + esc(RK[q.kind] || q.kind) + ' · ' + q.status + '</span><small>' + when(q.reviewed_at || q.created_at) + '</small></div>'; }).join('') + '</section>' : '');
    el.querySelectorAll('[data-rok],[data-rno]').forEach(function (b) { b.onclick = async function () { var ok = b.hasAttribute('data-rok'), id = Number(b.getAttribute(ok ? 'data-rok' : 'data-rno')); if (ok && !sure(b, 'Tap to confirm')) return; await run(R, 'review_roster_request', { rid: id, approve: ok, why: (el.querySelector('[data-rnote="' + id + '"]') || {}).value || null }, ok ? 'Approved and done.' : 'Declined. The team was told.'); await loadReqs(); rerender(); }; });
  }

  // ---------------- Waivers ----------------
  var W = { rows: [], order: [], teams: { list: [], by: {} } };
  async function loadWaivers() {
    W.teams = await teamsMap(U.staff.season);
    var r = await sb.from('waivers').select('*, profiles(id, gamertag, avatar_url, primary_pos, platform, discord_name)').eq('season_id', U.staff.season).order('placed_at', { ascending: false }).limit(60);
    W.rows = r.data || [];
    var ids = W.rows.filter(function (w) { return w.status === 'on'; }).map(function (w) { return w.id; }); W.claims = [];
    if (ids.length) { var c = await sb.from('waiver_claims').select('waiver_id, team_id').in('waiver_id', ids); W.claims = c.data || []; }
    var o = await sb.rpc('waiver_order', { sid: U.staff.season }); W.order = o.data || [];
  }
  function renderWaivers(el, rerender) {
    var by = W.teams.by, lead = isLead(), open = W.rows.filter(function (w) { return w.status === 'on'; }), done = W.rows.filter(function (w) { return w.status !== 'on'; });
    var due = open.filter(function (w) { return new Date(w.expires_at) <= Date.now(); }).length;
    var seasonRow = (U.staff.seasons || []).filter(function (x) { return x.id === U.staff.season; })[0] || {}, early = seasonRow.is_test || (seasonRow.league && seasonRow.league !== 'nhl');
    el.innerHTML = flash(W) + '<section class="ua-card"><div class="ua-status"><h2>' + open.length + ' on waivers</h2><span class="ua-fine" style="margin-left:auto">' + due + ' ready to process</span></div>' +
      '<p class="ua-sub" style="margin:0">Players moving from a roster to training camp sit here for 24 hours first (turn it off in League settings). Processing gives each player to the claiming team highest in priority with roster room; unclaimed players go to their own team\'s training camp.</p>' +
      '<div class="ua-actions"><button class="ua-btn" type="button" id="wv-proc"' + (due ? '' : ' disabled') + '>Process ' + due + ' ready</button>' + (early ? '<button class="ua-btn ghost" type="button" id="wv-all"' + (open.length ? '' : ' disabled') + '>' + (seasonRow.is_test ? 'Test season: process all now' : 'Process all now') + '</button>' : '') + '</div>' + (early ? '' : '<p class="ua-fine" style="margin:0">NHL waivers always run the full claim period, so players are processed once their 24 hours are up.</p>') +
      (open.length ? open.map(function (w) { var cl = W.claims.filter(function (c) { return c.waiver_id === w.id; }).map(function (c) { return (by[c.team_id] || {}).abbr; });
        return '<div class="ua-hrow">' + person(w.profiles) + '<span class="ds-what"><strong>From ' + esc((by[w.from_team] || {}).abbr || '?') + (w.contract_amount != null ? ' · ' + short(w.contract_amount) : '') + '</strong><small>' + (cl.length ? 'Claims: ' + esc(cl.join(', ')) : 'No claims yet') + ' · window ' + (new Date(w.expires_at) > Date.now() ? 'closes ' + when(w.expires_at) : 'closed') + '</small></span>' + (lead ? '<button class="ua-btn ghost small" type="button" data-wcan="' + w.id + '">Cancel, return to team</button>' : '') + '</div>'; }).join('') : '') + '</section>' +
      '<section class="ua-card"><h2>Waiver priority</h2><p class="ua-sub" style="margin-top:-10px">Top claims first. A team that wins a claim drops to the bottom.</p><ol class="dc-order">' + W.order.map(function (id, i) { var t = by[id] || {}; return '<li>' + logo(t.name, 22) + '<span>' + esc(t.name || '') + '</span>' + (lead ? '<button type="button" class="ua-btn ghost small" data-wup="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">↑</button><button type="button" class="ua-btn ghost small" data-wdn="' + i + '"' + (i === W.order.length - 1 ? ' disabled' : '') + ' aria-label="Move down">↓</button>' : '') + '</li>'; }).join('') + '</ol>' + (lead ? '<div class="ua-actions"><button class="ua-btn" type="button" id="wv-order">Save priority</button></div>' : '') + '</section>' +
      (done.length ? '<section class="ua-card"><h2>Processed</h2>' + done.slice(0, 30).map(function (w) { return '<div class="ss-log"><span>' + esc(window.UHLLive.displayName(w.profiles,w.user_id,true)) + ' · ' + (w.status === 'claimed' ? 'claimed by ' + esc((by[w.claimed_by] || {}).abbr || '') : w.status) + '</span><small>' + when(w.processed_at || w.placed_at) + '</small></div>'; }).join('') + '</section>' : '');
    var pr = $('wv-proc'); if (pr) pr.onclick = async function () { await run(W, 'process_waivers', { sid: U.staff.season, all_now: false }, function (n) { return n + ' processed.'; }); await loadWaivers(); rerender(); };
    var pa = $('wv-all'); if (pa) pa.onclick = async function () { if (!sure(pa, 'Tap again: process even if the 24 hours aren\'t up')) return; await run(W, 'process_waivers', { sid: U.staff.season, all_now: true }, function (n) { return n + ' processed.'; }); await loadWaivers(); rerender(); };
    el.querySelectorAll('[data-wcan]').forEach(function (b) { b.onclick = async function () { if (!sure(b)) return; await run(W, 'cancel_waiver', { wid: Number(b.getAttribute('data-wcan')) }, 'Cancelled. They\'re back on their team.'); await loadWaivers(); rerender(); }; });
    el.querySelectorAll('[data-wup]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-wup')); W.order.splice(i - 1, 0, W.order.splice(i, 1)[0]); rerender(); }; });
    el.querySelectorAll('[data-wdn]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-wdn')); W.order.splice(i + 1, 0, W.order.splice(i, 1)[0]); rerender(); }; });
    var so = $('wv-order'); if (so) so.onclick = async function () { await run(W, 'set_waiver_order', { sid: U.staff.season, team_order: W.order }, 'Waiver priority saved.'); await loadWaivers(); rerender(); };
  }

  // ---------------- Transactions log (staff see everything, published or not) ----------------
  var X = { rows: [], kind: '', q: '' };
  async function loadTx() { var r = await sb.from('league_log').select('*').eq('season_id', U.staff.season).order('created_at', { ascending: false }).limit(500); X.rows = r.data || []; }
  function renderTx(el, rerender) {
    var kinds = ['roster', 'contract', 'management', 'draft', 'bid', 'trade', 'waiver', 'discipline', 'offer'];
    var list = X.rows.filter(function (r) { return (!X.kind || r.kind === X.kind) && (!X.q || r.detail.toLowerCase().indexOf(X.q.toLowerCase()) >= 0); });
    el.innerHTML = '<section class="ua-card"><div class="ua-filters"><input type="text" id="tx-q" placeholder="Search player or team" value="' + esc(X.q) + '" aria-label="Search"><select id="tx-k" aria-label="Type"><option value="">Everything</option>' + kinds.map(function (k) { return '<option value="' + k + '"' + (X.kind === k ? ' selected' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + '</option>'; }).join('') + '</select></div>' +
      '<p class="ua-fine" style="margin:0">' + list.length + ' entries in ' + esc(seasonName()) + '. The public Transactions page shows roster, contract, management, draft, bid and trade moves once the season is published.</p>' +
      (list.length ? list.map(function (r) { return '<div class="ss-log"><span><b class="tx-k">' + esc(r.kind.toUpperCase()) + '</b> ' + esc(r.detail) + '</span><small>' + when(r.created_at) + '</small></div>'; }).join('') : '<p class="ua-fine">Nothing logged yet.</p>') + '</section>';
    var q = $('tx-q'), tm; q.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { X.q = q.value; var pos = q.selectionStart; rerender(); var n = $('tx-q'); n.focus(); n.setSelectionRange(pos, pos); }, 200); };
    $('tx-k').onchange = function () { X.kind = this.value; rerender(); };
  }

  // Counts for the sidebar and overview
  var C = { trades: 0, rreq: 0 };
  async function loadCounts(sidebarOnly) {
    if (SUPPORT.indexOf(U.role) < 0 || !U.staff.season) return;
    var tm = await teamsMap(U.staff.season), ids = tm.list.map(function (t) { return t.id; });
    var a = await sb.from('trades').select('id').eq('season_id', U.staff.season).eq('status', 'accepted');
    C.trades = (a.data || []).length; C.rreq = 0;
    if (ids.length) { var b = await sb.from('roster_requests').select('id').in('team_id', ids).eq('status', 'pending'); C.rreq = (b.data || []).length; }
    if (sidebarOnly === true && window.UHLStaffSidebarRefresh) window.UHLStaffSidebarRefresh(); else if (window.UHLStaffRefresh) window.UHLStaffRefresh();
  }
  window.UHLStaffOpsCounts = loadCounts;
  window.UHLStaffCountsOps = function () { return { trades: C.trades, rosterreq: C.rreq }; };
  if (U.ready) U.ready.then(function () { if (U.page() === 'admin.html' && U.role) loadCounts(); });


  var CO={data:null,usage:null,team:null,week:null,roster:[],err:'',msg:''};
  var CF=[['roster_min','Minimum active roster'],['ir_max','Maximum IR players'],['ir_weeks','Regular season IR weeks per player'],['weekly_min','Weekly roster minimum games'],['weekly_max','Weekly roster maximum games'],['ecu_max','Weekly ECU maximum games'],['bid_buffer','Bidding overage allowance ($)'],['owner_salary','Owner salary ($)'],['gm_salary','GM salary ($)'],['agm_salary','AGM salary ($)'],['trade_weeks_remaining','Trade deadline: weeks remaining'],['waiver_weeks_remaining','Waiver deadline: weeks remaining']];
  function cm(v){return v==null?'Not set':'$'+Number(v).toLocaleString('en-CA');}
  function ct(head,rows){return '<div class="lg-tw"><table class="lg-table"><thead><tr>'+head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+r.map(function(x){return '<td>'+esc(x==null?'—':String(x))+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
  async function loadCompliance(){
    var r=await sb.rpc('uhl_compliance_view',{sid:U.staff.season});CO.data=r.data||null;if(r.error)CO.err=r.error.message;var d=CO.data||{};
    if(!d.enabled)return;
    var ts=d.teams||[],ws=d.weeks||[];
    if(!ts.some(function(t){return t.id===CO.team;}))CO.team=ts.length?ts[0].id:null;
    if(!ws.some(function(w){return w.week===CO.week;})){var w=ws.find(function(w){return Date.parse(w.ends_at)>=Date.now();})||ws[ws.length-1];CO.week=w?w.week:null;}
    CO.usage=null;CO.roster=[];
    if(CO.team!=null){var rr=await sb.from('roster_spots').select('user_id,status,profiles(id,gamertag,discord_name)').eq('team_id',CO.team);CO.roster=rr.data||[];}
    if(CO.team!=null&&CO.week!=null){var u=await sb.rpc('uhl_usage',{sid:U.staff.season,tid:CO.team,wk:CO.week});CO.usage=u.data;if(u.error)CO.err=u.error.message;}
  }
  function renderCompliance(el,rerender){
    var d=CO.data||{},c=d.config||{},ds=d.deadlines||{};
    if(!d.enabled){el.innerHTML=flash(CO)+'<section class="ua-card"><h2>Roster compliance</h2><p>This tool is for the main NHL league.</p></section>';return;}
    var teams=d.teams||[],lead=isLead(),weekRows=(CO.usage||{}).rows||[];
    function dt(x){return x?when(x):'Schedule not generated';}
    function state(t){var v=[];if(t.active<c.roster_min)v.push('Below minimum');if(t.active>d.roster_max)v.push('Over roster');if(d.salary_cap!=null&&t.cap>d.salary_cap)v.push('Over cap');if(t.ir>c.ir_max)v.push('Over IR limit');return v.length?v.join(' · '):'Compliant';}
    var h=flash(CO)+'<section class="ua-card"><h2>Regular season roster compliance</h2><p class="ua-sub">Active contracts only. Temporary overages permitted; teams must comply at game time.</p>';
    h+=ct(['Team','Active','IR','TC','Waived','Cap hit','Cap space','Bids committed','Status'],teams.map(function(t){return [t.name,t.active+' / '+d.roster_max,t.ir+' / '+c.ir_max,t.camp,t.waived,cm(t.cap),d.salary_cap==null?'Unlimited':cm(d.salary_cap-t.cap),cm(t.commitments),state(t)];}))+'</section>';
    h+='<section class="ua-card"><h2>Transaction windows · Eastern time</h2>'+ct(['Deadline','Time'],[['Trade processing',ds.trade_open?'OPEN':'CLOSED'],['Final trade cutoff',dt(ds.trade_deadline)],['Regular waiver submissions',dt(ds.regular_waiver_submit)],['Final regular claims',dt(ds.regular_waiver_resolve)],['Conditional submissions',dt(ds.conditional_submit)],['Final roster lock',dt(ds.roster_lock)]])+'</section>';
    if(lead){
      h+='<section class="ua-card"><h2>Compliance settings</h2><form id="co-config" class="ua-appform"><div class="ua-grid">';
      h+=CF.map(function(f){return '<label>'+esc(f[1])+'<input type="number" name="'+f[0]+'" min="0" required value="'+esc(c[f[0]])+'"></label>';}).join('');
      h+='<label>Maximum active roster<input type="number" name="roster_max" min="6" max="30" required value="'+esc(d.roster_max)+'"></label><label>Salary cap ($, blank = no cap)<input type="number" name="cap" min="0" value="'+esc(d.salary_cap==null?'':d.salary_cap)+'"></label>';
      h+='<label>Trade and lock cutoff (ET)<input type="time" name="trade_cutoff" required value="'+esc(String(c.trade_cutoff).slice(0,5))+'"></label><label>Conditional submission cutoff (ET)<input type="time" name="conditional_submit" required value="'+esc(String(c.conditional_submit).slice(0,5))+'"></label></div><button class="ua-btn" type="submit">Save compliance rules</button></form></section>';
    }
    h+='<section class="ua-card"><h2>IR approval queue</h2><p class="ua-sub">Private evidence. Approve before the first game of the week. IR automatically expires at noon ET the day after the final scheduled game of the approved period. The button below is a manual fallback.</p><button type="button" class="ua-btn" id="co-expire">Process expired IR periods (fallback)</button>';
    (d.ir||[]).forEach(function(q){
      h+='<div class="ss-log"><span><strong>'+esc(q.player_name)+'</strong> · '+esc(q.status)+' · '+q.weeks+' week(s) · '+esc(dt(q.starts_at))+' to '+esc(dt(q.ends_at))+(q.replacement_name?' · Replacement: '+esc(q.replacement_name):'')+'</span></div>';
      h+='<p class="ua-fine" style="white-space:pre-wrap">Reason: '+esc(q.reason||'')+' · Evidence: '+esc(q.evidence||'')+'</p>';
      if(q.status==='pending')h+='<div class="ua-actions"><input type="text" data-co-note="'+q.id+'" placeholder="Decision note"><button class="ua-btn" type="button" data-co-approve="'+q.id+'">Approve</button><button class="ua-btn ghost" type="button" data-co-decline="'+q.id+'">Decline</button></div>';
    });
    h+='</section><section class="ua-card"><h2>Weekly player usage</h2><div class="ua-grid"><label>Team<select id="co-team">'+teams.map(function(t){return '<option value="'+t.id+'"'+(t.id===CO.team?' selected':'')+'>'+esc(t.name)+'</option>';}).join('')+'</select></label><label>Week<select id="co-week">'+(d.weeks||[]).map(function(w){return '<option value="'+w.week+'"'+(w.week===CO.week?' selected':'')+'>Week '+w.week+'</option>';}).join('')+'</select></label></div>';
    h+=ct(['Player','Status','Played','Upcoming','Projected','Season GP','Review'],weekRows.map(function(r){var n=r.played+r.upcoming;return [r.name,r.status,r.played,r.upcoming,n+' / '+r.max,r.season_gp,n>r.max?'Over maximum':r.exempt?'Minimum exempt':n<r.min?((CO.usage||{}).complete?'Below minimum':'Projected below minimum'):'OK'];}))+'</section>';
    if(lead&&CO.roster.length){
      h+='<section class="ua-card"><h2>Audited roster override</h2><p class="ua-sub">Manual exceptions only.</p><form id="co-override" class="ua-appform"><label>Player<select name="player">';
      h+=CO.roster.map(function(r){return '<option value="'+esc(r.user_id)+'">'+esc(window.UHLLive.displayName(r.profiles,r.user_id,true))+' · '+esc(r.status)+'</option>';}).join('');
      h+='</select></label><label>New status<select name="status"><option value="active">Active</option><option value="camp">Training camp</option></select></label><label>Reason<input name="reason" required minlength="3"></label><button class="ua-btn" type="submit">Apply audited override</button></form></section>';
    }
    h+='<section class="ua-card"><h2>Game compliance snapshots</h2><p class="ua-sub">Capture finalized regular season games using roster history at puck drop. Pre-installation history is unavailable.</p><button class="ua-btn" type="button" id="co-capture">Capture finalized games</button>';
    h+=ct(['Game','Team','At','Active','Cap','Violations'],(d.snapshots||[]).map(function(x){var v=x.data||{};return [x.game_id,x.name,dt(x.as_of),v.known?v.active:'Unknown',v.known?cm(v.cap):'Unknown',(v.violations||[]).concat((v.player_violations||[]).map(function(p){return p.name+': '+p.reason;})).join('; ')||'None'];}))+'</section>';
    h+='<section class="ua-card"><h2>Audit history</h2>'+ct(['When','Action','Reason'],(d.audit||[]).map(function(a){return [dt(a.created_at),a.action,a.reason];}))+'</section>';
    el.innerHTML=h;
    async function action(fn,args,msg){await run(CO,fn,args,msg);await loadCompliance();rerender();}
    var form=el.querySelector('#co-config');if(form)form.onsubmit=function(e){e.preventDefault();var a=form.elements,p={};CF.forEach(function(f){p[f[0]]=Number(a[f[0]].value);});p.trade_cutoff=a.trade_cutoff.value;p.conditional_submit=a.conditional_submit.value;action('uhl_save_compliance',{sid:U.staff.season,p:p,p_roster_max:Number(a.roster_max.value),p_cap:a.cap.value===''?null:Number(a.cap.value)},'Compliance settings saved.');};
    var ov=el.querySelector('#co-override');if(ov)ov.onsubmit=function(e){e.preventDefault();if(!confirm('Apply this documented override?'))return;action('uhl_override_roster',{tid:CO.team,uid:ov.elements.player.value,p_status:ov.elements.status.value,p_reason:ov.elements.reason.value},'Override recorded.');};
    el.querySelector('#co-expire').onclick=function(){action('uhl_ir_expire',{sid:U.staff.season},function(n){return n+' IR periods processed.';});};
    el.querySelector('#co-capture').onclick=function(){action('uhl_capture_games',{sid:U.staff.season},function(n){return n+' finalized games reviewed.';});};
    el.querySelectorAll('[data-co-approve],[data-co-decline]').forEach(function(b){b.onclick=function(){var ok=b.hasAttribute('data-co-approve'),id=Number(ok?b.dataset.coApprove:b.dataset.coDecline);if(!confirm(ok?'Approve IR and apply replacement?':'Decline this request?'))return;action('uhl_ir_review',{rid:id,approve:ok,p_note:el.querySelector('[data-co-note="'+id+'"]').value},ok?'IR approved.':'IR declined.');};});
    el.querySelector('#co-team').onchange=async function(){CO.team=Number(this.value);await loadCompliance();rerender();};
    el.querySelector('#co-week').onchange=async function(){CO.week=Number(this.value);await loadCompliance();rerender();};
  }

  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    {id:'compliancec',label:'Roster compliance',roles:SUPPORT,load:loadCompliance,render:renderCompliance},
    { id: 'draftcc', label: 'Draft control', roles: SUPPORT, load: loadDraft, render: renderDraft },
    { id: 'bidc', label: 'Bidding control', roles: SUPPORT, load: loadBidding, render: renderBidding },
    { id: 'tradesc', label: 'Trade review', roles: SUPPORT, load: async function () { await loadTrades(); C.trades = T.trades.filter(function (t) { return t.status === 'accepted'; }).length; }, render: renderTrades },
    { id: 'rreqc', label: 'Roster requests', roles: SUPPORT, load: async function () { await loadReqs(); C.rreq = R.rows.filter(function (r) { return r.status === 'pending'; }).length; }, render: renderReqs },
    { id: 'waiverc', label: 'Waivers', roles: SUPPORT, load: loadWaivers, render: renderWaivers },
    { id: 'txc', label: 'Transactions', roles: SUPPORT, load: loadTx, render: renderTx }
  ]);
})();
