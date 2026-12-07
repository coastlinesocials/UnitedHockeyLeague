import type { Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { customEmbed } from './embeds.js';
import { config } from './config.js';
import { matchesCampaignRoles, validRoleSelection } from './campaign-role-policy.js';
export async function deliverCampaign(guild:Guild,db:SupabaseClient){
 if(config.dryRun)return;
 const {data,error}=await db.rpc('discord_claim_campaign_dm_v2');
 if(error){console.error('Campaign queue:',error.code);return;}
 const job=data?.[0];if(!job)return;
 let status='failed',result='Delivery blocked';
 try{
   const member=await guild.members.fetch({user:job.discord_id,force:true});
   if(member.user.bot){status='skipped';result='Bot account';}
   else{
     const include:string[]=job.include_roles||[],exclude:string[]=job.exclude_roles||[];
     let roleEligible=true;
     if(include.length||exclude.length){
       const roles=await guild.roles.fetch();
       roleEligible=validRoleSelection(include,exclude,new Set(roles.keys()),guild.id)&&matchesCampaignRoles(new Set(member.roles.cache.keys()),include,exclude);
     }
     const {data:valid,error:check}=await db.rpc('discord_validate_campaign_dm',{p_id:job.id});
     if(check||!valid){status='skipped';result='Eligibility changed, campaign paused or cancelled';}
     else if(!roleEligible){status='skipped';result='Discord role eligibility changed or selected role unavailable';}
     else{
       const embed=customEmbed((job.is_preview?'[TEST] ':'')+job.title,job.body,{color:job.color,author:'United Hockey League',thumbnail:'uhl',footer:'Manage recruitment messages in My account at unitedhockeyleague.net/account.html',timestamp:true});
       const msg=await member.send({embeds:[embed],allowedMentions:{parse:[]}});
       status='sent';result=msg.id;
     }
   }
 }catch(e){if((e as {code?:number}).code===10007){status='skipped';result='Not in UHL server';}else result=e instanceof Error?e.message.slice(0,300):'Delivery failed';}
 const {error:finish}=await db.rpc('discord_finish_campaign_dm',{p_id:job.id,p_status:status,p_result:result});
 if(finish)console.error('Campaign delivery outcome requires manual review',job.id,finish.code);
}
