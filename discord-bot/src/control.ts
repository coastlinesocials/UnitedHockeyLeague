import { ChannelType, PermissionFlagsBits, type Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { transactionEmbeds, customEmbed, applyAutomationStyle } from './embeds.js';
import { processAdmin } from './admin.js';
import { provisionManagement } from './management.js';
import { reconcileTeams } from './teams.js';
import { reconcileProLeague } from './plg.js';
import { deliverProLeague } from './plg-notices.js';
import { reconcileRegistration, deliverLeagueEvent } from './automation.js';
import { config } from './config.js';
import { deliverCampaign } from './campaign.js';

export function startControl(guild: Guild, db: SupabaseClient) {
  let busy = false;
  let lastDiscovery = 0;
  let lastSync = 0;
  let lastReminderScan = 0;
  let syncing = false;
  let channels: {id:string;name:string;sendable:boolean;type:number;parent_id:string|null}[] = [];
  let roles: {id:string;name:string;editable:boolean;color:string}[] = [];
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if (Date.now()-lastDiscovery > 60000) {
        const me = await guild.members.fetchMe();
        const all = await guild.channels.fetch();
        channels = all.filter(c => c !== null).map(c => ({id:c!.id,name:c!.name,type:c!.type,parent_id:'parentId' in c!?c!.parentId:null,sendable:(c!.type===ChannelType.GuildText || c!.type===ChannelType.GuildAnnouncement) && !!c!.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])}));
        roles = (await guild.roles.fetch()).map(r=>({id:r.id,name:r.name,color:r.hexColor,editable:r.editable && !r.managed && r.id!==guild.id}));
        lastDiscovery=Date.now();
      }
      const {error} = await db.from('discord_bot_state').upsert({id:true,heartbeat:new Date().toISOString(),dry_run:config.dryRun,member_intent:config.memberIntent,channels,roles});
      if(error) throw new Error('Heartbeat: '+error.code);
      const {data:settings,error:settingsError}=await db.from('discord_automation_settings').select('*').single();
      if(settingsError)throw new Error('Automation settings: '+settingsError.code);
      if(!syncing && Date.now()-lastSync>120000){
        syncing=true;lastSync=Date.now();
        void reconcileTeams(guild,db,settings.team_sync).catch(e=>console.error('Team reconciliation:',e instanceof Error?e.message:'Error')).then(()=>reconcileRegistration(guild,db,settings.registration_sync)).catch(e=>console.error('Registration:',e instanceof Error?e.message:'Error')).then(()=>reconcileProLeague(guild,db,settings.plg_sync===true)).catch(e=>console.error('Pro League:',e instanceof Error?e.message:'Error')).finally(()=>{syncing=false;});
      }
      if(!config.dryRun&&Date.now()-lastReminderScan>60000){
        lastReminderScan=Date.now();
        const {error:reminderError}=await db.rpc('discord_generate_reminders');
        if(reminderError)console.error('Reminder scan:',reminderError.code);
      }
      await provisionManagement(guild,db);
      await processAdmin(guild,db,()=>{lastSync=0;lastDiscovery=0;});
      await deliverLeagueEvent(guild,db,settings.transaction_channel,settings.dm_site_origin);
      await deliverCampaign(guild,db);
      await deliverProLeague(guild,db).catch(e=>console.error('Pro League delivery:',e instanceof Error?e.message:'Error'));
      // Explicit staff messages are allowed only in the known test channel during dry run.
      // No automatic roles or league events are enabled here.
      const {data,error:claimError} = await db.rpc('discord_claim_message');
      if(claimError) throw new Error('Queue: '+claimError.code);
      const job = data?.[0];
      if(!job) return;
      let status='failed', result='Delivery blocked';
      try {
        if(config.dryRun && job.channel_id!=='1172590527070351401') throw new Error('Dry run permits test channel only');
        if(job.reminder_key){
          if(config.dryRun)throw new Error('Reminders disabled in dry run');
          const {data:valid,error:validationError}=await db.rpc('discord_validate_reminder',{p_id:job.id});
          if(validationError||!valid)throw new Error('Reminder expired, changed or disabled');
        }
        const channel = await guild.channels.fetch(job.channel_id);
        if(!channel || (channel.type!==ChannelType.GuildText && channel.type!==ChannelType.GuildAnnouncement)) throw new Error('Invalid channel');
        const embeds=job.presentation?.preview===true?transactionEmbeds(job.title,job.body,job.presentation,job.created_at):[customEmbed(job.title,job.body,job.presentation?.custom)];
        if(job.presentation?.preview===true){
          const {data:styled}=await db.from('discord_automation_styles').select('style').eq('template_key','transaction:trade').maybeSingle();
          if(styled)applyAutomationStyle(embeds,styled.style);
        }
        if(job.welcome_key||job.presentation?.welcome_test===true)throw new Error('Public welcome delivery retired');
        const msg=await channel.send({embeds,allowedMentions:{parse:[]}});
        status='sent';result=msg.id;
      } catch(e) {result=e instanceof Error ? e.message.slice(0,300):'Unknown delivery error';}
      const {error:finishError}=await db.rpc('discord_finish_message',{p_id:job.id,p_status:status,p_result:result});
      if(finishError) console.error('Job completion failed; manual review needed',job.id,finishError.code);
    } catch(e) {console.error('Discord control:',e instanceof Error?e.message:'Unknown error');}
    finally {busy=false;}
  }
  void tick();
  return setInterval(()=>void tick(),10000);
}
