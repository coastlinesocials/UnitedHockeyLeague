/* UHL league office tools: the No Management List and the rulebook (staff editor and the public Rules page). */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var SUPPORT = ['lead', 'founder', 'commish', 'staff'], LEAD = ['lead', 'founder', 'commish'];
  var isLead = function () { return LEAD.indexOf(U.role) >= 0; };
  var sure = function (b, t) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; b.textContent = t || 'Tap again to confirm'; return false; };
  var day = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

  // ---------- No Management List ----------
  var NM = { rows: [], roles: {}, q: '', res: [], msg: '', err: '' };
  async function nmLoad() {
    var r = await sb.from('no_management').select('user_id, reason, created_at, profiles!no_management_user_id_fkey(id, gamertag, discord_name, avatar_url), adder:profiles!no_management_added_by_fkey(id, gamertag, discord_name)').order('created_at', { ascending: false });
    NM.rows = r.data || []; NM.roles = {};
    var ids = NM.rows.map(function (x) { return x.user_id; });
    if (ids.length) { var t = await sb.from('team_staff').select('user_id, role, teams(name, season_id)').in('user_id', ids); (t.data || []).forEach(function (x) { (NM.roles[x.user_id] = NM.roles[x.user_id] || []).push(x.role.toUpperCase() + ' of ' + ((x.teams || {}).name || 'a team')); }); }
  }
  var who = function (p) { p = p || {}; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(window.UHLLive.displayName(p,p.user_id||p.id,false)) + '</strong><small>' + esc(p.discord_name || '') + '</small></span></span>'; };
  function nmRender(el, rerender) {
    var lead = isLead(), have = {}; NM.rows.forEach(function (x) { have[x.user_id] = 1; });
    el.innerHTML = (NM.msg ? '<div class="ua-note">' + esc(NM.msg) + '</div>' : '') + (NM.err ? '<div class="ua-note bad">' + esc(NM.err) + '</div>' : '') +
      '<section class="ua-card"><h2>No Management List</h2><p class="ua-sub" style="margin-top:-8px">Players on this list can\'t own, GM or AGM a team. Nobody can offer them a role or name them to one, and adding someone withdraws any offers they have waiting. Only staff ever see this list.</p>' +
      (lead ? '<div class="ua-field"><label for="nm-q">Add a player</label><input type="text" id="nm-q" placeholder="Search gamertag or Discord name" value="' + esc(NM.q) + '" autocomplete="off"></div>' +
        (NM.res.length ? '<div class="nm-res">' + NM.res.map(function (p) { return '<div class="nm-row">' + who(p) + (have[p.id] ? '<span class="ua-badge off">ON THE LIST</span>' : '<span class="nm-add"><input type="text" data-nmr="' + p.id + '" maxlength="500" placeholder="Reason (staff only)"><button class="ua-btn small" type="button" data-nma="' + p.id + '">Add to list</button></span>') + '</div>'; }).join('') + '</div>' : (NM.q.trim().length > 1 ? '<p class="ua-fine" style="margin:0">No accounts match.</p>' : '')) : '<p class="ua-fine">Only leadership can add or remove players.</p>') + '</section>' +
      '<section class="ua-card"><div class="ua-status"><h2>On the list</h2><span class="ua-fine" style="margin-left:auto">' + NM.rows.length + '</span></div>' +
      (NM.rows.length ? NM.rows.map(function (x) { var roles = NM.roles[x.user_id] || [], ad = x.adder || {};
        return '<div class="nm-row">' + who(x.profiles) + '<span class="nm-why"><small>' + esc(x.reason || 'No reason given') + '</small><small>Added ' + day(x.created_at) + (ad.gamertag || ad.discord_name ? ' by ' + esc(ad.gamertag || ad.discord_name) : '') + '</small>' + (roles.length ? '<small class="ua-flag">Still listed as ' + esc(roles.join(', ')) + '. Remove them in Teams and management.</small>' : '') + '</span>' +
          (lead ? '<button class="ua-btn ghost small" type="button" data-nmd="' + x.user_id + '">Remove</button>' : '') + '</div>'; }).join('') : '<p class="ua-sub" style="margin:0">Nobody is on the list.</p>') + '</section>';
    NM.msg = NM.err = '';
    var q = $('nm-q'), tm;
    if (q) q.oninput = function () { clearTimeout(tm); tm = setTimeout(async function () { NM.q = q.value; var v = NM.q.trim().replace(/[%,()]/g, ''); NM.res = []; if (v.length > 1) { var r = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%').limit(8); NM.res = r.data || []; } var pos = q.selectionStart; rerender(); var n = $('nm-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); };
    el.querySelectorAll('[data-nma]').forEach(function (b) { b.onclick = async function () { var id = b.getAttribute('data-nma'), why = (el.querySelector('[data-nmr="' + id + '"]').value || '').trim(); var r = await sb.from('no_management').insert({ user_id: id, reason: why || null }); if (r.error) NM.err = r.error.message; else { NM.msg = 'Added. Any offers they had waiting were withdrawn.'; NM.res = []; NM.q = ''; } await nmLoad(); rerender(); }; });
    el.querySelectorAll('[data-nmd]').forEach(function (b) { b.onclick = async function () { if (!sure(b)) return; var r = await sb.from('no_management').delete().eq('user_id', b.getAttribute('data-nmd')); if (r.error) NM.err = r.error.message; else NM.msg = 'Removed from the list.'; await nmLoad(); rerender(); }; });
  }

  // ---------- Rulebook ----------
  // Simple formatting: blank line = new paragraph, lines starting with "* " are a list, **bold**.
  function fmt(text) {
    var bold = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); };
    return String(text || '').split(/\n\s*\n/).map(function (blk) {
      var lines = blk.split('\n').filter(function (l) { return l.trim(); });
      if (!lines.length) return '';
      if (lines.every(function (l) { return /^\s*[*•]\s+/.test(l); })) return '<ul>' + lines.map(function (l) { return '<li>' + bold(l.replace(/^\s*[*•]\s+/, '')) + '</li>'; }).join('') + '</ul>';
      return '<p>' + lines.map(bold).join('<br>') + '</p>';
    }).join('');
  }
  var RB = { rows: [], edit: null, msg: '', err: '' };
  async function rbLoad() { var r = await sb.from('rule_sections').select('*').order('ord').order('id'); RB.rows = r.data || []; }
  var TEMPLATE = ['General', 'Eligibility and accounts', 'Rosters and contracts', 'Game nights and scheduling', 'Lineups', 'Results and disputes', 'Trades and waivers', 'Conduct and discipline'];
  function rbRender(el, rerender) {
    var lead = isLead(), pub = RB.rows.filter(function (x) { return x.published; }).length;
    el.innerHTML = (RB.msg ? '<div class="ua-note">' + esc(RB.msg) + '</div>' : '') + (RB.err ? '<div class="ua-note bad">' + esc(RB.err) + '</div>' : '') +
      '<section class="ua-card"><div class="ua-status"><h2>Rulebook</h2><span class="ua-fine" style="margin-left:auto">' + pub + ' of ' + RB.rows.length + ' sections public</span></div>' +
      '<p class="ua-sub" style="margin-top:-8px">Each section shows on the public Rules page once it\'s published. Write in plain text: a blank line starts a new paragraph, lines starting with * become a list, and **two stars** make text bold.</p>' +
      (lead ? '<div class="ua-actions"><button class="ua-btn" type="button" id="rb-add">Add a section</button>' + (!RB.rows.length ? '<button class="ua-btn ghost" type="button" id="rb-tpl">Start with the usual sections</button>' : '') + '<a class="ua-btn ghost" href="rules.html" target="_blank" rel="noopener">View public page</a></div>' : '') + '</section>' +
      RB.rows.map(function (x, i) {
        var open = RB.edit === x.id;
        return '<section class="ua-card rb-sec"><div class="ua-status"><span class="rb-n">' + (i + 1) + '</span><h2>' + esc(x.title) + '</h2><span class="ua-badge' + (x.published ? '' : ' off') + '" style="margin-left:auto">' + (x.published ? 'PUBLIC' : 'DRAFT') + '</span></div>' +
          (open ? '<div class="ua-field"><label>Title</label><input type="text" id="rb-t" maxlength="120" value="' + esc(x.title) + '"></div><div class="ua-field"><label>Rules</label><textarea id="rb-b" class="rb-ta" maxlength="30000">' + esc(x.body) + '</textarea></div><label class="ua-inline"><input type="checkbox" id="rb-p"' + (x.published ? ' checked' : '') + '> Public</label>' +
            '<div class="ua-actions"><button class="ua-btn small" type="button" data-rbs="' + x.id + '">Save section</button><button class="ua-btn ghost small" type="button" data-rbc>Cancel</button><button class="ua-btn ghost small ss-del" type="button" data-rbd="' + x.id + '">Delete section</button></div>'
            : '<div class="rb-body">' + (x.body ? fmt(x.body) : '<p class="ua-fine">Nothing written yet.</p>') + '</div><p class="ua-fine" style="margin:0">Updated ' + day(x.updated_at) + '</p>' +
              (lead ? '<div class="ua-actions"><button class="ua-btn ghost small" type="button" data-rbe="' + x.id + '">Edit</button>' + (i ? '<button class="ua-btn ghost small" type="button" data-rbu="' + i + '" aria-label="Move up">↑</button>' : '') + (i < RB.rows.length - 1 ? '<button class="ua-btn ghost small" type="button" data-rbw="' + i + '" aria-label="Move down">↓</button>' : '') + '<button class="ua-btn ghost small" type="button" data-rbpub="' + x.id + '">' + (x.published ? 'Make draft' : 'Publish') + '</button></div>' : '')) + '</section>';
      }).join('');
    RB.msg = RB.err = '';
    var done = async function (r, ok) { if (r && r.error) RB.err = r.error.message; else RB.msg = ok; await rbLoad(); rerender(); };
    var add = $('rb-add'); if (add) add.onclick = async function () { var r = await sb.from('rule_sections').insert({ title: 'New section', body: '', ord: RB.rows.length ? RB.rows[RB.rows.length - 1].ord + 1 : 1 }).select().single(); if (!r.error) RB.edit = r.data.id; done(r, 'Section added. Write it, then publish it when it\'s ready.'); };
    var tpl = $('rb-tpl'); if (tpl) tpl.onclick = async function () { done(await sb.from('rule_sections').insert(TEMPLATE.map(function (t, i) { return { title: t, body: '', ord: i + 1 }; })), 'Sections added as drafts. Fill each one in and publish it.'); };
    el.querySelectorAll('[data-rbe]').forEach(function (b) { b.onclick = function () { RB.edit = Number(b.getAttribute('data-rbe')); rerender(); var t = $('rb-b'); if (t) t.focus(); }; });
    el.querySelectorAll('[data-rbc]').forEach(function (b) { b.onclick = function () { RB.edit = null; rerender(); }; });
    el.querySelectorAll('[data-rbs]').forEach(function (b) { b.onclick = async function () { var t = $('rb-t').value.trim(); if (!t) { RB.err = 'Give the section a title.'; return rerender(); } var r = await sb.from('rule_sections').update({ title: t, body: $('rb-b').value, published: $('rb-p').checked }).eq('id', Number(b.getAttribute('data-rbs'))); if (!r.error) RB.edit = null; done(r, 'Section saved.'); }; });
    el.querySelectorAll('[data-rbd]').forEach(function (b) { b.onclick = async function () { if (!sure(b, 'Tap again to delete it')) return; RB.edit = null; done(await sb.from('rule_sections').delete().eq('id', Number(b.getAttribute('data-rbd'))), 'Section deleted.'); }; });
    el.querySelectorAll('[data-rbpub]').forEach(function (b) { b.onclick = async function () { var x = RB.rows.filter(function (y) { return y.id === Number(b.getAttribute('data-rbpub')); })[0]; done(await sb.from('rule_sections').update({ published: !x.published }).eq('id', x.id), x.published ? 'Back to draft. It\'s off the public page.' : 'Published. It\'s on the public Rules page now.'); }; });
    var move = async function (i, j) { var arr = RB.rows.slice(), t = arr[i]; arr[i] = arr[j]; arr[j] = t; for (var k = 0; k < arr.length; k++) { if (arr[k].ord !== k + 1) await sb.from('rule_sections').update({ ord: k + 1 }).eq('id', arr[k].id); } done(null, 'Order saved.'); };
    el.querySelectorAll('[data-rbu]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-rbu')); move(i, i - 1); }; });
    el.querySelectorAll('[data-rbw]').forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute('data-rbw')); move(i, i + 1); }; });
  }

  // Public Rules page
  var RP = { q: '' };
  async function rulesPage() {
    var host = U.appHost(); host.classList.add('lg-wide');
    var r = await sb.from('rule_sections').select('*').eq('published', true).order('ord').order('id');
    var rows = r.data || [];
    var head = '<div class="rc-top"><span class="rc-tl"><span class="rc-k">UHL · RULES</span><h1>Rulebook</h1><span class="rc-sub">The rules every player, manager and staff member plays by.</span></span>' +
      (rows.length ? '<span class="rc-tools"><label class="rc-search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="rp-q" placeholder="Search the rules, e.g. forfeit" value="' + esc(RP.q) + '" aria-label="Search the rules"></label></span>' : '') + '</div>';
    if (!rows.length) {
      host.innerHTML = head + '<section class="ua-card"><span class="ua-badge off" style="align-self:flex-start">BEING REWRITTEN</span><h2>The Season 9 rulebook is on its way</h2><p class="ua-sub">It\'ll be posted here before the season starts. Questions in the meantime? Ask in the Discord or <a class="ua-link" href="support.html">open a ticket</a>.</p>' +
        (isLead() ? '<p class="ua-fine" style="margin:0">Staff: write and publish sections in the staff panel\'s Rulebook editor.</p>' : '') + '</section>';
      return;
    }
    var q = RP.q.trim().toLowerCase(), list = rows.map(function (x, i) { return { x: x, n: i + 1 }; }).filter(function (o) { return !q || (o.x.title + ' ' + o.x.body).toLowerCase().indexOf(q) >= 0; });
    var latest = rows.reduce(function (m, x) { return x.updated_at > m ? x.updated_at : m; }, rows[0].updated_at);
    host.innerHTML = head + '<div class="rp-cols"><nav class="rp-nav ua-card" aria-label="Rule sections">' + rows.map(function (x, i) { return '<a href="#r' + x.id + '"><span>' + (i + 1) + '</span>' + esc(x.title) + '</a>'; }).join('') + '<small>Updated ' + day(latest) + '</small></nav>' +
      '<div class="rp-main">' + (list.length ? list.map(function (o) { return '<section class="ua-card rp-sec" id="r' + o.x.id + '"><h2><span class="rb-n">' + o.n + '</span>' + esc(o.x.title) + '</h2><div class="rb-body">' + fmt(o.x.body) + '</div></section>'; }).join('') : '<section class="ua-card"><p class="ua-sub" style="margin:0">Nothing matches "' + esc(RP.q) + '".</p></section>') + '</div></div>';
    var qi = $('rp-q'), tm; if (qi) qi.oninput = function () { clearTimeout(tm); tm = setTimeout(function () { RP.q = qi.value; var pos = qi.selectionStart; rulesPage().then(function () { var n = $('rp-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }); }, 200); };
    if (location.hash && !q) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView({ block: 'start' }); }
  }

  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([
    { id: 'nomgmtc', label: 'No Management List', roles: SUPPORT, load: nmLoad, render: nmRender },
    { id: 'rulesedc', label: 'Rulebook editor', roles: LEAD, load: rbLoad, render: rbRender }
  ]);
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['rules.html'] = rulesPage;
})();
