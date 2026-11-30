/* UHL: the notification bell in the header, and the notifications page. */
(function () {
  var U = window.UHLLive;
  if (!U || !U.sb) return;
  var sb = U.sb, esc = U.esc;
  var BELL = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"></path><path d="M10.3 21a2 2 0 0 0 3.4 0"></path></svg>';
  var N = { list: [], unread: 0, loaded: false };
  var ago = function (d) {
    var s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 604800) return Math.floor(s / 86400) + 'd ago';
    return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  async function load() {
    if (!U.user) return;
    var r = await sb.from('notifications').select('*').eq('user_id', U.user.id).order('created_at', { ascending: false }).limit(60);
    N.list = r.data || []; N.loaded = true;
    N.unread = N.list.filter(function (n) { return !n.read_at; }).length;
  }
  async function markRead(ids) {
    if (!ids.length) return;
    var now = new Date().toISOString();
    N.list.forEach(function (n) { if (ids.indexOf(n.id) >= 0 && !n.read_at) n.read_at = now; });
    N.unread = N.list.filter(function (n) { return !n.read_at; }).length;
    paint();
    await sb.from('notifications').update({ read_at: now }).in('id', ids);
  }
  function item(n) {
    return '<a href="' + esc(n.link || 'notifications.html') + '" data-nid="' + n.id + '"' + (n.read_at ? '' : ' class="new"') + '><strong>' + esc(n.title) + '</strong><span>' + (n.body ? esc(n.body) + ' · ' : '') + ago(n.created_at) + '</span></a>';
  }
  function paint() {
    var b = document.querySelector('#uhl-auth .uhl-bell i');
    if (b) { b.textContent = N.unread > 9 ? '9+' : N.unread; b.hidden = !N.unread; b.style.display = N.unread ? '' : 'none'; }
    var dd = document.getElementById('ddbell-live');
    if (dd) {
      dd.innerHTML = '<div class="uhl-ndh"><b>Notifications</b>' + (N.unread ? '<button type="button" class="uhl-mark" id="nt-all">Mark all read</button>' : '') + '</div>' +
        (N.list.length ? N.list.slice(0, 6).map(item).join('') : '<p class="nt-empty">Nothing yet. Offers, ticket replies, roster moves and staff decisions show up here.</p>') +
        '<a href="notifications.html" class="uhl-ndall"><strong>See all notifications</strong></a>';
      wire(dd);
    }
    var dl = document.querySelector('.uhl-dg-auth .nt-dl');
    if (dl) dl.textContent = 'Notifications' + (N.unread ? ' (' + N.unread + ')' : '');
    if (U.page() === 'notifications.html') page();
  }
  function wire(root) {
    root.querySelectorAll('[data-nid]').forEach(function (a) { a.onclick = function () { var id = Number(a.getAttribute('data-nid')); var n = N.list.filter(function (x) { return x.id === id; })[0]; if (n && !n.read_at) { n.read_at = new Date().toISOString(); sb.from('notifications').update({ read_at: n.read_at }).eq('id', id); } }; });
    var all = root.querySelector('#nt-all, #ntp-all'); if (all) all.onclick = function (e) { e.preventDefault(); e.stopPropagation(); markRead(N.list.filter(function (n) { return !n.read_at; }).map(function (n) { return n.id; })); };
  }

  // Called by the header each time it draws the signed-in menu
  window.UHLBell = function (host) {
    if (!U.user || host.querySelector('.uhl-bell')) return;
    host.classList.add('nt-host');
    host.insertAdjacentHTML('afterbegin', '<div class="uhl-ni nt-ni"><button type="button" class="uhl-ib uhl-bell" data-dd="ddbell-live" aria-expanded="false" aria-label="Notifications">' + BELL + '<i hidden style="display:none">0</i></button><div class="uhl-dd right uhl-nd" id="ddbell-live" hidden></div></div>');
    var g = document.querySelector('.uhl-dg-auth');
    if (g && !g.querySelector('.nt-dl')) { var a = document.createElement('a'); a.href = 'notifications.html'; a.className = 'nt-dl'; a.textContent = 'Notifications'; var acct = g.querySelector('a[href="account.html"]'); g.insertBefore(a, acct ? acct.nextSibling : null); }
    if (N.loaded) paint(); else load().then(paint);
  };
  // Check again when someone comes back to the tab
  document.addEventListener('visibilitychange', function () { if (!document.hidden && U.user && N.loaded) load().then(paint); });

  // The notifications page
  async function page() {
    var host = U.appHost();
    if (!U.user) { host.innerHTML = '<div class="ua">' + U.loginCard('Your notifications', 'Log in with Discord to see offers, ticket replies, roster moves and staff decisions.') + '</div>'; var l = document.getElementById('ua-login'); if (l) l.onclick = U.login; return; }
    if (!N.loaded) await load();
    host.innerHTML = '<div class="ua"><section class="ua-card"><div class="ua-status"><h2>' + (N.unread ? N.unread + ' unread' : 'All caught up') + '</h2>' + (N.unread ? '<button class="ua-btn ghost small" type="button" id="ntp-all" style="margin-left:auto">Mark all read</button>' : '') + '</div>' +
      (N.list.length ? '<div class="nt-list">' + N.list.map(item).join('') + '</div>' : '<p class="ua-sub">Nothing yet. Offers, ticket replies, roster moves and staff decisions show up here, and in the bell at the top of every page.</p>') +
      '<p class="ua-fine" style="margin:0">Discord DMs from the UHL bot are coming with the season.</p></section></div>';
    wire(host);
  }
  window.UHLPages = window.UHLPages || {};
  window.UHLPages['notifications.html'] = page;
})();
