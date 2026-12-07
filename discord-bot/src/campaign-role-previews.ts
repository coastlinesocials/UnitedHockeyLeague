import type { Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
import { matchesCampaignRoles, validRoleSelection } from './campaign-role-policy.js';

type Preview={id:number;include_roles:string[];exclude_roles:string[]};
function errorText(e:unknown){return e instanceof Error?e.message.slice(0,250):'Role campaign preview failed';}

async function preview(guild:Guild,db:SupabaseClient,job:Preview){
  if(!config.memberIntent)throw Error('Server Members Intent required');
  const roles=await guild.roles.fetch();
  if(!validRoleSelection(job.include_roles,job.exclude_roles,new Set(roles.keys()),guild.id))throw Error('Selected role no longer exists or selection is invalid');
  const {data,error}=await db.rpc('discord_role_campaign_candidates',{p_id:job.id});
  if(error||!Array.isArray(data)||data.some(x=>typeof x!=='string'||!/^\d{15,20}$/.test(x)))throw Error('Eligible consented recipient snapshot unavailable');
  const eligible=new Set<string>(data);
  const members=await guild.members.fetch({time:60000});
  const recipients:{id:string;name:string}[]=[];
  let matching=0,eligibleCount=0;
  for(const member of members.values()){
    if(member.user.bot||!matchesCampaignRoles(new Set(member.roles.cache.keys()),job.include_roles,job.exclude_roles))continue;
    matching++;
    if(!eligible.has(member.id))continue;
    eligibleCount++;
    if(recipients.length<1000)recipients.push({id:member.id,name:member.displayName.slice(0,100)});
  }
  recipients.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  // Never expose identifiers of members who lack consent or fail other rules.
  return {at:new Date().toISOString(),matching,eligible:eligibleCount,recipients,limited:eligibleCount>recipients.length,error:''};
}
export function startRoleCampaignPreviews(guild:Guild,db:SupabaseClient){
  let busy=false,lastCapability=0;
  async function tick(){
    if(busy||!config.memberIntent)return;busy=true;
    try{
      if(Date.now()-lastCapability>60000){
        const {error}=await db.from('discord_bot_state').update({role_campaign_capability_at:new Date().toISOString()}).eq('id',true);
        if(error)throw Error('Role campaign capability: '+error.code);
        lastCapability=Date.now();
      }
      const {data,error}=await db.rpc('discord_claim_role_campaign_preview');
      if(error)throw Error('Role campaign preview queue: '+error.code);
      const job=data?.[0] as Preview|undefined;if(!job)return;
      let result;
      try{result=await preview(guild,db,job);}
      catch(e){result={at:new Date().toISOString(),matching:0,eligible:0,recipients:[],error:errorText(e)};}
      const saved=await db.rpc('discord_finish_role_campaign_preview',{p_id:job.id,p_result:result});
      if(saved.error)throw Error('Role campaign preview result: '+saved.error.code);
    }catch(e){console.error('Role campaign previews:',errorText(e));}
    finally{busy=false;}
  }
  void tick();setInterval(()=>void tick(),10000);
}
