import { randomUUID } from 'node:crypto';
import { PermissionFlagsBits, type Guild, type GuildMember, type GuildBan } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
import { muteAction, banAction } from './moderation-policy.js';

type Owned={discord_id:string;user_id:string;mute_until:string|null;mute_pending:string|null;ban_marker:string|null};
type Row={discord_id:string;user_id:string;until_at:string|null;banned:boolean;identities:number;owned:Owned|null};
type Snapshot={mutes:boolean;bans:boolean;ban_since:string|null;members:Row[]};
type Detail={id:string;kind:string;status:string;note:string};
type Summary={at:string;preview:boolean;checked:number;applied:number;failed:number;skipped:number;planned:number;error:string;details:Detail[];omitted:number};
function errorText(e:unknown){return e instanceof Error?e.message.slice(0,250):'Discord request failed';}
function isCode(e:unknown,code:number){return typeof e==='object'&&e!==null&&'code' in e&&e.code===code;}
function ms(t:string|null|undefined):number|null{const n=t?Date.parse(t):NaN;return Number.isFinite(n)?n:null;}
function active(t:number|null):number|null{return t!==null&&t>Date.now()?t:null;}
async function snapshot(db:SupabaseClient,id:string|null):Promise<Snapshot>{
 const {data,error}=await db.rpc('discord_moderation_snapshot',{p_discord_id:id});
 if(error||!data||!Array.isArray(data.members)||typeof data.mutes!=='boolean'||typeof data.bans!=='boolean')throw Error('Moderation snapshot unavailable');
 return data as Snapshot;
}
async function getMember(guild:Guild,id:string):Promise<GuildMember|null>{
 try{return await guild.members.fetch({user:id,force:true});}catch(e){if(isCode(e,10007))return null;throw e;}
}
async function getBan(guild:Guild,id:string):Promise<GuildBan|null>{
 try{return await guild.bans.fetch({user:id,force:true});}catch(e){if(isCode(e,10026))return null;throw e;}
}
async function persist(db:SupabaseClient,state:Owned){
 const {error}=await db.from('discord_moderation_owned').upsert({...state,updated_at:new Date().toISOString()});
 if(error)throw Error('Moderation ownership record unavailable: '+error.code);
}

export async function reconcileModeration(guild:Guild,db:SupabaseClient,preview:boolean):Promise<Summary>{
 const out:Summary={at:new Date().toISOString(),preview,checked:0,applied:0,failed:0,skipped:0,planned:0,error:'',details:[],omitted:0};
 const failures:Detail[]=[],others:Detail[]=[];
 function log(id:string,kind:string,status:string,note:string){
  const a=status==='failed'?failures:others;
  if(a.length<100)a.push({id,kind,status,note});else out.omitted++;
  if(status==='failed')out.failed++;
  if(status==='skipped')out.skipped++;
  if(status==='preview')out.planned++;
  if(status==='applied')out.applied++;
 }
 try{
  if(!preview&&config.dryRun)throw Error('Moderation disabled in dry run');
  const all=await snapshot(db,null);
  const visited=new Set<string>();
  const me=await guild.members.fetchMe();
  for(const first of all.members){
   const id=first.discord_id;if(visited.has(id))continue;visited.add(id);out.checked++;
   if(first.identities!==1||first.owned&&first.owned.user_id!==first.user_id){log(id,'identity','failed','Ambiguous or changed account link; manual review');continue;}
   // Independent per-kind checks so a failed timeout cannot block a ban.
   for(const kind of ['ban','mute'] as const){
    try{
     const fresh=await snapshot(db,id);
     if(!preview&&!(kind==='ban'?fresh.bans:fresh.mutes))continue;
     const row=fresh.members.length===1?fresh.members[0]:null;
     if(!row||row.identities!==1||row.user_id!==first.user_id||row.owned&&row.owned.user_id!==row.user_id)continue;
     const state:Owned={discord_id:id,user_id:row.user_id,mute_until:null,mute_pending:null,ban_marker:null,...(row.owned||{})};
     if(kind==='ban'){
      if(!row.banned&&!state.ban_marker)continue;
      if(!me.permissions.has(PermissionFlagsBits.BanMembers))throw Error('Bot lacks Ban Members permission');
      const ban=await getBan(guild,id);
      const member=ban?null:await getMember(guild,id);
      const action=banAction(row.banned,ban,state.ban_marker,!!member);
      if(action==='preserve'){log(id,kind,'skipped','Existing unrelated Discord ban preserved');continue;}
      if(action==='missing'){log(id,kind,'skipped','Not in server; will check again on rejoin');continue;}
      if(action==='matched'||action==='none'){
       if(!preview&&action==='none'&&state.ban_marker){state.ban_marker=null;await persist(db,state);}
       continue;
      }
      if(action==='ban'&&(!member||member.user.bot||!member.bannable||member.permissions.has(PermissionFlagsBits.Administrator)))throw Error('Protected member or Discord role hierarchy prevents ban');
      if(preview){log(id,kind,'preview',action==='ban'?'Ban member; retain all message history':'Lift bot-owned ban');continue;}
      // Recheck current website decision immediately before each external write.
      const last=await snapshot(db,id);
      if(!last.bans||last.members.length!==1||last.members[0].user_id!==row.user_id||last.members[0].identities!==1||last.members[0].banned!==row.banned){log(id,kind,'skipped','Website decision changed; recheck next scan');continue;}
      if(action==='ban'){
       state.ban_marker='UHL website moderation '+randomUUID();
       await persist(db,state); // Crash recovery: exact marker is already stored.
       await guild.bans.create(id,{deleteMessageSeconds:0,reason:state.ban_marker});
       log(id,kind,'applied','Discord ban applied; messages retained');
      }else{
       // Verify ownership again, never remove an unrelated ban.
       const latest=await getBan(guild,id);
       if(!latest||latest.reason!==state.ban_marker){log(id,kind,'skipped','Discord ban changed; no unban performed');continue;}
       await guild.bans.remove(id,'UHL website ban lifted');
       state.ban_marker=null;await persist(db,state);
       log(id,kind,'applied','Bot-owned Discord ban lifted');
      }
     }else{
      const wanted=active(ms(row.until_at));
      if(wanted===null&&!state.mute_until&&!state.mute_pending)continue;
      if(!me.permissions.has(PermissionFlagsBits.ModerateMembers))throw Error('Bot lacks Moderate Members permission');
      const member=await getMember(guild,id);
      if(!member){if(wanted!==null)log(id,kind,'skipped','Not in server; will check again on rejoin');continue;}
      const current=active(member.communicationDisabledUntilTimestamp);
      const action=muteAction(wanted,current,ms(state.mute_until),ms(state.mute_pending));
      if(action==='preserve'){log(id,kind,'skipped','Unrelated manual timeout preserved');continue;}
      if(action==='none'||action==='matched'){
       if(!preview&&action==='none'&&(state.mute_until||state.mute_pending)){state.mute_until=null;state.mute_pending=null;await persist(db,state);}
       if(!preview&&action==='matched'&&state.mute_pending){state.mute_until=state.mute_pending;state.mute_pending=null;await persist(db,state);}
       continue;
      }
      if(member.user.bot||!member.moderatable)throw Error('Protected member or Discord role hierarchy prevents timeout');
      if(wanted!==null&&wanted>Date.now()+28*86400000)throw Error('Timeout exceeds Discord 28-day limit');
      if(preview){log(id,kind,'preview',action==='lift'?'Lift bot-owned timeout':'Timeout until '+new Date(wanted!).toISOString());continue;}
      const last=await snapshot(db,id);
      if(!last.mutes||last.members.length!==1||last.members[0].user_id!==row.user_id||last.members[0].identities!==1||active(ms(last.members[0].until_at))!==wanted){log(id,kind,'skipped','Website decision changed; recheck next scan');continue;}
      const latest=await getMember(guild,id);
      if(!latest||latest.user.bot||!latest.moderatable||active(latest.communicationDisabledUntilTimestamp)!==current){log(id,kind,'skipped','Discord timeout changed; recheck next scan');continue;}
      if(action==='apply'){
       if(wanted===null||wanted<=Date.now()){log(id,kind,'skipped','Timeout expired before application');continue;}
       state.mute_pending=new Date(wanted).toISOString();await persist(db,state);
       await latest.disableCommunicationUntil(wanted,'UHL website discipline');
       state.mute_until=state.mute_pending;state.mute_pending=null;await persist(db,state);
       log(id,kind,'applied','Timeout until '+new Date(wanted).toISOString());
      }else{
       await latest.disableCommunicationUntil(null,'UHL website mute lifted');
       state.mute_until=null;state.mute_pending=null;await persist(db,state);
       log(id,kind,'applied','Bot-owned timeout lifted');
      }
     }
    }catch(e){log(id,kind,'failed',errorText(e));}
   }
  }
 }catch(e){out.error=errorText(e);}
 out.details=failures.concat(others);return out;
}

export function startModerationControl(guild:Guild,db:SupabaseClient):()=>void{
 let busy=false,lastScan=0,lastCapability=0;
 async function tick(){
  if(busy)return;busy=true;
  try{
   if(Date.now()-lastCapability>=60000){
    const me=await guild.members.fetchMe();
    const {error}=await db.from('discord_bot_state').update({moderation_capability_at:new Date().toISOString(),
      moderation_timeout_permission:me.permissions.has(PermissionFlagsBits.ModerateMembers),
      moderation_ban_permission:me.permissions.has(PermissionFlagsBits.BanMembers)}).eq('id',true);
    if(error)throw Error('Moderation capability: '+error.code);
    lastCapability=Date.now();
   }
   const p=await db.rpc('discord_claim_moderation_preview');
   if(p.error)throw Error('Moderation preview queue: '+p.error.code);
   const preview=typeof p.data==='string';
   const {data,error}=await db.from('discord_automation_settings').select('moderation_mutes,moderation_bans').single();
   if(error)throw Error('Moderation settings: '+error.code);
   if(!preview&&(config.dryRun||!(data?.moderation_mutes||data?.moderation_bans)||Date.now()-lastScan<30000))return;
   if(!preview)lastScan=Date.now();
   const result=await reconcileModeration(guild,db,preview);
   const saved=await db.rpc('discord_finish_moderation_run',{p_preview:preview,p_actor:preview?p.data:null,p_result:result});
   if(saved.error)throw Error('Moderation result logging: '+saved.error.code);
  }catch(e){console.error('Moderation control:',errorText(e));}finally{busy=false;}
 }
 void tick();setInterval(()=>void tick(),10000);
 return ()=>{lastScan=0;void tick();};
}
