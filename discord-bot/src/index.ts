import { Client, Events, GatewayIntentBits } from 'discord.js';
import { createClient } from '@supabase/supabase-js';
import { startControl } from './control.js';
import { startSlashCommands } from './slash.js';
import { startNicknameControl } from './nicknames.js';
import { startModerationControl } from './moderation.js';
import { startRoleCampaignPreviews } from './campaign-role-previews.js';
import { config } from './config.js';

const discord = new Client({ intents: config.memberIntent?[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers]:[GatewayIntentBits.Guilds] });
const database = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
let moderationJoin: (()=>void)|undefined;
let nicknameJoin: ((id:string)=>void)|undefined;
discord.once(Events.ClientReady, async client => {
  try {
    if (client.application.id !== config.applicationId) throw new Error('Unexpected Discord application');
    const guild = await client.guilds.fetch(config.guildId);
    const { error } = await database.from('seasons').select('id').limit(1);
    if (error) throw new Error('Supabase connectivity check failed: ' + error.code);
    console.info(`UHL bot connected to ${guild.name}; dry run: ${config.dryRun}`);
    startControl(guild, database);
    nicknameJoin=startNicknameControl(guild,database);
    moderationJoin=startModerationControl(guild,database);
    startRoleCampaignPreviews(guild,database);
    startSlashCommands(discord, guild, database);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Startup check failed');
    client.destroy();
    process.exitCode = 1;
  }
});
discord.on(Events.GuildMemberAdd,async member=>{
  if(member.guild.id===config.guildId&&!member.user.bot){nicknameJoin?.(member.id);moderationJoin?.();}
  if(config.dryRun||!config.memberIntent||member.guild.id!==config.guildId||member.user.bot||!member.joinedAt)return;
  try{
    const {error}=await database.rpc('discord_enqueue_welcome',{p_member:member.id,p_joined:member.joinedAt.toISOString()});
    if(error)console.error('Welcome enqueue failed:',error.code);
  }catch(e){console.error('Welcome enqueue failed:',e instanceof Error?e.name:'Unknown');}
});
discord.on(Events.Error, error => console.error('Discord client error:', error.name));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { discord.destroy(); process.exit(0); });
}
discord.login(config.token).catch(() => {
  console.error('Discord authentication failed');
  discord.destroy();
  process.exitCode = 1;
});
