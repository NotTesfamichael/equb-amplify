import { a, defineData, type ClientSchema } from '@aws-amplify/backend';
import { equbActions } from '../functions/equb-actions/resource';
import { readReceipt } from '../functions/read-receipt/resource';
import { reminders } from '../functions/reminders/resource';
import { cleanupTrials } from '../functions/cleanup-trials/resource';

// Every model is read-only to people, and only to the members of that equb
// (`memberIds`, owner identities "sub::username"). All writes go through the
// equb-actions function, which checks who is asking and enforces the rules
// (only the organizer confirms payments or runs the draw, the draw uses a
// committed seed, nobody wins twice).
const schema = a
  .schema({
    Frequency: a.enum(['weekly', 'biweekly', 'monthly']),
    EqubStatus: a.enum(['forming', 'running', 'finished']),
    RoundStatus: a.enum(['open', 'drawn']),
    PayMethod: a.enum(['telebirr', 'cbe', 'cash', 'other']),
    ContributionStatus: a.enum(['pending', 'confirmed', 'rejected']),

    Equb: a
      .model({
        name: a.string().required(),
        amount: a.integer().required(),
        frequency: a.ref('Frequency').required(),
        startDate: a.date().required(),
        drawHour: a.integer().required(),
        inviteCode: a.string().required(),
        organizerId: a.string().required(),
        status: a.ref('EqubStatus').required(),
        lateFine: a.integer(),
        payTo: a.string(),
        memberIds: a.string().array().required(),
      })
      .secondaryIndexes((index) => [index('inviteCode')])
      .authorization((allow) => [allow.ownersDefinedIn('memberIds').to(['read'])]),

    Member: a
      .model({
        equbId: a.id().required(),
        userId: a.string().required(),
        displayName: a.string().required(),
        phone: a.string(),
        position: a.integer().required(),
        joinedAt: a.datetime().required(),
        memberIds: a.string().array().required(),
      })
      .secondaryIndexes((index) => [index('equbId'), index('userId')])
      .authorization((allow) => [allow.ownersDefinedIn('memberIds').to(['read'])]),

    Round: a
      .model({
        equbId: a.id().required(),
        number: a.integer().required(),
        dueDate: a.date().required(),
        status: a.ref('RoundStatus').required(),
        commitment: a.string().required(),
        prevHash: a.string(),
        seed: a.string(),
        eligibleIds: a.string().array().required(),
        winnerMemberId: a.string(),
        drawnAt: a.datetime(),
        // The winner (or the organizer for them) confirms the pot was handed over.
        payoutConfirmedAt: a.datetime(),
        payoutConfirmedBy: a.string(),
        payoutReceiptKey: a.string(),
        // Member ids who agreed to draw this round before its scheduled time.
        earlyDrawVotes: a.string().array(),
        memberIds: a.string().array().required(),
      })
      .secondaryIndexes((index) => [index('equbId')])
      .authorization((allow) => [allow.ownersDefinedIn('memberIds').to(['read'])]),

    // The shared board: short notes any member can post for everyone to read.
    Note: a
      .model({
        equbId: a.id().required(),
        memberId: a.id().required(),
        text: a.string().required(),
        memberIds: a.string().array().required(),
      })
      .secondaryIndexes((index) => [index('equbId')])
      .authorization((allow) => [allow.ownersDefinedIn('memberIds').to(['read'])]),

    Contribution: a
      .model({
        equbId: a.id().required(),
        roundId: a.id().required(),
        memberId: a.id().required(),
        amount: a.float().required(),
        method: a.ref('PayMethod').required(),
        reference: a.string(),
        paidOn: a.date().required(),
        receiptKey: a.string(),
        aiRead: a.json(),
        status: a.ref('ContributionStatus').required(),
        reviewedAt: a.datetime(),
        note: a.string(),
        memberIds: a.string().array().required(),
      })
      .secondaryIndexes((index) => [index('equbId')])
      .authorization((allow) => [allow.ownersDefinedIn('memberIds').to(['read'])]),

    // ---- custom operations (all run in equb-actions) ----
    startEqub: a
      .mutation()
      .arguments({
        name: a.string().required(),
        amount: a.integer().required(),
        frequency: a.string().required(),
        startDate: a.string().required(),
        drawHour: a.integer().required(),
        lateFine: a.integer(),
        displayName: a.string().required(),
        phone: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    joinEqub: a
      .mutation()
      .arguments({ inviteCode: a.string().required(), displayName: a.string().required(), phone: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    logContribution: a
      .mutation()
      .arguments({
        equbId: a.id().required(),
        roundId: a.id().required(),
        amount: a.float().required(),
        method: a.string().required(),
        reference: a.string(),
        paidOn: a.string().required(),
        receiptKey: a.string(),
        aiRead: a.json(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    reviewContribution: a
      .mutation()
      .arguments({ contributionId: a.id().required(), decision: a.string().required(), note: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    openRound: a
      .mutation()
      .arguments({ equbId: a.id().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    runDraw: a
      .mutation()
      .arguments({ roundId: a.id().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    approveEarlyDraw: a
      .mutation()
      .arguments({ roundId: a.id().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),
    confirmPayout: a
      .mutation()
      .arguments({ roundId: a.id().required(), receiptKey: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    postNote: a
      .mutation()
      .arguments({ equbId: a.id().required(), text: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    setPayTo: a
      .mutation()
      .arguments({ equbId: a.id().required(), payTo: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(equbActions)),

    // Public: anyone with the link can check a draw, signed in or not.
    drawProof: a
      .query()
      .arguments({ roundId: a.id().required() })
      .returns(a.json())
      .authorization((allow) => [allow.guest(), allow.authenticated('identityPool')])
      .handler(a.handler.function(equbActions)),

    // Public: makes a throwaway account with its own sample equb, for judges
    // and visitors who shouldn't have to wait for a sign-up email.
    tryDemo: a
      .mutation()
      .returns(a.json())
      .authorization((allow) => [allow.guest()])
      .handler(a.handler.function(equbActions)),

    readReceipt: a
      .mutation()
      .arguments({ receiptKey: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(readReceipt)),
  })
  .authorization((allow) => [allow.resource(equbActions), allow.resource(reminders).to(['query']), allow.resource(cleanupTrials)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
});
