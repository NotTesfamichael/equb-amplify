import { defineFunction, secret } from '@aws-amplify/backend';

export const equbActions = defineFunction({
  name: 'equb-actions',
  entry: './handler.ts',
  timeoutSeconds: 30,
  // More memory means more CPU: cuts the ~1.1s cold start and every action. Still free-tier at this traffic.
  memoryMB: 1024,
  resourceGroupName: 'data',
  environment: {
    // Seeds are HMAC(DRAW_SECRET, round id): nobody without the secret can
    // know a seed before the draw. Set it with: npx ampx sandbox secret set DRAW_SECRET
    DRAW_SECRET: secret('DRAW_SECRET'),
    // Sender + app URL for the "draw is live" email sent when a round opens.
    // Same verified SES sender as the daily reminders. Empty FROM: no email.
    REMINDER_FROM: 'Equb <no-reply@kiyadur.com>',
    APP_URL: 'https://equb.kiyadur.com',
  },
});
