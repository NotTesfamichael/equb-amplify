import { AdminDeleteUserCommand, CognitoIdentityProviderClient, ListUsersCommand, type UserType } from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/cleanup-trials';
import type { Schema } from '../../data/resource';
import { isTrialEmail, trialExpired } from '../../../shared/model';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();
const cognito = new CognitoIdentityProviderClient({});
const pool = process.env.USER_POOL_ID;

async function trialUsers() {
  const users: UserType[] = [];
  let token: string | undefined;
  do {
    const page = await cognito.send(new ListUsersCommand({ UserPoolId: pool, Filter: 'email ^= "try-"', PaginationToken: token }));
    users.push(...(page.Users ?? []));
    token = page.PaginationToken;
  } while (token);
  return users;
}

/** Deletes one equb and everything in it. */
async function deleteEqub(equbId: string) {
  const [members, rounds, contributions] = await Promise.all([
    client.models.Member.listMemberByEqubId({ equbId }, { limit: 1000 }),
    client.models.Round.listRoundByEqubId({ equbId }, { limit: 1000 }),
    client.models.Contribution.listContributionByEqubId({ equbId }, { limit: 5000 }),
  ]);
  await Promise.all([
    ...(contributions.data ?? []).map((c) => client.models.Contribution.delete({ id: c.id })),
    ...(rounds.data ?? []).map((r) => client.models.Round.delete({ id: r.id })),
    ...(members.data ?? []).map((m) => client.models.Member.delete({ id: m.id })),
  ]);
  await client.models.Equb.delete({ id: equbId });
}

/** Scheduled with no input. A manual run may pass { maxAgeHours: 0 } to clear every try-it account now. */
export const handler = async (event?: { maxAgeHours?: number }) => {
  const maxAgeHours = typeof event?.maxAgeHours === 'number' ? event.maxAgeHours : undefined;
  const now = new Date();
  let accounts = 0;
  let equbs = 0;
  for (const user of await trialUsers()) {
    const email = user.Attributes?.find((x) => x.Name === 'email')?.Value;
    const sub = user.Attributes?.find((x) => x.Name === 'sub')?.Value;
    // The filter matches any email starting with "try-"; only ours are on the trial domain.
    if (!isTrialEmail(email) || !user.Username || !sub || !user.UserCreateDate) continue;
    if (!trialExpired(user.UserCreateDate, now, maxAgeHours)) continue;

    // Their sample equbs go with them. An equb they only joined stays; its organizer still runs it.
    const mine = (await client.models.Member.listMemberByUserId({ userId: `${sub}::${user.Username}` }, { limit: 1000 })).data ?? [];
    for (const m of mine) {
      const equb = (await client.models.Equb.get({ id: m.equbId })).data;
      if (equb?.organizerId === m.id) {
        await deleteEqub(equb.id);
        equbs++;
      }
    }
    await cognito.send(new AdminDeleteUserCommand({ UserPoolId: pool, Username: user.Username }));
    accounts++;
  }
  console.log('cleanup-trials', { accounts, equbs });
  return { accounts, equbs };
};
