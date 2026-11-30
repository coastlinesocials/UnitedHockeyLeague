import { Client, Events, GatewayIntentBits } from 'discord.js';
import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

const discord = new Client({ intents: [GatewayIntentBits.Guilds] });
const database = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
discord.once(Events.ClientReady, async client => {
  try {
    if (client.application.id !== config.applicationId) throw new Error('Unexpected Discord application');
    const guild = await client.guilds.fetch(config.guildId);
    const { error } = await database.from('seasons').select('id').limit(1);
    if (error) throw new Error('Supabase connectivity check failed: ' + error.code);
    console.info(`UHL bot connected to ${guild.name}; dry run: ${config.dryRun}`);
    // Delivery and reconciliation workers will be registered after schema review.
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Startup check failed');
    client.destroy();
    process.exitCode = 1;
  }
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
