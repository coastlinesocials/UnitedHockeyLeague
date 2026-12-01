import { ChannelType, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, type Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { transactionEmbeds, customEmbed, applyAutomationStyle } from './embeds.js';
import { processAdmin } from './admin.js';
import { provisionManagement } from './management.js';
import { reconcileTeams } from './teams.js';
import { reconcileRegistration, deliverLeagueEvent } from './automation.js';
import { config } from './config.js';

export function startControl(guild: Guild, db: SupabaseClient) {
  let busy = false;
  let lastDiscovery = 0;
  let lastSync = 0;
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
        void reconcileTeams(guild,db,settings.team_sync).catch(e=>console.error('Team reconciliation:',e instanceof Error?e.message:'Error')).then(()=>reconcileRegistration(guild,db,settings.registration_sync)).catch(e=>console.error('Registration:',e instanceof Error?e.message:'Error')).finally(()=>{syncing=false;});
      }
      await provisionManagement(guild,db);
      await processAdmin(guild,db,()=>{lastSync=0;lastDiscovery=0;});
      await deliverLeagueEvent(guild,db,settings.transaction_channel,settings.dm_site_origin);
      // Explicit staff messages are allowed only in the known test channel during dry run.
      // No automatic roles or league events are enabled here.
      const {data,error:claimError} = await db.rpc('discord_claim_message');
      if(claimError) throw new Error('Queue: '+claimError.code);
      const job = data?.[0];
      if(!job) return;
      let status='failed', result='Delivery blocked';
      try {
        if(config.dryRun && job.channel_id!=='1172590527070351401') throw new Error('Dry run permits test channel only');
        const channel = await guild.channels.fetch(job.channel_id);
        if(!channel || (channel.type!==ChannelType.GuildText && channel.type!==ChannelType.GuildAnnouncement)) throw new Error('Invalid channel');
        const embeds=job.presentation?.preview===true?transactionEmbeds(job.title,job.body,job.presentation,job.created_at):[customEmbed(job.title,job.body,job.presentation?.custom)];
        if(job.presentation?.preview===true){
          const {data:styled}=await db.from('discord_automation_styles').select('style').eq('template_key','transaction:trade').maybeSingle();
          if(styled)applyAutomationStyle(embeds,styled.style);
        }
        const welcome=job.presentation?.welcome_test===true||!!job.welcome_key;
        let content:string|undefined;
        const components:ActionRowBuilder<ButtonBuilder>[]=[];
        if(welcome){
          if(job.welcome_key){
            if(!settings.welcome_enabled||settings.welcome_channel!==job.channel_id||Date.now()-Date.parse(job.created_at)>600000)throw new Error('Welcome disabled, destination changed or job expired');
            const member=await guild.members.fetch({user:job.presentation.welcome_member,force:true});
            if(member.user.bot)throw new Error('Welcome recipient is a bot');
            content='Welcome, <@'+member.id+'>!';
          }else content='[TEST] Example new member welcome';
          const origin=new URL(job.presentation.origin);
          if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/')throw new Error('Invalid welcome website');
          components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setLabel('UHL Website').setStyle(ButtonStyle.Link).setURL(origin.href),
            new ButtonBuilder().setLabel('Register / My account').setStyle(ButtonStyle.Link).setURL(new URL('account.html',origin).href),
            new ButtonBuilder().setLabel('League Rules').setStyle(ButtonStyle.Link).setURL(new URL('rules.html',origin).href)
          ));
        }
        const msg=await channel.send({content,embeds,components,allowedMentions:{parse:[],users:[]}});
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
