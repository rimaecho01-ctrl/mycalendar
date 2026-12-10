import { query } from '../../src/db.ts';

export async function truncateAll(): Promise<void> {
  await query(
    'TRUNCATE users, categories, schedules, share_requests, share_request_categories, refresh_tokens RESTART IDENTITY CASCADE',
  );
}
