import { defineBackend } from '@aws-amplify/backend';
import { Stack } from 'aws-cdk-lib';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { equbActions } from './functions/equb-actions/resource';
import { readReceipt } from './functions/read-receipt/resource';
import { reminders } from './functions/reminders/resource';
import { cleanupTrials } from './functions/cleanup-trials/resource';

const backend = defineBackend({ auth, data, storage, equbActions, readReceipt, reminders, cleanupTrials });

const userPool = backend.auth.resources.userPool;

// Send Cognito's own emails (sign-in codes, Google-linked account notices) from
// our verified domain instead of no-reply@verificationemail.com. kiyadur.com is
// SES-verified with production access in us-east-1.
const authAccount = Stack.of(userPool).account;
backend.auth.resources.cfnResources.cfnUserPool.emailConfiguration = {
  emailSendingAccount: 'DEVELOPER',
  sourceArn: `arn:aws:ses:us-east-1:${authAccount}:identity/kiyadur.com`,
  from: 'Equb <no-reply@kiyadur.com>',
};

// tryDemo makes throwaway sign-ins (counting them against the cap); reminders
// looks up members' emails; cleanup-trials deletes old try-it sign-ins.
backend.equbActions.addEnvironment('USER_POOL_ID', userPool.userPoolId);
backend.equbActions.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    // AdminGetUser: look up members' emails to notify them when a draw opens.
    // AdminDeleteUser: undo a try-it account made while the trial cap was being checked.
    actions: ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:ListUsers', 'cognito-idp:AdminGetUser', 'cognito-idp:AdminDeleteUser'],
    resources: [userPool.userPoolArn],
  }),
);
backend.equbActions.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['ses:SendEmail'], resources: ['*'] }),
);
backend.reminders.addEnvironment('USER_POOL_ID', userPool.userPoolId);
backend.reminders.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['cognito-idp:AdminGetUser'], resources: [userPool.userPoolArn] }),
);
backend.reminders.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['ses:SendEmail'], resources: ['*'] }),
);

backend.cleanupTrials.addEnvironment('USER_POOL_ID', userPool.userPoolId);
backend.cleanupTrials.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminDeleteUser'], resources: [userPool.userPoolArn] }),
);

// Amazon Textract reads receipts while Bedrock is unavailable to the account.
backend.readReceipt.resources.lambda.addToRolePolicy(new PolicyStatement({ actions: ['textract:AnalyzeExpense'], resources: ['*'] }));

// Amazon Nova on Bedrock: the inference profile, plus the model in every
// region the profile may route to.
const { account } = Stack.of(backend.readReceipt.resources.lambda);
backend.readReceipt.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [`arn:aws:bedrock:*:${account}:inference-profile/us.amazon.nova-*`, 'arn:aws:bedrock:*::foundation-model/amazon.nova-*'],
  }),
);
