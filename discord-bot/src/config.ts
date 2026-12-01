import 'dotenv/config';
function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing configuration: ${name}`);
  return value;
}
export const config = {
  token: required('DISCORD_TOKEN'),
  guildId: required('DISCORD_GUILD_ID'),
  applicationId: required('DISCORD_APPLICATION_ID'),
  supabaseUrl: required('SUPABASE_URL'),
  supabaseKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  memberIntent: process.env.BOT_MEMBER_INTENT === 'true',
  dryRun: process.env.BOT_DRY_RUN !== 'false',
};
