import re, os, sys, shutil, json, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = {'Main': 'index.html', 'Team': 'team.html', 'Rosters': 'rosters.html', 'Player': 'player.html', 'Admin': 'admin.html', 'Manager': 'manager.html',
         'Game': 'game.html', 'Lineup': 'lineups.html', 'Account': 'account.html', 'History': 'history.html', 'Stats': 'stats.html', 'Standings': 'standings.html', 'Players': 'players.html', 'Records': 'records.html', 'Franchises': 'franchises.html', 'News': 'news.html', 'Matchups': 'matchups.html', 'Draft': 'draft.html', 'Transactions': 'transactions.html', 'Rules': 'rules.html', 'Support': 'support.html', 'Schedule': 'schedule.html', 'Box': 'box.html', 'FreeAgents': 'freeagents.html', 'Notifications': 'notifications.html', 'Discipline': 'discipline.html', 'Apply': 'apply.html', 'Media': 'media.html'}
TITLES = {'Media': 'UHL Media', 'Apply': 'UHL Apply', 'Schedule': 'UHL Schedule', 'Box': 'UHL Box Score', 'FreeAgents': 'UHL Free Agents', 'Notifications': 'UHL Notifications', 'Discipline': 'UHL Discipline', 'Rules': 'UHL Rulebook', 'Support': 'UHL Support', 'Transactions': 'UHL Transactions', 'Draft': 'UHL Draft and Bidding', 'News': 'UHL News', 'Matchups': 'UHL Matchups', 'Franchises': 'UHL Franchises', 'Records': 'UHL Record Book', 'Team': 'UHL Team Profile', 'Players': 'UHL Player Archive', 'Standings': 'UHL Standings', 'Admin': 'UHL Staff Panel', 'Stats': 'UHL League Stats', 'History': 'UHL League History'}

# Pages built from real UHL data; they go live as they are.
REAL = ['History', 'Records', 'Franchises', 'Players', 'Player', 'Box']

# Pages that need a live season. On the live site they show a "coming with Season 9" page instead of sample data.
COMING = {
  'Schedule': ('LEAGUE', 'Schedule', 'Every game, every night, in your time zone.', ['Wednesday, Thursday and Friday at 9:00, 9:30 and 10:00 PM ET', 'Filter by team, add games to your calendar', 'Playoff bracket']),
  'Standings': ('LEAGUE', 'Standings', 'Season 9 standings, updated after every game.', ['Points, record, goal differential and streaks', 'Playoff race and clinch markers']),
  'Stats': ('LEAGUE', 'Stats', 'Season 9 leaders for skaters and goalies.', ['Goals, assists, points, plus/minus, hits', 'Save percentage, goals against and wins']),
  'Lineup': ('LEAGUE', 'Lineups', 'Tap the positions you can play; your GM sets the lines.', ['Players pick which games and positions they can play', 'Your own team sees its lines right away; other teams see them 24 hours before puck drop']),
  'Game': ('LEAGUE', 'Game center', 'Previews, lineups and box scores for every game.', ['Past seasons\' box scores are already up in the Season archive']),
  'Rules': ('RULES', 'Rulebook', 'The Season 9 rulebook is being rewritten and will be posted here before the season.', []),
}
LIVE_EXTRA = {'Main': 'live/Home.dc.html'}
HERO = {
        'News': ('NEWS', 'News', 'League announcements, recaps and updates.'), 'Media': ('NEWS', 'Media', 'Highlights, streams, graphics and podcasts.'),
        'Apply': ('UHL · LEAGUE OFFICE', 'Apply to help run the UHL', 'Own or manage a team, or join the staff. Applications go straight to the league office, and you can follow yours below.'),
        'FreeAgents': ('LEAGUE', 'Free agents', 'Everyone available to draft or sign, with positions, platform and game nights.'),
        'Transactions': ('LEAGUE', 'Transactions', 'Signings, releases, trades, contracts and front office moves.'),
        'Notifications': ('MY UHL', 'Notifications', 'Offers, ticket replies, roster moves and staff decisions.'),
        'Discipline': ('RULES', 'Discipline log', 'Suspensions, warnings and fines handed out by league staff.'),
        'Support': ('MY UHL · SUPPORT', 'Help and tickets', 'Questions, complaints, game disputes or reports. Staff answer every ticket here, and you can follow the conversation below.')}

THEME = """<style>
body{margin:0}
.uhl{--bg:#070D18;--surface:#0E1828;--surface2:#142238;--line:#1F3150;--text:#E8F1FB;--muted:#93A9C4;--accent:#5BB4F0;--accentInk:#06111F;--navy:#0B1F3A;--good:#5DD39E}
.uhl.light{--bg:#F2F6FB;--surface:#FFFFFF;--surface2:#EAF1F8;--line:#D3E0EE;--text:#0B1A30;--muted:#4A6280;--accent:#1D6CB5;--accentInk:#FFFFFF;--navy:#0B1F3A;--good:#17824F}
.uhl a{text-decoration:none}
.uhl .wrap{max-width:980px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
</style>"""
FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,800&amp;family=Inter:wght@400;500;600;700&amp;display=swap" rel="stylesheet">'
LOGIC = "class Component extends DCLogic {\n  renderVals() {\n    const s = this.state || {};\n    const dark = s.dark !== undefined ? s.dark : !!this.props.dark;\n    return { mode: dark ? '' : 'light' };\n  }\n}"
e = html.escape

def hero(kick, title, sub, inner='', wide=False):
    return ('<div class="uhl {{mode}}" style="background: var(--bg); color: var(--text); font-family: Inter, system-ui, sans-serif">'
      '<section style="background: var(--navy); color: #E8F1FB"><div class="wrap" style="' + ('max-width: 1232px; ' if wide else '') + 'padding-top: 34px; padding-bottom: 30px; display: flex; flex-direction: column; gap: 8px">'
      f'<span style="font-size: 12px; font-weight: 800; letter-spacing: .16em; color: #8EC9F2">{e(kick)}</span>'
      f'<h1 style="margin: 0; font-family: \'Barlow Condensed\', sans-serif; font-weight: 800; font-size: clamp(40px, 7vw, 56px); line-height: 1; text-transform: uppercase">{e(title)}</h1>'
      f'<span style="font-size: 15px; color: #B9CCE2; max-width: 62ch">{e(sub)}</span></div></section>'
      f'<div class="wrap" style="padding-top: 24px; padding-bottom: {"56" if inner else "20"}px; display: flex; flex-direction: column; gap: 20px">{inner}</div></div>')

def coming(kick, title, sub, items, key):
    lis = ''.join(f'<li style="display: flex; gap: 10px; align-items: baseline"><span aria-hidden="true" style="color: var(--accent); font-weight: 800">·</span><span>{e(i)}</span></li>' for i in items)
    known = 'What we know so far' if key == 'Rules' else 'What will be here'
    extra = '<a href="franchises.html" style="height: 44px; padding: 0 16px; border-radius: 11px; border: 1px solid var(--line); color: var(--text); display: inline-flex; align-items: center; font-weight: 700">Franchise history</a>' if key == 'Team' else '<a href="records.html" style="height: 44px; padding: 0 16px; border-radius: 11px; border: 1px solid var(--line); color: var(--text); display: inline-flex; align-items: center; font-weight: 700">Browse UHL history</a>'
    inner = ('<section style="background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: 26px; display: flex; flex-direction: column; gap: 16px">'
      '<span style="align-self: flex-start; font-size: 11px; font-weight: 800; letter-spacing: .12em; padding: 6px 10px; border-radius: 8px; background: var(--surface2); color: var(--accent)">COMING WITH SEASON 9</span>'
      + (f'<h2 style="margin: 0; font-family: \'Barlow Condensed\', sans-serif; font-size: 26px; text-transform: uppercase; letter-spacing: .02em">{known}</h2>'
      f'<ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 15px; line-height: 1.5">{lis}</ul>' if items else '') +
      '<div style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 4px">'
      '<a href="account.html" style="height: 44px; padding: 0 16px; border-radius: 11px; background: var(--accent); color: var(--accentInk); display: inline-flex; align-items: center; font-weight: 700">Sign up for Season 9</a>'
      f'{extra}</div></section>')
    return hero(kick, title, sub, inner)

def synth(title, body, extra_script=''):
    return f'<x-dc><helmet>{FONTS}{THEME}</helmet>{body}</x-dc>\n<script type="text/x-dc" data-dc-script data-props=\'{{"dark":{{"editor":"boolean","default":false}}}}\'>{LOGIC}</script>', title

def emit(src_text, out_path, title, live):
    shared = open(os.path.join(ROOT, 'src/uhl-shared.css')).read()
    if live: shared += '\n' + open(os.path.join(ROOT, 'src/live/live.css')).read()
    s = src_text
    helm = re.search(r'<helmet>(.*?)</helmet>', s, re.S).group(1)
    xdc = re.sub(r'<helmet>.*?</helmet>', '', re.search(r'<x-dc>(.*?)</x-dc>', s, re.S).group(1), flags=re.S)
    m = re.search(r"<script type=\"text/x-dc\" data-dc-script data-props='(.*?)'>(.*?)</script>", s, re.S)
    props, code = m.group(1), m.group(2)
    for k, v in PAGES.items():
        xdc = xdc.replace(f'href="{k}.dc.html"', f'href="{v}"')
    xdc = xdc.replace('href="GameFinal.dc.html"', 'href="game.html"').replace('/_blob/2974fa283730fef68f60e935f6104bff', 'logo.png')
    hm = re.search(r'\n\s*<header.*?</header>\n', xdc, re.S)
    if hm:
        groups = [g for g in re.findall(r'<div role="group" aria-label="[^"]*".*?</div>', hm.group(0), re.S) if '<button' in g]
        bar = ('\n  <div class="uhl-pagebar">' + ''.join(groups) + '</div>\n') if groups else '\n'
        xdc = xdc[:hm.start()] + bar + xdc[hm.end():]
    fm = list(re.finditer(r'\n\s*<footer.*?</footer>\n', xdc, re.S))
    if fm:
        xdc = xdc[:fm[-1].start()] + '\n' + xdc[fm[-1].end():]
    assert '</script' not in xdc
    pre = '<script>window.UHL_LIVE = true;</script>\n' if live else ''
    post = ('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js"></script>\n<script src="live.js"></script>\n<script src="live-more.js"></script>\n<script src="staff-season.js"></script>\n<script src="staff-rosters.js"></script>\n<script src="staff-discipline.js"></script>\n<script src="staff-ops.js"></script>\n<script src="profiles.js"></script>\n<script src="notes.js"></script>\n<script src="league.js"></script>\n<script src="manager.js"></script>\n<script src="games.js"></script>\n<script src="office.js"></script>\n<script src="ticker.js"></script>\n<script src="matchups.js"></script>\n<script src="bidding.js"></script>\n<script src="home.js"></script>\n<script src="staff-discord.js"></script>\n<script src="demo-seasons.js"></script>\n<script src="staff-panel.js"></script>\n') if live else ''
    desc = ''
    if live:
        filename = os.path.basename(out_path)
        pro = filename in ('proleague.html', 'proleague-staff.html')
        origin = 'https://unitedhockeyleague.net/'
        summary = 'UHL Pro League: open roster EA NHL competition, custom teams and event registration.' if pro else 'The United Hockey League: EA NHL 6v6 on Xbox and PlayStation. Season 9 signups are open.'
        logo = 'proleague-logo.webp' if pro else 'logo.jpg'
        meta = {'og:type': 'website', 'og:site_name': 'United Hockey League', 'og:title': title, 'og:description': summary, 'og:url': origin + ('' if filename == 'index.html' else filename), 'og:image': origin + logo, 'og:image:type': 'image/webp' if pro else 'image/jpeg', 'og:image:alt': 'Green and gold UHL Pro League crest' if pro else 'United Hockey League logo'}
        twitter = {'twitter:card': 'summary', 'twitter:title': title, 'twitter:description': summary, 'twitter:image': origin + logo}
        desc = f'<meta name="description" content="{e(summary)}">\n<link rel="icon" href="{"proleague-logo.webp" if pro else "logo.png"}">\n'
        desc += ''.join(f'<meta property="{k}" content="{e(v)}">\n' for k,v in meta.items())
        desc += ''.join(f'<meta name="{k}" content="{e(v)}">\n' for k,v in twitter.items())
    doc = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
{desc}{helm.strip()}
{shared}
{pre}</head>
<body>
<div id="dc-root"></div>
<script type="text/x-dc-template" id="dc-template">{xdc}</script>
<script src="dc-lite.js"></script>
<script id="dc-logic-src">{code}
;window.__DCComponent = Component;</script>
<script type="application/json" id="dc-logic" data-props='{props}'></script>
{post}</body>
</html>
'''
    open(out_path, 'w').write(doc)

def title_of(key, s):
    return TITLES.get(key) or re.search(r'<title>(.*?)</title>', s).group(1)

def copy_assets(out):
    a = os.path.join(ROOT, 'src/assets')
    for n in os.listdir(a):
        sp, dp = os.path.join(a, n), os.path.join(out, n)
        if os.path.isdir(sp):
            shutil.rmtree(dp, ignore_errors=True); shutil.copytree(sp, dp)
        else: shutil.copy(sp, dp)

def build_mockup():
    out = os.path.join(ROOT, 'mockup'); os.makedirs(out, exist_ok=True)
    copy_assets(out)
    for key, fn in PAGES.items():
        s = open(os.path.join(ROOT, f'src/pages/{key}.dc.html')).read()
        emit(s, os.path.join(out, fn), title_of(key, s), False)
    print('mockup:', len(PAGES), 'pages')

def build_live():
    out = os.path.join(ROOT, 'site'); os.makedirs(out, exist_ok=True)
    copy_assets(out)
    shutil.copy(os.path.join(ROOT, 'src/live/live.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/live-more.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/demo-seasons.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-panel.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-discord.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/ticker.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/matchups.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/bidding.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/home.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-season.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-rosters.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-discipline.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/staff-ops.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/profiles.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/notes.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/league.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/manager.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/games.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/office.js'), out)
    shutil.copy(os.path.join(ROOT, 'src/live/ea-test.html'), out)  # hidden EA connection test
    for key, fn in PAGES.items():
        if key in REAL:
            s = open(os.path.join(ROOT, f'src/pages/{key}.dc.html')).read(); t = title_of(key, s)
        elif key in LIVE_EXTRA:
            s = open(os.path.join(ROOT, 'src', LIVE_EXTRA[key])).read(); t = 'United Hockey League'
        elif key in ('Admin', 'Account', 'Team', 'Rosters', 'Draft', 'Manager', 'Schedule', 'Standings', 'Stats', 'Game', 'Lineup', 'Rules', 'Matchups'):
            s, t = synth({'Admin': 'UHL Staff Panel', 'Account': 'UHL My Account', 'Team': 'UHL Team', 'Rosters': 'UHL Rosters', 'Draft': 'UHL Draft', 'Manager': 'UHL Manager Hub', 'Schedule': 'UHL Schedule', 'Standings': 'UHL Standings', 'Stats': 'UHL League Stats', 'Game': 'UHL Game Center', 'Lineup': 'UHL Lineups', 'Rules': 'UHL Rulebook', 'Matchups': 'UHL Matchups'}[key], '<div class="uhl {{mode}}"></div>')
        elif key in HERO:
            k, ti, sub = HERO[key]; s, t = synth('UHL ' + {'Apply': 'Apply', 'Support': 'Support'}.get(key, ti), hero(k, ti, sub, wide=(key == 'Support')))
        elif key in COMING:
            k, ti, sub, items = COMING[key]; s, t = synth('UHL ' + ti, coming(k, ti, sub, items, key))
        else:
            raise SystemExit('No live plan for ' + key)
        emit(s, os.path.join(out, fn), t, True)
    # live only: Help Centre
    s, t = synth('UHL Help Centre', hero('HELP', 'Help Centre', 'Player and management guides, videos and step by step tutorials.')); emit(s, os.path.join(out, 'help.html'), t, True)
    # live only: the season timeline
    s, t = synth('UHL Season Timeline', hero('NEWS', 'Season timeline', 'Every key date for the season. Anything not set yet says to be announced.')); emit(s, os.path.join(out, 'timeline.html'), t, True)
    # live only: public profiles for every account
    s, t = synth('UHL Player Profile', '<div class="uhl {{mode}}"></div>'); emit(s, os.path.join(out, 'profile.html'), t, True)
    # live only: free agent bidding board
    s, t = synth('UHL Bidding', '<div class="uhl {{mode}}"></div>'); emit(s, os.path.join(out, 'bidding.html'), t, True)
    # live-only Pro League portal and staff portal, separate from NHL/AHL
    for fn in ('proleague.js', 'pro-views.js', 'proleague.css'):
        shutil.copy(os.path.join(ROOT, 'src/live', fn), out)
    for fn, title in [('proleague.html', 'UHL Pro League'), ('proleague-staff.html', 'UHL Pro League Staff')]:
        s, t = synth(title, '<div class="uhl {{mode}}"></div>')
        path = os.path.join(out, fn)
        emit(s, path, t, True)
        d = open(path).read().replace('</head>', '<link rel="stylesheet" href="proleague.css">\n</head>').replace('</body>', '<script src="pro-views.js"></script>\n<script src="proleague.js"></script>\n</body>')
        open(path, 'w').write(d)
    # team links from history pages carry a #team-name; send those to franchise history
    tp = os.path.join(out, 'team.html'); d = open(tp).read()
    d = d.replace('<head>', '<head>\n<script>if (location.hash.length > 1) location.replace("franchises.html" + location.hash);</script>', 1)
    open(tp, 'w').write(d)
    print('live:', len(PAGES), 'pages')

if __name__ == '__main__':
    which = sys.argv[1:] or ['live', 'mockup']
    if 'mockup' in which: build_mockup()
    if 'live' in which: build_live()
