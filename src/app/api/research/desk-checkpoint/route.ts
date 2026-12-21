import { createCheckpointHandler } from '@/lib/desk-checkpoint.mjs';

export const runtime = 'nodejs';
export const POST = createCheckpointHandler();
