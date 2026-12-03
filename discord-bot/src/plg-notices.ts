import { ChannelType, EmbedBuilder, type Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
export async function deliverProLeague(guild:Guild,db:SupabaseClient){
 if(config.dryRun)return;
 const {data,error}=await db.rpc('discord_plg_claim');
 if(error)throw new Error('Pro League queue: '+error.code);
 const job=data?.[0];if(!job)return;
 let status='failed',result='Delivery blocked';
 try{
  const {data:valid,error:ve}=await db.rpc('discord_plg_validate',{p_id:job.id,p_recipient:job.recipient??null,p_channel:job.channel_id??null});
  if(ve||!valid){status='cancelled';result='No longer eligible';}
  else{
   const embed=new EmbedBuilder().setTitle(job.title).setDescription(job.body).setColor(0x2E8B57).setFooter({text:'UHL Pro League'}).setTimestamp();
   if(job.kind==='dm'){
    if(!job.recipient)throw new Error('Missing recipient');
    const member=await guild.members.fetch(job.recipient);if(member.user.bot)throw new Error('Recipient is a bot');
    embed.addFields({name:'Pro League',value:'https://unitedhockeyleague.net/proleague.html'});
    const message=await member.send({embeds:[embed],allowedMentions:{parse:[]}});result=message.id;
   }else{
    if(!job.channel_id)throw new Error('Transaction channel not configured');
    const channel=await guild.channels.fetch(job.channel_id);
    if(!channel||channel.type!==ChannelType.GuildText)throw new Error('Mapped transaction channel unavailable');
    const message=await channel.send({embeds:[embed],allowedMentions:{parse:[]}});result=message.id;
   }
   status='sent';
  }
 }catch(e){result=e instanceof Error?e.message.slice(0,300):'Pro League delivery failed';}
 const {error:finish}=await db.rpc('discord_plg_finish',{p_id:job.id,p_status:status,p_result:result});
 if(finish)console.error('Pro League delivery status needs manual review:',job.id,finish.code);
}
