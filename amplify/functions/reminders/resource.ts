import { defineFunction } from '@aws-amplify/backend';

// Every morning in Addis Ababa: email members whose payment for an open round
// is due in two days, due today, or late, and haven't logged it yet.
export const reminders = defineFunction({
  name: 'reminders',
  entry: './handler.ts',
  timeoutSeconds: 120,
  resourceGroupName: 'data',
  schedule: { cron: '0 8 * * ?', timezone: 'Africa/Addis_Ababa', description: 'Payment reminders' },
  environment: {
    // A sender on a domain verified in Amazon SES (kiyadur.com, us-east-1,
    // production access). Empty: the function only logs who it would remind.
    REMINDER_FROM: 'Equb <no-reply@kiyadur.com>',
    APP_URL: 'https://equb.kiyadur.com',
  },
});
