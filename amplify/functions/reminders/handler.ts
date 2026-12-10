import { AdminGetUserCommand, CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/reminders';
import type { Schema } from '../../data/resource';
import { contributionFor, daysBetween, isTrialEmail, shouldRemind, type Contribution } from '../../../shared/model';
import { formatEthiopian, formatGregorian } from '../../../shared/ethiopian';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const cognito = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({});

const birr = (n: number) => n.toLocaleString('en-US');

export const handler = async () => {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // Addis Ababa (UTC+3)
  const rounds = (await client.models.Round.list({ filter: { status: { eq: 'open' } }, limit: 1000 })).data ?? [];
  let sent = 0;
  let wouldSend = 0;

  for (const round of rounds) {
    const days = daysBetween(today, round.dueDate);
    if (!shouldRemind(days)) continue;
    const equb = (await client.models.Equb.get({ id: round.equbId })).data;
    if (!equb) continue;
    const members = (await client.models.Member.listMemberByEqubId({ equbId: equb.id }, { limit: 1000 })).data ?? [];
    const contributions = ((await client.models.Contribution.listContributionByEqubId({ equbId: equb.id }, { limit: 5000 })).data ??
      []) as unknown as Contribution[];

    for (const m of members) {
      const c = contributionFor(contributions, round.id, m.id);
      if (c && c.status !== 'rejected') continue; // paid, or waiting for the organizer's check
      const username = m.userId.split('::')[1];
      if (!username || m.userId.startsWith('demo-seat:')) continue;
      const email = await emailOf(username);
      if (!email || isTrialEmail(email)) continue; // try-it accounts have no real inbox

      const when =
        days > 0 ? `is due in ${days} days` : days === 0 ? 'is due today' : `was due ${-days} ${days === -1 ? 'day' : 'days'} ago`;
      const subject = `${equb.name}: your ${birr(equb.amount)} birr ${when}`;
      const link = `${env.APP_URL}/#/e/${equb.id}/pay`;
      const text = [
        `Selam ${m.displayName.split(/\s+/)[0]},`,
        '',
        `Your ${birr(equb.amount)} birr for ${equb.name}, round ${round.number}, ${when}`,
        `(${formatEthiopian(round.dueDate)}, ${formatGregorian(round.dueDate)}).`,
        '',
        `Pay the way your equb always does, then log it here: ${link}`,
        '',
        `የዕቁብ ማስታወሻ፦ የ${birr(equb.amount)} ብር መዋጮዎ ${formatEthiopian(round.dueDate, 'am')} ይደርሳል።`,
      ].join('\n');

      if (!env.REMINDER_FROM) {
        wouldSend++;
        console.log('would remind', { equb: equb.id, round: round.number, member: m.id, days });
        continue;
      }
      await ses
        .send(
          new SendEmailCommand({
            FromEmailAddress: env.REMINDER_FROM,
            Destination: { ToAddresses: [email] },
            Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } } },
          }),
        )
        .then(() => sent++)
        .catch((err) => console.error('reminder not sent', m.id, err));
    }
  }
  console.log(JSON.stringify({ today, openRounds: rounds.length, sent, wouldSend }));
  return { sent, wouldSend };
};

async function emailOf(username: string): Promise<string | null> {
  try {
    const u = await cognito.send(new AdminGetUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: username }));
    return u.UserAttributes?.find((a) => a.Name === 'email')?.Value ?? null;
  } catch {
    return null;
  }
}
