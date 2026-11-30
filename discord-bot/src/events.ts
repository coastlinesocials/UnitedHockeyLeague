// Internal contract only; no live database writes or Discord deliveries yet.
export type DiscordJob =
  | { id: string; kind: 'role_sync'; userId: string; seasonId: string }
  | { id: string; kind: 'player_dm'; userId: string; template: string; data: Record<string, unknown>; seasonId: string }
  | { id: string; kind: 'transaction_post'; transactionId: string; seasonId: string }
  | { id: string; kind: 'scheduled_message'; scheduleId: string; occurrenceAt: string };
export interface DeliveryResult {
  status: 'sent' | 'skipped' | 'retry' | 'failed';
  reason?: string;
  discordMessageId?: string;
}
