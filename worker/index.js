// UHL Worker: serves the site, plus a small, read only bridge to EA's Pro Clubs stats.
// Only these lookups are allowed, and EA answers are cached for 2 minutes so we never hammer EA.

const EA_BASE = 'https://proclubs.ea.com/api/nhl';
const KINDS = {
  search: { path: '/clubs/search', params: (u) => ({ clubName: u.get('name') || '' }) },
  info: { path: '/clubs/info', params: (u) => ({ clubIds: u.get('club') || '' }) },
  matches: { path: '/clubs/matches', params: (u) => ({ matchType: u.get('matchType') || 'club_private', clubIds: u.get('club') || '' }) },
  members: { path: '/members/stats', params: (u) => ({ clubId: u.get('club') || '' }) },
};
const PLATFORMS = ['common-gen5', 'common-gen4', 'ps5', 'xbox-series-xs', 'ps4', 'xboxone'];

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

async function ea(url) {
  const u = url.searchParams;
  const kind = KINDS[u.get('kind')];
  if (!kind) return json({ error: 'Unknown lookup' }, 400);
  const platform = PLATFORMS.includes(u.get('platform')) ? u.get('platform') : 'common-gen5';
  const q = new URLSearchParams({ platform, ...kind.params(u) });
  for (const v of q.values()) if (v.length > 80) return json({ error: 'Too long' }, 400);
  const target = EA_BASE + kind.path + '?' + q.toString();

  const cache = caches.default;
  const key = new Request(target);
  let hit = await cache.match(key);
  if (hit) {
    return json({ target, cached: true, status: hit.status, ms: Number(hit.headers.get('x-ea-ms') || 0), contentType: hit.headers.get('content-type'), body: await hit.text() });
  }
  const t0 = Date.now();
  let up, body = '', err = '';
  try {
    up = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.ea.com/',
        'Origin': 'https://www.ea.com',
      },
      cf: { cacheTtl: 0 },
    });
    body = await up.text();
  } catch (e) {
    err = String(e && e.message || e);
  }
  const ms = Date.now() - t0;
  if (up && up.ok) {
    await cache.put(key, new Response(body, { status: up.status, headers: { 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'public, max-age=120', 'x-ea-ms': String(ms) } }));
  }
  return json({ target, cached: false, status: up ? up.status : 0, ms, contentType: up ? up.headers.get('content-type') : '', error: err, body: body.slice(0, 400000) });
}


const SB_URL='https://omgqsfevnsiuumpzkzty.supabase.co';
const SB_PUBLISHABLE_KEY="sb_publishable_yLn_1A3aLrIQp5-6EUPCeQ_xJtWteKI";
const EA_FIELDS={g:'skgoals',a:'skassists',pm:'skplusmin',sog:'skshots',hits:'skhits',pim:'skpim',sa:'glshots',ga:'glga',giveaways:'skgiveaways',takeaways:'sktakeaways',interceptions:'skinterceptions',blocked_shots:'skbs',shot_attempts:'skshotattempts',passes_completed:'skpasses',passes_attempted:'skpassattempts',faceoff_wins:'skfow',faceoff_losses:'skfol',toi_seconds:'toiseconds',penalties_drawn:'skpenaltiesdrawn',power_play_goals:'skppg',short_handed_goals:'skshg',game_winning_goals:'skgwg',saves:'glsaves',breakaway_saves:'glbrksaves',saucer_passes:'sksaucerpasses',deflections:'skdeflections',penalty_kill_clears:'skpkclearzone',breakaway_shots_against:'glbrkshots',penalty_shot_saves:'glpensaves',penalty_shots_against:'glpenshots',goalie_poke_checks:'glpokechecks',goalie_pk_clears:'glpkclearzone'};
const BASIC=['g','a','pm','sog','hits','pim','sa','ga'];
const PERIODS=['P1','P2','P3','OT1','OT2','OT3','OT4'];
const int=v=>v===null||v===undefined||String(v).trim()===''?null:Number.isSafeInteger(Number(v))?Number(v):null;
const norm=v=>String(v||'').trim().toLowerCase();
function position(v){const p=String(v||'').toUpperCase().replace(/[\s_-]/g,'');return ['C','LW','RW','LD','RD','G'].includes(p)?p:({CENTER:'C',CENTRE:'C',LEFTWING:'LW',RIGHTWING:'RW',LEFTDEFENSE:'LD',RIGHTDEFENSE:'RD',LEFTDEFENCE:'LD',RIGHTDEFENCE:'RD',GOALIE:'G',GOALTENDER:'G'})[p];}
function required(ok,msg){if(!ok)throw Error(msg);}
async function rpc(env,name,body){
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const headers={apikey:key,'content-type':'application/json'};
 // Opaque Supabase secret keys go in apikey, not the JWT Authorization header.
 if(!key.startsWith('sb_secret_'))headers.authorization='Bearer '+key;
 const res=await fetch(SB_URL+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(body)});
 const x=await res.json();if(!res.ok)throw Error(x.message||'Database rejected request');return x;
}
async function verifiedEA(request,env){
 if(!env.SUPABASE_SERVICE_ROLE_KEY)return json({error:'Verified EA reporting is not configured yet. Use staff-reviewed fallback.'},503);
 try{
  const auth=request.headers.get('authorization')||'';
  if(!/^Bearer \S+$/.test(auth))return json({error:'Sign in first'},401);
  const who=await fetch(SB_URL+'/auth/v1/user',{headers:{apikey:SB_PUBLISHABLE_KEY,authorization:auth}});
  if(!who.ok)return json({error:'Sign in again'},401);
  const actor=(await who.json()).id;
  const body=await request.json(),gid=int(body.gid),tid=int(body.tid);
  required(gid>0&&tid>0&&['preview','submit'].includes(body.action),'Invalid game or action');
  const c=await rpc(env,'uhl_ea_report_context',{gid,tid,actor});
  const hc=String(c.home_club||''),ac=String(c.away_club||''),club=Number(c.game.home_id)===tid?hc:ac;
  required(/^\d+$/.test(hc)&&/^\d+$/.test(ac)&&hc!==ac,'Both teams need distinct EA club IDs');
  const segments=body.segments;
  required(Array.isArray(segments)&&segments.length>=1&&segments.length<=10,'Select one to ten EA records');
  const ids=new Set(),coverage=new Set();
  for(const s of segments){
   required(s.platform==='common-gen5'&&typeof s.match_id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(s.match_id)&&!ids.has(s.match_id),'Invalid or duplicate match');
   required(Array.isArray(s.periods)&&s.periods.length>0&&new Set(s.periods).size===s.periods.length&&s.periods.every(p=>PERIODS.includes(p)),'Invalid period selection');
   ids.add(s.match_id);s.periods.forEach(p=>coverage.add(p));
  }
  required(PERIODS.slice(0,3).every(p=>coverage.has(p)),'Cover all three regulation periods');
  for(let i=3;i<PERIODS.length;i++)if(coverage.has(PERIODS[i]))required(coverage.has(PERIODS[i-1]),'Overtime periods must be consecutive');
  // Fresh upstream request on preview AND submit. Never accept a client-provided stat or raw record.
  const target=EA_BASE+'/clubs/matches?'+new URLSearchParams({platform:'common-gen5',matchType:'club_private',clubIds:club});
  const response=await fetch(target,{headers:{'User-Agent':'Mozilla/5.0','Accept':'application/json','Referer':'https://www.ea.com/','Origin':'https://www.ea.com'},cf:{cacheTtl:0}});
  required(response.ok,'EA is unavailable; use staff-reviewed fallback');
  const raw=await response.json(),all=Array.isArray(raw)?raw:Object.values(raw||{});
  const records=[],players=new Map();let hs=0,aws=0;
  const start=Date.parse(c.game.starts_at);
  for(const s of segments){
   const matches=all.filter(x=>x&&String(x.matchId)===s.match_id);
   required(matches.length===1,'Selected match is no longer available from EA: '+s.match_id);
   const m=matches[0],ts=int(m.timestamp);
   required(ts!==null&&ts*1000>=start-10*60000&&ts*1000<=start+12*3600000&&ts*1000<=Date.now()+60000,'EA match time does not belong to this scheduled game');
   required(m.clubs&&Object.keys(m.clubs).length===2&&m.clubs[hc]&&m.clubs[ac]&&m.players&&m.players[club],'EA clubs do not match this game');
   const h=int(m.clubs[hc].score??m.clubs[hc].goals),a=int(m.clubs[ac].score??m.clubs[ac].goals);
   required(h!==null&&a!==null&&h>=0&&a>=0,'EA score unavailable');
   hs+=h;aws+=a;records.push(m);
   const recordPlayers=new Set();
   for(const [key,x] of Object.entries(m.players[club])){
    const name=String(x.playername||x.name||key),p=position(x.position);
    const eligible=c.roster.filter(y=>[y.gamertag,y.ea_id,y.xbox_gt,y.psn_id].some(n=>norm(n)&&norm(n)===norm(name)));
    required(eligible.length===1&&p,'Unmatched or ambiguous EA player: '+name+'. Contact staff.');
    const uid=eligible[0].user_id;
    required(!recordPlayers.has(uid),'Duplicate player in EA record: '+name);recordPlayers.add(uid);
    let row=players.get(uid);
    if(!row)row={user_id:uid,name:eligible[0].gamertag||name,pos:p,ea_stats:{},parts:0};
    required(row.pos===p,'Player changed position across records: '+name+'. Staff review required.');
    for(const [k,f] of Object.entries(EA_FIELDS)){
     let n=int(x[f]);if(n===null&&k==='blocked_shots')n=int(x.skblockedshots);if(n===null&&k==='faceoff_wins')n=int(x.skfaceoffwins);if(n===null&&k==='faceoff_losses'){const att=int(x.skfaceoffattempts),wins=int(x.skfow??x.skfaceoffwins);if(att!==null&&wins!==null&&att>=wins)n=att-wins;}const v=n===null||(k!=='pm'&&n<0)?null:n;
     row.ea_stats[k]=row.parts===0?v:row.ea_stats[k]===null||v===null?null:row.ea_stats[k]+v;
    }
    row.parts++;players.set(uid,row);
   }
   required(recordPlayers.size>0,'No EA player rows returned');
  }
  const rows=Array.from(players.values());
  for(const row of rows)for(const k of BASIC){
   const applicable=row.pos==='G'||!['sa','ga'].includes(k);
   if(applicable)required(row.ea_stats[k]!==null,'Missing required EA statistic '+k+' for '+row.name+'. Staff review required.');
   row[k]=applicable?row.ea_stats[k]:0;
  }
  if(body.action==='preview')return json({hs,aws,players:rows,periods:PERIODS.filter(p=>coverage.has(p))});
  const scores=body.period_scores;
  required(Array.isArray(scores)&&scores.length===coverage.size&&new Set(scores.map(p=>p.period)).size===scores.length&&scores.every(p=>coverage.has(p.period)&&Number.isSafeInteger(p.home)&&p.home>=0&&p.home<=99&&Number.isSafeInteger(p.away)&&p.away>=0&&p.away<=99),'Enter a valid score for every selected period');
  required(scores.reduce((n,p)=>n+p.home,0)===hs&&scores.reduce((n,p)=>n+p.away,0)===aws,'Period scoring must equal the combined EA score');
  const how=coverage.has('OT1')?'ot':'reg';
  const reg=scores.filter(p=>p.period[0]==='P'),rh=reg.reduce((n,p)=>n+p.home,0),ra=reg.reduce((n,p)=>n+p.away,0);
  required(hs!==aws&&((how==='reg'&&rh!==ra)||(how==='ot'&&rh===ra&&Math.abs(hs-aws)===1&&hs+aws-rh-ra===1)),'Invalid regulation or overtime outcome; shootouts need staff review');
  const result=await rpc(env,'uhl_commit_verified_ea',{gid,tid,actor,hs,aws,how,players:rows,segments,period_scores:scores,raw_records:records});
  return json({result});
 }catch(e){return json({error:String(e.message||e)},400);}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/game-day-region' && request.method === 'GET') {
      const cf = request.cf || {};
      const lat = Number(cf.latitude), lon = Number(cf.longitude);
      if (cf.latitude == null || cf.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return json({error:'Region unavailable'}, 503);
      return json({lat:Math.round(lat),lon:Math.round(lon)});
    }
    if (url.pathname === '/api/ea/report' && request.method === 'POST') return verifiedEA(request,env);
    if (url.pathname === '/api/ea' && request.method === 'GET') return ea(url);
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};
