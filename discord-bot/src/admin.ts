import { ChannelType, PermissionFlagsBits, OverwriteType, type OverwriteResolvable, type Guild, type Role } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
const staffIds=new Set(['841848472076681237','1172241821062152243','841079168062324756']);
const fixedIds=new Set([...staffIds,'841370495478792212','844026630674579506','844028661598257163']);
const privileged=[PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageWebhooks,PermissionFlagsBits.BanMembers,PermissionFlagsBits.KickMembers,PermissionFlagsBits.ModerateMembers,PermissionFlagsBits.ManageMessages,PermissionFlagsBits.ManageThreads,PermissionFlagsBits.MentionEveryone];
function id(v:unknown){if(typeof v!=='string'||!/^\d{15,20}$/.test(v))throw new Error('Select a valid Discord item');return v;}
function name(v:unknown){if(typeof v!=='string'||!v.trim()||v.length>100||/[\r\n]/.test(v))throw new Error('Invalid name');return v.trim();}
function color(v:unknown){if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw new Error('Invalid HEX colour');return parseInt(v.slice(1),16);}
function ordinary(r:Role){return r.editable&&!r.managed&&r.id!==r.guild.id&&!fixedIds.has(r.id)&&!privileged.some(p=>r.permissions.has(p));}
function protectedChannel(n:string){return ['league-management','league management','management-announcements','owner-chat','management-chat','trade-block'].includes(n.toLowerCase());}
export async function processAdmin(guild:Guild,db:SupabaseClient,requestSync:()=>void){
 if(config.dryRun)return;
 const {data,error}=await db.rpc('discord_claim_admin');if(error){console.error('Admin queue:',error.code);return;}
 const j=data?.[0];if(!j)return;
 let status='failed',result:Record<string,unknown>={};
 try{
  const p=j.payload||{},reason='UHL website admin job '+j.id;
  const {data:plg,error:plgError}=await db.from('discord_plg_resources').select('discord_id');
  if(plgError||!plg)throw new Error('Pro League protection check unavailable');
  const plgIds=new Set(plg.map(x=>x.discord_id));
  const role=async(v:unknown)=>{const r=await guild.roles.fetch(id(v));if(!r||plgIds.has(r.id)||!ordinary(r))throw new Error('Role is protected, privileged or above the bot');return r;};
  const {data:setup,error:setupError}=await db.from('discord_management_setup').select('result').eq('status','completed').order('id',{ascending:false}).limit(1);
  if(setupError)throw new Error('Management protection check unavailable');
  const protectedIds=new Set(Array.from(String(setup?.[0]?.result||'').matchAll(/\((\d{15,20})\)/g),m=>m[1]));
  const channel=async(v:unknown)=>{const c=await guild.channels.fetch(id(v));if(!c||plgIds.has(c.id)||protectedIds.has(c.id)||protectedChannel(c.name)||('parent' in c&&c.parent&&(plgIds.has(c.parent.id)||protectedIds.has(c.parent.id)||protectedChannel(c.parent.name))))throw new Error('Channel is protected or unavailable');return c;};
  const {data:maps,error:mapError}=await db.from('discord_team_roles').select('*');if(mapError)throw new Error('Mapping check unavailable');
  const mapped=new Set((maps||[]).flatMap(m=>[m.player_role,m.management_role]));
  switch(j.action){
   case 'role_create':{
    const n=name(p.name);if((await guild.roles.fetch()).some(r=>r.name.toLowerCase()===n.toLowerCase()))throw new Error('A role with that name already exists');
    const r=await guild.roles.create({name:n,color:color(p.color),permissions:[],mentionable:false,reason});result={message:'Role created',id:r.id,name:r.name};break;}
   case 'role_edit':{
    const r=await role(p.role);await r.edit({name:name(p.name),color:color(p.color),reason});result={message:'Role updated',id:r.id};break;}
   case 'channel_create':{
    const n=name(p.name);if(protectedChannel(n))throw new Error('Reserved management channel name');
    if((await guild.channels.fetch()).some(c=>c?.name.toLowerCase()===n.toLowerCase()))throw new Error('Channel name already exists');
    const me=await guild.members.fetchMe();
    const overwrites:OverwriteResolvable[]=[{id:guild.id,type:OverwriteType.Role,deny:[PermissionFlagsBits.ViewChannel]},{id:me.id,type:OverwriteType.Member,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.EmbedLinks,PermissionFlagsBits.ManageChannels]}];
    for(const staff of staffIds){if(await guild.roles.fetch(staff))overwrites.push({id:staff,type:OverwriteType.Role,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.EmbedLinks]});}
    if(p.kind==='category'){const c=await guild.channels.create({name:n,type:ChannelType.GuildCategory,permissionOverwrites:overwrites,reason});result={message:'Private category created',id:c.id,name:c.name};}
    else if(p.kind==='text'){
      const parent=p.parent?await channel(p.parent):null;if(parent&&parent.type!==ChannelType.GuildCategory)throw new Error('Select a category');
      const c=await guild.channels.create({name:n,type:ChannelType.GuildText,parent:parent?.id,permissionOverwrites:overwrites,reason});result={message:'Private text channel created',id:c.id,name:c.name};
    }else throw new Error('Select a supported channel type');break;}
   case 'channel_rename':{
    const c=await channel(p.channel),n=name(p.name);if(protectedChannel(n))throw new Error('Reserved management name');if(c.type!==ChannelType.GuildText&&c.type!==ChannelType.GuildCategory&&c.type!==ChannelType.GuildAnnouncement)throw new Error('Unsupported channel type');await c.setName(n,reason);result={message:'Channel renamed',id:c.id};break;}
   case 'member_lookup':{
    const m=await guild.members.fetch({user:id(p.member),force:true});result={message:'Discord member found',name:m.displayName,roles:m.roles.cache.filter(r=>r.id!==guild.id).map(r=>({id:r.id,name:r.name}))};break;}
   case 'member_role':{
    const m=await guild.members.fetch({user:id(p.member),force:true});if(m.user.bot||!m.manageable||m.roles.cache.some(r=>staffIds.has(r.id)||privileged.some(x=>r.permissions.has(x))))throw new Error('Member is protected');
    const r=await role(p.role);if(mapped.has(r.id))throw new Error('Mapped team roles must be assigned by synchronization');
    if(p.mode==='add')await m.roles.add(r,reason);else if(p.mode==='remove')await m.roles.remove(r,reason);else throw new Error('Select add or remove');result={message:'Member role updated',member:m.displayName,role:r.name};break;}
   case 'channel_access':{
    const c=await channel(p.channel);if(c.type!==ChannelType.GuildText&&c.type!==ChannelType.GuildCategory&&c.type!==ChannelType.GuildAnnouncement)throw new Error('Unsupported channel');
    const r=p.role==='everyone'?guild.roles.everyone:await role(p.role);
    if(p.mode==='read')await c.permissionOverwrites.edit(r,{ViewChannel:true,SendMessages:false},{reason});
    else if(p.mode==='write')await c.permissionOverwrites.edit(r,{ViewChannel:true,SendMessages:true},{reason});
    else if(p.mode==='deny')await c.permissionOverwrites.edit(r,{ViewChannel:false,SendMessages:false},{reason});
    else if(p.mode==='inherit')await c.permissionOverwrites.edit(r,{ViewChannel:null,SendMessages:null},{reason});
    else throw new Error('Select access mode');
    result={message:'Channel access updated',channel:c.name,role:r.name};break;}
   case 'team_mapping':{
    const a=await role(p.player),b=await role(p.management);
    const {error}=await db.rpc('discord_update_team_mapping',{p_team:name(p.team),p_player:a.id,p_management:b.id});if(error)throw new Error(error.message);
    result={message:'Mapping updated. Previous roles are not automatically cleaned up; review manually before reenabling team sync.'};break;}
   case 'sync_now':requestSync();result={message:'Role reconciliation requested'};break;
   default:throw new Error('Unsupported admin action');
  }
  status='completed';
 }catch(e){result={message:e instanceof Error?e.message.slice(0,500):'Administration request failed'};}
 const {error:finish}=await db.rpc('discord_finish_admin',{p_id:j.id,p_status:status,p_result:result});if(finish)console.error('Admin result failed:',j.id,finish.code);
}
