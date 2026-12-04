/* UHL live bidding: an open ascending auction per player.
   One board, used on the public Bidding page (bidding.html) and in the Manager hub's Bidding tab.
   Cards show the current bid and the player's clock; tapping one shows the bid history (amounts and times,
   never teams) and a short career snapshot. In the Manager hub the board adds your team's money and Bid buttons. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;
  var B = { q: '', pos: '', sort: 'ending', show: 'all', open: null, hist: null, timer: null, poll: null };
  var POS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];

  function money(n) { if (n == null) return '–'; n = Number(n); return n >= 1e6 ? '$' + (Math.round(n / 1e4) / 100).toString().replace(/\.?0+$/, '') + 'M' : '$' + Math.round(n / 1000) + 'K'; }
  function full(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }
  function logo(name, px) { return window.UHLLogo && name ? '<span class="lg-logo" aria-hidden="true">' + window.UHLLogo(name, px || 20) + '</span>' : ''; }
  function when(d) { return window.UHLTime ? new Date(d).toLocaleDateString(undefined, { timeZone: window.UHLTime.zone(), weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + window.UHLTime.time(d) : new Date(d).toLocaleString(); }
  function left(d) {
    var ms = Date.parse(d) - Date.now(); if (ms <= 0) return '0:00';
    var s = Math.floor(ms / 1000), dd = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return dd ? dd + 'd ' + h + 'h' : h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + ':' + String(sec).padStart(2, '0');
  }
  function ago(d) { var s = (Date.now() - Date.parse(d)) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; }
  function initials(n) { return String(n || '?').replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase() || '?'; }
  function face(p, px) { return p.avatar_url ? '<img class="bd-av" src="' + esc(p.avatar_url) + '" alt="" style="width:' + px + 'px;height:' + px + 'px">' : '<span class="bd-av" style="width:' + px + 'px;height:' + px + 'px;font-size:' + Math.round(px * .36) + 'px">' + esc(initials(p.name)) + '</span>'; }

  // ---------- data ----------
  async function latestWindow(sid) {
    var r = await sb.from('bid_windows').select('*').eq('season_id', sid).eq('live', true).order('id', { ascending: false }).limit(1);
    return (r.data || [])[0] || null;
  }
  async function load(ctx) {
    var r = await sb.rpc('auction_board', { wid: ctx.window.id, p_team: ctx.team || null });
    if (r.error) throw Error(r.error.message);
    ctx.board = r.data; ctx.window = r.data.window; ctx.skew = Date.parse(r.data.now) - Date.now();
    if (ctx.team) { var t = await sb.rpc('auction_team', { wid: ctx.window.id, tid: ctx.team }); ctx.money = t.data || null; }
  }
  function rows(ctx) {
    var b = ctx.board || { lots: [], pool: [] };
    return b.lots.map(function (l) { return Object.assign({ lot: true }, l); }).concat(b.pool.map(function (p) { return Object.assign({ lot: false, amount: null, bids: 0, status: 'open' }, p); }));
  }
  function nextBid(ctx, r) { var w = ctx.window; return r.lot ? r.amount + w.increment : w.min_bid; }

  // ---------- render ----------
  function card(ctx, r) {
    var live = r.lot && r.status === 'live', soon = live && Date.parse(r.ends_at) - Date.now() < (ctx.window.snipe_minutes || 15) * 60000;
    var tag = r.status === 'signed' ? '<span class="bd-chip done">SIGNED</span>' : r.status === 'void' ? '<span class="bd-chip">ENDED</span>' : live ? '<span class="bd-chip live' + (soon ? ' hot' : '') + '" data-left="' + esc(r.ends_at) + '">' + left(r.ends_at) + '</span>' : '<span class="bd-chip">NO BIDS</span>';
    var mine = r.mine === 'leading' ? '<span class="bd-mine ok">You\'re leading</span>' : r.mine === 'outbid' && live ? '<span class="bd-mine bad">Outbid</span>' : '';
    var price = r.status === 'signed' ? '<b>' + money(r.amount) + '</b><small>' + logo(r.signed_team && r.signed_team.name, 16) + esc((r.signed_team || {}).abbr || '') + '</small>' : r.lot ? '<b>' + money(r.amount) + '</b><small>' + r.bids + ' bid' + (r.bids === 1 ? '' : 's') + '</small>' : '<b class="none">No Bids</b><small>Opens at ' + money(ctx.window.min_bid) + '</small>';
    var act = '';
    if (ctx.team && (live || (!r.lot && ctx.firstOpen))) {
      act = r.mine === 'leading' ? '' : '<button type="button" class="ua-btn small" data-bid="' + r.user_id + '" data-amt="' + nextBid(ctx, r) + '">Bid ' + money(nextBid(ctx, r)) + '</button>';
    }
    return '<article class="bd-card' + (r.mine === 'leading' ? ' lead' : r.mine === 'outbid' && live ? ' out' : '') + (r.status === 'signed' ? ' signed' : '') + '"><button type="button" class="bd-open" data-open="' + r.user_id + '" aria-label="' + esc(r.name) + ': bid history and career">' + face(r, 40) +
      '<span class="bd-nm"><b>' + esc(r.name) + '</b><small>' + esc(r.pos || '?') + ((r.secondary || []).length ? ' · ' + esc((r.secondary || []).join(' ')) : '') + (r.platform ? ' · ' + (r.platform === 'xbox' ? 'Xbox' : 'PS') : '') + '</small></span>' + tag + '</button>' +
      '<div class="bd-price">' + price + mine + '</div>' + (act ? '<div class="bd-act">' + act + '</div>' : '') + '</article>';
  }
  function filtered(ctx) {
    var list = rows(ctx).filter(function (r) {
      if (B.q && String(r.name || '').toLowerCase().indexOf(B.q.toLowerCase()) < 0) return false;
      if (B.pos && r.pos !== B.pos && (r.secondary || []).indexOf(B.pos) < 0) return false;
      if (B.show === 'bids') return r.lot && r.status === 'live';
      if (B.show === 'none') return !r.lot;
      if (B.show === 'signed') return r.status === 'signed';
      if (B.show === 'mine') return !!r.mine;
      return true;
    });
    var by = {
      ending: function (a, b) { var x = a.status === 'live' ? Date.parse(a.ends_at) : Infinity, y = b.status === 'live' ? Date.parse(b.ends_at) : Infinity; return x - y || (b.amount || 0) - (a.amount || 0); },
      bid: function (a, b) { return (b.amount || 0) - (a.amount || 0); },
      recent: function (a, b) { return (b.last_bid_at ? Date.parse(b.last_bid_at) : 0) - (a.last_bid_at ? Date.parse(a.last_bid_at) : 0); },
      name: function (a, b) { return String(a.name).localeCompare(String(b.name)); },
      pos: function (a, b) { return POS.indexOf(a.pos) - POS.indexOf(b.pos) || String(a.name).localeCompare(String(b.name)); }
    };
    return list.sort(function (a, b) { return by[B.sort](a, b) || String(a.name).localeCompare(String(b.name)); });
  }
  function moneyBar(ctx) {
    var m = ctx.money; if (!m) return '';
    var cap = m.cap == null ? null : Number(m.cap) + Number(m.buffer);
    var items = [['ON ROSTER', full(m.roster_cap), m.roster_count + ' players'], ['LEADING BIDS', full(m.leading), m.leading_count + ' player' + (m.leading_count === 1 ? '' : 's')], ['COMMITTED', full(Number(m.roster_cap) + Number(m.leading)), cap ? 'of ' + full(cap) + ' (cap + ' + money(m.buffer) + ')' : 'no cap set'], ['OPEN SALARY', cap ? full(m.room) : '–', m.roster_max ? (function (n) { return n + ' roster spot' + (n === 1 ? '' : 's') + ' left'; })(m.roster_max - m.roster_count - m.leading_count) : '']];
    var mine = rows(ctx).filter(function (r) { return r.mine && r.status === 'live'; });
    return '<div class="bd-money">' + items.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('') + '</div>' +
      (mine.length ? '<div class="bd-minelist"><span class="ua-lbl">YOUR BIDS</span>' + mine.map(function (r) { return '<button type="button" class="bd-mrow' + (r.mine === 'leading' ? ' ok' : ' bad') + '" data-open="' + r.user_id + '"><b>' + esc(r.name) + '</b><span>' + money(r.amount) + '</span><em>' + (r.mine === 'leading' ? 'Leading' : 'Outbid') + '</em><i data-left="' + esc(r.ends_at) + '">' + left(r.ends_at) + '</i></button>'; }).join('') + '</div>' : '') +
      '<details class="bd-roster"><summary>Current roster (' + m.roster.length + ')</summary>' + m.roster.map(function (p) { return '<div class="bd-rr"><b>' + esc(p.name) + '</b><span>' + esc(p.pos || '') + '</span><em>' + full(p.amount) + '</em></div>'; }).join('') + '</details>';
  }
  function status(ctx) {
    var w = ctx.window, live = (ctx.board.lots || []).filter(function (l) { return l.status === 'live'; }).length;
    if (w.status === 'processed') return 'Bidding is over. Players without a bid stay in the free agent pool.';
    if (!ctx.firstOpen) return 'First bids are closed. ' + live + ' clock' + (live === 1 ? '' : 's') + ' still running; each player signs when his clock hits zero.';
    return 'First bids close ' + when(w.closes_at) + '. A clock starts at a player\'s first bid (' + (w.clock_minutes >= 60 ? (w.clock_minutes / 60) + ' hours' : w.clock_minutes + ' minutes') + '); a bid in the last ' + w.snipe_minutes + ' minutes puts it back to ' + w.reset_minutes + '.';
  }
  function draw(host, ctx) {
    var w = ctx.window, b = ctx.board, all = rows(ctx), shown = filtered(ctx);
    ctx.firstOpen = w.status === 'open' && Date.now() < Date.parse(w.closes_at);
    var n = { live: b.lots.filter(function (l) { return l.status === 'live'; }).length, signed: b.lots.filter(function (l) { return l.status === 'signed'; }).length, none: b.pool.length };
    var tabs = [['all', 'All', all.length], ['bids', 'Live', n.live], ['none', 'No bids', n.none], ['signed', 'Signed', n.signed]].concat(ctx.team ? [['mine', 'My bids', all.filter(function (r) { return r.mine; }).length]] : []);
    host.innerHTML = '<div class="bd">' +
      '<section class="ua-card bd-head"><div class="ua-status"><h2>' + esc(w.name) + '</h2><span class="ua-badge' + (w.status === 'processed' ? ' off' : '') + '">' + (w.status === 'processed' ? 'OVER' : ctx.firstOpen ? 'LIVE' : 'CLOCKS RUNNING') + '</span>' + (ctx.firstOpen ? '<span class="ua-fine" style="margin-left:auto">First bids close in <b data-left="' + esc(w.closes_at) + '">' + left(w.closes_at) + '</b></span>' : '') + '</div>' +
        '<p class="ua-sub" style="margin:0">' + esc(status(ctx)) + ' Opening bid ' + money(w.min_bid) + ', then steps of ' + money(w.increment) + '. All contracts are 1 season. Teams can\'t go more than ' + money(((ctx.money || {}).buffer) || 1000000) + ' over the cap.</p></section>' +
      (ctx.team ? moneyBar(ctx) : '') +
      (ctx.msg ? '<div class="ua-note' + (ctx.bad ? ' bad' : '') + '" role="status">' + esc(ctx.msg) + '</div>' : '') +
      '<div class="bd-tools"><span class="rc-seg wide" role="group" aria-label="Show">' + tabs.map(function (t) { return '<button type="button" data-show="' + t[0] + '" aria-pressed="' + (B.show === t[0]) + '">' + t[1] + ' <small>' + t[2] + '</small></button>'; }).join('') + '</span>' +
        '<span class="bd-f"><input type="search" id="bd-q" placeholder="Search players" value="' + esc(B.q) + '" aria-label="Search players"><select id="bd-pos" aria-label="Position"><option value="">Any position</option>' + POS.map(function (p) { return '<option' + (B.pos === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>' +
        '<select id="bd-sort" aria-label="Sort">' + [['ending', 'Ending soon'], ['bid', 'Current bid'], ['recent', 'Recent bid'], ['name', 'Name'], ['pos', 'Position']].map(function (s) { return '<option value="' + s[0] + '"' + (B.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></span></div>' +
      (shown.length ? '<div class="bd-grid">' + shown.map(function (r) { return card(ctx, r); }).join('') + '</div>' : '<section class="ua-card"><p class="ua-sub" style="margin:0">' + (all.length ? 'No players match.' : 'No players in this window.') + '</p></section>') +
      '</div>' + (B.open ? drawer(ctx) : '');
    wire(host, ctx);
  }

  // ---------- player drawer: history and career ----------
  var HIST = null;
  function careerLines(info) {
    var lines = [];
    (info.legacySt || []).filter(function (r) { return r[1] === 'R'; }).forEach(function (r) {
      lines.push(r[3] === 'G' ? { s: 'Season ' + r[0], team: r[2], g: true, gp: r[4], w: r[5], l: r[6], otl: r[7], sa: r[8], ga: r[9] } : { s: 'Season ' + r[0], team: r[2], g: false, gp: r[5], goals: r[6], a: r[7] });
    });
    (info.seasons || []).forEach(function (x) { lines.push(x.goalie ? { s: x.name, team: x.team, g: true, gp: x.gp, w: x.w, l: x.l, otl: x.otl, sa: x.sa, ga: x.ga } : { s: x.name, team: x.team, g: false, gp: x.gp, goals: x.g, a: x.a }); });
    return lines;
  }
  function drawer(ctx) {
    var r = rows(ctx).filter(function (x) { return x.user_id === B.open; })[0]; if (!r) return '';
    var info = B.hist && B.hist.uid === B.open ? B.hist : null, live = r.lot && r.status === 'live';
    var body = '<p class="ua-fine">Loading…</p>';
    if (info) {
      var lines = careerLines(info), gl = lines.filter(function (x) { return x.g; }), sk = lines.filter(function (x) { return !x.g; });
      var goalie = gl.reduce(function (n, x) { return n + (x.gp || 0); }, 0) > sk.reduce(function (n, x) { return n + (x.gp || 0); }, 0);
      var sum = function (list, k) { return list.reduce(function (n, x) { return n + Number(x[k] || 0); }, 0); };
      var tot = goalie ? [['GP', sum(gl, 'gp')], ['RECORD', sum(gl, 'w') + '-' + sum(gl, 'l') + '-' + sum(gl, 'otl')], ['SV%', sum(gl, 'sa') ? ((sum(gl, 'sa') - sum(gl, 'ga')) / sum(gl, 'sa')).toFixed(3).replace(/^0/, '') : '–'], ['GAA', sum(gl, 'gp') ? (sum(gl, 'ga') / sum(gl, 'gp')).toFixed(2) : '–']]
        : [['GP', sum(sk, 'gp')], ['G', sum(sk, 'goals')], ['A', sum(sk, 'a')], ['P', sum(sk, 'goals') + sum(sk, 'a')]];
      var hist = info.history.length ? info.history.map(function (h, i) { return '<div class="bd-h' + (i === 0 ? ' top' : '') + '"><b>' + full(h.amount) + '</b><span>' + esc(when(h.at)) + '</span><em>' + ago(h.at) + '</em></div>'; }).join('') : '<p class="ua-fine" style="margin:0">No bids yet.</p>';
      var seasonRows = (goalie ? gl : sk).map(function (x) { return '<div class="bd-sr"><b>' + esc(x.s) + '</b><span>' + logo(x.team, 16) + esc(x.team || '') + '</span><em>' + (goalie ? x.gp + ' GP · ' + x.w + '-' + x.l + '-' + x.otl + ' · ' + (x.sa ? ((x.sa - x.ga) / x.sa).toFixed(3).replace(/^0/, '') : '–') + ' SV%' : x.gp + ' GP · ' + x.goals + ' G · ' + x.a + ' A · ' + (Number(x.goals) + Number(x.a)) + ' P') + '</em></div>'; }).join('');
      body = '<div class="bd-sec"><span class="ua-lbl">BID HISTORY</span>' + hist + '</div>' +
        '<div class="bd-sec"><span class="ua-lbl">UHL CAREER' + (goalie ? ' · GOALIE' : '') + '</span>' + (lines.length ? '<div class="bd-tot">' + tot.map(function (t) { return '<div><b>' + t[1] + '</b><span>' + t[0] + '</span></div>'; }).join('') + '</div>' + seasonRows : '<p class="ua-fine" style="margin:0">No regular season games on record yet.</p>') + '</div>' +
        '<a class="ua-link" href="profile.html#' + esc(r.user_id) + '">Full profile</a>';
    }
    var act = '';
    if (ctx.team && (live || (!r.lot && ctx.firstOpen))) {
      if (r.mine === 'leading') act = '<p class="bd-mine ok" style="margin:0">You\'re leading at ' + full(r.amount) + '. You can\'t bid against yourself.</p>';
      else { var nb = nextBid(ctx, r), steps = [0, 1, 2, 3, 4, 6, 8].map(function (k) { return nb + k * ctx.window.increment; });
        act = '<div class="bd-bidrow"><button type="button" class="ua-btn" data-bid="' + r.user_id + '" data-amt="' + nb + '">Bid ' + full(nb) + '</button><label class="bd-custom"><span>Custom bid</span><select id="bd-custom">' + steps.map(function (v) { return '<option value="' + v + '">' + full(v) + '</option>'; }).join('') + '</select></label><button type="button" class="ua-btn ghost" id="bd-custom-go" data-user="' + r.user_id + '">Bid this</button></div>'; }
    }
    return '<div class="bd-scrim" data-close></div><aside class="bd-drawer" role="dialog" aria-modal="true" aria-label="' + esc(r.name) + '"><div class="bd-dh">' + face(r, 52) + '<span><b>' + esc(r.name) + '</b><small>' + esc(r.pos || '?') + ((r.secondary || []).length ? ' · also ' + esc(r.secondary.join(' ')) : '') + '</small></span><button type="button" class="ua-btn ghost small" data-close aria-label="Close">✕</button></div>' +
      '<div class="bd-dprice"><div><span>' + (r.status === 'signed' ? 'SIGNED FOR' : r.lot ? 'CURRENT BID' : 'OPENING BID') + '</span><b>' + full(r.lot ? r.amount : ctx.window.min_bid) + '</b></div>' + (live ? '<div><span>CLOCK</span><b data-left="' + esc(r.ends_at) + '">' + left(r.ends_at) + '</b></div>' : r.status === 'signed' ? '<div><span>TEAM</span><b>' + esc((r.signed_team || {}).name || '') + '</b></div>' : '') + '</div>' + act + body + '</aside>';
  }
  async function openPlayer(host, ctx, uid) {
    B.open = uid; B.hist = null; draw(host, ctx);
    var r = await sb.rpc('auction_player', { wid: ctx.window.id, uid: uid });
    var info = Object.assign({ uid: uid, history: [], seasons: [] }, r.data || {});
    if (info.legacy) { try { HIST = HIST || await (await fetch('history.json')).json(); info.legacySt = ((HIST.players || {})[info.legacy] || {}).st || []; } catch (e) {} }
    if (B.open === uid) { B.hist = info; draw(host, ctx); }
  }

  // ---------- actions ----------
  async function bid(host, ctx, uid, amt) {
    var r = rows(ctx).filter(function (x) { return x.user_id === uid; })[0];
    if (!window.confirm('Bid ' + full(amt) + ' on ' + (r ? r.name : 'this player') + '? Bids can\'t be withdrawn.')) return;
    var res = await sb.rpc('auction_bid', { wid: ctx.window.id, tid: ctx.team, uid: uid, amt: Number(amt) });
    ctx.msg = res.error ? res.error.message : 'Bid placed: ' + full(amt) + ' on ' + (r ? r.name : 'the player') + '.'; ctx.bad = !!res.error;
    try { await load(ctx); } catch (e) {}
    if (B.open === uid) B.hist = null;
    draw(host, ctx); if (B.open === uid) openPlayer(host, ctx, uid);
  }
  function wire(host, ctx) {
    host.querySelectorAll('[data-show]').forEach(function (b) { b.onclick = function () { B.show = b.getAttribute('data-show'); draw(host, ctx); }; });
    var q = host.querySelector('#bd-q'); if (q) q.oninput = function () { B.q = q.value; var pos = q.selectionStart; draw(host, ctx); var n = host.querySelector('#bd-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    var p = host.querySelector('#bd-pos'); if (p) p.onchange = function () { B.pos = p.value; draw(host, ctx); };
    var s = host.querySelector('#bd-sort'); if (s) s.onchange = function () { B.sort = s.value; draw(host, ctx); };
    host.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { openPlayer(host, ctx, b.getAttribute('data-open')); }; });
    host.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = function () { B.open = null; B.hist = null; draw(host, ctx); }; });
    host.querySelectorAll('[data-bid]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); bid(host, ctx, b.getAttribute('data-bid'), b.getAttribute('data-amt')); }; });
    var cg = host.querySelector('#bd-custom-go'); if (cg) cg.onclick = function () { bid(host, ctx, cg.getAttribute('data-user'), host.querySelector('#bd-custom').value); };
    ctx.msg = '';
  }
  function tick(host) {
    clearInterval(B.timer);
    B.timer = setInterval(function () {
      if (!host.isConnected) { clearInterval(B.timer); return; }
      host.querySelectorAll('[data-left]').forEach(function (e) { e.textContent = left(e.getAttribute('data-left')); });
    }, 1000);
  }
  function poll(host, ctx) {
    clearInterval(B.poll);
    B.poll = setInterval(async function () {
      if (!host.isConnected) { clearInterval(B.poll); return; }
      if (document.hidden || host.querySelector('.bd-drawer') || (document.activeElement && host.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName))) return;
      try { await load(ctx); draw(host, ctx); } catch (e) {}
    }, 20000);
  }

  // Mount a board. opts: { season, window, team (manager mode) }
  window.UHLBidBoard = async function (host, opts) {
    if (!host) return;
    var ctx = { window: opts.window, team: opts.team || null, season: opts.season };
    host.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">Loading bidding…</p></section>';
    try { await load(ctx); } catch (e) { host.innerHTML = '<section class="ua-card"><p class="ua-sub" style="margin:0">' + esc(e.message) + '</p></section>'; return; }
    if (B.open && !rows(ctx).some(function (r) { return r.user_id === B.open; })) B.open = null;
    draw(host, ctx); tick(host); poll(host, ctx);
  };
  window.UHLBidLatest = latestWindow;

  // ---------- public page ----------
  async function page() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var lg = window.UHLLeague; if (lg && !lg.L.sid) await lg.loadSeasons();
    var s = lg && lg.season();
    var top = function (sub) { return (lg && lg.L.seasons.length ? lg.seasonBar(function () { page(); }) : '') + '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · NHL' + (s ? ' · ' + esc(s.name.toUpperCase()) : '') + '</span><h1>Bidding</h1><span class="rc-sub">' + sub + '</span></span><span class="rc-tools"><a class="ua-btn ghost" href="manager.html#bids">Bid in the Manager hub</a></span></div>'; };
    if (!s || s.is_demo) { host.innerHTML = top('Live free agent bidding.') + '<section class="ua-card"><h2>No bidding right now</h2><p class="ua-sub" style="margin:0">When staff open a bidding window, every available player shows here with his current bid and clock.</p></section>'; return; }
    var w = await latestWindow(s.id);
    if (!w) { host.innerHTML = top('Live free agent bidding.') + '<section class="ua-card"><h2>No bidding yet this season</h2><p class="ua-sub" style="margin:0">When staff open a bidding window, every available player shows here with his current bid and clock. Teams bid from the Manager hub.</p></section>'; return; }
    host.innerHTML = top('Every available player, his current bid and his clock. Tap a player for the bid history and his UHL career.') + '<div id="bd-host"></div>';
    window.UHLBidBoard(host.querySelector('#bd-host'), { season: s, window: w });
  }
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['bidding.html'] = page;

  // ---------- the Bidding tab only shows when bidding is close ----------
  // Shown when a "bidding" date on the season timeline is within a week (or up to a week past), when a window is
  // running or ended in the last week, on the Bidding page itself, and always for staff.
  (function () {
    var root = document.documentElement, KEY = 'uhl-bid-tab';
    try { if (sessionStorage.getItem(KEY) === '1') root.classList.add('uhl-bidding-on'); } catch (e) {}
    if (U.page() === 'bidding.html') root.classList.add('uhl-bidding-on');
    (U.ready || Promise.resolve()).then(async function () {
      var on = U.page() === 'bidding.html' || ['lead', 'founder', 'commish', 'staff'].indexOf(U.role) >= 0, week = 7 * 864e5, now = Date.now();
      if (!on) {
        var r = await sb.from('seasons').select('id, settings').eq('published', true).eq('is_test', false).order('created_at', { ascending: false }).limit(1);
        var s = r.data && r.data[0];
        if (s) {
          var tl = (s.settings && Array.isArray(s.settings.timeline)) ? s.settings.timeline : [];
          on = tl.some(function (x) { var t = x.date ? Date.parse(x.date + 'T12:00:00Z') : NaN; return /bid/i.test(x.label || '') && t - now <= week && now - t <= week; });
          if (!on) { var w = await latestWindow(s.id); on = !!w && (w.status !== 'processed' || now - Date.parse(w.processed_at || w.closes_at) <= week); }
        }
      }
      root.classList.toggle('uhl-bidding-on', on);
      try { sessionStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    });
  })();

  // ---------- "bidding is live" strip on the home page ----------
  if (U.page() === 'index.html') {
    (U.ready || Promise.resolve()).then(async function () {
      var s = await sb.from('seasons').select('id').eq('published', true).eq('is_test', false).order('created_at', { ascending: false }).limit(1);
      var sid = s.data && s.data[0] && s.data[0].id; if (!sid) return;
      var w = await latestWindow(sid); if (!w || w.status === 'processed') return;
      var b = await sb.rpc('auction_board', { wid: w.id }); if (!b.data || b.data.window.status === 'processed') return;
      var live = b.data.lots.filter(function (l) { return l.status === 'live'; }).length, open = Date.now() < Date.parse(b.data.window.closes_at);
      var bar = document.createElement('a'); bar.className = 'bd-strip'; bar.href = 'bidding.html';
      bar.innerHTML = '<b>BIDDING IS LIVE</b><span>' + esc(w.name) + ' · ' + live + ' player' + (live === 1 ? '' : 's') + ' with bids' + (open ? ' · first bids close ' + esc(when(w.closes_at)) : ' · clocks running') + '</span><em>Watch the board →</em>';
      var topbar = document.getElementById('uhl-top'); if (topbar) topbar.insertAdjacentElement('afterend', bar);
    });
  }
})();
