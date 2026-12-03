import { ChannelType, OverwriteType, PermissionFlagsBits as P, type Guild, type Role } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
import { desiredKeys } from './plg-policy.js';

const LEAGUE_STAFF='841848472076681237';
const LEADERS=['1172241821062152243','841079168062324756'];
const UHL_MANAGEMENT=['844026630674579506','844028661598257163'];
const CATEGORY='—— UHL Pro League ——';
const BASE_ROLES: Record<string,string>={'role:staff':'Pro League Staff','role:participant':'Pro League','role:owner':'Pro League Owner','role:management':'Pro League Management'};
const CHANNELS: Record<string,string>={'channel:staff':'pro-league-staff','channel:announcements':'pro-league-announcements','channel:management':'management','channel:shoutbox':'pl-shoutbox','channel:scrims':'scrims','channel:transactions':'pro-league-transactions'};
type Snapshot={event_id:number|null;active_event:number|null;events:{id:number;name:string;status:string}[];teams:{id:number;name:string}[];members:{discord_id:string;staff:boolean;participant:boolean;owner:boolean;management:boolean;teams:number[]}[]};
type Detail={player:string;id:string;add:string[];remove:string[];note?:string};

export async function reconcileProLeague(guild:Guild,db:SupabaseClient,enabled:boolean){
 const summary={at:new Date().toISOString(),ready:false,event_id:null as number|null,active_event:null as number|null,events:[] as Snapshot['events'],resources:[] as string[],checked:0,add:0,remove:0,applied:0,missing:0,failed:0,details:[] as Detail[],error:''};
 try{
  const [{data:snap,error:se},{data:maps,error:me},{data:uhl,error:ue}]=await Promise.all([
   db.rpc('discord_plg_snapshot'),db.from('discord_plg_resources').select('resource_key,discord_id'),db.from('discord_team_roles').select('player_role,management_role')
  ]);
  if(se||me||ue||!snap||!Array.isArray(snap.members)||!Array.isArray(snap.teams)||!uhl?.length||!maps||(maps.length>=1000||uhl.length>=1000))throw new Error('Incomplete Pro League snapshot or role mappings');
  const {data:msgSettings,error:msgError}=await db.from('discord_automation_settings').select('plg_recruit_enabled,plg_recruit_parent').single();
  if(msgError||!msgSettings)throw new Error('Recruitment configuration unavailable');
  const s=snap as Snapshot;summary.event_id=s.event_id;summary.active_event=s.active_event;summary.events=s.events;
  const apply=enabled&&!config.dryRun;
  const mapped=new Map<string,string>(maps.map(m=>[m.resource_key,m.discord_id]));
  const reserved=new Set<string>([guild.id,LEAGUE_STAFF,...LEADERS,...UHL_MANAGEMENT,...uhl.flatMap(m=>[m.player_role,m.management_role])]);
  if([...mapped.values()].some(id=>reserved.has(id)))throw new Error('A Pro League mapping overlaps a protected UHL role');
  const names=new Map<string,string>(Object.entries(BASE_ROLES));
  for(const t of s.teams)names.set('role:team:'+t.id,'PL · '+t.name);
  const stale=[...mapped.keys()].filter(k=>k.startsWith('role:team:')&&!names.has(k));
  const allRoles=await guild.roles.fetch();
  const bot=await guild.members.fetchMe();
  const required=[P.ManageRoles,P.ManageChannels,P.ViewChannel,P.SendMessages,P.ReadMessageHistory];
  if(!bot.permissions.has(required))throw new Error('Bot lacks role/channel management permissions');
  if(!config.memberIntent)throw new Error('Enable the bot member intent before Pro League synchronization');
  const staffAnchor=allRoles.get(LEAGUE_STAFF);
  const anchors=[...UHL_MANAGEMENT,...uhl.flatMap(m=>[m.player_role,m.management_role])].map(id=>allRoles.get(id));
  if(!staffAnchor||anchors.some(a=>!a)||LEADERS.some(id=>!allRoles.has(id)))throw new Error('A required existing UHL role is missing; no changes made');
  if(bot.roles.highest.comparePositionTo(staffAnchor)<=0||anchors.some(a=>bot.roles.highest.comparePositionTo(a!)<=0))throw new Error('Bot role must sit above League Staff and all UHL team/management roles');
  for(const [key,id] of mapped){
   if(!key.startsWith('role:'))continue;
   const role=allRoles.get(id);
   if(!role||!role.editable||role.managed||role.permissions.bitfield!==0n)throw new Error('Mapped role missing, protected or has unexpected permissions: '+key);
  }
  for(const [key,name] of names){
   const id=mapped.get(key);
   if(allRoles.some(role=>role.id!==id&&role.name.toLowerCase()===name.toLowerCase()))throw new Error('Role name collision: '+name+' (review manually; never adopting an existing role)');
   const existing=id?allRoles.get(id):undefined;
   summary.resources.push((!existing?'Create role: ':existing.name!==name?'Rename role: ':'Keep role: ')+name);
  }
  for(const key of stale)summary.resources.push('Delete retired team role: '+allRoles.get(mapped.get(key)!)!.name);
  const existingChannels=await guild.channels.fetch();
  const catId=mapped.get('channel:category');
  if(catId){
   if(existingChannels.get(catId)?.type!==ChannelType.GuildCategory)throw new Error('Mapped Pro League category missing or invalid');
  }else if(existingChannels.some(c=>c?.type===ChannelType.GuildCategory&&c.name===CATEGORY))throw new Error('Pro League category already exists without a mapping; review manually');
  summary.resources.push((catId?'Keep category: ':'Create private category: ')+CATEGORY);
  for(const [key,name] of Object.entries(CHANNELS)){
   const id=mapped.get(key),c=id?existingChannels.get(id):undefined;
   if(id&&(!c||c.type!==ChannelType.GuildText||c.parentId!==catId))throw new Error('Mapped channel missing or moved: '+name);
   if(!id&&catId&&existingChannels.some(c=>!!c&&c.parentId===catId&&c.name===name))throw new Error('Channel name collision in Pro League category: '+name);
   summary.resources.push((id?'Keep channel: ':'Create channel: ')+name);
  }
  const recruitId=mapped.get('channel:recruitment');
  const recruitParent=msgSettings.plg_recruit_parent as string|null;
  if(recruitId&&existingChannels.get(recruitId)?.type!==ChannelType.GuildText)throw new Error('Mapped recruitment channel missing; review manually');
  if(msgSettings.plg_recruit_enabled&&!recruitId){
   const parent=recruitParent?existingChannels.get(recruitParent):null;
   if(recruitParent&&(!parent||parent.type!==ChannelType.GuildCategory||recruitParent===catId||parent.name===CATEGORY||!parent.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel)))throw new Error('Choose a public main server category, or no category, for recruitment');
   if(existingChannels.some(c=>c?.name==='pro-league-l4-team'))throw new Error('Recruitment channel already exists; review manually before creating another');
   summary.resources.push('Create public #pro-league-l4-team'+(parent?' in '+parent.name:' outside any category'));
  }else if(recruitId)summary.resources.push('Keep public #pro-league-l4-team');
  // Fetch the full member set before any mutation; this also catches unlinked former role holders.
  const members=await guild.members.fetch({time:60000});
  const want=new Map(s.members.map(row=>[row.discord_id,desiredKeys(row)]));
  for(const row of s.members)if(!members.has(row.discord_id)){summary.missing++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Not in server'});}
  const roleKeys=[...new Set([...names.keys(),...stale])];
  const plan:{id:string;add:string[];remove:string[]}[]=[];
  for(const member of members.values()){
   if(member.user.bot)continue;
   const desired=want.get(member.id)||new Set<string>();
   const add=[...desired].filter(key=>!mapped.has(key)||!member.roles.cache.has(mapped.get(key)!));
   const remove=roleKeys.filter(key=>mapped.has(key)&&member.roles.cache.has(mapped.get(key)!)&&!desired.has(key));
   if(!add.length&&!remove.length)continue;
   const display=(k:string)=>names.get(k)||allRoles.get(mapped.get(k)!)?.name||k;
   summary.add+=add.length;summary.remove+=remove.length;
   summary.details.push({player:member.displayName,id:member.id,add:add.map(display),remove:remove.map(display)});
   plan.push({id:member.id,add,remove});
  }
  summary.checked=members.size;
  if(!apply){summary.ready=true;return;}
  // Re-read the settings and entire snapshot before changing Discord. A stale preview never authorizes writes.
  async function stillEnabled(){
   const {data,error}=await db.from('discord_automation_settings').select('plg_sync,plg_event_id').single();
   if(error||!data?.plg_sync||String(data.plg_event_id)!==String(s.event_id))throw new Error('Pro League synchronization paused or event changed');
  }
  await stillEnabled();
  const {data:fresh,error:freshError}=await db.rpc('discord_plg_snapshot');
  if(freshError||JSON.stringify(fresh)!==JSON.stringify(s))throw new Error('Pro League roster changed during preview; retrying next scan');
  async function save(key:string,id:string){
   const {error}=await db.from('discord_plg_resources').insert({resource_key:key,discord_id:id});
   if(error)throw new Error('Could not save resource mapping for '+key+'; review created ID '+id+' before retrying');
   mapped.set(key,id);
  }
  async function roleFor(key:string,name:string):Promise<Role>{
   const id=mapped.get(key);
   if(id){
    const role=await guild.roles.fetch(id);
    if(!role||!role.editable||role.permissions.bitfield!==0n)throw new Error('Mapped role became unsafe: '+key);
    return role.name===name?role:await role.setName(name,'Pro League team rename');
   }
   const role=await guild.roles.create({name,permissions:[],hoist:key==='role:staff'||key.startsWith('role:team:'),mentionable:false,reason:'UHL Pro League opt-in setup'});
   await save(key,role.id);return role;
  }
  for(const [key,name] of names)await roleFor(key,name);
  // Move only roles owned by this integration, never the existing UHL anchors.
  for(const key of [...names.keys()].filter(k=>k!=='role:staff')){
   const current=await guild.roles.fetch();
   const role=current.get(mapped.get(key)!)!;
   const lowest=[...UHL_MANAGEMENT,...uhl.flatMap(m=>[m.player_role,m.management_role])].map(id=>current.get(id)!).sort((a,b)=>a.comparePositionTo(b))[0];
   if(!lowest||!role||lowest.position<=1)throw new Error('No safe role position below UHL team roles');
   if(role.comparePositionTo(lowest)>=0)await role.setPosition(lowest.position,{reason:'Keep UHL team roles above Pro League roles'});
  }
  {
   const current=await guild.roles.fetch();
   const role=current.get(mapped.get('role:staff')!)!,anchor=current.get(LEAGUE_STAFF)!;
   if(!role||!anchor||anchor.position<=1)throw new Error('No safe position below League Staff');
   if(role.position!==anchor.position-1)await role.setPosition(anchor.position-(role.comparePositionTo(anchor)<0?1:0),{reason:'Pro League Staff directly below League Staff'});
  }
  const ordered=await guild.roles.fetch();
  const staffRole=ordered.get(mapped.get('role:staff')!)!;
  if(!staffRole||staffRole.position!==ordered.get(LEAGUE_STAFF)!.position-1)throw new Error('Could not verify Pro League Staff hierarchy');
  for(const key of names.keys())if(key!=='role:staff'){
   const role=ordered.get(mapped.get(key)!)!;
   if(!role||[...UHL_MANAGEMENT,...uhl.flatMap(m=>[m.player_role,m.management_role])].some(id=>role.comparePositionTo(ordered.get(id)!)>=0))throw new Error('Could not verify UHL roles remain above '+key);
  }
  const read=[P.ViewChannel,P.ReadMessageHistory],write=[...read,P.SendMessages];
  const threads=[P.CreatePublicThreads,P.CreatePrivateThreads,P.SendMessagesInThreads];
  const perms=(mode:string)=>{
   const staff=[...LEADERS,mapped.get('role:staff')!];
   const participants=mode==='staff'?[]:mode==='management'?[mapped.get('role:owner')!,mapped.get('role:management')!]:[mapped.get('role:participant')!];
   return [
    {id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel,P.SendMessages,...threads]},
    ...staff.map(id=>({id,type:OverwriteType.Role,allow:write})),
    ...participants.map(id=>({id,type:OverwriteType.Role,allow:(mode==='announcements'||mode==='transactions')?read:write,...((mode==='announcements'||mode==='transactions')?{deny:[P.SendMessages,...threads]}:{})})),
    {id:bot.id,type:OverwriteType.Member,allow:[...write,P.EmbedLinks,P.ManageChannels,P.ManageRoles]}
   ];
  };
  let category=mapped.get('channel:category');
  if(!category){
   const c=await guild.channels.create({name:CATEGORY,type:ChannelType.GuildCategory,permissionOverwrites:perms('general'),reason:'UHL Pro League opt-in setup'});
   category=c.id;await save('channel:category',category);
  }
  for(const [key,name] of Object.entries(CHANNELS))if(!mapped.has(key)){
   const c=await guild.channels.create({name,type:ChannelType.GuildText,parent:category,permissionOverwrites:perms(key.split(':')[1]),reason:'UHL Pro League opt-in setup'});
   await save(key,c.id);
  }
  await stillEnabled();
  if(msgSettings.plg_recruit_enabled&&!recruitId){
   const {data:latest,error:latestError}=await db.from('discord_automation_settings').select('plg_recruit_enabled,plg_recruit_parent').single();
   if(latestError||!latest?.plg_recruit_enabled||latest.plg_recruit_parent!==recruitParent)throw new Error('Recruitment settings changed; retrying');
   // No changes to existing public/private categories. Only new channel is public.
   const channel=await guild.channels.create({name:'pro-league-l4-team',type:ChannelType.GuildText,parent:recruitParent??undefined,
    topic:'Find a UHL Pro League team or recruit players. Registration is not required to use this channel.',
    permissionOverwrites:[{id:guild.id,type:OverwriteType.Role,allow:[P.ViewChannel,P.ReadMessageHistory,P.SendMessages]},{id:bot.id,type:OverwriteType.Member,allow:[...write,P.ManageChannels,P.EmbedLinks]}],
    reason:'UHL leadership enabled public Pro League recruitment'});
   await save('channel:recruitment',channel.id);
  }
  for(const item of plan){
   const member=members.get(item.id)!;
   try{
    for(const key of item.add){await member.roles.add(mapped.get(key)!,'Pro League roster/staff synchronization');summary.applied++;}
    for(const key of item.remove){await member.roles.remove(mapped.get(key)!,'Pro League roster/staff synchronization');summary.applied++;}
   }catch{summary.failed++;summary.details.push({player:member.displayName,id:member.id,add:[],remove:[],note:'Role update failed; will retry on next reconciliation'});}
  }
  // Retire only mapped dynamic roles, never names matched from existing UHL roles.
  await stillEnabled();
  if(!summary.failed)for(const key of stale){
   const id=mapped.get(key)!;
   const role=await guild.roles.fetch(id);
   if(!role||!role.editable||role.managed||reserved.has(id))throw new Error('Unsafe retired team role: '+key);
   await role.delete('Pro League team no longer active in selected event');
   const {error}=await db.from('discord_plg_resources').delete().eq('resource_key',key).eq('discord_id',id);
   if(error)throw new Error('Retired role deleted but mapping cleanup failed: '+key);
  }
  summary.ready=!summary.failed;
 }catch(e){summary.error=e instanceof Error?e.message:'Unknown Pro League synchronization error';summary.failed++;}
 finally{
  const {error}=await db.from('discord_bot_state').update({plg_preview:summary}).eq('id',true);
  if(error)throw new Error('Pro League preview: '+error.code);
 }
}
