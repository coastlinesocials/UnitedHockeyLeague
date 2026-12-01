import { ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, type Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { transactionEmbeds, dmEmbed, customEmbed, applyAutomationStyle, addDmLink } from './embeds.js';
import { config } from './config.js';
const registrationRole='841370495478792212';
export async function reconcileRegistration(guild:Guild,db:SupabaseClient,enabled:boolean){
  const role=await guild.roles.fetch(registrationRole);
  if(!role || !role.editable || role.managed) throw new Error('S9 Registered role is not editable');
  const {data,error}=await db.rpc('discord_registration_snapshot');
  if(error)throw new Error('Registration snapshot: '+error.code);
  const rows=(data||[]) as {discord_id:string;registered:boolean}[];
  // PostgREST has a default row cap. Refuse partial reconciliation.
  if(rows.length>=1000)throw new Error('Registration snapshot needs pagination before sync');
  const summary={checked:0,add:0,remove:0,missing:0,failed:0,applied:0,at:new Date().toISOString(),details:[] as {player:string;id:string;add:string[];remove:string[];note?:string}[]};
  for(const row of rows){
    try{
      const member=await guild.members.fetch({user:row.discord_id,force:true});
      if(member.user.bot)continue;
      summary.checked++;
      const has=member.roles.cache.has(registrationRole);
      if(has===row.registered)continue;
      if(row.registered)summary.add++;else summary.remove++;
      summary.details.push({player:member.displayName,id:row.discord_id,add:row.registered?[role.name]:[],remove:row.registered?[]:[role.name]});
      if(enabled && !config.dryRun && !member.user.bot){
        if(row.registered)await member.roles.add(role,'UHL Season 9 website registration');
        else await member.roles.remove(role,'UHL Season 9 website registration');
        summary.applied++;
      }
    }catch(e){
      if((e as {code?:number}).code===10007){summary.missing++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Not in server'});}else{summary.failed++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Unable to check or apply role'});}
    }
  }
  const {error:save}=await db.from('discord_bot_state').update({registration_preview:summary}).eq('id',true);
  if(save)throw new Error('Preview: '+save.code);
}
export async function deliverLeagueEvent(guild:Guild,db:SupabaseClient,channelId:string|null,siteOrigin:string|null){
  if(config.dryRun)return;
  const {data,error}=await db.rpc('discord_claim_event');
  if(error)throw new Error('League event: '+error.code);
  const event=data?.[0];if(!event)return;
  let status='failed',result='Delivery blocked';
  try{
    const welcome=event.kind==='dm'&&event.presentation?.type==='welcome';
    const embeds=welcome?[customEmbed(String(event.title),String(event.body),event.presentation.custom)]:event.kind==='transaction'?transactionEmbeds(String(event.title),String(event.body),event.presentation,event.created_at):[dmEmbed(String(event.title),String(event.body),event.presentation,event.created_at)];
    const key=event.kind+':'+(event.presentation?.type||'');
    const {data:styled,error:styleError}=await db.from('discord_automation_styles').select('style').eq('template_key',key).maybeSingle();
    if(styleError)console.warn('Automation style unavailable:',styleError.code);
    if(styled)applyAutomationStyle(embeds,styled.style);
    if(event.kind==='dm'){
      if(!welcome)addDmLink(embeds[0],event.presentation,siteOrigin);
      const member=await guild.members.fetch(event.recipient);
      if(member.user.bot)throw new Error('Recipient is a bot');
      const components:ActionRowBuilder<ButtonBuilder>[]=[];
      if(welcome){
        const origin=new URL(event.presentation.origin);
        if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/')throw new Error('Invalid welcome website');
        components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel('UHL Website').setStyle(ButtonStyle.Link).setURL(origin.href),
          new ButtonBuilder().setLabel('Register / My account').setStyle(ButtonStyle.Link).setURL(new URL('account.html',origin).href),
          new ButtonBuilder().setLabel('League Rules').setStyle(ButtonStyle.Link).setURL(new URL('rules.html',origin).href)
        ));
      }
      const msg=await member.send({embeds,components,allowedMentions:{parse:[]}});result=msg.id;
    }else{
      if(!channelId)throw new Error('No transaction channel configured');
      const channel=await guild.channels.fetch(channelId);
      if(!channel||(channel.type!==ChannelType.GuildText&&channel.type!==ChannelType.GuildAnnouncement))throw new Error('Invalid transaction channel');
      const msg=await channel.send({embeds,allowedMentions:{parse:[]}});result=msg.id;
    }
    status='sent';
  }catch(e){result=e instanceof Error?e.message.slice(0,300):'Delivery error';}
  const {error:finish}=await db.rpc('discord_finish_event',{p_id:event.id,p_status:status,p_result:result});
  if(finish)console.error('Event completion failed; manual review needed',event.id,finish.code);
}
