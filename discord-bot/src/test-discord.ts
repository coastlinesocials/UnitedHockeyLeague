import { ChannelType, REST, Routes, type APIChannel, type APIRole } from 'discord.js';
import { config } from './config.js';

async function main() {
  const rest = new REST({ version: '10' }).setToken(config.token);
  const channels = await rest.get(Routes.guildChannels(config.guildId)) as APIChannel[];
  const roles = await rest.get(Routes.guildRoles(config.guildId)) as APIRole[];
  const [action, channelId, confirm] = process.argv.slice(2);
  if (action === 'list') {
    console.log('CHANNELS');
    for (const channel of channels) if ('name' in channel) console.log(channel.id, channel.name, ChannelType[channel.type]);
    console.log('ROLES');
    for (const role of roles.sort((a,b) => b.position-a.position)) console.log(role.id, role.name);
    return;
  }
  if (action !== 'send' || !channelId || confirm !== '--confirm') {
    throw new Error('Usage: node dist/test-discord.js list OR send CHANNEL_ID --confirm');
  }
  const channel = channels.find(c => c.id === channelId);
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) throw new Error('Choose a text channel in the configured UHL server');
  // Explicit operator-only test. Does not enable automated delivery or change roles.
  const result = await rest.post(Routes.channelMessages(channelId), { body: {
    embeds: [{ title: 'UHL Bot Connectivity Test', description: 'The UHL Discord bot can successfully send messages. This is a manual test, not a league transaction.', color: 0x5bb4f0 }],
    allowed_mentions: { parse: [] }
  } }) as { id: string };
  console.log('Test message sent:', result.id);
}
main().catch(error => { console.error('Discord test failed:', error instanceof Error ? error.message : 'Unknown error'); process.exitCode = 1; });
