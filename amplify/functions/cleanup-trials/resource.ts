import { defineFunction } from '@aws-amplify/backend';

// Every night in Addis Ababa: delete try-it accounts older than a day, with
// the sample equbs they organize.
export const cleanupTrials = defineFunction({
  name: 'cleanup-trials',
  entry: './handler.ts',
  timeoutSeconds: 300,
  resourceGroupName: 'data',
  schedule: { cron: '0 3 * * ?', timezone: 'Africa/Addis_Ababa', description: 'Delete old try-it accounts' },
});
