import { ChannelType, OverwriteType, PermissionFlagsBits as P, type Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';

const staff=['841848472076681237','1172241821062152243','841079168062324756']; // League Staff, Board, Founders
const owners='844026630674579506';
const managers='844028661598257163';
const names=['management-announcements','owner-chat','management-chat','trade-block'];
export async function provisionManagement(guild:Guild,db:SupabaseClient){
 if(config.dryRun)return;
 const {data,error}=await db.rpc('discord_claim_management_setup');
 if(error)throw new Error('Management setup queue: '+error.code);
 const job=data?.[0];if(!job)return;
 let status='failed',result='Setup failed';
 const created:string[]=[];
 try{
  const me=await guild.members.fetchMe();
  if(!me.permissions.has([P.ManageChannels,P.ManageRoles,P.ViewChannel,P.SendMessages,P.ReadMessageHistory]))throw new Error('Bot lacks required channel management permissions');
  const roles=await guild.roles.fetch();
  if([...staff,owners,managers].some(id=>!roles.has(id)))throw new Error('A required management or staff role is missing');
  const existing=await guild.channels.fetch();
  if(existing.some(c=>!!c&&(c.name.toLowerCase()==='league management'||names.includes(c.name.toLowerCase()))))throw new Error('A management category or channel already exists. Review it manually; no changes made.');
  const read=[P.ViewChannel,P.ReadMessageHistory];
  const write=[...read,P.SendMessages];
  const threads=[P.CreatePublicThreads,P.CreatePrivateThreads,P.SendMessagesInThreads];
  const permissions=(mode:'normal'|'owner'|'announcement')=>[
   {id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel,P.SendMessages,...threads]},
   ...staff.map(id=>({id,type:OverwriteType.Role,allow:write})),
   {id:owners,type:OverwriteType.Role,allow:mode==='announcement'?read:write,...(mode==='announcement'?{deny:[P.SendMessages,...threads]}:{})},
   ...(mode==='owner'?[]:[{id:managers,type:OverwriteType.Role,allow:mode==='announcement'?read:write,...(mode==='announcement'?{deny:[P.SendMessages,...threads]}:{})}]),
   {id:me.id,type:OverwriteType.Member,allow:[...write,P.EmbedLinks,P.ManageChannels,P.ManageRoles]}
  ];
  // All overwrites are provided at creation; nothing is temporarily public.
  const category=await guild.channels.create({name:'LEAGUE MANAGEMENT',type:ChannelType.GuildCategory,permissionOverwrites:permissions('normal'),reason:'UHL leadership requested management section'});
  created.push(category.name+' ('+category.id+')');
  for(const name of names){
   const mode=name==='owner-chat'?'owner':name==='management-announcements'?'announcement':'normal';
   const channel=await guild.channels.create({name,type:ChannelType.GuildText,parent:category.id,permissionOverwrites:permissions(mode),reason:'UHL management section'});
   created.push(name+' ('+channel.id+')');
  }
  status='completed';result=created.join('; ');
 }catch(e){result=(e instanceof Error?e.message:'Unknown setup error')+(created.length?' | Created before failure: '+created.join('; '):'');}
 const {error:finish}=await db.rpc('discord_finish_management_setup',{p_id:job.id,p_status:status,p_result:result});
 if(finish)console.error('Management setup completion failed; review manually',job.id,finish.code);
}
