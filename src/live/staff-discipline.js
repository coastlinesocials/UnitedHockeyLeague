/* UHL: Discipline tool in the staff panel, and the public discipline log page. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc, $ = U.$;
  var SUPPORT = ['lead', 'founder', 'commish', 'staff'], LEAD = ['lead', 'founder', 'commish'];
  var KINDS = [
    ['warning', 'Warning', 'On the record, no games missed'],
    ['suspension', 'Suspension', 'Sits out games; blocked from lineups until served'],
    ['fine', 'Fine', 'Cap or bank penalty'],
    ['discord_mute', 'Discord mute', 'Discord timeout, applied by the bot when enabled'],
    ['ban', 'League ban', 'Account can\'t sign up, apply or play']
  ];
  var KN = {}; KINDS.forEach(function (k) { KN[k[0]] = k[1]; });
  var D = { rows: [], kind: 'warning', who: null, results: [], q: '', show: 'active', msg: '', err: '' };
  var day = function (d) { return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
  var person = function (p) { p = p || {}; return '<span class="ua-who">' + (p.avatar_url ? '<img src="' + esc(p.avatar_url) + '" alt="">' : '<i></i>') + '<span><strong>' + esc(window.UHLLive.displayName(p,p.id,true)) + '</strong><small>' + esc(p.discord_name || '') + '</small></span></span>'; };
  var detail = function (r) { if(r.kind==='discord_mute'&&r.discord_mute_until)return 'Until '+new Date(r.discord_mute_until).toLocaleString(); return [r.games ? r.games + ' game' + (r.games === 1 ? '' : 's') : '', r.until_date ? 'until ' + new Date(r.until_date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '', r.amount != null ? '$' + Number(r.amount).toLocaleString('en-US') : ''].filter(Boolean).join(' · '); };

  async function loadDiscipline() {
    var r = await sb.from('discipline').select('*, profiles!discipline_user_id_fkey(id, gamertag, discord_name, avatar_url)').order('created_at', { ascending: false }).limit(300);
    D.rows = r.data || [];
  }

  function render(el, rerender) {
    var canIssue = LEAD.indexOf(U.role) >= 0;
    var list = D.rows.filter(function (r) { return D.show === 'all' || (D.show === 'active' ? !r.lifted_at && !(r.kind==='discord_mute'&&r.discord_mute_until&&Date.parse(r.discord_mute_until)<=Date.now()) : !!r.lifted_at || (r.kind==='discord_mute'&&r.discord_mute_until&&Date.parse(r.discord_mute_until)<=Date.now())); });
    var form = canIssue ? '<section class="ua-card"><h2>Issue discipline</h2>' +
      '<div class="ua-field"><label for="ds-q">Player</label>' + (D.who ? '<div class="ua-hrow" style="border:none;padding:0">' + person(D.who) + '<button class="ua-btn ghost small" type="button" id="ds-change">Change</button></div>' : '<input type="text" id="ds-q" placeholder="Search gamertag or Discord name" value="' + esc(D.q) + '" autocomplete="off"><div id="ds-res">' + D.results.map(function (p) { return '<button type="button" class="ua-trow" data-who="' + p.id + '">' + person(p) + '</button>'; }).join('') + '</div>') + '</div>' +
      '<div class="tk-cats ds-kinds" role="radiogroup" aria-label="Type">' + KINDS.map(function (k) { return '<label class="tk-cat"><input type="radio" name="dskind" value="' + k[0] + '"' + (D.kind === k[0] ? ' checked' : '') + '><span><strong>' + k[1] + '</strong><small>' + esc(k[2]) + '</small></span></label>'; }).join('') + '</div>' +
      '<div class="ua-grid3">' + (D.kind === 'suspension' ? '<div class="ua-field"><label for="ds-games">Games</label><input type="text" inputmode="numeric" id="ds-games" placeholder="e.g. 2"></div>' : '') +
        (D.kind === 'suspension' ? '<div class="ua-field"><label for="ds-until">Or until (optional)</label><input type="date" id="ds-until"></div>' : '') + (D.kind==='discord_mute'?'<div class="ua-field"><label for="ds-timeout">Mute until (your local time)</label><input type="datetime-local" id="ds-timeout" required><span class="ua-hint">Maximum 28 days. Discord expires the timeout automatically.</span></div>':'') +
        (D.kind === 'fine' ? '<div class="ua-field"><label for="ds-amt">Amount ($)</label><input type="text" inputmode="numeric" id="ds-amt" placeholder="e.g. 500000"></div>' : '') + '</div>' +
      '<div class="ua-field"><label for="ds-reason">Reason</label><textarea id="ds-reason" maxlength="500" placeholder="What happened. Public entries show this on the discipline log."></textarea></div>' +
      '<div class="ua-actions"><label class="ua-inline"><input type="checkbox" id="ds-pub"' + (D.kind === 'ban' || D.kind === 'discord_mute' ? '' : ' checked') + '> Show on the public discipline log</label></div>' +
      '<div id="ds-msg"></div><div class="ua-actions"><button class="ua-btn" type="button" id="ds-issue">Issue ' + esc(KN[D.kind].toLowerCase()) + '</button></div></section>' : '<section class="ua-card"><p class="ua-sub">League Staff can view discipline. Leadership issues and lifts it.</p></section>';
    el.innerHTML = (D.msg ? '<div class="ua-note">' + esc(D.msg) + '</div>' : '') + (D.err ? '<div class="ua-note bad">' + esc(D.err) + '</div>' : '') + form +
      '<section class="ua-card"><div class="ua-status"><h2>Discipline record</h2><select id="ds-show" style="margin-left:auto;width:auto" aria-label="Show">' + [['active', 'In effect'], ['lifted', 'Lifted'], ['all', 'Everything']].map(function (o) { return '<option value="' + o[0] + '"' + (D.show === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      (list.length ? list.map(function (r) {
        return '<div class="ua-hrow">' + person(r.profiles) + '<span class="ds-what"><strong>' + esc(KN[r.kind]) + (detail(r) ? ' · ' + esc(detail(r)) : '') + '</strong><small>' + esc(r.reason) + '</small><small>' + day(r.created_at) + (r.is_public ? ' · public' : ' · staff only') + (r.lifted_at ? ' · lifted ' + day(r.lifted_at) : '') + '</small></span>' +
          (canIssue && !r.lifted_at ? '<button class="ua-btn ghost small" type="button" data-lift="' + r.id + '">' + (r.kind === 'ban' ? 'Lift ban' : 'Lift') + '</button>' : '') + '</div>';
      }).join('') : '<p class="ua-sub">Nothing here.</p>') + '</section>';
    D.msg = D.err = '';
    el.querySelectorAll('input[name=dskind]').forEach(function (r) { r.onchange = function () { D.kind = r.value; rerender(); }; });
    $('ds-show').onchange = function () { D.show = this.value; rerender(); };
    var ch = $('ds-change'); if (ch) ch.onclick = function () { D.who = null; rerender(); };
    var q = $('ds-q');
    if (q) { var tm; q.oninput = function () { clearTimeout(tm); tm = setTimeout(async function () { D.q = q.value; var v = D.q.trim().replace(/[%,()]/g, ''); D.results = []; if (v.length > 1) { var r = await sb.from('profiles').select('id, gamertag, discord_name, avatar_url').or('gamertag.ilike.%' + v + '%,discord_name.ilike.%' + v + '%').limit(6); D.results = r.data || []; } var pos = q.selectionStart; rerender(); var n = $('ds-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); }; }
    el.querySelectorAll('[data-who]').forEach(function (b) { b.onclick = function () { D.who = D.results.filter(function (p) { return p.id === b.getAttribute('data-who'); })[0]; D.results = []; D.q = ''; rerender(); }; });
    var go = $('ds-issue');
    if (go) go.onclick = async function () {
      var reason = $('ds-reason').value.trim(), msg = $('ds-msg');
      if (!D.who) { msg.innerHTML = '<div class="ua-note bad">Pick a player first.</div>'; return; }
      if (reason.length < 3) { msg.innerHTML = '<div class="ua-note bad">Add a reason.</div>'; return; }
      var row = { season_id: U.staff.season, user_id: D.who.id, kind: D.kind, reason: reason, is_public: $('ds-pub').checked, issued_by: U.user.id };
      var g = $('ds-games'), u = $('ds-until'), a = $('ds-amt'), t=$('ds-timeout');
      if(t){var end=Date.parse(t.value),now=Date.now();if(!Number.isFinite(end)||end<=now||end>now+28*86400000){msg.innerHTML='<div class="ua-note bad">Choose a future mute expiry within 28 days.</div>';return;}row.discord_mute_until=new Date(end).toISOString();}
      if (g && g.value.trim()) row.games = Number(g.value.replace(/\D/g, ''));
      if (u && u.value) row.until_date = u.value;
      if (a && a.value.trim()) row.amount = Number(a.value.replace(/\D/g, ''));
      if (D.kind === 'suspension' && !row.games && !row.until_date) { msg.innerHTML = '<div class="ua-note bad">Set the number of games, or an end date.</div>'; return; }
      if (go.dataset.sure !== '1') { go.dataset.sure = '1'; go.textContent = 'Tap again to confirm'; return; }
      var r = await sb.from('discipline').insert(row);
      if (r.error) D.err = r.error.message; else { D.msg = KN[D.kind] + ' issued to ' + (D.who.gamertag || D.who.discord_name) + '.' + (D.kind === 'discord_mute' ? ' Discord will apply this when mute synchronization is enabled. Check Discord Bot Management for the delivery result.' : D.kind === 'ban' ? ' Their account is banned and their signup declined. Discord ban synchronization is a separate opt-in setting.' : ''); D.who = null; }
      await loadDiscipline(); rerender();
    };
    el.querySelectorAll('[data-lift]').forEach(function (b) { b.onclick = async function () {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to lift'; return; }
      var r = await sb.from('discipline').update({ lifted_at: new Date().toISOString() }).eq('id', Number(b.getAttribute('data-lift')));
      if (r.error) D.err = r.error.message; else D.msg = 'Lifted.';
      await loadDiscipline(); rerender();
    }; });
  }

  // Public discipline log
  async function publicLog() {
    var host = U.appHost();
    var r = await sb.from('discipline').select('kind, games, until_date, discord_mute_until, amount, reason, created_at, lifted_at, profiles!discipline_user_id_fkey(id, gamertag, discord_name, avatar_url)').eq('is_public', true).order('created_at', { ascending: false }).limit(200);
    var rows = r.data || [];
    host.innerHTML = rows.length ? '<section class="ua-card">' + rows.map(function (x) {
      return '<div class="ua-hrow">' + person(x.profiles) + '<span class="ds-what"><strong>' + esc(KN[x.kind]) + (detail(x) ? ' · ' + esc(detail(x)) : '') + (x.lifted_at ? ' · lifted' : '') + '</strong><small>' + esc(x.reason) + '</small></span><span class="ua-fine">' + day(x.created_at) + '</span></div>';
    }).join('') + '</section>' : '<section class="ua-card"><h2>All clear</h2><p class="ua-sub">No suspensions, warnings or fines this season. Keep it that way.</p></section>';
  }

  window.UHLPages = window.UHLPages || {};
  window.UHLPages['discipline.html'] = publicLog;
  window.UHLStaffTabs = (window.UHLStaffTabs || []).concat([{ id: 'disciplinec', label: 'Discipline', roles: SUPPORT, load: loadDiscipline, render: render }]);
})();
