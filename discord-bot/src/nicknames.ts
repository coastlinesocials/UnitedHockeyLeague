import { PermissionFlagsBits, type Guild, type GuildMember } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
import { desiredNickname, validNickname, type NicknameProfile } from './nickname-policy.js';

type Snapshot={enabled:boolean;exempt_roles:string[];members:NicknameProfile[]};
type Detail={id:string;before:string|null;after:string|null;status:string;note?:string};
type Summary={at:string;preview:boolean;target:string|null;checked:number;matched:number;changes:number;applied:number;missing:number;skipped:number;failed:number;error:string;details:Detail[];omitted:number};
type Job={id:number;discord_id:string|null;preview:boolean};
type Source='automatic'|'manual'|'rejoin';

async function snapshot(db:SupabaseClient,id:string|null):Promise<Snapshot>{
  const {data,error}=await db.rpc('discord_nickname_snapshot',{p_discord_id:id});
  if(error||!data||typeof data.enabled!=='boolean'||!Array.isArray(data.members)||!Array.isArray(data.exempt_roles))throw new Error('Nickname snapshot unavailable');
  return data as Snapshot;
}
function exempt(member:GuildMember,roles:string[]){
  return member.user.bot||roles.some(id=>member.roles.cache.has(id));
}
function unknownMember(e:unknown){return typeof e==='object'&&e!==null&&'code' in e&&e.code===10007;}
function errorText(e:unknown){return e instanceof Error?e.message.slice(0,250):'Discord request failed';}

export async function reconcileNicknames(guild:Guild,db:SupabaseClient,target:string|null,preview:boolean):Promise<Summary>{
  const out:Summary={at:new Date().toISOString(),preview,target,checked:0,matched:0,changes:0,applied:0,missing:0,skipped:0,failed:0,error:'',details:[],omitted:0};
  const failures:Detail[]=[],others:Detail[]=[];
  function add(id:string,before:string|null,after:string|null,status:string,note?:string){
    const list=status==='failed'?failures:others;
    if(list.length<100)list.push({id,before,after,status,note});else out.omitted++;
  }
  try{
    const data=await snapshot(db,target);
    if(!config.memberIntent)throw new Error('Server Members Intent is required');
    if(!preview&&(config.dryRun||!data.enabled))throw new Error('Nickname synchronization is disabled or bot is in dry run');
    const me=await guild.members.fetchMe();
    if(!preview&&!me.permissions.has(PermissionFlagsBits.ManageNicknames))throw new Error('Bot lacks Manage Nicknames');
    const counts=new Map<string,number>();
    for(const row of data.members)counts.set(row.discord_id,(counts.get(row.discord_id)||0)+1);
    const visited=new Set<string>();
    const members=target?null:await guild.members.fetch({time:60000});
    if(target&&!data.members.length){out.skipped++;add(target,null,null,'skipped','No eligible linked website profile');}
    for(const row of data.members){
      const id=row.discord_id;
      if(visited.has(id))continue;
      visited.add(id);out.checked++;
      if(counts.get(id)!==1){out.failed++;add(id,null,null,'failed','Multiple linked profiles: no nickname changed');continue;}
      const wanted=desiredNickname(row);
      if(!wanted){out.skipped++;continue;}
      if(!validNickname(wanted)){out.failed++;add(id,null,wanted,'failed','Invalid Discord nickname (must be 1–32 characters and contain no control characters)');continue;}
      let member:GuildMember|undefined;
      try{member=members?members.get(id):await guild.members.fetch({user:id,force:true});}
      catch(e){if(!unknownMember(e)){out.failed++;add(id,null,wanted,'failed',errorText(e));continue;}}
      if(!member){out.missing++;continue;}
      if(exempt(member,data.exempt_roles)){out.skipped++;continue;}
      const before=member.nickname;
      if(member.nickname===wanted){out.matched++;continue;}
      out.changes++;
      if(!member.manageable||!me.permissions.has(PermissionFlagsBits.ManageNicknames)){
        out.failed++;add(id,before,wanted,'failed','Cannot manage member: check server ownership, bot role hierarchy and Manage Nicknames');continue;
      }
      if(preview){add(id,before,wanted,'preview');continue;}
      try{
        // Re-read the authoritative identity and kill switch for each mutation.
        const fresh=await snapshot(db,id);
        if(!fresh.enabled){out.error='Nickname synchronization disabled during run';break;}
        if(fresh.members.length!==1||desiredNickname(fresh.members[0])!==wanted){
          out.skipped++;add(id,before,wanted,'skipped','Website identity changed; next scan will re-evaluate');continue;
        }
        member=await guild.members.fetch({user:id,force:true});
        if(exempt(member,fresh.exempt_roles)){out.skipped++;continue;}
        if(member.nickname===wanted){out.matched++;continue;}
        if(!member.manageable)throw new Error('Member hierarchy prevents nickname update');
        const current=member.nickname;
        await member.setNickname(wanted,'UHL website identity synchronization');
        out.applied++;add(id,current,wanted,'updated');
      }catch(e){
        if(unknownMember(e)){out.missing++;continue;}
        out.failed++;add(id,before,wanted,'failed',errorText(e));
      }
    }
  }catch(e){out.error=errorText(e);}
  out.details=failures.concat(others);
  return out;
}

// Independent serialized loop: never blocks message delivery or runs concurrent nickname writes.
export function startNicknameControl(guild:Guild,db:SupabaseClient):(id:string)=>void{
  let busy=false,lastScan=0,lastCapability=0;
  const joins=new Set<string>();
  async function run(target:string|null,preview:boolean,source:Source,job:number|null){
    const result=await reconcileNicknames(guild,db,target,preview);
    const {error}=await db.rpc('discord_finish_nickname_run',{p_job:job,p_source:source,p_result:result});
    if(error)console.error('Nickname result logging:',error.code);
  }
  async function tick(){
    if(busy)return;busy=true;
    try{
      if(Date.now()-lastCapability>=60000){
        const me=await guild.members.fetchMe();
        const {error}=await db.from('discord_bot_state').update({
          nickname_supported:true,nickname_capability_at:new Date().toISOString(),nickname_manage_permission:me.permissions.has(PermissionFlagsBits.ManageNicknames)
        }).eq('id',true);
        if(error)throw new Error('Nickname capability: '+error.code);
        lastCapability=Date.now();
      }
      const {data,error}=await db.from('discord_automation_settings').select('nickname_sync').single();
      if(error)throw new Error('Nickname settings: '+error.code);
      const enabled=data?.nickname_sync===true&&!config.dryRun&&config.memberIntent;
      const claimed=await db.rpc('discord_claim_nickname_job');
      if(claimed.error)throw new Error('Nickname queue: '+claimed.error.code);
      const job=(claimed.data?.[0]||null) as Job|null;
      if(job){await run(job.discord_id,job.preview,'manual',job.id);if(!job.discord_id)lastScan=Date.now();return;}
      if(!enabled){joins.clear();return;}
      if(joins.size){
        const id=joins.values().next().value as string;
        joins.delete(id);await run(id,false,'rejoin',null);return;
      }
      if(Date.now()-lastScan>=120000){lastScan=Date.now();await run(null,false,'automatic',null);}
    }catch(e){console.error('Nickname control:',errorText(e));}
    finally{busy=false;}
  }
  void tick();setInterval(()=>void tick(),10000);
  return (id:string)=>{if(config.memberIntent&&!config.dryRun&&joins.size<1000)joins.add(id);};
}
