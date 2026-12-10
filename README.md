# Equb · ዕቁብ

A shared ledger and a provably fair live draw for Ethiopian rotating savings groups (equb).
Members pay each other the way they already do (Telebirr, CBE, cash); the app keeps the record
every member can see, reads payment receipts with Amazon Textract (Amazon Nova on Bedrock once the account may call it), and runs a draw
that nobody, including the organizer, can rig. The look is **Board**: a painted Merkato shop sign
with a split-flap draw, on desktop and mobile. Installable, and opens without a connection.

Live: **https://equb.kiyadur.com**. Sign in with email or Google (`#/signin`, `#/signup`).
"Try it as the organizer" gives anyone a throwaway account with its own sample equb, no email
needed, and lets them run the draw at once. Add `?demo` for the offline demo.

What people can do:
- **Organizer:** start an equb, invite by code/link (Telegram, SMS), check each payment against its
  receipt, remind the group on Telegram, open rounds, run the live draw, mark the pot handed over,
  draw early only when every member agrees (try-it and offline demo equbs skip this),
  set an optional late fine per round, print the ledger (or save it as PDF) with signature lines, and
  put the draw on a TV or projector (`#/e/<id>/screen`: big board plus a QR code that sends phones
  in the room to the join link, the live draw, or the proof).
- **Member:** join (an invite link survives signing up with Google), log a payment with a receipt photo (read by Amazon Textract), watch the draw live,
  confirm "I received the pot", see what they've paid, what they'll receive and their odds this
  round, and a history of everything that happened in the equb.
- **Anyone:** open a draw's public proof page (`#/proof/<round id>`) and re-check it in their
  browser, signed in or not.
- **Everyone:** daily email reminders when a payment is due (9:00 Addis Ababa).

Built for the AWS "Amplify Your Ideas" hackathon (Dec 7 2026 to Jan 15 2027) on AWS Amplify Gen 2.

---

## 1. Run it now (demo mode, no AWS needed)

```bash
npm install
npm run dev        # http://localhost:5280
```

Without `amplify_outputs.json` (or with `?demo` in the URL) the app runs in **demo mode**: the
whole backend is simulated in the browser's localStorage with the same rules as the real one,
seeded with "Merkato Traders Equb" (12 members, round 5 of 12). Each tab signs in as its own
person, and tabs see each other's changes at once: open Almaz (organizer) in one window and any
member in another, start the draw, and both watch it live. Like a try-it equb, the offline demo
can draw before the scheduled time without every member agreeing. Receipt reading is the one thing
demo mode can't do (it needs AWS).

## 2. Checks

GitHub Actions (`.github/workflows/ci.yml`) runs all three on every push to `main` and on PRs.

```bash
npm test           # draw fairness, Ethiopian calendar, ledger rules (Vitest)
npm run typecheck  # web app + Amplify backend and functions
npm run build      # production build into dist/
```

## 3. Set up AWS from scratch

Everything below runs in **us-east-1** (N. Virginia).

### 3.1 AWS account and credentials

1. An AWS account that has finished **verification**. A brand-new account is held while AWS
   verifies it; until then some services refuse calls (Bedrock answers `Operation not allowed`, or
   in some regions `Your account is currently being verified`; CloudFront is also refused). If it
   lasts more than 2 hours, write to aws-verification@amazon.com or open a support case.
2. An IAM user (or SSO role) allowed to deploy: Amplify, CloudFormation, Cognito, AppSync,
   DynamoDB, S3, Lambda, IAM, Bedrock. `AdministratorAccess` is simplest for a sandbox.
3. Give the CLI its credentials. Either a profile (`aws configure --profile equb` then
   `export AWS_PROFILE=equb`), or for one shell:

   ```bash
   export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_REGION=us-east-1
   unset AWS_PROFILE AWS_SESSION_TOKEN
   aws sts get-caller-identity   # check it's the account you mean
   ```

   Never commit keys. `.gitignore` already excludes `.env*` and `amplify_outputs.json`.
4. First deploy in an account/region: the Amplify sandbox bootstraps CDK by itself (it offers to
   on the first run). If it doesn't, `npx cdk bootstrap aws://<account>/us-east-1`.

### 3.2 Receipt reading (Bedrock, with Textract in its place)

Receipts are read by **Amazon Nova 2 Lite** through the US cross-region inference profile
`us.amazon.nova-2-lite-v1:0` (`RECEIPT_MODEL_ID` / `BEDROCK_REGION` in
`amplify/functions/read-receipt/resource.ts`). Amazon models need no access request; the account
only has to be verified. Check from the CLI:

```bash
aws bedrock-runtime converse --region us-east-1 --model-id us.amazon.nova-2-lite-v1:0 \
  --messages '[{"role":"user","content":[{"text":"Say ok"}]}]' --inference-config maxTokens=5
```

**When Bedrock refuses** (this account: "We are unable to approve your request at this time", AWS
Support, 2026-12-04), the function reads the receipt with **Amazon Textract AnalyzeExpense**
instead (JPG/PNG; $0.01 a receipt; no access request needed), and `shared/receiptText.ts` turns its
fields and lines into the same result. Nova is still tried first on every read, so it takes over
by itself once access is granted.

If neither can read it the app still works: the member is told "We couldn't read this
receipt. Type the details below." and enters the fields by hand.

(The first version used Claude on Bedrock. Anthropic models are refused for accounts registered
in countries Anthropic doesn't serve, so the app switched to Nova.)

### 3.3 The draw secret

Draw seeds are derived from a secret that never leaves AWS. Set it once per sandbox, and once for
the hosted branch (see §3.5):

```bash
npx ampx sandbox secret set DRAW_SECRET    # paste a long random string, e.g. from: openssl rand -hex 32
```

### 3.4 Deploy the backend

```bash
npx ampx sandbox --once     # deploy once and exit (a few minutes the first time)
# or: npx ampx sandbox      # stay running and redeploy on every file change
```

This creates the CloudFormation stack `amplify-equb-<user>-sandbox-<hash>` (Cognito user pool,
AppSync API, DynamoDB tables, S3 bucket, two Lambda functions) and writes `amplify_outputs.json`.
The web app finds that file and switches to cloud mode by itself; restart `npm run dev`.

### 3.5 Host it (Amplify Hosting, deploys on every push)

The Amplify app `d2ctdiw2l8r0hc` is connected to the GitHub repo `NotTesfamichael/equb`, branch
`main`. **Every push to `main` deploys the backend and the web app**, following `amplify.yml`:
`npx ampx pipeline-deploy` (backend), then `npm run build` (web app, which picks up the
`amplify_outputs.json` the backend step just wrote). Watch builds in the Amplify console → equb →
main.

The hosted branch has **its own backend** (stack `amplify-d2ctdiw2l8r0hc-main-branch-…`, its own
user pool, tables and bucket), separate from your sandbox. Data and users don't move between them.

How it was set up (once):

```bash
APP=d2ctdiw2l8r0hc
# 1. A service role Amplify uses to deploy the backend
aws iam create-role --role-name equb-amplify-service --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"amplify.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam attach-role-policy --role-name equb-amplify-service \
  --policy-arn arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess
# 2. The draw secret for the branch (or Amplify console → Hosting → Secrets)
aws ssm put-parameter --name /amplify/$APP/main/DRAW_SECRET --type SecureString --value "$(openssl rand -hex 32)"
# 3. Connect the repo (a manually deployed branch has to be deleted first) and create the branch
aws amplify update-app --app-id $APP --repository https://github.com/NotTesfamichael/equb \
  --access-token "$(gh auth token)" --iam-service-role-arn arn:aws:iam::<account>:role/equb-amplify-service
aws amplify create-branch --app-id $APP --branch-name main --stage PRODUCTION --enable-auto-build
aws amplify start-job --app-id $APP --branch-name main --job-type RELEASE   # first build
```

**Custom domain:** `equb.kiyadur.com`, set with
`aws amplify create-domain-association --app-id $APP --domain-name kiyadur.com --sub-domain-settings prefix=equb,branchName=main`.
kiyadur.com's DNS is on Cloudflare, so the two CNAMEs Amplify asks for (`get-domain-association`
shows them: one `_….kiyadur.com` → `….acm-validations.aws` for the certificate, and `equb` →
`….cloudfront.net`) were added there by hand, **DNS only (grey cloud)**: proxied records break
the certificate check. `https://main.d2ctdiw2l8r0hc.amplifyapp.com` still works too.

**Showcase draw:** if the build has `VITE_SHOWCASE_ROUND=<round id>` (Amplify app environment
variables), the sign-in page links to that round's public proof, so a visitor can check a real draw
without an account. The round belongs to a try-it account whose email was changed to
`showcase@demo.equb.app`, which the nightly cleanup leaves alone (it only removes `try-…`
addresses).

### 3.6 Reminder emails (SES)

The `reminders` function runs daily at 9:00 Africa/Addis_Ababa (EventBridge Scheduler). For each
open round due in 2 days, due today, or late (1, 4, 7… days), it emails members with no payment
logged, from `REMINDER_FROM` in `amplify/functions/reminders/resource.ts`
(`Equb <no-reply@kiyadur.com>`; the domain is verified in SES us-east-1, which has production
access). Empty `REMINDER_FROM` = log only. Try-it accounts (`@demo.equb.app`) are never emailed.
Run it by hand: `aws lambda invoke --function-name <…reminders…> --payload '{}' out.json`.

**Try-it accounts** (`@demo.equb.app`, made by "Try it as the organizer") are capped at 200 at a
time (`TRIAL` in `shared/model.ts`; past it the button says to try again tomorrow) and deleted
with the sample equbs they organize by `cleanup-trials`, nightly at 3:00 Addis Ababa, once older
than 24 hours. To clear all of them now (e.g. before recording a demo):
`aws lambda invoke --function-name <…cleanuptrials…> --cli-binary-format raw-in-base64-out --payload '{"maxAgeHours":0}' out.json`.

### 3.7 Sign-in emails

Sign-up and password-reset codes are sent through **Amazon SES** as `Equb <no-reply@kiyadur.com>`
(the user pool's `emailConfiguration` in `amplify/backend.ts`, `DEVELOPER` sending with the
verified kiyadur.com identity). Without it Cognito's built-in sender is used:
`no-reply@verificationemail.com`, often spam, about 50 emails a day for the whole app.

**Google sign-in** (`externalProviders.google` in `amplify/auth/resource.ts`) needs the secrets
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (`npx ampx sandbox secret set …`, or Amplify console
→ Hosting → Secrets for the branch), the app's origins in `callbackUrls`/`logoutUrls`, and in the
Google Cloud console the Authorized redirect URI
`https://<cognito domain>/oauth2/idpresponse` (the domain is `oauth.domain` in
`amplify_outputs.json`) plus a finished consent screen. In the app,
`import 'aws-amplify/auth/enable-oauth-listener'` must load at startup (`src/store/index.ts`), or
the code exchange never runs and sign-in falls back to the landing page. Google returns to `/`,
dropping the `#/join/CODE` part of an invite link, so the sign-in page remembers the code for 30
minutes and the app goes on to the join page once signed in.

Test users can be made without any email:

```bash
POOL=<user pool id from amplify_outputs.json>
aws cognito-idp admin-create-user --user-pool-id $POOL --username someone@example.com \
  --user-attributes Name=email,Value=someone@example.com Name=email_verified,Value=true \
  --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username someone@example.com \
  --password '<password>' --permanent
```

### 3.8 Where to look in the AWS console (us-east-1)

| What | Console |
|---|---|
| Hosted site, builds, domain | Amplify → **equb** → main |
| Backend stack | CloudFormation → `amplify-d2ctdiw2l8r0hc-main-branch-…` (hosted), `amplify-equb-…-sandbox-…` (sandbox) |
| Users | Cognito → User pools → `amplify-…` (Users tab) |
| Data (equbs, members, rounds, payments) | DynamoDB → Tables → `Equb-…`, `Member-…`, `Round-…`, `Contribution-…` → Explore items |
| API, try queries | AppSync → the `amplifyData` API → Queries |
| Function logs | CloudWatch → Log groups → `/aws/lambda/amplify-equb-…equbactions…` / `…readreceipt…` |
| Receipt images | S3 → `amplify-equb-…-equbreceiptsbucket…` → `receipts/` |
| Model | Bedrock → Model catalog → Amazon Nova 2 Lite (not yet allowed); Textract in its place |

### 3.9 Tear down

```bash
npx ampx sandbox delete                         # sandbox backend and all its data
aws amplify delete-app --app-id d2ctdiw2l8r0hc  # hosted site, its branch backend and domain
# then the two CNAMEs in Cloudflare, and the equb-amplify-service role
```

## 4. How it works

| Piece | Amplify Gen 2 | Notes |
|---|---|---|
| Sign-in | Auth (Cognito, email or Google) | Separate sign-in and sign-up pages. Who is signed in is read from the ID token (`cognitoUserPoolsTokenProvider`), not `fetchAuthSession()`, which would fetch AWS credentials first. |
| Equbs, members, rounds, payments | Data (AppSync + DynamoDB) | Read-only to clients, and only to that equb's members (`memberIds`, `allow.ownersDefinedIn`). Live updates through subscriptions, plus a re-read every 15s and on tab focus in case one is missed. |
| Every write | `equb-actions` function | Custom mutations `startEqub`, `joinEqub`, `openRound`, `approveEarlyDraw`, `runDraw`, `logContribution`, `reviewContribution`, `confirmPayout`. Checks who is asking: only the organizer confirms payments, opens rounds and runs the draw; only the winner or organizer confirms a payout. A draw before the scheduled time (Addis Ababa time) needs every member's `approveEarlyDraw` first, except for a try-it organizer, whose other members are sample seats. 1024 MB, for a faster start and quicker actions. |
| Public draw proof, try-it accounts | `equb-actions`, guest access (Cognito identity pool) | `drawProof` returns one round's commitment, seed (after the draw only), eligible members as "First L." and the winner. `tryDemo` creates a Cognito user (admin API, no email) organizing a seeded 8-member equb in round 3. |
| Reminders | `reminders` function, scheduled | Reads open rounds, looks up emails in Cognito, sends through SES. |
| Speed | `src/store/cloud.ts` | AWS credentials are fetched once per page load (`warmSession`) and shared by every request. Equbs are kept on the device and shown at once, then refreshed (`fromCache` stops a past draw replaying); the list prefetches the first six. Pages show skeletons while loading (`components/Skeleton.tsx`). |
| Offline | `public/sw.js`, `manifest.webmanifest` | Pages network-first, built assets and fonts cache-first; API calls never cached. |
| Receipt images | Storage (S3) | `receipts/<identity>/<uuid>`, 5 MB, images only |
| Reading receipts | `read-receipt` function: Amazon Nova on Bedrock, else Amazon Textract | Textract AnalyzeExpense + `shared/receiptText.ts` while Bedrock is refused. Nova: Converse API with a forced `record_receipt` tool call for structured output (amount, reference, date, payer, payee, method, confidence, notes). The member always reviews it before saving; the organizer sees how the payment compares with the receipt. |

**The fair draw** (`shared/draw.ts`): when a round opens, the server derives a secret seed
(HMAC-SHA256 of the round id with `DRAW_SECRET`) and publishes only `sha256(seed)`. At the draw it
reveals the seed; the winner is `sha256(seed|equb|round|sorted eligible ids)`'s first 64 bits
modulo the number still in the draw. Every member's browser re-checks both steps on the Draw page.

**Ethiopian calendar and clock** (`shared/ethiopian.ts`): dates are shown in both calendars and
draw times in Ethiopian clock hours.

Shared code in `shared/` (draw, Ethiopian calendar, ledger rules) runs in both the browser and the
Lambda functions, so a rule exists in exactly one place.

## 5. Running cost

At hackathon/demo traffic this stays inside the AWS Free Tier, so effectively **$0 a month**:
Cognito (first 10,000 monthly active users free), AppSync, DynamoDB on-demand, Lambda and S3 all
stay within free limits. Receipt reading costs $0.01 per receipt with Textract (about $0.001 with Nova 2 Lite). See
`docs/ARTICLE.md` for a 1,200-member estimate (about $70 a month). Amplify Hosting is free up to its build and serving limits.

## 6. Layout

```
amplify/       backend: auth, data schema, storage, functions (equb-actions, read-receipt, reminders, cleanup-trials), backend.ts (IAM)
.agents/skills/aws-amplify/   the Agent Toolkit for AWS `aws-amplify` skill (symlinked into .claude/skills for Claude Code)
docs/          submission article and video script
shared/        draw, Ethiopian calendar, ledger rules (browser + Lambda)
src/store/     Store interface; demo.ts (localStorage) and cloud.ts (Amplify)
src/pages/     Home, Ledger, Pay, Draw, Members, sign-in (landing), equb list, join, public proof
src/themes/    board.tsx: round dots, ledger board, split-flap draw
src/styles/    base.css, board.css
test/          Vitest tests; amplify-env-shim/ stands in for $amplify/env/* during typecheck
```
