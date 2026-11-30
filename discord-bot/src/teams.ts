import type { Guild } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.js';
type Mapping={team_name:string;player_role:string;management_role:string};
type Row={discord_id:string;teams:string[];management:string[];owner:boolean;gm:boolean;unmapped:boolean};
const ownerRole='844026630674579506',gmRole='844028661598257163';
const normalize=(s:string)=>s.replaceAll('.','').toLowerCase();
export async function reconcileTeams(guild:Guild,db:SupabaseClient,enabled:boolean){
 const [{data:map,error:mapError},{data:rows,error:rowError}]=await Promise.all([db.from('discord_team_roles').select('*'),db.rpc('discord_team_snapshot')]);
 if(mapError||rowError)throw new Error('Team snapshot unavailable');
 if(!map?.length||(rows||[]).length>=1000)throw new Error('Incomplete team snapshot');
 const mapping=map as Mapping[];
 const byName=new Map(mapping.map(m=>[normalize(m.team_name),m]));
 const ids=new Set([ownerRole,gmRole,...mapping.flatMap(m=>[m.player_role,m.management_role])]);
 const guildRoles=await guild.roles.fetch();
 const summary={checked:0,add:0,remove:0,applied:0,missing:0,failed:0,unmapped:0,protected:0,at:new Date().toISOString(),details:[] as {player:string;id:string;add:string[];remove:string[];note?:string}[]};
 for(const row of (rows||[]) as Row[]){
  if(row.unmapped){summary.unmapped++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Unmapped team: '+row.teams.join(', ')});continue;}
  const desired=new Set<string>();
  for(const name of row.teams){const m=byName.get(normalize(name));if(m)desired.add(m.player_role);}
  for(const name of row.management){const m=byName.get(normalize(name));if(m)desired.add(m.management_role);}
  if(row.owner)desired.add(ownerRole);if(row.gm)desired.add(gmRole);
  try{
   const member=await guild.members.fetch({user:row.discord_id,force:true});if(member.user.bot)continue;summary.checked++;
   const add=[...desired].filter(id=>!member.roles.cache.has(id));
   const remove=[...ids].filter(id=>member.roles.cache.has(id)&&!desired.has(id));
   summary.add+=add.length;summary.remove+=remove.length;
   if(add.length||remove.length)summary.details.push({player:member.displayName,id:row.discord_id,add:add.map(id=>guildRoles.get(id)?.name||id),remove:remove.map(id=>guildRoles.get(id)?.name||id)});
   // Add first; refuse removals if any required role is missing or protected.
   if([...add,...remove].some(id=>!guildRoles.get(id)?.editable||guildRoles.get(id)?.managed)){summary.protected++;summary.details.push({player:member.displayName,id:row.discord_id,add:[],remove:[],note:'Protected or missing role; skipped'});continue;}
   if(enabled&&!config.dryRun){
    for(const id of add){await member.roles.add(id,'UHL S9 team reconciliation');summary.applied++;}
    for(const id of remove){await member.roles.remove(id,'UHL S9 team reconciliation');summary.applied++;}
   }
  }catch(e){if((e as {code?:number}).code===10007){summary.missing++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Not in server'});}else{summary.failed++;summary.details.push({player:row.discord_id,id:row.discord_id,add:[],remove:[],note:'Unable to check or apply role'});}}
 }
 const {error}=await db.from('discord_bot_state').update({team_preview:summary}).eq('id',true);
 if(error)throw new Error('Team preview: '+error.code);
}
