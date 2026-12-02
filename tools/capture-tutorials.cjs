/* Capture actual UHL pages using isolated, read-only demo data.
 * Run from repo: npm install --no-save --no-package-lock playwright
 *                npx playwright install chromium
 *                node tools/capture-tutorials.cjs
 * No production Supabase session, database calls or writes.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const site = path.join(root, 'site');
const targets = require('./tutorial-walkthroughs.json');
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const server = http.createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  const file=path.resolve(site,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if (!file.startsWith(site+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);res.end('Not found');return;
  }
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(file).pipe(res);
});
function mockSupabase(config) {
  const uid='00000000-0000-4000-8000-000000000001';
  const sid='00000000-0000-4000-8000-000000000009';
  const now=Date.now(), date=(hours)=>new Date(now+hours*3600000).toISOString();
  const names=['DemoCentre92','DemoLeft27','DemoRight16','DemoDefence4','DemoBlueLine8','DemoGoalie31','DemoUtility19','DemoSkater17','DemoWing88','DemoDefender44'];
  const positions=['C','LW','RW','LD','RD','G','C','RW','LW','RD'];
  const profiles=names.map((gamertag,i)=>({
    id:i===0?uid:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),
    gamertag,discord_name:gamertag,platform:'xbox',primary_pos:positions[i],
    secondary_pos:i===0?['LW','RW']:[],shoots:'L',jersey:[92,27,16,4,8,31,19,17,88,44][i],
    country:'Canada',timezone:'ET',ea_id:gamertag,xbox_gt:gamertag,bio:'Example UHL player'
  }));
  if(config.tab==='signup'){profiles[0].primary_pos=null;profiles[0].secondary_pos=[];}
  const season={id:sid,name:'Season 9',published:true,is_test:false,signups_open:true,created_at:date(-240),roster_max:17,salary_cap:85000000,settings:{waivers:true}};
  const teams=[{id:11,season_id:sid,name:'Vancouver Canucks',abbr:'VAN',active:true,ea_club_id:'11001',ea_verified_club_id:'11001'},{id:12,season_id:sid,name:'Edmonton Oilers',abbr:'EDM',active:true,ea_club_id:'11002',ea_verified_club_id:'11002'},{id:13,season_id:sid,name:'Calgary Flames',abbr:'CGY',active:true,ea_club_id:'11003',ea_verified_club_id:'11003'}];
  const ownProfiles=profiles.slice();
  const roster=ownProfiles.map((p,i)=>({id:i+1,team_id:11,season_id:sid,user_id:p.id,status:i>=8?'camp':'active',contract_amount:i>=8?0:2500000+i*500000,contract_seasons:1,profiles:p,teams:teams[0]}));
  const more=Array.from({length:8},(_,i)=>({id:'00000000-0000-4000-8000-'+String(100+i).padStart(12,'0'),gamertag:['DemoOiler9','DemoOiler21','DemoOiler33','DemoOiler55','DemoFreeAgent12','DemoFreeAgent23','DemoFreeAgent40','DemoManager14'][i],discord_name:'Example user',platform:'playstation',primary_pos:positions[i],secondary_pos:[]}));
  profiles.push(...more);
  const otherRoster=more.slice(0,4).map((p,i)=>({id:100+i,team_id:12,season_id:sid,user_id:p.id,status:'active',contract_amount:3000000+i*500000,contract_seasons:1,profiles:p,teams:teams[1]}));
  teams[0].ea_club_name='UHL Vancouver Canucks';
  const games=[
    {id:501,season_id:sid,week:1,kind:'regular',home_id:11,away_id:12,starts_at:date(-1),status:'scheduled',decided:'reg'},
    {id:502,season_id:sid,week:1,kind:'regular',home_id:11,away_id:12,starts_at:date(24),status:'scheduled',decided:'reg'},
    {id:503,season_id:sid,week:1,kind:'regular',home_id:13,away_id:11,starts_at:date(25),status:'scheduled',decided:'reg'}
  ];
  const lineups=games.slice(0,2).flatMap(g=>profiles.slice(0,6).map((p,i)=>({game_id:g.id,team_id:11,user_id:p.id,pos:positions[i],profiles:p}))).filter(x=>x.game_id===501||x.user_id!==uid);
  const tables={
    profiles,seasons:[season],teams,roster_spots:roster.concat(otherRoster),games:config.slug==='weekly-availability'||config.slug==='lineup-scheduling'?games.slice(1):games,game_lineups:lineups,
    team_staff:config.manager?[{id:1,user_id:uid,team_id:11,role:'owner',profiles:profiles[0]}]:[],
    game_availability:[{game_id:502,user_id:uid,positions:['C','LW']},{game_id:503,user_id:uid,positions:['C']}],
    roster_requests:[{id:31,team_id:11,user_id:uid,kind:'other',status:'pending',created_at:date(-2)}],
    drafts:[{id:71,season_id:sid,name:'Season 9 Draft',status:'live',current_overall:1}],
    draft_picks:[{id:711,draft_id:71,overall:1,round:1,pick:1,team_id:11,original_team_id:11,user_id:null},{id:712,draft_id:71,overall:2,round:1,pick:2,team_id:12,original_team_id:12,user_id:null},{id:713,draft_id:71,overall:3,round:1,pick:3,team_id:11,original_team_id:11,user_id:null}],
    bid_windows:[{id:81,season_id:sid,name:'Season 9 Free Agent Bidding',status:'open',min_bid:500000,closes_at:date(48)}],
    bids:[{id:811,window_id:81,team_id:11,user_id:more[4].id,profiles:more[4],amount:1500000,seasons:1,status:'active'}],
    waivers:[{id:91,season_id:sid,from_team:12,user_id:more[0].id,profiles:more[0],status:'on',conditional:true,contract_amount:3000000,contract_seasons:1,placed_at:date(-2),expires_at:date(22)}],
    trades:[{id:61,season_id:sid,from_team:12,to_team:11,status:'proposed',created_at:date(-1),note:'Example trade proposal'}],
    trade_items:[{trade_id:61,from_team:12,user_id:more[0].id,profiles:more[0]},{trade_id:61,from_team:11,user_id:ownProfiles[1].id,profiles:ownProfiles[1]}],
    offers:[{id:51,team_id:11,user_id:more[7].id,profiles:more[7],role:'agm',status:'pending',created_at:date(-2)}],
    tickets:[{id:101,user_id:uid,subject:'Example account question',category:'account',status:'waiting',created_at:date(-24),updated_at:date(-2)}],
    legacy_players:config.tab==='profile'?[{id:'demo-career',name:names[0],aka:[],seasons:[7,8],last_team:teams[0].name,claimed_by:uid}]:[]
  };
  const avail=ownProfiles.map((p,i)=>({...p,user_id:p.id,positions:i===7?[]:i===6?[]:[positions[i]],answered:i!==6,status:roster[i].status}));
  const ok=data=>({data,error:null});
  const rpc=(name,args={})=>{
    if(name==='my_teams')return ok(config.manager?[{team_id:11,team_name:teams[0].name,season_id:sid,season_name:season.name,role:'owner'}]:[]);
    if(name==='discord_my_recruitment_preference')return ok(false);
    if(name==='team_availability')return ok(avail);
    if(name==='draft_pool'||name==='bid_pool')return ok(more.slice(4,7).map(p=>({...p,user_id:p.id})));
    if(name==='waiver_order')return ok([12,11,13]);
    if(name==='uhl_compliance_view')return ok({enabled:true,roster_max:17,salary_cap:85000000,config:{roster_min:8,ir_max:2,bid_buffer:5000000},deadlines:{trade_open:true,trade_deadline:date(168),regular_waiver_submit:date(36),conditional_submit:date(48),roster_lock:date(168)},teams:[{active:8,ir:0,cap:34000000,commitments:0,waiver_mode:'regular'}],phase:'regular',weeks:[{week:1,starts_at:date(18),ends_at:date(72)}],ir:[{player_name:'DemoLeft27',weeks:1,status:'pending',starts_at:date(18),ends_at:date(72)}]});
    if(name==='uhl_usage')return ok({rows:ownProfiles.slice(0,8).map((p,i)=>({name:p.gamertag,status:'active',played:i%2,upcoming:i%3,max:5,min:2,season_gp:2+i,exempt:false}))});
    return ok([]);
  };
  function query(table){
    let rows=(tables[table]||[]).slice(), one=false, head=false;
    const same=(a,b)=>String(a)===String(b);
    const q={
      select(_columns,opts){head=!!opts?.head;return q;},
      eq(k,v){rows=rows.filter(x=>same(x[k],v));return q;},
      neq(k,v){rows=rows.filter(x=>!same(x[k],v));return q;},
      in(k,v){rows=rows.filter(x=>v.some(y=>same(x[k],y)));return q;},
      is(k,v){rows=rows.filter(x=>x[k]===v);return q;},
      not(k,op,v){if(op==='is')rows=rows.filter(x=>x[k]!=v);return q;},
      or(expr){const terms=expr.split(',').map(s=>s.split('.'));if(terms.every(t=>['eq','ilike'].includes(t[1])))rows=rows.filter(x=>terms.some(t=>t[1]==='eq'?same(x[t[0]],t.slice(2).join('.')):String(x[t[0]]||'').toLowerCase().includes(t.slice(2).join('.').replace(/%/g,'').toLowerCase())));return q;},
      gt(k,v){rows=rows.filter(x=>x[k]>v);return q;},
      gte(k,v){rows=rows.filter(x=>x[k]>=v);return q;},
      lt(k,v){rows=rows.filter(x=>x[k]<v);return q;},
      lte(k,v){rows=rows.filter(x=>x[k]<=v);return q;},
      ilike(k,v){rows=rows.filter(x=>String(x[k]||'').toLowerCase().includes(String(v).replace(/%/g,'').toLowerCase()));return q;},
      order(k,o={}){rows.sort((a,b)=>(a[k]>b[k]?1:a[k]<b[k]?-1:0)*(o.ascending===false?-1:1));return q;},
      limit(n){rows=rows.slice(0,n);return q;},
      range(a,b){rows=rows.slice(a,b+1);return q;},
      single(){one=true;return q;},maybeSingle(){one=true;return q;},
      then(resolve,reject){return Promise.resolve({data:head?null:one?rows[0]||null:rows,error:null,count:rows.length}).then(resolve,reject);}
    };
    for(const method of ['insert','update','delete','upsert'])q[method]=()=>{throw Error('Demo is read only: '+table);};
    return q;
  }
  const user={id:uid,email:'demo@example.invalid',user_metadata:{full_name:names[0],name:names[0]}};
  const client={from:query,rpc:async(name,args)=>rpc(name,args),
    auth:{getSession:async()=>ok({session:{user,access_token:'fixture-only'}}),getUser:async()=>ok({user}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    channel(){const c={on(){return c;},subscribe(){return c;},unsubscribe(){}};return c;},removeChannel:async()=>{}};
  window.supabase={createClient:()=>client};
  if(config.tab)sessionStorage.setItem('uhl-acct-tab',config.tab);
  sessionStorage.setItem('uhl-seen','1');
  sessionStorage.setItem('uhl-gd-region-'+uid,'1');
  document.documentElement?.setAttribute('data-theme','dark');
}
async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const out=[];
  try{
    for(const t of targets){
      const context=await browser.newContext({viewport:{width:1440,height:1050},deviceScaleFactor:1,colorScheme:'dark',locale:'en-US',timezoneId:'America/New_York',reducedMotion:'reduce',serviceWorkers:'block'});
      try{
        await context.addInitScript(mockSupabase,{manager:!!t.manager,tab:t.tab||null,slug:t.slug});
        await context.route('**/*',async route=>{
          const url=new URL(route.request().url());
          if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('/@supabase/supabase-js@')){
            return route.fulfill({status:200,contentType:'text/javascript',body:'/* Local read-only Supabase fixture installed by Playwright. */'});
          }
          if(url.origin===origin && url.pathname==='/api/ea' && route.request().method()==='GET'){
            const names=['DemoCentre92','DemoLeft27','DemoRight16','DemoDefence4','DemoBlueLine8','DemoGoalie31'];
            const pos=['C','LW','RW','LD','RD','G'];
            const make=(part)=>({matchId:'DEMO-'+part,timestamp:Math.floor(Date.now()/1000)-900*part,clubs:{'11001':{score:part===1?2:1},'11002':{score:1}},players:{'11001':Object.fromEntries(names.map((name,i)=>[String(i+1),{playername:name,position:pos[i],skgoals:part===1&&i===0?2:part===2&&i===1?1:0,skassists:i===2?1:0,skplusmin:i===5?0:1,skshots:i===5?0:2,skhits:1,skpim:0,glshots:i===5?9:0,glga:i===5?1:0}])),'11002':{}}});
            return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:200,body:JSON.stringify([make(1),make(2)])})});
          }
          if(url.origin===origin && url.pathname==='/api/ea/report' && route.request().method()==='POST'){
            const body=route.request().postDataJSON();
            if(body.action!=='preview')return route.fulfill({status:403,contentType:'application/json',body:'{"error":"Tutorial fixture cannot submit"}'});
            const names=['DemoCentre92','DemoLeft27','DemoRight16','DemoDefence4','DemoBlueLine8','DemoGoalie31'],pos=['C','LW','RW','LD','RD','G'];
            return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({hs:3,aws:2,periods:['P1','P2','P3'],players:names.map((name,i)=>({name,pos:pos[i],ea_stats:{g:i===0?2:i===1?1:0,a:i===2?2:0,pm:i===5?0:1,sog:i===5?0:4,hits:2,pim:0,sa:i===5?18:null,ga:i===5?2:null,giveaways:i===5?null:3,takeaways:i===5?null:2,interceptions:i===5?null:1,blocked_shots:1,passes_completed:8,passes_attempted:11}}))})});
          }
          if(url.origin===origin && route.request().method()==='GET')return route.continue();
          if(['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)&&route.request().method()==='GET')return route.continue();
          return route.abort();
        });
        const page=await context.newPage();
        page.on('pageerror',e=>console.warn(t.slug+': '+e.message));
        await page.goto(origin+t.url,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>!!window.UHLLive?.ready,null,{timeout:20000});
        await page.evaluate(()=>window.UHLLive.ready);
        await page.locator(t.expect).first().waitFor({state:'visible',timeout:20000});
        if(t.slug==='support-tickets'){
          await page.locator('input[name="tkcat"][value="account"]').evaluate(el=>{if(!el.checked)el.click();});
          await page.locator('#ua-tsub').fill('Example: Update my gamertag');
          await page.locator('#ua-tbody').fill('My EA gamertag changed. Please review my account and advise on the next steps.');
        }
        if(t.slug==='getting-started'){
          await page.locator('input[name="prim"][value="C"]').evaluate(el=>{if(!el.checked)el.click();});
          await page.locator('input[name="sec"][value="LW"]').evaluate(el=>{if(!el.checked)el.click();});
          await page.locator('#ua-notes').fill('Example: available Wednesday and Thursday evenings.');
        }
        if(t.slug==='trades'){
          await page.locator('#mg-other').selectOption('12');
          await page.locator('.mg-build').waitFor({state:'visible'});
          await page.locator('[data-give]').first().evaluate(el=>{if(!el.checked)el.click();});
          await page.locator('[data-get]').first().evaluate(el=>{if(!el.checked)el.click();});
          await page.locator('#mg-tnote').fill('Example: one player for one player.');
        }
        if(t.slug==='injured-reserve'){
          await page.locator('#mg-ir textarea[name=reason]').fill('Example: unavailable for one week.');
          await page.locator('#mg-ir textarea[name=evidence]').fill('Example: player message confirming availability.');
        }
        if(t.slug==='team-management'){
          await page.locator('#mg-oq').fill('DemoManager14');
        }
        await page.evaluate(async()=>{if(document.fonts)await document.fonts.ready;});
        for(let i=0;i<t.steps.length;i++){
          const step=t.steps[i];
          if(step.capture===false)continue;
          if(t.slug==='game-reporting'&&i===2){
            await page.locator('#gi-load').click();
            await page.locator('[data-gi-match]').nth(1).waitFor({state:'visible'});
            for(const row of await page.locator('[data-gi-match]').all())await row.locator('[data-gi-select]').check();
            await page.locator('[data-gi-match]').nth(0).locator('[data-gi-period][value="P3"]').uncheck();
            await page.locator('[data-gi-match]').nth(1).locator('[data-gi-period][value="P1"]').uncheck();
          }
          if(t.slug==='game-reporting'&&i===3){
            await page.locator('#gi-merge').click();
            await page.locator('[data-gi-score]').first().waitFor({state:'visible'});
            const periodScores=[[1,0],[1,1],[1,1]];
            for(let k=0;k<periodScores.length;k++){
              const row=page.locator('[data-gi-score]').nth(k);
              await row.locator('[data-gi-home]').fill(String(periodScores[k][0]));
              await row.locator('[data-gi-away]').fill(String(periodScores[k][1]));
            }
            if(await page.locator('#gi-preview [data-gi-stat]').count())throw Error('EA preview unexpectedly editable');
          }
          if(step.action==='scroll-advanced')await page.locator('#gi-preview .gm-scroll').first().evaluate(e=>{e.scrollLeft=440;});
          if(step.action==='manual')await page.locator('[data-gi-mode=manual]').click();
          if(step.action==='screenshot')await page.locator('[data-gi-mode=screenshot]').click();
          const el=page.locator(step.selector).first();
          await el.waitFor({state:'visible',timeout:15000});
          await el.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          const b=await el.boundingBox();
          if(!b)throw Error('No bounding box for '+step.selector);
          const v=page.viewportSize(),w=v.width,h=v.height,band=34;
          // Keep real page context around the target, but avoid a tall full-page image.
          const left=Math.max(0,Math.min(b.x-70,w-1120)),right=Math.min(w,Math.max(left+1120,b.x+b.width+70));
          const top=Math.max(0,Math.min(b.y-150,h-600)),bottom=Math.min(h,Math.max(top+600,b.y+b.height+150));
          const cw=Math.round(right-left),ch=Math.round(bottom-top);
          const jpg=await page.screenshot({type:'jpeg',quality:86,animations:'disabled',fullPage:false});
          const x=Math.max(4,b.x-left-4),y=Math.max(4,b.y-top-4)+band;
          const bw=Math.min(cw-x-4,b.width+8),bh=Math.min(ch+band-y-4,b.height+8);
          if(bw<=0||bh<=0)throw Error('Highlight outside capture: '+step.selector);
          const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+cw+'" height="'+(ch+band)+'" viewBox="0 0 '+cw+' '+(ch+band)+'"><defs><clipPath id="c"><rect y="'+band+'" width="'+cw+'" height="'+ch+'"/></clipPath></defs><rect width="'+cw+'" height="'+band+'" fill="#0b1f3a"/><text x="18" y="23" font-family="Arial,sans-serif" font-size="15" font-weight="bold" fill="#ffc451">UHL TUTORIAL · STEP '+(i+1)+' · EXAMPLE DATA ONLY</text><image clip-path="url(#c)" x="'+(-left)+'" y="'+(band-top)+'" width="'+w+'" height="'+h+'" xlink:href="data:image/jpeg;base64,'+jpg.toString('base64')+'"/><rect x="'+x+'" y="'+y+'" width="'+bw+'" height="'+bh+'" rx="8" fill="none" stroke="#ffc451" stroke-width="3"/></svg>';
          out.push({slug:t.slug+'-'+(i+1),svg});
          console.log('Captured '+t.slug+' step '+(i+1));
        }
      }finally{await context.close();}
    }
    // Write the new step assets only after all real pages and controls pass.
    for(const shot of out){
      for(const dir of ['site/tutorials','src/assets/tutorials']){
        fs.mkdirSync(path.join(root,dir),{recursive:true});
        fs.writeFileSync(path.join(root,dir,shot.slug+'.svg'),shot.svg);
      }
    }
    console.log('All '+out.length+' captures generated. Review before committing.');
  }finally{await browser.close();server.close();}
}
main().catch(e=>{console.error(e);server.close();process.exitCode=1;});
