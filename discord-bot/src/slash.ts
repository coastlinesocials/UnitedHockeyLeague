import { ApplicationCommandOptionType, ApplicationCommandType, MessageFlags, Events, type Client, type Guild, type ChatInputCommandInteraction, type ApplicationCommandDataResolvable } from 'discord.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { customEmbed } from './embeds.js';
import { config } from './config.js';

type Command={id:number;name:string;description:string;action:string;title:string;body:string;color:string;link:string|null;audience:string;private:boolean;enabled:boolean;channel_ids:string[];argument_required:boolean};
const args:Record<string,[string,string]>={rosters:['team','Team name or abbreviation'],stats:['player','Player gamertag'],schedule:['team','Team name or abbreviation'],results:['team','Team name or abbreviation'],freeagents:['position','C, LW, RW, LD, RD or G'],profile:['player','Player gamertag or Discord name']};
const forcedPrivate=new Set(['ticket','signup','profile']);
const site='https://unitedhockeyleague.net/';
const safe=(v:unknown)=>String(v??'').replace(/([\\*_~|\x60\[\]<>])/g,'\\$1').replace(/@/g,'@\u200b');
async function read<T=any>(q:PromiseLike<{data:any,error:any}>):Promise<T>{const r=await q;if(r.error)throw new Error(r.error.message);return r.data as T;}
async function permitted(c:Command,i:ChatInputCommandInteraction,db:SupabaseClient){
 if(c.channel_ids.length&&!c.channel_ids.includes(i.channelId))return false;
 if(c.audience==='everyone')return true;
 const p=await read<any>(db.from('profiles').select('id').eq('discord_id',i.user.id).maybeSingle());if(!p)return false;
 if(await read<any>(db.from('bans').select('user_id').eq('user_id',p.id).maybeSingle()))return false;
 if(c.audience==='staff'){const s=await read<any>(db.from('staff').select('role').eq('user_id',p.id).maybeSingle());return !!s&&['lead','founder','commish','staff','media'].includes(s.role);}
 const seasons=await read<any[]>(db.from('seasons').select('id').eq('is_test',false).or('published.eq.true,signups_open.eq.true').order('created_at',{ascending:false}).limit(1));if(!seasons.length)return false;
 if(c.audience==='players')return !!(await read<any>(db.from('signups').select('id').eq('user_id',p.id).eq('season_id',seasons[0].id).not('status','in','(withdrawn,declined)').maybeSingle()));
 if(c.audience==='management'){const teams=await read<any[]>(db.from('teams').select('id').eq('season_id',seasons[0].id));return teams.length>0&&!!(await read<any[]>(db.from('team_staff').select('id').eq('user_id',p.id).in('team_id',teams.map(t=>t.id)).limit(1))).length;}
 return false;
}
function format(action:string,d:any,q:string){
 if(d.message)return String(d.message);
 const rows:any[]=d.rows||[];if(!rows.length)return 'No matching records'+(q?' for **'+safe(q)+'**':'')+'.';
 const lines=rows.map((r,n)=>{
 switch(action){
 case 'rosters':return '**'+safe(r.name)+'** ('+r.players.length+')'+(q?'\n'+r.players.map((p:any)=>safe(p.name)+' · '+safe(p.pos||'Not set')+(p.status!=='active'?' · '+safe(p.status):'')).join('\n'):' · [View team]('+site+'team.html?id='+r.id+')');
 case 'stats':return '**'+safe(r.name)+'** · '+r.gp+' GP · '+(r.goalie?(r.sa?((r.sa-r.ga)/r.sa*100).toFixed(1)+'% SV · ':'')+r.ga+' GA':r.g+' G · '+r.a+' A · '+r.pts+' P');
 case 'standings':return (n+1)+'. **'+safe(r.abbr)+'** · '+r.w+'-'+r.l+'-'+r.otl+' · **'+r.pts+' PTS**';
 case 'schedule':case 'results':return '[**'+safe(r.away)+' at '+safe(r.home)+'**]('+site+'game.html?id='+r.id+') · '+(action==='results'?r.away_score+'–'+r.home_score+(r.decided&&r.decided!=='reg'?' '+String(r.decided).toUpperCase():''):'<t:'+Math.floor(Date.parse(r.starts_at)/1000)+':f>');
 case 'freeagents':case 'profile':return '[**'+safe(r.name)+'**]('+site+'profile.html#'+r.id+') · '+safe(r.pos||'Position not set');
 default:return '';
 }
 });
 let out=d.season?'**'+safe(d.season)+'**\n\n':'';
 for(const line of lines){if(out.length+line.length>1850){out+='\nMore results on the website.';break;}out+=line+'\n';}
 return out.trim();
}
export function startSlashCommands(client:Client,guild:Guild,db:SupabaseClient){
 if(config.dryRun)return;
 let busy=false,lastSignature='',lastRequest='',lastFullSync=0;
 async function sync(){
 if(busy)return;busy=true;
 try{
 const rows=await read<Command[]>(db.from('discord_slash_commands').select('*').eq('enabled',true).order('name'));
 const state=await read<any>(db.from('discord_slash_sync').select('*').eq('id',true).single());
 const defs:ApplicationCommandDataResolvable[]=rows.map(c=>({name:c.name,description:c.description,type:ApplicationCommandType.ChatInput,options:args[c.action]?[{name:args[c.action][0],description:args[c.action][1],type:ApplicationCommandOptionType.String,required:c.argument_required,maxLength:80}]:[]}));
 const signature=JSON.stringify(defs);
 if(rows.length>100)throw new Error('Discord allows at most 100 guild chat commands');
 if(signature!==lastSignature||state.requested_at!==lastRequest||Date.now()-lastFullSync>300000){
 // Only remove commands previously managed by this builder. Preserve unrelated guild commands.
 const existing=await guild.commands.fetch();let previous:string[]=[];try{previous=(JSON.parse(state.signature||'[]') as {name:string}[]).map(x=>x.name);}catch{}
 for(const old of existing.values()){if(previous.includes(old.name)&&!rows.some(c=>c.name===old.name)&&old.type===ApplicationCommandType.ChatInput)await old.delete();}
 for(const d of defs){if(typeof d!=='object'||!('name'in d))continue;const prior=existing.find(x=>x.name===d.name&&x.type===ApplicationCommandType.ChatInput);if(prior&&!previous.includes(prior.name)&&!rows.some(c=>c.name===prior.name&&lastSignature.includes('"name":"'+c.name+'"')))throw new Error('Command name already exists outside the builder: '+prior.name);if(prior)await guild.commands.edit(prior.id,d);else await guild.commands.create(d);}
 await read(db.from('discord_slash_sync').update({synced_at:new Date().toISOString(),signature,error:null}).eq('id',true));
 lastSignature=signature;lastRequest=state.requested_at;lastFullSync=Date.now();
 }
 }catch(e){console.error('Slash sync:',e instanceof Error?e.message:'Unknown');await db.from('discord_slash_sync').update({error:String(e).slice(0,300)}).eq('id',true);}
 finally{busy=false;}
 }
 client.on(Events.InteractionCreate,async i=>{
 if(!i.isChatInputCommand()||i.guildId!==guild.id)return;
 let c:Command|null=null,failed=true;
 try{
 c=await read<Command|null>(db.from('discord_slash_commands').select('*').eq('name',i.commandName).maybeSingle());
 if(!c)return;
 if(!c.enabled||!await permitted(c,i,db)){await i.reply({content:'This command is unavailable to you in this channel.',flags:MessageFlags.Ephemeral});return;}
 await i.deferReply(c.private||forcedPrivate.has(c.action)?{flags:MessageFlags.Ephemeral}:{});
 const option=args[c.action]?.[0],q=option?(i.options.getString(option)||'').trim():'';
 let data='';
 if(c.action==='help'){const all=await read<Command[]>(db.from('discord_slash_commands').select('*').eq('enabled',true).order('name'));const lines:string[]=[];for(const cmd of all){if(await permitted(cmd,i,db))lines.push('/'+cmd.name+' — '+safe(cmd.description));if(lines.join('\n').length>1700)break;}data=lines.join('\n');}
 else if(!['ticket','rulebook','custom'].includes(c.action)){const d=await read<any>(db.rpc('discord_slash_data',{p_action:c.action,p_query:q,p_season:null}));data=format(c.action,d,q);}
 const body=[c.body,data].filter(Boolean).join('\n\n').slice(0,3900)||'See the UHL website for more information.';
 const embed=customEmbed(c.title,body,{color:c.color,author:'United Hockey League',thumbnail:'uhl',footer:'Official UHL Bot'});
 const components=c.link?[{type:1 as const,components:[{type:2 as const,style:5 as const,label:'Open UHL website',url:c.link}]}]:[];
 await i.editReply({embeds:[embed],components,allowedMentions:{parse:[]}});failed=false;
 }catch(e){console.error('Slash command:',e instanceof Error?e.message:'Unknown');const content='Unable to load this command. Please try again later.';try{if(i.deferred||i.replied)await i.editReply({content,embeds:[],components:[]});else await i.reply({content,flags:MessageFlags.Ephemeral});}catch{}}
 finally{if(c)await db.rpc('discord_record_slash_use',{p_id:c.id,p_failed:failed});}
 });
 void sync();setInterval(()=>void sync(),30000);
}
