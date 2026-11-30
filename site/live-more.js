/* UHL live site, part 2: profile extras, Apply, Support tickets, News, and the matching staff panel tabs.
   Loaded after live.js; uses the helpers it shares on window.UHLLive. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var LEAD = ['lead', 'founder', 'commish'], SUPPORT = ['lead', 'founder', 'commish', 'staff'], POSTERS = ['lead', 'founder', 'commish', 'media'], ALL = ['lead', 'founder', 'commish', 'staff', 'media'];
  var day = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  var when = function (d) { return new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var who = function (p) { p = p || {}; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(p.gamertag || p.discord_name || 'Player') + '</strong><small>' + esc(p.discord_name || '') + '</small></span></span>'; };
  var paras = function (s) { return esc(s || '').split(/\n{2,}/).map(function (x) { return '<p>' + x.replace(/\n/g, '<br>') + '</p>'; }).join(''); };
  var linkify = function (u) { return /^https?:\/\//i.test(u || '') ? u : ''; };
  var host = function () { return U.appHost(); };
  var need = function (title, text) { host().innerHTML = U.loginCard(title, text); $('ua-login').onclick = U.login; };

  // ---------------- My account: more about you ----------------
  var COUNTRIES = ['Canada', 'United States', 'United Kingdom', 'Other'];
  window.UHLAfterAccount = function (h) {
    if (!U.user) return;
    var p = U.profile || {};
    var card = document.createElement('section');
    card.className = 'ua-card';
    card.innerHTML = '<div class="ua-head"><h2>More about you</h2><p class="ua-sub">Shown on your UHL profile. All optional.</p></div>' +
      '<div class="ua-grid">' +
        '<div class="ua-field"><span class="ua-lbl" id="ua-shl">Shoots</span><div class="ua-chips" role="radiogroup" aria-labelledby="ua-shl">' + [['L', 'Left'], ['R', 'Right']].map(function (o) { return '<label class="ua-chip"><input type="radio" name="shoots" value="' + o[0] + '"' + (p.shoots === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></div>' +
        '<div class="ua-field"><label for="ua-num">Preferred number</label><input type="text" inputmode="numeric" id="ua-num" maxlength="2" value="' + esc(p.jersey != null ? p.jersey : '') + '"></div>' +
        '<div class="ua-field"><label for="ua-country">Country</label><select id="ua-country"><option value="">Choose one</option>' + COUNTRIES.map(function (c) { return '<option' + (p.country === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
      '</div><div class="ua-grid">' +
        '<div class="ua-field"><label for="ua-ea">EA ID</label><input type="text" id="ua-ea" maxlength="40" value="' + esc(p.ea_id || '') + '"></div>' +
        '<div class="ua-field"><label for="ua-tw">Twitch name</label><input type="text" id="ua-tw" maxlength="40" value="' + esc(p.twitch || '') + '" placeholder="For live alerts later"></div>' +
      '</div><div class="ua-field"><label for="ua-bio">Short bio</label><textarea id="ua-bio" maxlength="300" placeholder="A line or two about you as a player">' + esc(p.bio || '') + '</textarea></div>' +
      '<div id="ua-xmsg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="ua-xsave">Save profile</button></div>';
    h.appendChild(card);
    var links = document.createElement('section');
    links.className = 'ua-card ua-quick';
    links.innerHTML = '<a href="apply.html"><strong>Apply for management or staff</strong><span>Season 9 owner, GM and staff applications</span></a><a href="support.html"><strong>Need help?</strong><span>Open a support ticket with league staff</span></a>';
    h.appendChild(links);
    $('ua-xsave').onclick = async function () {
      var b = this, num = $('ua-num').value.trim();
      if (num && !/^\d{1,2}$/.test(num)) { $('ua-xmsg').innerHTML = '<div class="ua-note bad">Number should be 0 to 99.</div>'; return; }
      b.disabled = true; b.textContent = 'Saving...';
      var r = await sb.from('profiles').update({ shoots: (card.querySelector('input[name=shoots]:checked') || {}).value || null, jersey: num === '' ? null : Number(num), country: $('ua-country').value || null, ea_id: $('ua-ea').value.trim() || null, twitch: $('ua-tw').value.trim().replace(/^@/, '') || null, bio: $('ua-bio').value.trim() || null }).eq('id', U.user.id);
      b.disabled = false; b.textContent = 'Save profile';
      $('ua-xmsg').innerHTML = r.error ? '<div class="ua-note bad">Could not save: ' + esc(r.error.message) + '</div>' : '<div class="ua-note">Saved.</div>';
      if (!r.error) Object.assign(U.profile, { bio: $('ua-bio').value.trim() });
    };
  };

  // ---------------- Apply ----------------
  var apply = { forms: [], mine: [], msg: '', open: null };
  async function loadApply() {
    var f = await sb.from('app_forms').select('*').eq('is_open', true).order('created_at');
    apply.forms = f.data || [];
    apply.mine = [];
    if (U.user) { var m = await sb.from('applications').select('*, app_forms(name)').eq('user_id', U.user.id).order('created_at', { ascending: false }); apply.mine = m.data || []; }
  }
  var APP_STATUS = { new: ['RECEIVED', ''], reviewing: ['STAFF REVIEWING', ''], interview: ['INTERVIEW', ''], accepted: ['ACCEPTED', ''], declined: ['NOT THIS TIME', ' off'], withdrawn: ['WITHDRAWN', ' off'] };
  function qInput(q, val) {
    var id = 'aq-' + q.id, req = q.required ? ' <span class="ua-fine">(required)</span>' : '';
    if (q.type === 'long') return '<div class="ua-field"><label for="' + id + '">' + esc(q.label) + req + '</label><textarea id="' + id + '" data-q="' + esc(q.id) + '" maxlength="2000">' + esc(val || '') + '</textarea></div>';
    if (q.type === 'choice' || q.type === 'check') {
      var multi = q.type === 'check', v = multi ? (val || []) : val;
      return '<div class="ua-field"><span class="ua-lbl">' + esc(q.label) + req + '</span><div class="ua-chips" data-q="' + esc(q.id) + '" data-multi="' + (multi ? 1 : 0) + '">' + (q.options || []).map(function (o) {
        var on = multi ? v.indexOf(o) >= 0 : v === o;
        return '<label class="ua-chip"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="' + id + '" value="' + esc(o) + '"' + (on ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
      }).join('') + '</div></div>';
    }
    return '<div class="ua-field"><label for="' + id + '">' + esc(q.label) + req + '</label><input type="text" id="' + id + '" data-q="' + esc(q.id) + '" maxlength="200" value="' + esc(val || '') + '"></div>';
  }
  function readAnswers(form, qs) {
    var a = {}, missing = null;
    qs.forEach(function (q) {
      var v;
      if (q.type === 'choice' || q.type === 'check') {
        var box = form.querySelector('.ua-chips[data-q="' + q.id + '"]'), picked = Array.prototype.map.call(box.querySelectorAll('input:checked'), function (i) { return i.value; });
        v = q.type === 'check' ? picked : (picked[0] || '');
      } else v = (form.querySelector('[data-q="' + q.id + '"]').value || '').trim();
      if (q.required && (!v || (Array.isArray(v) && !v.length)) && !missing) missing = q.label;
      a[q.id] = v;
    });
    return { answers: a, missing: missing };
  }
  function renderApply() {
    if (!U.user) return need('Applications', 'Log in with Discord to apply for management or staff.');
    var h = '';
    if (apply.msg) h += '<div class="ua-note">' + esc(apply.msg) + '</div>';
    if (apply.mine.length) h += '<section class="ua-card"><h2>Your applications</h2>' + apply.mine.map(function (a) {
      var st = APP_STATUS[a.status] || [a.status, ''];
      return '<div class="ua-hrow"><span><strong>' + esc((a.app_forms || {}).name || a.form_id) + '</strong><small>Sent ' + day(a.created_at) + '</small></span><span class="ua-badge' + st[1] + '">' + st[0] + '</span>' +
        (a.status === 'new' || a.status === 'reviewing' ? '<button class="ua-btn ghost small" type="button" data-wd="' + a.id + '">Withdraw</button>' : '') + '</div>';
    }).join('') + '<p class="ua-fine">Staff reach out on Discord about next steps.</p></section>';
    var done = {}; apply.mine.forEach(function (a) { if (a.status !== 'withdrawn') done[a.form_id] = 1; });
    var avail = apply.forms.filter(function (f) { return !done[f.id]; });
    if (!apply.forms.length) h += '<section class="ua-card"><h2>No applications open</h2><p class="ua-sub">Nothing is open right now. Keep an eye on the Discord.</p></section>';
    avail.forEach(function (f) {
      var isOpen = apply.open === f.id;
      h += '<section class="ua-card"><div class="ua-head"><h2>' + esc(f.name) + '</h2>' + (f.intro ? '<p class="ua-sub">' + esc(f.intro) + '</p>' : '') + '</div>' +
        (isOpen ? '<form id="ua-appform" data-form="' + esc(f.id) + '" class="ua-appform" novalidate>' + (f.questions || []).map(function (q) { return qInput(q); }).join('') +
          '<div id="ua-amsg"></div><div class="ua-actions"><button class="ua-btn" type="submit">Send application</button><button class="ua-btn ghost" type="button" id="ua-acancel">Cancel</button></div></form>'
          : '<div class="ua-actions"><button class="ua-btn" type="button" data-start="' + esc(f.id) + '">Apply</button></div>') + '</section>';
    });
    host().innerHTML = h;
    host().querySelectorAll('[data-start]').forEach(function (b) { b.onclick = function () { apply.open = b.getAttribute('data-start'); apply.msg = ''; renderApply(); $('ua-appform').scrollIntoView({ block: 'start' }); }; });
    var c = $('ua-acancel'); if (c) c.onclick = function () { apply.open = null; renderApply(); };
    host().querySelectorAll('[data-wd]').forEach(function (b) { b.onclick = async function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to withdraw'; return; }
      await sb.from('applications').update({ status: 'withdrawn' }).eq('id', Number(b.getAttribute('data-wd')));
      apply.msg = 'Application withdrawn.'; await loadApply(); renderApply();
    }; });
    var form = $('ua-appform');
    if (form) form.onsubmit = async function (e) {
      e.preventDefault();
      var f = apply.forms.filter(function (x) { return x.id === form.getAttribute('data-form'); })[0];
      var r = readAnswers(form, f.questions || []);
      if (r.missing) { $('ua-amsg').innerHTML = '<div class="ua-note bad">Please answer: ' + esc(r.missing) + '</div>'; return; }
      var btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending...';
      var prev = apply.mine.filter(function (a) { return a.form_id === f.id; })[0];
      var res = prev ? await sb.from('applications').update({ answers: r.answers }).eq('id', prev.id) : await sb.from('applications').insert({ form_id: f.id, user_id: U.user.id, answers: r.answers });
      if (res.error) { btn.disabled = false; btn.textContent = 'Send application'; $('ua-amsg').innerHTML = '<div class="ua-note bad">Could not send: ' + esc(res.error.message) + '</div>'; return; }
      apply.open = null; apply.msg = 'Application sent. Staff will reach out on Discord.'; await loadApply(); renderApply(); window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }

  // ---------------- Support tickets ----------------
  var CATS = [['account', 'Account help'], ['dispute', 'Game or stats dispute'], ['report', 'Report a player'], ['position', 'Position or signup'], ['question', 'General question'], ['other', 'Something else']];
  var catName = function (k) { var c = CATS.filter(function (x) { return x[0] === k; })[0]; return c ? c[1] : k; };
  var TSTAT = { open: ['WITH STAFF', ''], waiting: ['WAITING ON PLAYER', ''], closed: ['CLOSED', ' off'] };
  var sup = { list: [], open: null, msgs: [], msg: '', creating: false };
  async function loadSupport() {
    sup.list = [];
    if (!U.user) return;
    var t = await sb.from('tickets').select('*').eq('user_id', U.user.id).order('updated_at', { ascending: false });
    sup.list = t.data || [];
  }
  async function loadThread(id) {
    var m = await sb.from('ticket_messages').select('*, profiles!ticket_messages_author_fkey(gamertag, discord_name, avatar_url)').eq('ticket_id', id).order('created_at');
    return m.data || [];
  }
  function thread(t, msgs, staffView) {
    var st = TSTAT[t.status] || [t.status, ''];
    var label = staffView ? st[0] : (t.status === 'waiting' ? 'STAFF REPLIED' : t.status === 'open' ? 'WAITING FOR STAFF' : 'CLOSED');
    return '<div class="ua-status"><h2>' + esc(t.subject) + '</h2><span class="ua-badge' + st[1] + '">' + label + '</span></div><p class="ua-fine" style="margin:0">#' + t.id + ' · ' + esc(catName(t.category)) + ' · opened ' + when(t.created_at) + '</p>' +
      '<div class="ua-thread">' + msgs.map(function (m) { var p = m.profiles || {};
        return '<div class="ua-msg' + (m.from_staff ? ' staff' : '') + '"><div class="ua-msgh"><strong>' + esc(p.gamertag || p.discord_name || 'Player') + '</strong>' + (m.from_staff ? '<span class="ua-badge">STAFF</span>' : '') + '<small>' + when(m.created_at) + '</small></div>' + paras(m.body) + '</div>'; }).join('') + '</div>' +
      '<div class="ua-field"><label for="ua-reply">' + (t.status === 'closed' ? 'Reply to reopen this ticket' : 'Reply') + '</label><textarea id="ua-reply" maxlength="4000"></textarea></div><div id="ua-tmsg"></div>' +
      '<div class="ua-actions"><button class="ua-btn" type="button" id="ua-send">Send reply</button>' + (t.status !== 'closed' ? '<button class="ua-btn ghost" type="button" id="ua-close">' + (staffView ? 'Close ticket' : 'Close, it\'s sorted') + '</button>' : '') + '</div>';
  }
  async function sendReply(t, after) {
    var body = $('ua-reply').value.trim();
    if (!body) { $('ua-tmsg').innerHTML = '<div class="ua-note bad">Write a message first.</div>'; return; }
    var b = $('ua-send'); b.disabled = true; b.textContent = 'Sending...';
    var r = await sb.from('ticket_messages').insert({ ticket_id: t.id, author: U.user.id, body: body });
    if (r.error) { b.disabled = false; b.textContent = 'Send reply'; $('ua-tmsg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
    after();
  }
  function renderSupport() {
    if (!U.user) return need('Support', 'Log in with Discord to open a ticket with league staff.');
    var h = '';
    if (sup.msg) h += '<div class="ua-note">' + esc(sup.msg) + '</div>';
    if (sup.open) {
      var t = sup.list.filter(function (x) { return x.id === sup.open; })[0];
      h += '<div><button class="ua-btn ghost small" type="button" id="ua-back">All my tickets</button></div><section class="ua-card">' + thread(t, sup.msgs, false) + '</section>';
      host().innerHTML = h;
      $('ua-back').onclick = function () { sup.open = null; sup.msg = ''; renderSupport(); };
      $('ua-send').onclick = function () { sendReply(t, async function () { await loadSupport(); sup.msgs = await loadThread(t.id); renderSupport(); }); };
      var cl = $('ua-close'); if (cl) cl.onclick = async function () { await sb.from('tickets').update({ status: 'closed' }).eq('id', t.id); await loadSupport(); renderSupport(); };
      return;
    }
    h += '<section class="ua-card"><div class="ua-status"><h2>Your tickets</h2><button class="ua-btn small" type="button" id="ua-new" style="margin-left:auto">Open a ticket</button></div>';
    if (sup.creating) h += '<form class="ua-preq" id="ua-tform" novalidate><div class="ua-grid"><div class="ua-field"><label for="ua-tcat">What\'s it about?</label><select id="ua-tcat">' + CATS.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="ua-field"><label for="ua-tsub">Subject</label><input type="text" id="ua-tsub" maxlength="120" placeholder="A short summary"></div></div>' +
      '<div class="ua-field"><label for="ua-tbody">Details</label><textarea id="ua-tbody" maxlength="4000" placeholder="Game, date, players involved, links to clips or screenshots"></textarea></div><div id="ua-tfmsg"></div>' +
      '<div class="ua-actions"><button class="ua-btn small" type="submit">Send to staff</button><button class="ua-btn ghost small" type="button" id="ua-tcancel">Cancel</button></div></form>';
    h += sup.list.length ? sup.list.map(function (t) { var st = TSTAT[t.status] || [t.status, ''];
      return '<button type="button" class="ua-trow" data-t="' + t.id + '"><span><strong>' + esc(t.subject) + '</strong><small>#' + t.id + ' · ' + esc(catName(t.category)) + ' · updated ' + day(t.updated_at) + '</small></span><span class="ua-badge' + st[1] + '">' + (t.status === 'waiting' ? 'STAFF REPLIED' : t.status === 'open' ? 'WAITING FOR STAFF' : 'CLOSED') + '</span></button>'; }).join('')
      : (sup.creating ? '' : '<p class="ua-sub">No tickets yet. Open one any time you need staff: account problems, game disputes, reports or questions.</p>');
    h += '</section>';
    host().innerHTML = h;
    $('ua-new').onclick = function () { sup.creating = true; sup.msg = ''; renderSupport(); $('ua-tsub').focus(); };
    var tc = $('ua-tcancel'); if (tc) tc.onclick = function () { sup.creating = false; renderSupport(); };
    var tf = $('ua-tform');
    if (tf) tf.onsubmit = async function (e) {
      e.preventDefault();
      var subject = $('ua-tsub').value.trim(), body = $('ua-tbody').value.trim();
      if (subject.length < 3 || !body) { $('ua-tfmsg').innerHTML = '<div class="ua-note bad">Add a subject and some details.</div>'; return; }
      var b = tf.querySelector('button[type=submit]'); b.disabled = true;
      var r = await sb.from('tickets').insert({ user_id: U.user.id, category: $('ua-tcat').value, subject: subject }).select().single();
      if (r.error) { b.disabled = false; $('ua-tfmsg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      await sb.from('ticket_messages').insert({ ticket_id: r.data.id, author: U.user.id, body: body });
      sup.creating = false; sup.msg = 'Ticket sent. You\'ll see staff replies here.'; await loadSupport(); sup.open = r.data.id; sup.msgs = await loadThread(r.data.id); renderSupport();
    };
    host().querySelectorAll('[data-t]').forEach(function (b) { b.onclick = async function () { sup.open = Number(b.getAttribute('data-t')); sup.msg = ''; sup.msgs = await loadThread(sup.open); renderSupport(); }; });
  }

  // ---------------- News ----------------
  async function loadPosts(kind, n) {
    var q = sb.from('posts').select('*').eq('published', true).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(n || 30);
    if (kind) q = q.eq('kind', kind);
    var r = await q; return r.data || [];
  }
  function postCard(p, full) {
    var link = linkify(p.link);
    return '<article class="ua-card ua-post"><div class="ua-postmeta">' + (p.pinned ? '<span class="ua-badge">PINNED</span>' : '') + '<span class="ua-fine">' + (p.kind === 'media' ? 'MEDIA · ' : '') + day(p.created_at) + '</span></div><h2>' + esc(p.title) + '</h2>' +
      (full ? '<div class="ua-postbody">' + paras(p.body) + '</div>' : '<p class="ua-sub">' + esc((p.body || '').slice(0, 220)) + ((p.body || '').length > 220 ? '…' : '') + '</p>') +
      (link ? '<a class="ua-link" href="' + esc(link) + '" target="_blank" rel="noopener">' + (p.kind === 'media' ? 'Watch or view' : 'Read more') + ' →</a>' : '') + (!full ? '<a class="ua-link" href="news.html#post-' + p.id + '">Full post</a>' : '') + '</article>';
  }
  async function renderNews(kind) {
    var posts = await loadPosts(kind);
    host().innerHTML = posts.length ? posts.map(function (p) { return '<div id="post-' + p.id + '">' + postCard(p, true) + '</div>'; }).join('') : '<section class="ua-card"><h2>Nothing posted yet</h2><p class="ua-sub">League announcements will show up here. For now, the Discord has the latest.</p></section>';
    if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView({ block: 'start' }); }
  }
  async function renderHomeNews() {
    var posts = await loadPosts('news', 3);
    if (!posts.length) return;
    host().innerHTML = '<div class="ua-status"><h2>Latest news</h2><a class="ua-link" href="news.html" style="margin-left:auto">All news →</a></div><div class="ua-postgrid">' + posts.map(function (p) { return postCard(p, false); }).join('') + '</div>';
  }

  window.UHLPages = {
    'index.html': renderHomeNews,
    'news.html': function () { return renderNews('news'); },
    'media.html': function () { return renderNews('media'); },
    'apply.html': async function () { await loadApply(); renderApply(); },
    'support.html': async function () { await loadSupport(); renderSupport(); }
  };

  // ================= Staff panel tabs =================
  var S = { apps: [], forms: [], appOpen: null, notes: [], appForm: '', appStatus: 'active', formEdit: null, tickets: [], tOpen: null, tMsgs: [], tFilter: 'open', posts: [], postEdit: null, staffRows: [], seen: [], msg: '' };
  var tabMsg = function () { var m = S.msg; S.msg = ''; return m ? '<div class="ua-note">' + esc(m) + '</div>' : ''; };

  // ---- Applications ----
  var APP_LABEL = { new: 'New', reviewing: 'Reviewing', interview: 'Interview', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' };
  async function loadApps() {
    var a = await sb.from('applications').select('*, app_forms(name), profiles!applications_user_id_fkey(gamertag, discord_name, avatar_url, discord_created)').order('created_at', { ascending: false });
    S.apps = a.data || [];
    var f = await sb.from('app_forms').select('*').order('created_at');
    S.forms = f.data || [];
  }
  function renderApps(el, rerender) {
    if (S.formEdit) return renderFormEditor(el, rerender);
    var list = S.apps.filter(function (a) { return (!S.appForm || a.form_id === S.appForm) && (S.appStatus === 'all' || (S.appStatus === 'active' ? ['new', 'reviewing', 'interview'].indexOf(a.status) >= 0 : a.status === S.appStatus)); });
    var h = tabMsg() + '<section class="ua-card"><div class="ua-head"><h2>Application forms</h2><p class="ua-sub">Open a form and it shows on the public Apply page. Close it to stop new applications.</p></div>' +
      S.forms.map(function (f) { var n = S.apps.filter(function (a) { return a.form_id === f.id; }).length;
        return '<div class="ua-hrow"><span><strong>' + esc(f.name) + '</strong><small>' + esc(f.kind) + ' · ' + (f.questions || []).length + ' questions · ' + n + ' applications</small></span><span class="ua-badge' + (f.is_open ? '' : ' off') + '">' + (f.is_open ? 'OPEN' : 'CLOSED') + '</span>' +
          '<button class="ua-btn ghost small" type="button" data-ftoggle="' + esc(f.id) + '">' + (f.is_open ? 'Close' : 'Open') + '</button><button class="ua-btn ghost small" type="button" data-fedit="' + esc(f.id) + '">Edit</button><button class="ua-btn ghost small" type="button" data-fcopy="' + esc(f.id) + '">Copy</button></div>'; }).join('') +
      '<div class="ua-actions"><button class="ua-btn small" type="button" id="ua-fnew">New form</button></div></section>';
    h += '<section class="ua-card"><div class="ua-filters"><select id="ua-af"><option value="">All forms</option>' + S.forms.map(function (f) { return '<option value="' + esc(f.id) + '"' + (S.appForm === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') + '</select>' +
      '<select id="ua-as">' + [['active', 'Needs a decision'], ['all', 'Everything'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['withdrawn', 'Withdrawn']].map(function (o) { return '<option value="' + o[0] + '"' + (S.appStatus === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      (list.length ? list.map(function (a) {
        var open = S.appOpen === a.id, form = S.forms.filter(function (f) { return f.id === a.form_id; })[0] || { questions: [] };
        var row = '<button type="button" class="ua-trow" data-app="' + a.id + '">' + who(a.profiles) + '<span><strong>' + esc((a.app_forms || {}).name || a.form_id) + '</strong><small>' + day(a.created_at) + '</small></span><span class="ua-badge' + (a.status === 'declined' || a.status === 'withdrawn' ? ' off' : '') + '">' + esc(APP_LABEL[a.status].toUpperCase()) + '</span></button>';
        if (!open) return row;
        var ans = (form.questions || []).map(function (q) { var v = (a.answers || {})[q.id]; return '<div class="ua-qa"><small>' + esc(q.label) + '</small><div>' + (Array.isArray(v) ? esc(v.join(', ')) : paras(v)) + '</div></div>'; }).join('') ||
          Object.keys(a.answers || {}).map(function (k) { return '<div class="ua-qa"><small>' + esc(k) + '</small><div>' + esc(JSON.stringify(a.answers[k])) + '</div></div>'; }).join('');
        return row + '<div class="ua-appbox">' + ans +
          '<div class="ua-field"><span class="ua-lbl">Status</span><div class="ua-chips">' + ['reviewing', 'interview', 'accepted', 'declined'].map(function (s) { return '<button type="button" class="ua-btn ' + (a.status === s ? '' : 'ghost ') + 'small" data-ast="' + s + '" data-id="' + a.id + '">' + APP_LABEL[s] + '</button>'; }).join('') + '</div></div>' +
          '<div class="ua-field"><span class="ua-lbl">Staff notes (applicant never sees these)</span>' + S.notes.map(function (n) { return '<div class="ua-msg staff"><div class="ua-msgh"><strong>' + esc(((n.profiles || {}).gamertag) || 'Staff') + '</strong><small>' + when(n.created_at) + '</small></div>' + paras(n.body) + '</div>'; }).join('') +
          '<textarea id="ua-note" maxlength="2000" placeholder="Add a note for other staff"></textarea><div><button class="ua-btn small" type="button" id="ua-addnote">Add note</button></div></div></div>';
      }).join('') : '<p class="ua-sub">No applications here.</p>') + '</section>';
    el.innerHTML = h;
    $('ua-af').onchange = function () { S.appForm = this.value; rerender(); };
    $('ua-as').onchange = function () { S.appStatus = this.value; rerender(); };
    $('ua-fnew').onclick = function () { S.formEdit = { id: '', name: '', kind: 'management', intro: '', questions: [], is_open: false, isNew: true }; rerender(); };
    el.querySelectorAll('[data-ftoggle]').forEach(function (b) { b.onclick = async function () { var f = S.forms.filter(function (x) { return x.id === b.getAttribute('data-ftoggle'); })[0]; var r = await sb.from('app_forms').update({ is_open: !f.is_open }).eq('id', f.id); S.msg = r.error ? r.error.message : f.name + (f.is_open ? ' closed.' : ' is open on the Apply page.'); await loadApps(); rerender(); }; });
    el.querySelectorAll('[data-fedit]').forEach(function (b) { b.onclick = function () { var f = S.forms.filter(function (x) { return x.id === b.getAttribute('data-fedit'); })[0]; S.formEdit = JSON.parse(JSON.stringify(f)); rerender(); }; });
    el.querySelectorAll('[data-fcopy]').forEach(function (b) { b.onclick = function () { var f = JSON.parse(JSON.stringify(S.forms.filter(function (x) { return x.id === b.getAttribute('data-fcopy'); })[0])); f.id = ''; f.name = f.name.replace(/Season (\d+)/, function (m, n) { return 'Season ' + (Number(n) + 1); }); f.is_open = false; f.isNew = true; S.formEdit = f; rerender(); }; });
    el.querySelectorAll('[data-app]').forEach(function (b) { b.onclick = async function () { var id = Number(b.getAttribute('data-app')); S.appOpen = S.appOpen === id ? null : id; S.notes = []; if (S.appOpen) { var n = await sb.from('application_notes').select('*, profiles!application_notes_author_fkey(gamertag)').eq('application_id', id).order('created_at'); S.notes = n.data || []; } rerender(); }; });
    el.querySelectorAll('[data-ast]').forEach(function (b) { b.onclick = async function () { var r = await sb.from('applications').update({ status: b.getAttribute('data-ast') }).eq('id', Number(b.getAttribute('data-id'))); S.msg = r.error ? 'Could not update: ' + r.error.message : 'Status updated.'; await loadApps(); rerender(); }; });
    var an = $('ua-addnote'); if (an) an.onclick = async function () { var body = $('ua-note').value.trim(); if (!body) return; await sb.from('application_notes').insert({ application_id: S.appOpen, author: U.user.id, body: body }); var n = await sb.from('application_notes').select('*, profiles!application_notes_author_fkey(gamertag)').eq('application_id', S.appOpen).order('created_at'); S.notes = n.data || []; rerender(); };
  }
  function renderFormEditor(el, rerender) {
    var f = S.formEdit;
    var qRow = function (q, i) {
      return '<div class="ua-qedit" data-qi="' + i + '"><div class="ua-grid"><div class="ua-field"><label>Question</label><input type="text" data-k="label" value="' + esc(q.label) + '" maxlength="200"></div>' +
        '<div class="ua-field"><label>Answer type</label><select data-k="type">' + [['short', 'Short text'], ['long', 'Long text'], ['choice', 'Pick one'], ['check', 'Pick any']].map(function (o) { return '<option value="' + o[0] + '"' + (q.type === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="ua-field"' + (q.type === 'choice' || q.type === 'check' ? '' : ' hidden') + '><label>Options (one per line)</label><textarea data-k="options">' + esc((q.options || []).join('\n')) + '</textarea></div>' +
        '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" data-k="required"' + (q.required ? ' checked' : '') + '> Required</label><button class="ua-btn ghost small" type="button" data-qup="' + i + '">Move up</button><button class="ua-btn ghost small" type="button" data-qdel="' + i + '">Remove</button></div></div>';
    };
    el.innerHTML = '<section class="ua-card"><h2>' + (f.isNew ? 'New application form' : 'Edit ' + esc(f.name)) + '</h2>' +
      '<div class="ua-grid"><div class="ua-field"><label for="fe-name">Form name</label><input type="text" id="fe-name" value="' + esc(f.name) + '" placeholder="Season 10 Management"></div>' +
      '<div class="ua-field"><label for="fe-kind">Type</label><select id="fe-kind">' + [['management', 'Management'], ['staff', 'Staff'], ['other', 'Other']].map(function (o) { return '<option value="' + o[0] + '"' + (f.kind === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="ua-field"><label for="fe-intro">Intro shown to applicants</label><textarea id="fe-intro" maxlength="1000">' + esc(f.intro || '') + '</textarea></div>' +
      '<div class="ua-field"><span class="ua-lbl">Questions</span><span class="ua-hint">Gamertag, Discord and platform come from the player\'s account automatically.</span>' + (f.questions || []).map(qRow).join('') + '<div><button class="ua-btn ghost small" type="button" id="fe-addq">Add a question</button></div></div>' +
      '<div id="fe-msg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="fe-save">Save form</button><button class="ua-btn ghost" type="button" id="fe-cancel">Cancel</button>' + (!f.isNew ? '<button class="ua-btn ghost" type="button" id="fe-del" style="margin-left:auto">Delete form</button>' : '') + '</div></section>';
    var sync = function () {
      f.name = $('fe-name').value; f.kind = $('fe-kind').value; f.intro = $('fe-intro').value;
      el.querySelectorAll('.ua-qedit').forEach(function (row) { var q = f.questions[Number(row.getAttribute('data-qi'))];
        q.label = row.querySelector('[data-k=label]').value; q.type = row.querySelector('[data-k=type]').value; q.required = row.querySelector('[data-k=required]').checked;
        q.options = row.querySelector('[data-k=options]').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); });
    };
    el.querySelectorAll('[data-k=type]').forEach(function (s) { s.onchange = function () { sync(); renderFormEditor(el, rerender); }; });
    $('fe-addq').onclick = function () { sync(); f.questions.push({ id: 'q' + Date.now().toString(36), label: '', type: 'short', options: [], required: false }); renderFormEditor(el, rerender); };
    el.querySelectorAll('[data-qdel]').forEach(function (b) { b.onclick = function () { sync(); f.questions.splice(Number(b.getAttribute('data-qdel')), 1); renderFormEditor(el, rerender); }; });
    el.querySelectorAll('[data-qup]').forEach(function (b) { b.onclick = function () { sync(); var i = Number(b.getAttribute('data-qup')); if (i > 0) { var x = f.questions.splice(i, 1)[0]; f.questions.splice(i - 1, 0, x); } renderFormEditor(el, rerender); }; });
    $('fe-cancel').onclick = function () { S.formEdit = null; rerender(); };
    var del = $('fe-del'); if (del) del.onclick = async function () { if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Tap again: deletes its applications too'; return; } await sb.from('app_forms').delete().eq('id', f.id); S.formEdit = null; S.msg = 'Form deleted.'; await loadApps(); rerender(); };
    $('fe-save').onclick = async function () {
      sync();
      if (!f.name.trim()) { $('fe-msg').innerHTML = '<div class="ua-note bad">Give the form a name.</div>'; return; }
      if (f.questions.some(function (q) { return !q.label.trim() || ((q.type === 'choice' || q.type === 'check') && !q.options.length); })) { $('fe-msg').innerHTML = '<div class="ua-note bad">Every question needs text, and pick questions need options.</div>'; return; }
      var row = { name: f.name.trim(), kind: f.kind, intro: f.intro.trim() || null, questions: f.questions };
      var r;
      if (f.isNew) { row.id = f.name.toLowerCase().replace(/season\s*(\d+)/, 's$1').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + Date.now().toString(36).slice(-4); row.is_open = false; r = await sb.from('app_forms').insert(row); }
      else r = await sb.from('app_forms').update(row).eq('id', f.id);
      if (r.error) { $('fe-msg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      S.formEdit = null; S.msg = 'Form saved.' + (f.isNew ? ' It starts closed; open it when you\'re ready.' : ''); await loadApps(); rerender();
    };
  }

  // ---- Tickets ----
  async function loadTickets() {
    var t = await sb.from('tickets').select('*, profiles!tickets_user_id_fkey(gamertag, discord_name, avatar_url)').order('updated_at', { ascending: false }).limit(300);
    S.tickets = t.data || [];
  }
  function renderTickets(el, rerender) {
    if (S.tOpen) {
      var t = S.tickets.filter(function (x) { return x.id === S.tOpen; })[0];
      el.innerHTML = tabMsg() + '<div><button class="ua-btn ghost small" type="button" id="ua-tback">All tickets</button></div><section class="ua-card"><div>' + who(t.profiles) + '</div>' + thread(t, S.tMsgs, true) +
        '<div class="ua-field"><label for="ua-tcat2">Category</label><select id="ua-tcat2">' + CATS.map(function (c) { return '<option value="' + c[0] + '"' + (t.category === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div></section>';
      $('ua-tback').onclick = function () { S.tOpen = null; rerender(); };
      var refresh = async function () { await loadTickets(); S.tMsgs = await loadThread(t.id); rerender(); };
      $('ua-send').onclick = function () { sendReply(t, refresh); };
      var cl = $('ua-close'); if (cl) cl.onclick = async function () { await sb.from('tickets').update({ status: 'closed' }).eq('id', t.id); S.msg = 'Ticket closed.'; S.tOpen = null; await loadTickets(); rerender(); };
      $('ua-tcat2').onchange = async function () { await sb.from('tickets').update({ category: this.value }).eq('id', t.id); await loadTickets(); };
      return;
    }
    var list = S.tickets.filter(function (t) { return S.tFilter === 'all' || t.status === S.tFilter; });
    el.innerHTML = tabMsg() + '<section class="ua-card"><div class="ua-head"><h2>Support tickets</h2><p class="ua-sub">"With staff" needs a reply from us. Replying moves it to "Waiting on player" until they answer.</p></div>' +
      '<div class="ua-filters"><select id="ua-tf">' + [['open', 'With staff'], ['waiting', 'Waiting on player'], ['closed', 'Closed'], ['all', 'Everything']].map(function (o) { return '<option value="' + o[0] + '"' + (S.tFilter === o[0] ? ' selected' : '') + '>' + o[1] + ' (' + (o[0] === 'all' ? S.tickets.length : S.tickets.filter(function (t) { return t.status === o[0]; }).length) + ')</option>'; }).join('') + '</select></div>' +
      (list.length ? list.map(function (t) { var st = TSTAT[t.status] || [t.status, '']; return '<button type="button" class="ua-trow" data-tk="' + t.id + '">' + who(t.profiles) + '<span><strong>' + esc(t.subject) + '</strong><small>#' + t.id + ' · ' + esc(catName(t.category)) + ' · ' + day(t.updated_at) + '</small></span><span class="ua-badge' + st[1] + '">' + st[0] + '</span></button>'; }).join('') : '<p class="ua-sub">Nothing here.</p>') + '</section>';
    $('ua-tf').onchange = function () { S.tFilter = this.value; rerender(); };
    el.querySelectorAll('[data-tk]').forEach(function (b) { b.onclick = async function () { S.tOpen = Number(b.getAttribute('data-tk')); S.tMsgs = await loadThread(S.tOpen); rerender(); }; });
  }

  // ---- News ----
  async function loadStaffPosts() { var p = await sb.from('posts').select('*').order('created_at', { ascending: false }).limit(100); S.posts = p.data || []; }
  function renderPosts(el, rerender) {
    var e = S.postEdit;
    var form = e ? '<section class="ua-card"><h2>' + (e.id ? 'Edit post' : 'New post') + '</h2>' +
      '<div class="ua-grid"><div class="ua-field"><label for="pe-title">Title</label><input type="text" id="pe-title" maxlength="140" value="' + esc(e.title || '') + '"></div>' +
      '<div class="ua-field"><label for="pe-kind">Section</label><select id="pe-kind">' + (U.role === 'media' ? '' : '<option value="news"' + (e.kind === 'news' ? ' selected' : '') + '>News</option>') + '<option value="media"' + (e.kind === 'media' ? ' selected' : '') + '>Media</option></select></div></div>' +
      '<div class="ua-field"><label for="pe-body">Post</label><textarea id="pe-body" maxlength="8000" style="height:200px">' + esc(e.body || '') + '</textarea><span class="ua-hint">Leave a blank line between paragraphs.</span></div>' +
      '<div class="ua-field"><label for="pe-link">Link (optional: video, stream, graphic, Discord post)</label><input type="text" id="pe-link" maxlength="400" value="' + esc(e.link || '') + '" placeholder="https://"></div>' +
      '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" id="pe-pin"' + (e.pinned ? ' checked' : '') + '> Pin to the top</label><label class="ua-inline"><input type="checkbox" id="pe-pub"' + (e.published !== false ? ' checked' : '') + '> Published</label></div>' +
      '<div id="pe-msg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="pe-save">' + (e.id ? 'Save' : 'Post it') + '</button><button class="ua-btn ghost" type="button" id="pe-cancel">Cancel</button>' + (e.id ? '<button class="ua-btn ghost" type="button" id="pe-del" style="margin-left:auto">Delete</button>' : '') + '</div></section>' : '';
    el.innerHTML = tabMsg() + form + '<section class="ua-card"><div class="ua-status"><h2>News and media posts</h2>' + (e ? '' : '<button class="ua-btn small" type="button" id="pe-new" style="margin-left:auto">New post</button>') + '</div>' +
      (S.posts.length ? S.posts.map(function (p) { return '<button type="button" class="ua-trow" data-pe="' + p.id + '"><span><strong>' + esc(p.title) + '</strong><small>' + esc(p.kind === 'media' ? 'Media' : 'News') + ' · ' + day(p.created_at) + '</small></span>' + (p.pinned ? '<span class="ua-badge">PINNED</span>' : '') + '<span class="ua-badge' + (p.published ? '' : ' off') + '">' + (p.published ? 'LIVE' : 'DRAFT') + '</span></button>'; }).join('') : '<p class="ua-sub">No posts yet. Post the Season 9 announcement so the home page has something.</p>') + '</section>';
    var nb = $('pe-new'); if (nb) nb.onclick = function () { S.postEdit = { kind: U.role === 'media' ? 'media' : 'news', published: true }; rerender(); };
    el.querySelectorAll('[data-pe]').forEach(function (b) { b.onclick = function () { S.postEdit = JSON.parse(JSON.stringify(S.posts.filter(function (p) { return p.id === Number(b.getAttribute('data-pe')); })[0])); rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); }; });
    if (!e) return;
    $('pe-cancel').onclick = function () { S.postEdit = null; rerender(); };
    var del = $('pe-del'); if (del) del.onclick = async function () { if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Tap again to delete'; return; } await sb.from('posts').delete().eq('id', e.id); S.postEdit = null; S.msg = 'Post deleted.'; await loadStaffPosts(); rerender(); };
    $('pe-save').onclick = async function () {
      var row = { title: $('pe-title').value.trim(), kind: $('pe-kind').value, body: $('pe-body').value.trim(), link: $('pe-link').value.trim() || null, pinned: $('pe-pin').checked, published: $('pe-pub').checked };
      if (row.title.length < 3) { $('pe-msg').innerHTML = '<div class="ua-note bad">Add a title.</div>'; return; }
      if (row.link && !/^https?:\/\//i.test(row.link)) { $('pe-msg').innerHTML = '<div class="ua-note bad">Links need to start with https://</div>'; return; }
      var r = e.id ? await sb.from('posts').update(row).eq('id', e.id) : await sb.from('posts').insert(Object.assign({ author: U.user.id }, row));
      if (r.error) { $('pe-msg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      S.postEdit = null; S.msg = row.published ? 'Posted. It\'s live on the ' + (row.kind === 'media' ? 'Media' : 'News') + ' page' + (row.kind === 'news' ? ' and the home page.' : '.') : 'Saved as a draft.'; await loadStaffPosts(); rerender();
    };
  }

  // ---- Staff and roles ----
  var RANK = { lead: 0, founder: 1, commish: 2, staff: 3, media: 3 };
  async function loadStaffRows() { var r = await sb.from('staff').select('*, profiles(gamertag, discord_name, avatar_url)').order('added_at'); S.staffRows = r.data || []; }
  function renderStaffRoles(el, rerender) {
    var me = U.role, canManage = me === 'lead' || me === 'founder';
    var assignable = Object.keys(U.ROLE_NAME).filter(function (k) { return k !== 'lead' && (me === 'lead' || (me === 'founder' && RANK[k] > 1)); });
    var canTouch = function (role) { return canManage && role !== 'lead' && (me === 'lead' || RANK[role] > 1); };
    el.innerHTML = tabMsg() + '<section class="ua-card"><div class="ua-head"><h2>Staff and roles</h2><p class="ua-sub">Lead Founder: everything. Founder: everything, but can\'t manage other Founders. NHL Commissioner: league tools, applications and security. League Staff: signups, claims, positions and tickets. Media: news and media posts.</p></div>' +
      S.staffRows.sort(function (a, b) { return RANK[a.role] - RANK[b.role]; }).map(function (s) {
        return '<div class="ua-hrow">' + who(s.profiles) + '<span style="flex:1 1 auto"></span>' + (canTouch(s.role) ? '<select data-srole="' + s.user_id + '" aria-label="Role">' + assignable.map(function (k) { return '<option value="' + k + '"' + (s.role === k ? ' selected' : '') + '>' + U.ROLE_NAME[k] + '</option>'; }).join('') + '</select><button class="ua-btn ghost small" type="button" data-sdel="' + s.user_id + '">Remove</button>' : '<span class="ua-badge">' + esc(U.ROLE_NAME[s.role].toUpperCase()) + '</span>') + '</div>';
      }).join('') + '</section>' +
      (canManage ? '<section class="ua-card"><h2>Add staff</h2><div class="ua-field"><label for="ua-sq">Find a player (they need to have logged in once)</label><input type="text" id="ua-sq" placeholder="Gamertag or Discord name" autocomplete="off"></div><div id="ua-sres"></div></section>' : '');
    el.querySelectorAll('[data-srole]').forEach(function (s) { s.onchange = async function () { var r = await sb.from('staff').update({ role: s.value }).eq('user_id', s.getAttribute('data-srole')); S.msg = r.error ? 'Could not change role: ' + r.error.message : 'Role updated.'; await loadStaffRows(); rerender(); }; });
    el.querySelectorAll('[data-sdel]').forEach(function (b) { b.onclick = async function () { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to remove'; return; } var r = await sb.from('staff').delete().eq('user_id', b.getAttribute('data-sdel')); S.msg = r.error ? r.error.message : 'Removed from staff.'; await loadStaffRows(); rerender(); }; });
    var q = $('ua-sq'); if (!q) return;
    var timer;
    q.oninput = function () { clearTimeout(timer); timer = setTimeout(async function () {
      var v = q.value.trim().replace(/[%,()]/g, ''); if (v.length < 2) { $('ua-sres').innerHTML = ''; return; }
      var r = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%').limit(8);
      var have = {}; S.staffRows.forEach(function (s) { have[s.user_id] = 1; });
      $('ua-sres').innerHTML = (r.data || []).map(function (p) { return '<div class="ua-hrow">' + who(p) + '<span style="flex:1 1 auto"></span>' + (have[p.id] ? '<span class="ua-fine">Already staff</span>' : '<select data-arole="' + p.id + '" aria-label="Role">' + assignable.map(function (k) { return '<option value="' + k + '"' + (k === 'staff' ? ' selected' : '') + '>' + U.ROLE_NAME[k] + '</option>'; }).join('') + '</select><button class="ua-btn small" type="button" data-add="' + p.id + '">Add</button>') + '</div>'; }).join('') || '<p class="ua-fine">No one found. They need to log in on the site once first.</p>';
      $('ua-sres').querySelectorAll('[data-add]').forEach(function (b) { b.onclick = async function () { var id = b.getAttribute('data-add'); var role = $('ua-sres').querySelector('[data-arole="' + id + '"]').value; var r2 = await sb.from('staff').insert({ user_id: id, role: role }); S.msg = r2.error ? 'Could not add: ' + r2.error.message : 'Added as ' + U.ROLE_NAME[role] + '.'; await loadStaffRows(); rerender(); }; });
    }, 250); };
  }

  // ---- Security ----
  async function loadSeen() { var r = await sb.from('account_seen').select('*, profiles(gamertag, discord_name, avatar_url, discord_created)').order('last_seen', { ascending: false }).limit(5000); S.seen = r.data || []; }
  function sharedGroups() {
    var by = {}; S.seen.forEach(function (r) { (by[r.ip] = by[r.ip] || []).push(r); });
    return Object.keys(by).filter(function (ip) { return by[ip].length > 1; }).map(function (ip) { return { ip: ip, rows: by[ip] }; });
  }
  function renderSecurity(el) {
    var groups = sharedGroups();
    var young = U.staff.rows.map(function (r) { return r.profiles || {}; }).filter(function (p) { return p.discord_created && (Date.now() - new Date(p.discord_created).getTime()) < 90 * 86400000; });
    var accounts = {}; S.seen.forEach(function (r) { accounts[r.user_id] = 1; });
    el.innerHTML = '<section class="ua-card"><div class="ua-head"><h2>Shared connections</h2><p class="ua-sub">Accounts that have logged in from the same internet address. Often siblings, roommates or a LAN, but worth a look for duplicate accounts. Nothing is blocked automatically.</p></div>' +
      (groups.length ? groups.map(function (g) { return '<div class="ua-secgroup"><span class="ua-fine">Address ending ' + esc(g.ip.slice(-7)) + ' · ' + g.rows.length + ' accounts</span>' + g.rows.map(function (r) { return '<div class="ua-hrow">' + who(r.profiles) + '<span class="ua-fine" style="margin-left:auto">last seen ' + day(r.last_seen) + ' · ' + r.hits + ' logins</span></div>'; }).join('') + '</div>'; }).join('') : '<p class="ua-sub">No shared addresses so far.</p>') +
      '<p class="ua-fine">' + Object.keys(accounts).length + ' accounts tracked. Addresses are recorded once per browser session at login.</p></section>' +
      '<section class="ua-card"><div class="ua-head"><h2>New Discord accounts</h2><p class="ua-sub">Signed up with a Discord account under 90 days old.</p></div>' + (young.length ? young.map(function (p) { return '<div class="ua-hrow">' + who(p) + '<span class="ua-flag" style="margin-left:auto">Discord ' + U.age(p.discord_created) + ' old</span></div>'; }).join('') : '<p class="ua-sub">None this season.</p>') + '</section>';
  }

  window.UHLStaffCounts = function () {
    return { apps: S.apps.filter(function (a) { return a.status === 'new'; }).length, tickets: S.tickets.filter(function (x) { return x.status === 'open'; }).length,
      oldTickets: S.tickets.filter(function (x) { return x.status === 'open' && Date.now() - new Date(x.updated_at).getTime() > 86400000; }).length, security: S.seen.length ? sharedGroups().length : 0 };
  };
  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'apps', label: 'Applications', roles: LEAD, load: loadApps, count: function () { return S.apps.filter(function (a) { return a.status === 'new'; }).length; }, render: renderApps },
    { id: 'tickets', label: 'Tickets', roles: SUPPORT, load: loadTickets, count: function () { return S.tickets.filter(function (t) { return t.status === 'open'; }).length; }, render: renderTickets },
    { id: 'news', label: 'News', roles: POSTERS, load: loadStaffPosts, render: renderPosts },
    { id: 'roles', label: 'Staff and roles', roles: ALL, load: loadStaffRows, render: renderStaffRoles },
    { id: 'security', label: 'Security', roles: LEAD, load: loadSeen, count: function () { return sharedGroups().length; }, render: renderSecurity }
  ]);
})();
