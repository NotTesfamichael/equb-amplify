# Equb: a savings circle where nobody has to trust the organizer

*Submission article for "Amplify Your Ideas" (category: Social Good, `#social-good`).*

**Links**
- Live app: https://equb.kiyadur.com
- Code repository: https://github.com/NotTesfamichael/equb-amplify
- Demo video: _(add the public YouTube/Vimeo link before submitting)_

## The problem

Picture Hanna, who runs a twelve-person equb among the stallholders around her in Addis Ababa's
Merkato. Every Saturday she collects 1,000 birr from each of them, writes it in a notebook, and
once a month draws a name to decide who takes the pot. She is trusted, which is the only reason it
works, and also the whole problem: the group's savings depend on one person's notebook and one
person's draw. Hanna is who Equb is built for.

She is one of millions. Across Ethiopia people save through an **equb** (ዕቁብ): a group of friends,
traders or coworkers who each put in the same amount every week or month. Each round, one member
takes the whole pot, chosen by a draw, until everyone has had a turn. There is no bank, no interest
and no paperwork. It works because people trust each other, and it is how many small businesses in
Merkato get their first stock.

That trust is also where it breaks. The record lives in the organizer's paper notebook. Members
pay by Telebirr, CBE transfer or cash, and a payment that was made but never written down turns
into an argument. The draw happens in a room, or nowhere: if you weren't there, you take the
organizer's word for who won. When an organizer makes a mistake, or cheats, the group usually
falls apart, and the people who hadn't won yet lose the most.

A few equb apps already exist in Ethiopia, and they promise that draws are run "fairly." But a
promise is the one thing an equb has never been short of. What a member still cannot do is *check*.
That gap, between being told a draw was fair and being able to prove it, is the one thing Equb is
built to close.

## What Equb does

Equb keeps the notebook, but every member can see it, and it makes the draw something nobody can
rig, not even the organizer.

- **One shared ledger.** Members keep paying the way they always have. They log each payment with
  a photo of the receipt, and Amazon Textract reads the amount, reference and date so nobody types
  them. The organizer checks each receipt against what was claimed, and the whole
  group sees the same board: who paid, who is late, who has already won.
- **A live draw on everyone's phone.** When the organizer starts the draw, every member watches the
  same split-flap board shuffle and land on the same name, at the same moment.
- **A draw you can check yourself.** When a round opens, the server derives a secret seed and
  publishes only its fingerprint (a SHA-256 hash). The seed decides the winner, so the result is
  fixed before anyone can know it. After the draw the seed is revealed, and every member's browser
  re-computes both steps. Anyone, even someone who isn't signed in, can open the round's public
  proof page and check it again. Drawing before the agreed time needs every member to say yes in
  the app, so an organizer can't quietly move the draw.
- **The handover is recorded too.** The winner confirms "I received the pot", so the last step that
  used to be "trust me" is on the ledger as well.
- **It fits how people live.** Dates appear in both the Ethiopian and Gregorian calendars, draw times
  in Ethiopian clock hours, and the interface is in English with Amharic alongside. Reminders
  arrive by email the morning a payment is due, groups get a one-tap Telegram reminder, and the app
  installs on a phone and opens without a connection.

Anyone can try it in one click: "Try it as the organizer" creates a throwaway account that runs an
eight-person sample equb, ready to draw right away (the sample members can't vote, so try-it equbs
skip the everyone-agrees rule).

## How it is built on AWS Amplify Gen 2

Everything is defined in TypeScript in one repository.

- **Auth** (Amazon Cognito): email or Google sign-in, plus guest access through an identity pool for the
  public proof page and the try-it button.
- **Data** (AWS AppSync and Amazon DynamoDB): clients can only read, and only the equbs they belong
  to. Every write goes through custom mutations backed by one Lambda function that enforces the
  rules: only the organizer confirms payments, opens rounds and starts the draw; only the winner or
  the organizer confirms a payout. Real-time subscriptions push each change to every member.
- **Storage** (Amazon S3): receipt photos, each member writing only under their own path.
- **Functions**: `equb-actions` (every write, the draw, try-it accounts), `read-receipt` (Amazon
  Textract's AnalyzeExpense, with parsing for how Telebirr and Ethiopian banks print amounts and
  dates; the same function is ready to use Amazon Nova on Bedrock, with a forced tool call for
  structured output, once the account is allowed to call it), `reminders` (daily at 9:00 Addis Ababa time, through Amazon SES) and `cleanup-trials`
  (nightly, removes try-it accounts after a day).
- **Hosting**: Amplify Hosting is connected to GitHub, so every push to `main` deploys the backend
  and the site, on a custom domain.

The draw logic, the Ethiopian calendar and the ledger rules live in one shared folder that runs
both in the browser and in Lambda, so a rule exists in exactly one place, and the browser's check
is the same code the server used.

I built it with Claude Code and the Agent Toolkit for AWS's `aws-amplify` skill, which, among other
things, caught that the Amplify service role's trust policy should be limited to this account and
app.

## The moment it clicked

The draw was the hard part. I kept trying to make members *believe* the result, with logs, with the
organizer's sign-off, with a nicer animation, and none of it is proof: a log is just a longer
notebook. The idea that fixed it was to stop asking members to believe anyone. Before a round opens,
the server commits to a secret seed by publishing only its SHA-256 hash; the seed alone decides the
winner, so the outcome is locked before anyone could know it. After the draw the seed is revealed
and every phone recomputes the result from the same shared code. The organizer, the server, nobody
can move the winner after the hash is out. A promise of fairness became a thing you can check in a
browser with no account. That is the whole app in one idea, and everything else is in service of it.

A tip for anyone building on Amplify Gen 2: put the rules that must agree between client and server,
in my case the draw and the Ethiopian calendar, in one shared folder that runs in both the browser
and Lambda. The browser's check is then literally the same code the server ran, not a second
implementation that can drift.

## What it costs to run

At hackathon traffic, Equb costs almost nothing: Cognito, AppSync, DynamoDB, Lambda and S3 stay
within the AWS Free Tier, and reading one receipt with Textract costs one cent. (With Nova 2 Lite
it would cost about a tenth of a cent: about 2,000 input tokens at $0.33 per million and 250
output tokens at $2.75 per million.)

For a real community, say 100 equbs of 12 people paying weekly (1,200 members), at us-east-1 list
prices and without the free tier:

| Item | Assumption | Per month |
|---|---|---|
| Receipt reading (Textract) | 5,200 receipts at $0.01 | about $52 |
| AppSync | 5 minutes a day in the app per member, about 3.6 million requests | about $14 |
| DynamoDB on-demand | about 7 million reads, few writes | about $1 |
| Cognito | 1,200 monthly active users, within the 10,000 free | $0 |
| Lambda, S3, SES, Amplify Hosting | small volumes | about $3 |
| **Total** | | **about $70, or 6 cents per member** |

Receipt reading is most of the bill. Switching it to Nova 2 Lite, which the code already supports,
would bring the total to about $25, or 2 cents per member.

Equb only keeps the record; the money never passes through it. That is what keeps it cheap, and
it keeps it outside the rules that apply to holding people's money.

## What I'd change, and what's next

The thing I underestimated was receipt reading. I built it for Amazon Bedrock first and had to
pivot to Amazon Textract when model access was refused for this account, and if I started again I
would design that path to be swappable from day one rather than retrofit it, which is why the code
now tries Nova first on every read and falls back to Textract by itself. Next: SMS reminders for
members without email, Telebirr receipt formats tuned against real screenshots, and an Amharic-first
interface, which needs a native speaker's review before it ships.

For Hanna, the change is small and the whole point: she keeps her group exactly as it is, and the
one thing she could never give her members, a draw they can check for themselves, is now the thing
the app does best.
