/* UHL live site, part 2: profile extras, Apply, Support tickets, News, and the matching staff panel tabs.
   Loaded after live.js; uses the helpers it shares on window.UHLLive. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var LEAD = ['lead', 'founder', 'commish'], SUPPORT = ['lead', 'founder', 'commish', 'staff'], POSTERS = ['lead', 'founder', 'commish', 'media'], ALL = ['lead', 'founder', 'commish', 'staff', 'media'];
  var day = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  var when = function (d) { return window.UHLTime ? window.UHLTime.when(d) : new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var who = function (p, editId, publicLink) { p = p || {}; var name = esc(U.displayName(p,p.id,!!U.role)); if (publicLink && p.id) name = '<a class="ua-link" href="profile.html#' + encodeURIComponent(p.id) + '" target="_blank" rel="noopener" title="Open player profile in a new tab">' + name + '</a>'; if (editId && SUPPORT.indexOf(U.role) >= 0 && typeof window.UHLOpenPlayer === 'function') name = '<button type="button" class="ua-link" id="ua-ticket-player" style="border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer;text-align:left" title="Open editable player profile">' + name + '</button>'; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + name + '</strong><small>' + esc(p.discord_name || '') + '</small></span></span>'; };
  var paras = function (s) { return esc(s || '').split(/\n{2,}/).map(function (x) { return '<p>' + x.replace(/\n/g, '<br>') + '</p>'; }).join(''); };
  var linkify = function (u) { return /^https?:\/\//i.test(u || '') ? u : ''; };
  // News posts are typed as plain text and formatted here (nothing typed is ever treated as HTML):
  //   a short line in CAPITALS, or a line starting with "## ", becomes a heading
  //   lines starting with "•", "-" or "*" become a bullet list; "1." starts a numbered list
  //   **bold**, *italic*, and web or discord.gg links become clickable
  //   in a bullet, a short label before the first colon is bold ("Profiles: your stats...")
  function inlineFmt(t) {
    return esc(t)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=[\s.,!?)]|$)/g, '$1<em>$2</em>')
      .replace(/(^|[\s(])((?:https?:\/\/|discord\.gg\/)[^\s<)]+[^\s<).,!?:;])/g, function (m, pre, url) { return pre + '<a class="ua-link" href="' + (/^https?:/.test(url) ? url : 'https://' + url) + '" target="_blank" rel="noopener">' + url + '</a>'; });
  }
  function isHeading(line) { var t = line.trim(); return /^#{1,3}\s+\S/.test(t) || (t.length <= 60 && /[A-Z]{3}/.test(t) && t === t.toUpperCase() && !/[.!?,]$/.test(t)); }
  function richText(src) {
    var out = '', list = null, para = [];
    var flushPara = function () { if (para.length) { out += '<p>' + para.map(inlineFmt).join('<br>') + '</p>'; para = []; } };
    var flushList = function () { if (list) { out += '</' + list + '>'; list = null; } };
    String(src || '').replace(/\r/g, '').split('\n').forEach(function (raw) {
      var line = raw.replace(/\s+$/, ''), t = line.trim(), m;
      if (!t) { flushPara(); flushList(); return; }
      if ((m = t.match(/^(?:[•\-*]|–)\s+(.*)$/)) || (m = t.match(/^(\d+)[.)]\s+(.*)$/))) {
        var kind = /^\d/.test(t) ? 'ol' : 'ul', item = m[m.length - 1];
        flushPara(); if (list !== kind) { flushList(); out += '<' + kind + '>'; list = kind; }
        var lab = item.match(/^([^:]{2,40}):\s+(.+)$/);
        out += '<li>' + (lab && !/https?$|discord\.gg$/i.test(lab[1]) ? '<strong>' + inlineFmt(lab[1]) + ':</strong> ' + inlineFmt(lab[2]) : inlineFmt(item)) + '</li>';
        return;
      }
      flushList();
      if (isHeading(t) && !para.length) { out += '<h3>' + inlineFmt(t.replace(/^#{1,3}\s+/, '')) + '</h3>'; return; }
      para.push(t);
    });
    flushPara(); flushList();
    return out;
  }
  function plainText(src) { return String(src || '').replace(/\*\*?([^*\n]+)\*\*?/g, '$1').replace(/^#{1,3}\s+/gm, '').replace(/^\s*(?:[•\-*]|\d+[.)])\s+/gm, '').replace(/\s+/g, ' ').trim(); }
  var host = function () { return U.appHost(); };
  var need = function (title, text) { host().innerHTML = U.loginCard(title, text); $('ua-login').onclick = U.login; };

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
    var p = U.profile || {};
    var mineBy = {}; apply.mine.forEach(function (a) { if (a.status !== 'withdrawn') mineBy[a.form_id] = a; });
    if (!apply.open || !apply.forms.some(function (f) { return f.id === apply.open; })) apply.open = apply.forms[0] ? apply.forms[0].id : null;
    var closes = function (f) { return f.closes_on ? 'Closes ' + new Date(f.closes_on + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Open now'; };
    var h = apply.msg ? '<div class="ua-note">' + esc(apply.msg) + '</div>' : '';
    if (!apply.forms.length) h += '<section class="ua-card"><h2>No applications open</h2><p class="ua-sub">Nothing is open right now. Keep an eye on the Discord.</p></section>';
    else h += '<div class="ap-pick" role="tablist">' + apply.forms.map(function (f) { var mine = mineBy[f.id];
      return '<button type="button" role="tab" class="ap-card" data-form="' + esc(f.id) + '" aria-selected="' + (apply.open === f.id) + '"><strong>' + esc(f.name) + '</strong><span>' + esc((f.intro || '').slice(0, 140)) + '</span><em>' + (mine ? 'Applied · ' + esc((APP_STATUS[mine.status] || [mine.status])[0].toLowerCase()) : esc(closes(f))) + '</em></button>'; }).join('') + '</div>';
    var f = apply.forms.filter(function (x) { return x.id === apply.open; })[0];
    if (f) {
      var mine = mineBy[f.id];
      h += '<section class="ua-card"><h2>' + esc(f.name) + '</h2>';
      if (mine) {
        var st = APP_STATUS[mine.status] || [mine.status, ''];
        h += '<div class="ua-status"><span class="ua-badge' + st[1] + '">' + st[0] + '</span><span class="ua-fine">Sent ' + day(mine.created_at) + '. Staff reach out on Discord about next steps.</span></div>' +
          ((mine.status === 'new' || mine.status === 'reviewing') ? '<div class="ua-actions"><button class="ua-btn ghost small" type="button" data-wd="' + mine.id + '">Withdraw this application</button></div>' : '');
      } else {
        h += (f.intro ? '<p class="ua-sub" style="margin-top:-6px">' + esc(f.intro) + '</p>' : '') +
          '<div class="ap-basics"><span><small>Gamertag</small><strong>' + esc(p.gamertag || 'Not set') + '</strong></span><span><small>Discord</small><strong>' + esc(p.discord_name || '') + '</strong></span><span><small>Platform</small><strong>' + (p.platform === 'xbox' ? 'Xbox' : p.platform === 'playstation' ? 'PlayStation' : 'Not set') + '</strong></span><span><small>Time zone</small><strong>' + esc(p.timezone || 'Not set') + '</strong></span><a class="ua-link" href="account.html">Change on My account</a></div>' +
          '<form id="ua-appform" data-form="' + esc(f.id) + '" class="ua-appform" novalidate>' + (f.questions || []).map(function (q) { return qInput(q); }).join('') +
          '<div id="ua-amsg"></div><div class="ap-foot"><span class="ua-fine">Your application is only seen by league staff.</span><button class="ua-btn" type="submit">Send application</button></div></form>';
      }
      h += '</section>';
    }
    h += '<section class="ua-card"><h2>Your applications</h2>' + (apply.mine.length ? apply.mine.map(function (a) { var st = APP_STATUS[a.status] || [a.status, ''];
      return '<div class="ua-hrow"><span><strong>' + esc((a.app_forms || {}).name || a.form_id) + '</strong><small>Sent ' + day(a.created_at) + '</small></span><span class="ua-badge' + st[1] + '">' + st[0] + '</span></div>'; }).join('') : '<p class="ua-sub">Nothing sent yet.</p>') + '</section>';
    host().innerHTML = h;
    host().querySelectorAll('[data-form].ap-card').forEach(function (b) { b.onclick = function () { apply.open = b.getAttribute('data-form'); apply.msg = ''; renderApply(); }; });
    host().querySelectorAll('[data-wd]').forEach(function (b) { b.onclick = async function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to withdraw'; return; }
      await sb.from('applications').update({ status: 'withdrawn' }).eq('id', Number(b.getAttribute('data-wd')));
      apply.msg = 'Application withdrawn.'; await loadApply(); renderApply();
    }; });
    var form = $('ua-appform');
    if (form) form.onsubmit = async function (e) {
      e.preventDefault();
      var r = readAnswers(form, f.questions || []);
      if (r.missing) { $('ua-amsg').innerHTML = '<div class="ua-note bad">Please answer: ' + esc(r.missing) + '</div>'; return; }
      r.answers._basics = { gamertag: p.gamertag || '', discord: p.discord_name || '', platform: p.platform || '', timezone: p.timezone || '' };
      var btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending...';
      var prev = apply.mine.filter(function (a) { return a.form_id === f.id; })[0];
      var res = prev ? await sb.from('applications').update({ answers: r.answers, status: 'new' }).eq('id', prev.id) : await sb.from('applications').insert({ form_id: f.id, user_id: U.user.id, answers: r.answers });
      if (res.error) { btn.disabled = false; btn.textContent = 'Send application'; $('ua-amsg').innerHTML = '<div class="ua-note bad">Could not send: ' + esc(res.error.message) + '</div>'; return; }
      apply.msg = 'Application sent. Staff will reach out on Discord.'; await loadApply(); renderApply(); window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }

  // ---------------- Support tickets ----------------
  var CATS = [['question', 'Question', 'Rules, signups, how things work'], ['dispute', 'Game dispute', 'Score, stats or a result'], ['complaint', 'Complaint', 'Something that was not fair'], ['report', 'Report a player', 'Conduct, cheating, alt accounts'], ['trade', 'Trade or contract', 'Approvals, bids, cap'], ['account', 'Account', 'Gamertag, history, access'], ['bug', 'Site bug', 'Something broken on the website'], ['other', 'Something else', 'Anything not listed'], ['position', 'Position or signup', '']];
  var catName = function (k) { var c = CATS.filter(function (x) { return x[0] === k; })[0]; return c ? c[1] : k; };
  var TSTAT = { open: ['WITH STAFF', ''], waiting: ['WAITING ON PLAYER', ''], closed: ['CLOSED', ' off'] };
  var PSTAT = { open: ['WAITING ON STAFF', 'warn'], waiting: ['STAFF REPLIED', 'acc'], closed: ['RESOLVED', 'good'] };
  var sup = { list: [], open: null, msgs: [], msg: '', cat: 'question' };

  sup.refs={player:[],game:[]};sup.refCache={};
  function referencePicker(){
    return '<div class="ua-field"><label>Related players and games (optional)</label><span class="ua-hint">Select any relevant accounts or games. Staff can open them directly. References stay inside this ticket.</span>'+
      ['player','game'].map(function(k){return '<div class="ua-field"><label for="tk-ref-'+k+'">'+(k==='player'?'Players':'Games')+'</label><input type="text" id="tk-ref-'+k+'" placeholder="'+(k==='player'?'Search gamertag or Discord name':'Search team, date (YYYY-MM-DD), or game number')+'" autocomplete="off"><div id="tk-selected-'+k+'"></div><div id="tk-results-'+k+'" aria-live="polite"></div></div>';}).join('')+'</div>';
  }
  function wireReferencePicker(){
    ['player','game'].forEach(function(k){
      var input=$('tk-ref-'+k),selected=$('tk-selected-'+k),results=$('tk-results-'+k),timer,seq=0;
      if(!input)return;
      function paintSelected(){selected.innerHTML=sup.refs[k].map(function(r,i){return '<div class="ua-hrow"><span>'+esc(r.label)+'</span><button type="button" class="ua-btn ghost small" data-remove-ref="'+i+'">Remove</button></div>';}).join('');selected.querySelectorAll('[data-remove-ref]').forEach(function(b){b.onclick=function(){sup.refs[k].splice(Number(b.dataset.removeRef),1);paintSelected();};});}
      async function search(){
        var n=++seq,q=input.value.trim();if(k==='player'&&q.length<2){results.innerHTML='';return;}
        results.textContent='Searching…';
        var r=await sb.rpc(k==='player'?'ticket_search_players':'ticket_search_games',k==='player'?{p_query:q}:{p_query:q,p_season:null});
        if(n!==seq||!input.isConnected)return;
        if(r.error){results.textContent=r.error.message;return;}
        var rows=(r.data||[]).filter(function(x){return !sup.refs[k].some(function(y){return String(y.id)===String(x.id);});});
        results.innerHTML=rows.length?rows.map(function(x,i){return '<button type="button" class="ua-trow" data-add-ref="'+i+'"><span>'+esc(x.label)+'</span><span class="ua-fine">Add</span></button>';}).join(''):'<p class="ua-fine">No matches.</p>';
        results.querySelectorAll('[data-add-ref]').forEach(function(b){b.onclick=function(){if(sup.refs[k].length>=20){results.textContent='Maximum 20 references of each type.';return;}sup.refs[k].push(rows[Number(b.dataset.addRef)]);++seq;input.value='';results.innerHTML='';paintSelected();};});
      }
      input.oninput=function(){++seq;clearTimeout(timer);timer=setTimeout(search,250);};if(k==='game')input.onfocus=function(){if(!input.value)search();};paintSelected();
    });
  }
  async function loadTicketRefs(id){
    var r=await sb.rpc('ticket_reference_details',{p_ticket:id});
    sup.refCache[id]=r.error?null:r.data||[];
  }
  function ticketRefs(t){
    var rows=sup.refCache[t.id];
    if(rows===null)return '<p class="ua-fine">References could not be loaded.</p>';
    if(!rows||!rows.length)return '';
    return '<div class="ua-field"><label>Related players and games</label>'+rows.map(function(r){var href=r.kind==='player'?'profile.html#'+encodeURIComponent(r.ref_id):'game.html?id='+encodeURIComponent(r.ref_id);return '<div><a class="ua-link" target="_blank" rel="noopener" href="'+href+'">'+(r.kind==='player'?'Player: ':'Game: ')+esc(r.label)+'</a></div>';}).join('')+'</div>';
  }

  async function loadSupport() {
    sup.list = [];
    if (!U.user) return;
    var t = await sb.from('tickets').select('*').eq('user_id', U.user.id).order('updated_at', { ascending: false });
    sup.list = t.data || [];
  }
  async function loadThread(id) {
    var m = await sb.from('ticket_messages').select('*, profiles!ticket_messages_author_fkey(id, gamertag, discord_name, avatar_url)').eq('ticket_id', id).order('created_at');
    await loadTicketRefs(id);
    return m.data || [];
  }
  function thread(t, msgs, staffView) {
    var st = TSTAT[t.status] || [t.status, ''];
    var label = staffView ? st[0] : (t.status === 'waiting' ? 'STAFF REPLIED' : t.status === 'open' ? 'WAITING FOR STAFF' : 'CLOSED');
    return '<div class="ua-status"><h2>' + esc(t.subject) + '</h2><span class="ua-badge' + st[1] + '">' + label + '</span></div><p class="ua-fine" style="margin:0">#' + t.id + ' · ' + esc(catName(t.category)) + ' · opened ' + when(t.created_at) + '</p>' +
      ticketRefs(t) + '<div class="ua-thread">' + msgs.map(function (m) { var p = m.profiles || {};
        return '<div class="ua-msg' + (m.from_staff ? ' staff' : '') + '"><div class="ua-msgh"><strong>' + esc(U.displayName(p,m.author,false)) + '</strong>' + (m.from_staff ? '<span class="ua-badge">STAFF</span>' : '') + '<small>' + when(m.created_at) + '</small></div>' + paras(m.body) + '</div>'; }).join('') + '</div>' +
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
    if (!U.user) return need('Help and tickets', 'Log in with Discord to open a ticket with league staff.');
    host().classList.add('ua-wide2');
    var open = sup.list.filter(function (t) { return t.status !== 'closed'; }).length;
    var left = '<section class="ua-card"><h2>New ticket</h2><form id="ua-tform" class="ua-appform" novalidate><div class="tk-cats" role="radiogroup" aria-label="What is it about?">' + CATS.slice(0, 8).map(function (c) {
        return '<label class="tk-cat"><input type="radio" name="tkcat" value="' + c[0] + '"' + (sup.cat === c[0] ? ' checked' : '') + '><span><strong>' + esc(c[1]) + '</strong><small>' + esc(c[2]) + '</small></span></label>'; }).join('') + '</div>' +
      '<div class="ua-field"><label for="ua-tsub">Subject</label><input type="text" id="ua-tsub" maxlength="120" placeholder="A short summary" value="' + esc(sup.subj || '') + '"></div>' +
      '<div class="ua-field"><label for="ua-tbody">Details</label><textarea id="ua-tbody" maxlength="4000" placeholder="' + (sup.subj ? 'Your new gamertag exactly as it shows in EA, and why it changed' : 'What happened, when, and what you\'d like staff to do') + '"></textarea><span class="ua-hint">Got screenshots or clips? Paste links (Discord, Imgur, YouTube, Twitch). Uploads are coming soon.</span></div>' +
      referencePicker() + '<div id="ua-tfmsg"></div><button class="ua-btn tk-send" type="submit">Send ticket</button></form></section>';
    var right = '<section class="ua-card"><div class="ua-status"><h2>My tickets</h2><span class="ua-fine" style="margin-left:auto">' + open + ' open · ' + sup.list.length + ' total</span></div>' + (sup.msg ? '<div class="ua-note">' + esc(sup.msg) + '</div>' : '') +
      (sup.list.length ? sup.list.map(function (t) {
        var st = PSTAT[t.status] || [t.status, ''], isOpen = sup.open === t.id;
        var head = '<button type="button" class="tk-head" data-t="' + t.id + '" aria-expanded="' + isOpen + '"><span><small>#' + t.id + ' · ' + esc(catName(t.category)) + ' · ' + day(t.created_at) + '</small><strong>' + esc(t.subject) + '</strong></span><span class="tk-chip ' + st[1] + '">' + st[0] + '</span></button>';
        if (!isOpen) return '<div class="tk-item">' + head + '</div>';
        return '<div class="tk-item open">' + head + '<div class="tk-thread">' + ticketRefs(t) + sup.msgs.map(function (m) { var mine = m.author === U.user.id, pr = m.profiles || {};
          return '<div class="tk-msg' + (mine ? ' mine' : '') + '"><small>' + (mine ? 'You' : esc(U.displayName(pr,m.author,false)) + (m.from_staff ? ' (staff)' : '')) + ' · ' + when(m.created_at) + '</small>' + paras(m.body) + '</div>'; }).join('') +
          '<div class="tk-reply"><input type="text" id="ua-reply" maxlength="4000" placeholder="' + (t.status === 'closed' ? 'Reply to reopen this ticket' : 'Reply to staff') + '" aria-label="Reply"><button class="ua-btn" type="button" id="ua-send">Reply</button></div><div id="ua-tmsg"></div>' +
          (t.status !== 'closed' ? '<button type="button" class="ua-link tk-done" id="ua-close">It\'s sorted, mark resolved</button>' : '') + '</div></div>';
      }).join('') : '<p class="ua-sub">No tickets yet. Open one any time you need staff.</p>') + '</section>';
    host().innerHTML = '<div class="tk-cols">' + left + right + '</div>';
    host().querySelectorAll('input[name=tkcat]').forEach(function (r) { r.onchange = function () { sup.cat = r.value; var d = $('ua-tbody'); if (d) d.placeholder = r.value === 'bug' ? 'Which page, what you clicked, what you expected, and what happened instead' : 'What happened, when, and what you\'d like staff to do'; }; });
    host().querySelectorAll('[data-t]').forEach(function (b) { b.onclick = async function () { var id = Number(b.getAttribute('data-t')); sup.msg = ''; if (sup.open === id) { sup.open = null; } else { sup.open = id; sup.msgs = await loadThread(id); } renderSupport(); }; });
    wireReferencePicker();
    var tf = $('ua-tform');
    tf.onsubmit = async function (e) {
      e.preventDefault();
      var subject = $('ua-tsub').value.trim(), body = $('ua-tbody').value.trim();
      if (subject.length < 3 || !body) { $('ua-tfmsg').innerHTML = '<div class="ua-note bad">Add a subject and some details.</div>'; return; }
      var b = tf.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Sending...';
      if (sup.cat === 'bug') body += '\n\n(Sent from ' + (document.referrer || location.href) + ' · ' + navigator.userAgent.slice(0, 180) + ' · screen ' + screen.width + 'x' + screen.height + ')';
      var r = await sb.rpc('submit_referenced_ticket',{p_category:sup.cat,p_subject:subject,p_body:body.slice(0,4000),p_players:sup.refs.player.map(function(x){return x.id;}),p_games:sup.refs.game.map(function(x){return x.id;})});
      if (r.error) { b.disabled = false; b.textContent = 'Send ticket'; $('ua-tfmsg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      sup.refs={player:[],game:[]};
      sup.subj = ''; sup.msg = 'Ticket sent. Staff replies show up right here.'; await loadSupport(); sup.open = Number(r.data); sup.msgs = await loadThread(r.data.id); renderSupport();
    };
    var send = $('ua-send');
    if (send) {
      var t0 = sup.list.filter(function (x) { return x.id === sup.open; })[0];
      var doSend = function () { var body = $('ua-reply').value.trim(); if (!body) return; send.disabled = true; sb.from('ticket_messages').insert({ ticket_id: t0.id, author: U.user.id, body: body }).then(async function (r) { if (r.error) { send.disabled = false; $('ua-tmsg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; } await loadSupport(); sup.msgs = await loadThread(t0.id); renderSupport(); }); };
      send.onclick = doSend;
      $('ua-reply').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); doSend(); } };
      var cl = $('ua-close'); if (cl) cl.onclick = async function () { await sb.from('tickets').update({ status: 'closed' }).eq('id', t0.id); await loadSupport(); renderSupport(); };
    }
  }

  // ---------------- News ----------------
  async function loadPosts(kind, n) {
    var q = sb.from('posts').select('*').eq('published', true).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(n || 30);
    if (kind) q = q.eq('kind', kind);
    var r = await q; return r.data || [];
  }
  function postCard(p, full) {
    var link = linkify(p.link);
    return '<article class="ua-card ua-post' + (full ? ' full' : '') + '"><div class="ua-postmeta">' + (p.pinned ? '<span class="ua-badge">PINNED</span>' : '') + '<span class="ua-fine">' + (p.kind === 'media' ? 'MEDIA · ' : '') + day(p.created_at) + '</span></div><h2>' + esc(p.title) + '</h2>' +
      (full ? '<div class="ua-postbody">' + richText(p.body) + '</div>' : (function (x) { return '<p class="ua-sub">' + esc(x.slice(0, 220)) + (x.length > 220 ? '…' : '') + '</p>'; })(plainText(p.body))) +
      (link ? '<a class="ua-link" href="' + esc(link) + '" target="_blank" rel="noopener">' + (p.kind === 'media' ? 'Watch or view' : 'Read more') + ' →</a>' : '') + (!full ? '<a class="ua-link" href="news.html#post-' + p.id + '">Full post</a>' : '') + '</article>';
  }
  async function renderNews(kind) {
    var posts = await loadPosts(kind);
    host().innerHTML = posts.length ? '<div class="ua-newslist">' + posts.map(function (p) { return '<div id="post-' + p.id + '">' + postCard(p, true) + '</div>'; }).join('') + '</div>' : '<section class="ua-card"><h2>Nothing posted yet</h2><p class="ua-sub">League announcements will show up here. For now, the Discord has the latest.</p></section>';
    if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView({ block: 'start' }); }
    watchViews(posts);
  }
  // Count a view when a post has been on screen for 3 seconds (once per browser per post)
  function viewerKey() {
    var k = null;
    try { k = localStorage.getItem('uhl-viewer'); if (!k) { k = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2)); localStorage.setItem('uhl-viewer', k); } } catch (e) { k = k || 'tmp-' + Math.random().toString(36).slice(2, 14); }
    return String(k).replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  }
  function watchViews(posts) {
    if (!posts.length || !window.IntersectionObserver) return;
    var seen = {}; try { seen = JSON.parse(localStorage.getItem('uhl-seen-posts') || '{}'); } catch (e) {}
    var key = viewerKey(), timers = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var id = en.target.id.replace('post-', '');
        if (seen[id]) { io.unobserve(en.target); return; }
        if (en.isIntersecting) {
          if (!timers[id]) timers[id] = setTimeout(function () {
            seen[id] = 1; try { localStorage.setItem('uhl-seen-posts', JSON.stringify(seen)); } catch (e) {}
            io.unobserve(en.target); sb.rpc('post_view', { p_post: Number(id), p_viewer: key }).then(function () {}, function () {});
          }, 3000);
        } else if (timers[id]) { clearTimeout(timers[id]); timers[id] = null; }
      });
    }, { threshold: 0.25 });
    posts.forEach(function (p) { var el = document.getElementById('post-' + p.id); if (el && !seen[p.id]) io.observe(el); });
  }
  async function renderHomeNews() {
    try { var st = await sb.rpc('public_stats'); if (st.data && st.data[0]) { window.UHLHomeStats = st.data[0]; if (window.__uhlComp) window.__uhlComp.forceUpdate(); } } catch (e) {}
    var posts = await loadPosts('news', 3);
    if (!posts.length) return;
    host().classList.add('home-wide');
    host().innerHTML = '<div class="ua-status"><h2>Latest news</h2><a class="ua-link" href="news.html" style="margin-left:auto">All news →</a></div><div class="ua-postgrid">' + posts.map(function (p) { return postCard(p, false); }).join('') + '</div>';
  }

  window.UHLPages = {
    'index.html': renderHomeNews,
    'news.html': function () { return renderNews('news'); },
    'media.html': function () { return renderNews('media'); },
    'apply.html': async function () { await loadApply(); renderApply(); },
    'support.html': async function () { if (location.hash === '#gamertag') { sup.cat = 'account'; sup.subj = 'Gamertag change'; } await loadSupport(); var m = /^#t(\d+)$/.exec(location.hash); if (m) { sup.open = Number(m[1]); sup.msgs = await loadThread(sup.open); } renderSupport(); }
  };

  // ================= Staff panel tabs =================
  var S = { apps: [], forms: [], appOpen: null, notes: [], appForm: '', appStatus: 'active', formEdit: null, tickets: [], tOpen: null, tMsgs: [], tFilter: 'open', posts: [], postEdit: null, staffRows: [], seen: [], msg: '' };
  var tabMsg = function () { var m = S.msg; S.msg = ''; return m ? '<div class="ua-note">' + esc(m) + '</div>' : ''; };

  // ---- Applications ----
  var APP_LABEL = { new: 'New', reviewing: 'Reviewing', interview: 'Interview', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' };
  async function loadApps() {
    var a = await sb.from('applications').select('*, app_forms(name), profiles!applications_user_id_fkey(id, gamertag, discord_name, avatar_url, discord_created)').order('created_at', { ascending: false });
    S.apps = a.data || [];
    var f = await sb.from('app_forms').select('*').order('created_at');
    S.forms = f.data || [];
  }
  function renderApps(el, rerender) {
    if (S.formEdit) return renderFormEditor(el, rerender);
    var list = S.apps.filter(function (a) { return (!S.appForm || a.form_id === S.appForm) && (S.appStatus === 'all' || (S.appStatus === 'active' ? ['new', 'reviewing', 'interview'].indexOf(a.status) >= 0 : a.status === S.appStatus)); });
    var h = tabMsg() + '<section class="ua-card"><div class="ua-head"><h2>Application forms</h2><p class="ua-sub">Open a form and it shows on the public Apply page. Close it to stop new applications.</p></div>' +
      S.forms.map(function (f) { var n = S.apps.filter(function (a) { return a.form_id === f.id; }).length;
        return '<div class="ua-hrow"><span><strong>' + esc(f.name) + '</strong><small>' + esc(f.kind) + ' · ' + (f.questions || []).length + ' questions · ' + n + ' applications' + (f.closes_on ? ' · closes ' + esc(f.closes_on) : '') + '</small></span><span class="ua-badge' + (f.is_open ? '' : ' off') + '">' + (f.is_open ? 'OPEN' : 'CLOSED') + '</span>' +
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
    el.querySelectorAll('[data-app]').forEach(function (b) { b.onclick = async function () { var id = Number(b.getAttribute('data-app')); S.appOpen = S.appOpen === id ? null : id; S.notes = []; if (S.appOpen) { var n = await sb.from('application_notes').select('*, profiles!application_notes_author_fkey(id, gamertag, discord_name)').eq('application_id', id).order('created_at'); S.notes = n.data || []; } rerender(); }; });
    el.querySelectorAll('[data-ast]').forEach(function (b) { b.onclick = async function () { var r = await sb.from('applications').update({ status: b.getAttribute('data-ast') }).eq('id', Number(b.getAttribute('data-id'))); S.msg = r.error ? 'Could not update: ' + r.error.message : 'Status updated.'; await loadApps(); rerender(); }; });
    var an = $('ua-addnote'); if (an) an.onclick = async function () { var body = $('ua-note').value.trim(); if (!body) return; await sb.from('application_notes').insert({ application_id: S.appOpen, author: U.user.id, body: body }); var n = await sb.from('application_notes').select('*, profiles!application_notes_author_fkey(id, gamertag, discord_name)').eq('application_id', S.appOpen).order('created_at'); S.notes = n.data || []; rerender(); };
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
      '<div class="ua-field"><label for="fe-closes">Closes on (optional)</label><input type="date" id="fe-closes" value="' + esc(f.closes_on || '') + '"></div>' +
      '<div class="ua-field"><label for="fe-intro">Intro shown to applicants</label><textarea id="fe-intro" maxlength="1000">' + esc(f.intro || '') + '</textarea></div>' +
      '<div class="ua-field"><span class="ua-lbl">Questions</span><span class="ua-hint">Gamertag, Discord and platform come from the player\'s account automatically.</span>' + (f.questions || []).map(qRow).join('') + '<div><button class="ua-btn ghost small" type="button" id="fe-addq">Add a question</button></div></div>' +
      '<div id="fe-msg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="fe-save">Save form</button><button class="ua-btn ghost" type="button" id="fe-cancel">Cancel</button>' + (!f.isNew ? '<button class="ua-btn ghost" type="button" id="fe-del" style="margin-left:auto">Delete form</button>' : '') + '</div></section>';
    var sync = function () {
      f.name = $('fe-name').value; f.kind = $('fe-kind').value; f.intro = $('fe-intro').value; f.closes_on = $('fe-closes').value || null;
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
      var row = { name: f.name.trim(), kind: f.kind, intro: f.intro.trim() || null, questions: f.questions, closes_on: $('fe-closes').value || null };
      var r;
      if (f.isNew) { row.id = f.name.toLowerCase().replace(/season\s*(\d+)/, 's$1').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + Date.now().toString(36).slice(-4); row.is_open = false; r = await sb.from('app_forms').insert(row); }
      else r = await sb.from('app_forms').update(row).eq('id', f.id);
      if (r.error) { $('fe-msg').innerHTML = '<div class="ua-note bad">' + esc(r.error.message) + '</div>'; return; }
      S.formEdit = null; S.msg = 'Form saved.' + (f.isNew ? ' It starts closed; open it when you\'re ready.' : ''); await loadApps(); rerender();
    };
  }

  // ---- Tickets ----
  async function loadTickets() {
    var t = await sb.from('tickets').select('*, profiles!tickets_user_id_fkey(id, gamertag, discord_name, avatar_url)').order('updated_at', { ascending: false }).limit(300);
    S.tickets = t.data || [];
  }
  function renderTickets(el, rerender) {
    if (S.tOpen) {
      var t = S.tickets.filter(function (x) { return x.id === S.tOpen; })[0];
      el.innerHTML = tabMsg() + '<div><button class="ua-btn ghost small" type="button" id="ua-tback">All tickets</button></div><section class="ua-card"><div>' + who(t.profiles, t.user_id) + '</div>' + thread(t, S.tMsgs, true) +
        '<div class="ua-field"><label for="ua-tcat2">Category</label><select id="ua-tcat2">' + CATS.map(function (c) { return '<option value="' + c[0] + '"' + (t.category === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div></section>';
      var playerLink = $('ua-ticket-player');
      if (playerLink) playerLink.onclick = async function () { playerLink.disabled = true; try { await window.UHLOpenPlayer(t.user_id); } catch (e) { S.err = e.message || String(e); rerender(); } finally { playerLink.disabled = false; } };
      $('ua-tback').onclick = function () { S.tOpen = null; rerender(); };
      var refresh = async function () { await loadTickets(); S.tMsgs = await loadThread(t.id); rerender(); };
      $('ua-send').onclick = function () { sendReply(t, refresh); };
      var cl = $('ua-close'); if (cl) cl.onclick = async function () { await sb.from('tickets').update({ status: 'closed' }).eq('id', t.id); S.msg = 'Ticket closed.'; S.tOpen = null; await loadTickets(); rerender(); };
      $('ua-tcat2').onchange = async function () { await sb.from('tickets').update({ category: this.value }).eq('id', t.id); await loadTickets(); };
      return;
    }
    var list = S.tickets.filter(function (t) { return (S.tFilter === 'all' || t.status === S.tFilter) && (!S.tCat || t.category === S.tCat); });
    el.innerHTML = tabMsg() + '<section class="ua-card"><div class="ua-head"><h2>Support tickets</h2><p class="ua-sub">"With staff" needs a reply from us. Replying moves it to "Waiting on player" until they answer.</p></div>' +
      '<div class="ua-filters"><select id="ua-tf">' + [['open', 'With staff'], ['waiting', 'Waiting on player'], ['closed', 'Closed'], ['all', 'Everything']].map(function (o) { return '<option value="' + o[0] + '"' + (S.tFilter === o[0] ? ' selected' : '') + '>' + o[1] + ' (' + (o[0] === 'all' ? S.tickets.length : S.tickets.filter(function (t) { return t.status === o[0]; }).length) + ')</option>'; }).join('') + '</select><select id="ua-tcf" aria-label="Category"><option value="">All categories</option>' + CATS.map(function (c) { var n = S.tickets.filter(function (t) { return t.category === c[0] && t.status !== 'closed'; }).length; return '<option value="' + c[0] + '"' + (S.tCat === c[0] ? ' selected' : '') + '>' + esc(c[1]) + (n ? ' (' + n + ' open)' : '') + '</option>'; }).join('') + '</select></div>' +
      (list.length ? list.map(function (t) { var st = TSTAT[t.status] || [t.status, '']; return '<button type="button" class="ua-trow" data-tk="' + t.id + '">' + who(t.profiles) + '<span><strong>' + esc(t.subject) + '</strong><small>#' + t.id + ' · ' + esc(catName(t.category)) + ' · ' + day(t.updated_at) + '</small></span><span class="ua-badge' + st[1] + '">' + st[0] + '</span></button>'; }).join('') : '<p class="ua-sub">Nothing here.</p>') + '</section>';
    $('ua-tf').onchange = function () { S.tFilter = this.value; rerender(); };
    $('ua-tcf').onchange = function () { S.tCat = this.value; rerender(); };
    el.querySelectorAll('[data-tk]').forEach(function (b) { b.onclick = async function () { S.tOpen = Number(b.getAttribute('data-tk')); S.tMsgs = await loadThread(S.tOpen); rerender(); }; });
  }

  // ---- News ----
  async function loadStaffPosts() {
    var p = await sb.from('posts').select('*').order('created_at', { ascending: false }).limit(100); S.posts = p.data || [];
    var v = await sb.rpc('post_view_stats'); S.views = {}; (v.data || []).forEach(function (x) { S.views[x.post_id] = x; });
  }
  function renderPosts(el, rerender) {
    var e = S.postEdit;
    var form = e ? '<section class="ua-card"><h2>' + (e.id ? 'Edit post' : 'New post') + '</h2>' +
      '<div class="ua-grid"><div class="ua-field"><label for="pe-title">Title</label><input type="text" id="pe-title" maxlength="140" value="' + esc(e.title || '') + '"></div>' +
      '<div class="ua-field"><label for="pe-kind">Section</label><select id="pe-kind">' + (U.role === 'media' ? '' : '<option value="news"' + (e.kind === 'news' ? ' selected' : '') + '>News</option>') + '<option value="media"' + (e.kind === 'media' ? ' selected' : '') + '>Media</option></select></div></div>' +
      '<div class="ua-field"><label for="pe-body">Post</label><textarea id="pe-body" maxlength="20000" style="height:200px">' + esc(e.body || '') + '</textarea><span class="ua-hint">Blank line = new paragraph. A short line in CAPITALS is a heading. Start lines with • or - for bullets, 1. for numbers. **bold**, *italic*. Links become clickable. Up to 20,000 characters.</span></div>' +
      '<div class="ua-field"><label for="pe-link">Link (optional: video, stream, graphic, Discord post)</label><input type="text" id="pe-link" maxlength="400" value="' + esc(e.link || '') + '" placeholder="https://"></div>' +
      '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" id="pe-pin"' + (e.pinned ? ' checked' : '') + '> Pin to the top</label><label class="ua-inline"><input type="checkbox" id="pe-pub"' + (e.published !== false ? ' checked' : '') + '> Published</label></div>' +
      '<div id="pe-msg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="pe-save">' + (e.id ? 'Save' : 'Post it') + '</button><button class="ua-btn ghost" type="button" id="pe-cancel">Cancel</button>' + (e.id ? '<button class="ua-btn ghost" type="button" id="pe-del" style="margin-left:auto">Delete</button>' : '') + '</div></section>' : '';
    el.innerHTML = tabMsg() + form + '<section class="ua-card"><div class="ua-status"><h2>News and media posts</h2>' + (e ? '' : '<button class="ua-btn small" type="button" id="pe-new" style="margin-left:auto">New post</button>') + '</div>' +
      (S.posts.length ? S.posts.map(function (p) { return '<button type="button" class="ua-trow" data-pe="' + p.id + '"><span><strong>' + esc(p.title) + '</strong><small>' + esc(p.kind === 'media' ? 'Media' : 'News') + ' · ' + day(p.created_at) + '</small></span>' + (function (v) { v = v || { total: 0, members: 0, last7: 0 }; return '<span class="ua-views" title="Views counted when the post is read on the News page. Each browser counts once.">' + Number(v.total).toLocaleString() + ' view' + (Number(v.total) === 1 ? '' : 's') + '<small>' + Number(v.members).toLocaleString() + (Number(v.members) === 1 ? ' member · ' : ' members · ') + Number(v.last7).toLocaleString() + ' this week</small></span>'; })((S.views || {})[p.id]) + (p.pinned ? '<span class="ua-badge">PINNED</span>' : '') + '<span class="ua-badge' + (p.published ? '' : ' off') + '">' + (p.published ? 'LIVE' : 'DRAFT') + '</span></button>'; }).join('') : '<p class="ua-sub">No posts yet. Post the Season 9 announcement so the home page has something.</p>') + '</section>';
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
  async function loadStaffRows() { var r = await sb.from('staff').select('*, profiles(id, gamertag, discord_name, avatar_url)').order('added_at'); S.staffRows = r.data || []; }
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
      r.data = await U.dropTestPlayers(r.data);
      var have = {}; S.staffRows.forEach(function (s) { have[s.user_id] = 1; });
      $('ua-sres').innerHTML = (r.data || []).map(function (p) { return '<div class="ua-hrow">' + who(p) + '<span style="flex:1 1 auto"></span>' + (have[p.id] ? '<span class="ua-fine">Already staff</span>' : '<select data-arole="' + p.id + '" aria-label="Role">' + assignable.map(function (k) { return '<option value="' + k + '"' + (k === 'staff' ? ' selected' : '') + '>' + U.ROLE_NAME[k] + '</option>'; }).join('') + '</select><button class="ua-btn small" type="button" data-add="' + p.id + '">Add</button>') + '</div>'; }).join('') || '<p class="ua-fine">No one found. They need to log in on the site once first.</p>';
      $('ua-sres').querySelectorAll('[data-add]').forEach(function (b) { b.onclick = async function () { var id = b.getAttribute('data-add'); var role = $('ua-sres').querySelector('[data-arole="' + id + '"]').value; var r2 = await sb.from('staff').insert({ user_id: id, role: role }); S.msg = r2.error ? 'Could not add: ' + r2.error.message : 'Added as ' + U.ROLE_NAME[role] + '.'; await loadStaffRows(); rerender(); }; });
    }, 250); };
  }

  // ---- Security ----
  async function loadSeen() { var r = await sb.from('account_seen').select('*, profiles(id, gamertag, discord_name, avatar_url, discord_created)').order('last_seen', { ascending: false }).limit(5000); S.seen = r.data || []; }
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

  // ---- All accounts (and bans) ----
  var A = { sort: 'original', rows: [], bans: {}, seen: {}, signups: {}, staffBy: {}, linked: {}, q: '', show: 'all', banFor: null, msg: '', err: '' };
  async function loadAccounts() {
    var all = [];
    for (var from = 0; from < 20000; from += 1000) {
      var r = await sb.from('profiles').select('id, gamertag, discord_name, discord_id, discord_created, avatar_url, platform, primary_pos, created_at').order('created_at', { ascending: false }).range(from, from + 999);
      all = all.concat(r.data || []); if (!r.data || r.data.length < 1000) break;
    }
    A.rows = await U.dropTestPlayers(all);
    var b = await sb.from('bans').select('*'); A.bans = {}; (b.data || []).forEach(function (x) { A.bans[x.user_id] = x; });
    var s = await sb.from('account_seen').select('user_id, last_seen').order('last_seen', { ascending: false }).limit(5000); A.seen = {}; (s.data || []).forEach(function (x) { if (!A.seen[x.user_id]) A.seen[x.user_id] = x.last_seen; });
    A.signups = {}; (U.staff.rows || []).forEach(function (x) { A.signups[x.user_id] = x.status; });
    var st = await sb.from('staff').select('user_id, role'); A.staffBy = {}; (st.data || []).forEach(function (x) { A.staffBy[x.user_id] = x.role; });
    var lk = await sb.from('legacy_players').select('id, name, claimed_by').not('claimed_by', 'is', null); A.linked = {}; (lk.data || []).forEach(function (x) { (A.linked[x.claimed_by] = A.linked[x.claimed_by] || []).push(x); });
  }
  function sortPlayerProfiles(a,b,mode) {
    var order=['C','LW','RW','LD','RD','G'];
    var na=U.displayName(a,a.id,true), nb=U.displayName(b,b.id,true);
    var name=(na?0:1)-(nb?0:1) || (mode==='za'?-1:1)*na.localeCompare(nb,undefined,{sensitivity:'base',numeric:true});
    if(mode==='pos'){var ap=order.indexOf(a.primary_pos),bp=order.indexOf(b.primary_pos);return (ap<0?99:ap)-(bp<0?99:bp)||name;}
    return name;
  }
  function renderAccounts(el, rerender) {
    var weekAgo = Date.now() - 7 * 86400000;
    var young = function (p) { return p.discord_created && Date.now() - new Date(p.discord_created).getTime() < 90 * 86400000; };
    var sname = ((U.staff.seasons || []).filter(function (s) { return s.id === U.staff.season; })[0] || {}).name || 'Season';
    var signed = A.rows.filter(function (p) { var s = A.signups[p.id]; return s && s !== 'withdrawn'; });
    var tiles = [['Accounts', A.rows.length], ['Signed up for ' + sname, signed.length], ['Not signed up yet', A.rows.length - signed.length], ['New this week', A.rows.filter(function (p) { return new Date(p.created_at).getTime() > weekAgo; }).length], ['Linked to old history', Object.keys(A.linked).length], ['Banned', Object.keys(A.bans).length]];
    var q = A.q.toLowerCase();
    var list = A.rows.filter(function (p) {
      if (q && ((p.gamertag || '') + ' ' + (p.discord_name || '') + ' ' + (p.discord_id || '')).toLowerCase().indexOf(q) < 0) return false;
      var s = A.signups[p.id];
      if (A.show === 'signed') return s && s !== 'withdrawn';
      if (A.show === 'not') return !s || s === 'withdrawn';
      if (A.show === 'banned') return !!A.bans[p.id];
      if (A.show === 'new') return young(p);
      if (A.show === 'staff') return !!A.staffBy[p.id];
      return true;
    }).sort(function(a,b){return A.sort==='original'?0:sortPlayerProfiles(a,b,A.sort);});
    var SL = { pending: 'Pending', draft_eligible: 'Draft eligible', bidding_eligible: 'Bidding eligible', signed: 'Signed', declined: 'Declined', withdrawn: 'Withdrawn' };
    el.innerHTML = (A.msg ? '<div class="ua-note">' + esc(A.msg) + '</div>' : '') + (A.err ? '<div class="ua-note bad">' + esc(A.err) + '</div>' : '') +
      '<section class="ua-card"><div class="ua-tiles">' + tiles.map(function (x) { return '<div class="ua-tile"><b>' + x[1] + '</b><span>' + esc(x[0]) + '</span></div>'; }).join('') + '</div><p class="ua-fine" style="margin:0">Everyone who has logged in with Discord. A banned account can still log in and open a ticket to appeal, but can\'t sign up, apply or claim history.</p></section>' +
      '<section class="ua-card"><div class="ua-filters"><input type="text" id="ac-q" placeholder="Search gamertag, Discord name or Discord ID" value="' + esc(A.q) + '" aria-label="Search accounts"><select id="ac-show" aria-label="Show">' + [['all', 'Everyone'], ['signed', 'Signed up'], ['not', 'Not signed up'], ['new', 'Discord under 90 days'], ['staff', 'Staff'], ['banned', 'Banned']].map(function (o) { return '<option value="' + o[0] + '"' + (A.show === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' + '<select id="ac-sort" aria-label="Sort players"><option value="original"' + (A.sort === 'original' ? ' selected' : '') + '>Newest accounts</option><option value="az"' + (A.sort === 'az' ? ' selected' : '') + '>Name A–Z</option><option value="za"' + (A.sort === 'za' ? ' selected' : '') + '>Name Z–A</option><option value="pos"' + (A.sort === 'pos' ? ' selected' : '') + '>Primary position</option></select>' + '<button class="ua-btn ghost small" type="button" id="ac-csv">Download CSV</button></div>' +
      (list.length ? '<div class="ua-tablewrap"><table class="ua-table"><thead><tr><th>Account</th><th>Position</th><th>Joined</th><th>Discord age</th><th>' + esc(sname) + '</th><th>History</th><th>Last seen</th><th></th></tr></thead><tbody>' + list.map(function (p) {
        var ban = A.bans[p.id], role = A.staffBy[p.id], s = A.signups[p.id];
        var action = role ? '<span class="ua-badge">' + esc((U.ROLE_NAME[role] || role).toUpperCase()) + '</span>' : ban ? '<span class="ua-badge off" title="' + esc(ban.reason || '') + '">BANNED</span> <button class="ua-btn ghost small" type="button" data-unban="' + p.id + '">Unban</button>' : '<button class="ua-btn ghost small" type="button" data-ban="' + p.id + '">Ban</button>';
        var row = '<tr' + (ban ? ' class="ac-banned"' : '') + '><td>' + who(p, null, true) + '</td><td><b class="ua-pos">' + esc(p.primary_pos || '—') + '</b></td><td>' + day(p.created_at) + '</td><td' + (young(p) ? ' class="ua-flag"' : '') + '>' + (p.discord_created ? U.age(p.discord_created) : '') + '</td><td>' + (s ? esc(SL[s] || s) : '<span class="ua-fine">Not signed up</span>') + '</td>' +
          '<td>' + (A.linked[p.id] || []).map(function (l) { return '<a class="ua-link" href="player.html#' + esc(l.id) + '" target="_blank" rel="noopener">' + esc(l.name) + '</a>'; }).join(', ') + '</td><td>' + (A.seen[p.id] ? day(A.seen[p.id]) : '') + '</td><td class="ac-act">' + action + '</td></tr>';
        if (A.banFor === p.id) row += '<tr class="ac-banrow"><td colspan="8"><div class="ss-add"><input type="text" id="ac-reason" maxlength="300" placeholder="Reason (staff only see this), e.g. alt account of ..."><button class="ua-btn small" type="button" id="ac-confirm">Ban ' + esc(U.displayName(p,p.id,true)) + '</button><button class="ua-btn ghost small" type="button" id="ac-cancel">Cancel</button></div></td></tr>';
        return row;
      }).join('') + '</tbody></table></div>' : '<p class="ua-sub">No accounts match.</p>') + '<p class="ua-fine">Showing ' + list.length + ' of ' + A.rows.length + '.</p></section>';
    A.msg = A.err = '';
    var qi = $('ac-q'), timer;
    qi.oninput = function () { clearTimeout(timer); timer = setTimeout(function () { A.q = qi.value; var pos = qi.selectionStart; rerender(); var n = $('ac-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 200); };
    $('ac-sort').onchange = function(){A.sort=this.value;rerender();};
    $('ac-show').onchange = function () { A.show = this.value; rerender(); };
    $('ac-csv').onclick = function () {
      var cell = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var lines = [['Gamertag', 'Discord name', 'Discord ID', 'Primary position', 'Joined', 'Discord created', sname, 'Staff role', 'Banned', 'Ban reason', 'Last seen'].map(cell).join(',')].concat(list.map(function (p) { var b = A.bans[p.id]; return [p.gamertag, p.discord_name, p.discord_id, p.primary_pos, (p.created_at || '').slice(0, 10), (p.discord_created || '').slice(0, 10), A.signups[p.id] || '', A.staffBy[p.id] || '', b ? 'Yes' : '', b ? b.reason : '', (A.seen[p.id] || '').slice(0, 10)].map(cell).join(','); }));
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' })); a.download = 'uhl-accounts.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
    };
    el.querySelectorAll('[data-ban]').forEach(function (b) { b.onclick = function () { A.banFor = b.getAttribute('data-ban'); rerender(); var r = $('ac-reason'); if (r) r.focus(); }; });
    var cc = $('ac-cancel'); if (cc) cc.onclick = function () { A.banFor = null; rerender(); };
    var cf = $('ac-confirm'); if (cf) cf.onclick = async function () { cf.disabled = true; var r = await sb.rpc('set_ban', { target: A.banFor, ban: true, why: $('ac-reason').value.trim() || null }); if (r.error) A.err = r.error.message; else A.msg = 'Account banned. Their signup is declined and they can\'t sign up or apply. They can still open a ticket to appeal.'; A.banFor = null; await loadAccounts(); rerender(); };
    el.querySelectorAll('[data-unban]').forEach(function (b) { b.onclick = async function () { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap to confirm'; return; } var r = await sb.rpc('set_ban', { target: b.getAttribute('data-unban'), ban: false }); if (r.error) A.err = r.error.message; else A.msg = 'Unbanned. They can sign up again (their old signup stays declined until they re-submit or staff change it).'; await loadAccounts(); rerender(); }; });
  }

  window.UHLStaffCounts = function () {
    return { apps: S.apps.filter(function (a) { return a.status === 'new'; }).length, tickets: S.tickets.filter(function (x) { return x.status === 'open'; }).length,
      oldTickets: S.tickets.filter(function (x) { return x.status === 'open' && Date.now() - new Date(x.updated_at).getTime() > 86400000; }).length, security: S.seen.length ? sharedGroups().length : 0 };
  };

  // Help Centre: public published guides and staff-only editor.
  var tcCats=[['players','Player guides'],['management','Management guides'],['game-night','Game night'],['pro-league','Pro League'],['rules','League rules'],['support','Support']];
  function tcName(k){return (tcCats.find(function(x){return x[0]===k;})||[k,k])[1];}
  function tcUrl(v,local){v=String(v||'').trim();if(local&&/^[a-zA-Z0-9_-]+\.html(?:[?#][^\s]*)?$/.test(v))return v;try{var u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch(e){return '';}}
  function tcVideo(v){var safe=tcUrl(v);if(!safe)return '';var u=new URL(safe),h=u.hostname.toLowerCase(),id='';
    if(h==='youtu.be')id=u.pathname.split('/')[1]||'';
    else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com','youtube-nocookie.com'].includes(h))id=u.searchParams.get('v')||(/^\/(?:embed|shorts|live)\/([^/?]+)/.exec(u.pathname)||[])[1]||'';
    if(/^[A-Za-z0-9_-]{11}$/.test(id))return 'https://www.youtube-nocookie.com/embed/'+id;
    if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(h)){var match=/^\/(?:video\/)?(\d+)\/?$/.exec(u.pathname);if(match)return 'https://player.vimeo.com/video/'+match[1];}return '';
  }
  function tcText(v){function inline(t){return esc(t).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');}var out='',list='';function close(){if(list){out+='</'+list+'>';list='';}}
    String(v||'').split(/\r?\n/).forEach(function(line){if(!line.trim()){close();return;}var h=/^(#{1,3})\s+(.+)$/.exec(line),li=/^\s*(?:[-*]\s+|(\d+)\.\s+)(.+)$/.exec(line);
      if(h){close();out+='<h'+(h[1].length+2)+' style="margin:16px 0 6px">'+inline(h[2])+'</h'+(h[1].length+2)+'>';return;}
      if(li){var kind=li[1]?'ol':'ul';if(list!==kind){close();out+='<'+kind+' style="padding-left:24px;line-height:1.7">';list=kind;}out+='<li>'+inline(li[2])+'</li>';return;}close();out+='<p style="line-height:1.7;margin:8px 0">'+inline(line)+'</p>';});close();return out;
  }

  function tcImage(v){v=String(v||'').trim();return /^tutorials\/[a-z0-9_-]+\.(svg|png|jpg|jpeg|webp)$/i.test(v)?v:tcUrl(v);}
  function tcSteps(t){return Array.isArray(t.steps)?t.steps:[];}
  function tcMark(s){var a=s.mark;if(!a||typeof a!=='object')return '';var x=Number(a.x),y=Number(a.y),w=Number(a.w),h=Number(a.h);if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>100||y+h>100)return '';return '<span aria-hidden="true" style="position:absolute;pointer-events:none;left:'+x+'%;top:'+y+'%;width:'+w+'%;height:'+h+'%;border:3px solid #ffc451;border-radius:6px;box-sizing:border-box;box-shadow:0 0 0 1px #181c26"><span style="position:absolute;left:0;top:0;background:#ffc451;color:#111827;font-weight:700;font-size:clamp(10px,2vw,14px);padding:2px 5px;border-radius:0 0 5px 0">'+esc(a.label||'Look here')+'</span></span>';}
  function tcRenderSteps(t){return tcSteps(t).map(function(s,i){var image=tcImage(s.image_url);return '<section style="border-top:1px solid var(--uhl-line);padding-top:20px;display:flex;flex-direction:column;gap:10px"><h3 style="margin:0;font-size:21px">Step '+(i+1)+' · '+esc(s.title||'Instructions')+'</h3><div>'+tcText(s.body||'')+'</div>'+(image?'<div style="position:relative;align-self:stretch;line-height:0"><img src="'+esc(image)+'" alt="'+esc(s.caption||s.title||'Tutorial screenshot')+'" loading="lazy" style="width:100%;height:auto;display:block;border-radius:9px" referrerpolicy="no-referrer">'+tcMark(s)+'</div>':'')+(s.caption?'<p class="ua-fine" style="margin:0">'+esc(s.caption)+'</p>':'')+(s.note?'<div class="ua-note">'+esc(s.note)+'</div>':'')+'</section>';}).join('');}
  function tcStepEditor(s){s=s||{};var a=s.mark||{};function f(label,k,v,typ,extra){return '<label>'+esc(label)+'<input data-step-field="'+k+'" type="'+(typ||'text')+'" value="'+esc(v==null?'':String(v))+'" '+(extra||'')+'></label>';}return '<div data-step-editor class="ua-card" style="border:1px solid var(--uhl-line);gap:10px"><div class="ua-status"><strong data-step-number>Step</strong><div class="ua-actions" style="margin-left:auto"><button type="button" class="ua-btn ghost small" data-step-up>↑</button><button type="button" class="ua-btn ghost small" data-step-down>↓</button><button type="button" class="ua-btn ghost small" data-step-delete>Remove</button></div></div>'+f('Step title','title',s.title,'text','maxlength="140"')+'<label>Instructions<textarea rows="4" data-step-field="body" maxlength="5000">'+esc(s.body||'')+'</textarea></label>'+f('Screenshot URL or tutorial image path','image_url',s.image_url,'text','maxlength="2048" placeholder="https://... or tutorials/example.svg"')+f('Caption','caption',s.caption,'text','maxlength="300"')+f('Note / warning','note',s.note,'text','maxlength="500"')+'<details><summary>Optional editable highlight box</summary><p class="ua-fine">Set position and size as percentages of the image. Leave blank to disable.</p><div class="ua-grid">'+f('Left (%)','x',a.x,'number','min="0" max="100" step="0.1"')+f('Top (%)','y',a.y,'number','min="0" max="100" step="0.1"')+f('Width (%)','w',a.w,'number','min="0" max="100" step="0.1"')+f('Height (%)','h',a.h,'number','min="0" max="100" step="0.1"')+'</div>'+f('Highlight label','label',a.label,'text','maxlength="60"')+'</details></div>';}
  function tcStepFields(t){return '<section style="display:flex;flex-direction:column;gap:10px"><h3>Editable tutorial steps</h3><p class="ua-fine">Add, reorder or remove steps. Use a hosted screenshot or a built-in illustrative image. You can replace an image or add a highlight later.</p><div id="te-steps" style="display:flex;flex-direction:column;gap:10px">'+tcSteps(t).map(tcStepEditor).join('')+'</div><button class="ua-btn ghost small" id="te-add-step" type="button">Add step</button></section>';}
  function tcWireSteps(form){var list=form.querySelector('#te-steps');function number(){Array.from(list.children).forEach(function(n,i){n.querySelector('[data-step-number]').textContent='Step '+(i+1);n.querySelector('[data-step-up]').disabled=i===0;n.querySelector('[data-step-down]').disabled=i===list.children.length-1;});form.querySelector('#te-add-step').disabled=list.children.length>=30;}form.querySelector('#te-add-step').onclick=function(){if(list.children.length>=30)return;list.insertAdjacentHTML('beforeend',tcStepEditor({}));number();};list.addEventListener('click',function(e){var b=e.target.closest('button'),row=b&&b.closest('[data-step-editor]');if(!row)return;if(b.hasAttribute('data-step-delete'))row.remove();else if(b.hasAttribute('data-step-up')&&row.previousElementSibling)list.insertBefore(row,row.previousElementSibling);else if(b.hasAttribute('data-step-down')&&row.nextElementSibling)list.insertBefore(row.nextElementSibling,row);number();});number();}
  function tcReadSteps(form){return Array.from(form.querySelectorAll('[data-step-editor]')).map(function(row){var p={};row.querySelectorAll('[data-step-field]').forEach(function(x){p[x.dataset.stepField]=x.value.trim();});var result={title:p.title,body:p.body,image_url:p.image_url,caption:p.caption,note:p.note};if(p.x!==''||p.y!==''||p.w!==''||p.h!=='')result.mark={x:p.x===''?null:Number(p.x),y:p.y===''?null:Number(p.y),w:p.w===''?null:Number(p.w),h:p.h===''?null:Number(p.h),label:p.label};return result;});}

  function tcArticle(t){var video=tcUrl(t.video_url),embed=tcVideo(video),image=tcUrl(t.image_url),resource=tcUrl(t.resource_url,true);var h='<section class="ua-card" style="gap:16px"><span class="ua-fine">'+esc(tcName(t.category))+(t.featured?' · Featured':'')+'</span><h2 style="font-size:clamp(24px,4vw,36px);margin:0">'+esc(t.title)+'</h2>';
    if(t.summary)h+='<p class="ua-sub" style="margin:0">'+esc(t.summary)+'</p>';
    if(embed)h+='<div style="aspect-ratio:16/9;width:100%;overflow:hidden;border-radius:12px;background:#000"><iframe src="'+esc(embed)+'" title="'+esc(t.title)+' video" width="100%" height="100%" style="border:0;display:block" loading="lazy" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
    if(video)h+='<a class="ua-link" href="'+esc(video)+'" target="_blank" rel="noopener noreferrer">Watch on video platform ↗</a>';
    if(image)h+='<img src="'+esc(image)+'" alt="Tutorial screenshot" loading="lazy" referrerpolicy="no-referrer" style="max-width:100%;height:auto;border-radius:10px">';
    if(t.body)h+='<div>'+tcText(t.body)+'</div>';h+=tcRenderSteps(t);if(resource)h+='<div class="ua-actions"><a class="ua-btn" href="'+esc(resource)+'">'+esc(t.resource_label||'Open related tool')+'</a></div>';return h+'</section>';
  }
  async function helpPage(){var h=host();h.classList.add('lg-wide');var r=await sb.from('uhl_tutorials').select('*').eq('published',true).order('featured',{ascending:false}).order('sort_order').order('title');var rows=r.data||[],q='',category=new URLSearchParams(location.search).get('category')||'',slug='';try{slug=decodeURIComponent(location.hash.slice(1));}catch(e){}
    var current=rows.find(function(t){return t.slug===slug;});
    var s='<div class="ua-actions"><a class="ua-btn ghost small" href="rules.html">Official rulebook</a><a class="ua-btn ghost small" href="support.html">Contact staff</a>'+(POSTERS.includes(U.role)?'<a class="ua-btn small" href="admin.html?tool=tutorials">Manage tutorials</a>':'')+'</div>';
    if(r.error)s+='<div class="ua-note bad">'+esc(r.error.message)+'</div>';
    if(current)s+='<a class="ua-link" href="help.html">← All tutorials</a>'+tcArticle(current);
    else {if(slug)s+='<p class="ua-fine">This guide is not published yet. Browse available tutorials below.</p>';s+='<section class="ua-card"><div class="ua-grid"><label>Search tutorials<input id="tc-search" type="search" placeholder="Search by topic, title or keyword"></label><label>Category<select id="tc-category"><option value="">All categories</option>'+tcCats.map(function(c){return '<option value="'+c[0]+'"'+(category===c[0]?' selected':'')+'>'+esc(c[1])+'</option>';}).join('')+'</select></label></div><div class="ua-actions">'+tcCats.map(function(c){return '<button type="button" class="ua-btn ghost small" data-tcat="'+c[0]+'">'+esc(c[1])+' · '+rows.filter(function(t){return t.category===c[0];}).length+'</button>';}).join('')+'</div></section><div id="tc-results"></div>';}
    h.innerHTML=s;function draw(){var target=h.querySelector('#tc-results');if(!target)return;var filtered=rows.filter(function(t){return (!category||t.category===category)&&(!q||[t.title,t.summary,t.body,tcName(t.category),tcSteps(t).map(function(s){return s.title+' '+s.body;}).join(' ')].join(' ').toLowerCase().includes(q));});target.innerHTML=filtered.length?'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px">'+filtered.map(function(t){return '<a href="help.html#'+esc(t.slug)+'" class="ua-card" style="text-decoration:none;color:inherit;gap:10px"><span class="ua-fine">'+esc(tcName(t.category))+(t.featured?' · Featured':'')+(t.video_url?' · Video':'')+'</span><h2 style="margin:0">'+esc(t.title)+'</h2><p class="ua-sub" style="margin:0">'+esc(t.summary||'Read the guide')+'</p><span class="ua-link">Open tutorial →</span></a>';}).join('')+'</div>':'<section class="ua-card"><h2>No published tutorials match</h2><p class="ua-sub">Guides will appear here as staff publish them. For immediate help, <a class="ua-link" href="support.html">contact staff</a>.</p></section>';}
    draw();var search=h.querySelector('#tc-search'),select=h.querySelector('#tc-category');if(search)search.oninput=function(){q=this.value.trim().toLowerCase();draw();};if(select)select.onchange=function(){category=this.value;draw();};h.querySelectorAll('[data-tcat]').forEach(function(b){b.onclick=function(){category=b.dataset.tcat;select.value=category;draw();};});
    if(!window.__uhlTutorialHash){window.__uhlTutorialHash=true;window.addEventListener('hashchange',function(){if(U.page()==='help.html')helpPage();});}
  }
  var TE={rows:[],edit:null,msg:'',err:''};
  async function loadTutorials(){var r=await sb.from('uhl_tutorials').select('*').order('sort_order').order('title');TE.rows=r.data||[];if(r.error)TE.err=r.error.message;}
  function renderTutorials(el,rerender){var t=TE.edit||{slug:'',title:'',category:'players',summary:'',body:'',video_url:'',image_url:'',resource_url:'',resource_label:'Open related tool',sort_order:100,featured:false,published:false};
    var h=(TE.err?'<div class="ua-note bad">'+esc(TE.err)+'</div>':'')+(TE.msg?'<div class="ua-note">'+esc(TE.msg)+'</div>':'');
    function field(label,name,type,max,placeholder){return '<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" maxlength="'+max+'" value="'+esc(t[name]==null?'':String(t[name]))+'" placeholder="'+esc(placeholder||'')+'"'+(name==='title'?' required':'')+'></label>';}
    function area(label,name,max,rows,placeholder){return '<label>'+esc(label)+'<textarea name="'+name+'" maxlength="'+max+'" rows="'+rows+'" placeholder="'+esc(placeholder||'')+'">'+esc(t[name]||'')+'</textarea></label>';}
    h+='<section class="ua-card"><div class="ua-status"><h2>Tutorial Manager</h2><a class="ua-link" href="help.html" target="_blank" rel="noopener" style="margin-left:auto">View Help Centre ↗</a></div><p class="ua-sub">Create video tutorials, written guides or both. Drafts are not visible to the public.</p><button class="ua-btn" id="te-new" type="button">New tutorial</button></section>';
    h+='<section class="ua-card"><h2>'+(t.id?'Edit tutorial':'Create tutorial')+'</h2><form id="te-form" class="ua-appform">'+field('Title','title','text',140)+'<div class="ua-grid"><label>Category<select name="category">'+tcCats.map(function(c){return '<option value="'+c[0]+'"'+(c[0]===t.category?' selected':'')+'>'+esc(c[1])+'</option>';}).join('')+'</select></label>'+field('URL slug','slug','text',100,'Auto generated if blank')+'</div>'+area('Short description','summary',500,2)+field('Video URL (YouTube, Vimeo or other link)','video_url','url',2048,'https://www.youtube.com/watch?v=...')+'<p class="ua-fine">YouTube and standard Vimeo links embed automatically. Other video links open on their platform.</p>'+field('Screenshot URL (optional)','image_url','url',2048,'https://...')+area('Written instructions','body',30000,12,'# Heading\n1. First step\n2. Second step\n**Important note**')+'<p class="ua-fine">Supports headings (#), numbered steps, bullets and **bold**. Leave blank for a video-only guide.</p>'+tcStepFields(t)+'<div class="ua-grid">'+field('Related page or link','resource_url','text',2048,'manager.html#roster')+field('Link label','resource_label','text',80)+field('Display order','sort_order','number',20)+'</div><div class="ua-actions"><label><input type="checkbox" name="featured"'+(t.featured?' checked':'')+'> Featured</label><label><input type="checkbox" name="published"'+(t.published?' checked':'')+'> Published</label></div><div class="ua-actions"><button class="ua-btn" type="submit">Save tutorial</button><button class="ua-btn ghost" type="button" id="te-preview">Preview</button><button class="ua-btn ghost" type="button" id="te-cancel">Clear editor</button></div></form></section>';
    h+='<div id="te-preview-box"></div><section class="ua-card"><h2>All tutorials · '+TE.rows.length+'</h2>'+TE.rows.map(function(r){return '<div class="ss-log"><span><strong>'+esc(r.title)+'</strong><small> · '+esc(tcName(r.category))+' · '+(r.published?'Published':'Draft')+(r.video_url?' · Video':'')+'</small></span><div class="ua-actions"><button class="ua-btn ghost small" type="button" data-te-edit="'+r.id+'">Edit</button>'+(r.published?'<button class="ua-btn ghost small" type="button" data-te-unpublish="'+r.id+'">Unpublish</button>':'')+'<button class="ua-btn ghost small" type="button" data-te-delete="'+r.id+'">Delete</button></div></div>';}).join('')+'</section>';
    el.innerHTML=h;TE.msg=TE.err='';var form=el.querySelector('#te-form');tcWireSteps(form);
    function read(){var a=form.elements,slug=a.slug.value.trim()||a.title.value.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'');return {slug:slug,title:a.title.value.trim(),category:a.category.value,summary:a.summary.value.trim(),body:a.body.value.trim(),steps:tcReadSteps(form),video_url:a.video_url.value.trim()||null,image_url:a.image_url.value.trim()||null,resource_url:a.resource_url.value.trim()||null,resource_label:a.resource_label.value.trim()||'Open related tool',sort_order:Number(a.sort_order.value),featured:a.featured.checked,published:a.published.checked};}
    function validate(p){if(!p.title||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug))return 'A title and valid URL slug are required.';if(p.video_url&&!tcUrl(p.video_url))return 'Enter a valid video URL.';if(p.image_url&&!tcUrl(p.image_url))return 'Enter a valid screenshot URL.';if(p.resource_url&&!tcUrl(p.resource_url,true))return 'Enter a website page or valid URL.';if(p.steps.some(function(s){return !s.title||(!s.body&&!s.image_url)||(s.image_url&&!tcImage(s.image_url))||(s.mark&&(![s.mark.x,s.mark.y,s.mark.w,s.mark.h].every(Number.isFinite)||s.mark.x<0||s.mark.y<0||s.mark.w<=0||s.mark.h<=0||s.mark.x+s.mark.w>100||s.mark.y+s.mark.h>100));}))return 'Each step needs a title and instructions or a valid screenshot; check optional highlight coordinates.';if(p.published&&!p.body&&!p.video_url&&!p.image_url&&!p.steps.length)return 'Add instructions, a video, screenshot or steps before publishing.';return '';}
    form.onsubmit=async function(e){e.preventDefault();var p=read(),error=validate(p),button=form.querySelector('[type=submit]');if(error){alert(error);return;}button.disabled=true;var r=t.id?await sb.from('uhl_tutorials').update(p).eq('id',t.id).select().single():await sb.from('uhl_tutorials').insert(p).select().single();if(r.error){TE.err=r.error.message;TE.edit=Object.assign({},t,p);}else{TE.msg=p.published?'Tutorial published.':'Tutorial draft saved.';TE.edit=r.data;}await loadTutorials();rerender();};
    el.querySelector('#te-preview').onclick=function(){var p=read(),error=validate(p);if(error){alert(error);return;}el.querySelector('#te-preview-box').innerHTML=tcArticle(p);el.querySelector('#te-preview-box').scrollIntoView({block:'nearest'});};
    function clear(){TE.edit=null;rerender();}el.querySelector('#te-new').onclick=clear;el.querySelector('#te-cancel').onclick=clear;
    el.querySelectorAll('[data-te-edit]').forEach(function(b){b.onclick=function(){TE.edit=TE.rows.find(function(r){return r.id===Number(b.dataset.teEdit);});rerender();el.querySelector('#te-form').scrollIntoView({block:'start'});};});
    el.querySelectorAll('[data-te-unpublish]').forEach(function(b){b.onclick=async function(){if(!confirm('Remove this tutorial from public view?'))return;var r=await sb.from('uhl_tutorials').update({published:false}).eq('id',Number(b.dataset.teUnpublish));if(r.error)TE.err=r.error.message;else TE.msg='Unpublished.';TE.edit=null;await loadTutorials();rerender();};});
    el.querySelectorAll('[data-te-delete]').forEach(function(b){b.onclick=async function(){if(!confirm('Permanently delete this tutorial?'))return;var r=await sb.from('uhl_tutorials').delete().eq('id',Number(b.dataset.teDelete));if(r.error)TE.err=r.error.message;else TE.msg='Tutorial deleted.';TE.edit=null;await loadTutorials();rerender();};});
  }
  window.UHLPages=window.UHLPages||{};window.UHLPages['help.html']=helpPage;

  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    {id:'tutorialsc',label:'Tutorial Manager',roles:POSTERS,load:loadTutorials,render:renderTutorials},
    { id: 'apps', label: 'Applications', roles: LEAD, load: loadApps, count: function () { return S.apps.filter(function (a) { return a.status === 'new'; }).length; }, render: renderApps },
    { id: 'tickets', label: 'Tickets', roles: SUPPORT, load: loadTickets, count: function () { return S.tickets.filter(function (t) { return t.status === 'open'; }).length; }, render: renderTickets },
    { id: 'news', label: 'News', roles: POSTERS, load: loadStaffPosts, render: renderPosts },
    { id: 'roles', label: 'Staff and roles', roles: ALL, load: loadStaffRows, render: renderStaffRoles },
    { id: 'accounts', label: 'All accounts', roles: LEAD, load: loadAccounts, render: renderAccounts },
    { id: 'security', label: 'Security', roles: LEAD, load: loadSeen, count: function () { return sharedGroups().length; }, render: renderSecurity }
  ]);
})();
