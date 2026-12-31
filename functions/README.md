# Claude connector (MCP server)

This folder is a small server that lets Claude read and update your tracker
data straight from a chat: "log tonight's session on M42, 36 x 300s Ha",
"what's left on the Heart Nebula?", "mark M31 complete". It speaks MCP (Model
Context Protocol), the standard Claude uses to talk to outside tools, and runs
as one Firebase Cloud Function in the same Firebase project as the app. It
writes to the same Firestore data, so the app picks every change up through
its normal sync.

## What Claude can do

| Tool | What it does |
| - | - |
| `list_projects` | Projects with status, goal, captured and planned hours, nights captured |
| `get_project` | One project in full: sessions, gear, frame batches, hours by filter |
| `get_evening` | Every target on one date, as one running order of frame batches |
| `list_gear` | Your cameras, telescopes, mounts, filters and locations |
| `create_project` | A new project, in Planning |
| `update_project` | Change details or status |
| `add_session` | A new night under a project |
| `update_session` | Change a night, including its status and the order its batches are shot in |
| `set_evening_order` | The order a whole evening is shot in, across targets |
| `add_frames` | Frame batches for a night |
| `update_frames` | Change frame batches in one night |

There are **no delete tools**: deleting stays in the app, so a misunderstanding
in chat can't remove anything.

The app's rules apply exactly as in the app, using the same code
(`src/lib/statusRules.ts`, `src/lib/gear.ts`, `src/lib/flatDarks.ts`,
`src/lib/captureOrder.ts`):
a session's status moves its batches, a session or project advances only once
all its children have, a project can't be set ahead of its least-advanced
session, filters lock once a session leaves Planning, a new session copies its
gear (from the project's latest session unless Claude picks other gear), a new
batch starts at its session's status with the camera's gain, every new flat
gets a flat dark, and integration time counts captured Light frames only.

## How it's locked to you

Claude connects with OAuth, the same "Connect" flow as any other connector.
This server is its own tiny sign-in service: when you click Connect, it shows
one page asking for **your connector passphrase**. Only then does Claude get a
token, which lasts an hour and is renewed automatically for up to 90 days.

- The server only ever reads and writes `users/<OWNER_UID>/...`: your data.
- Only Claude's own callback addresses (claude.ai, claude.com, and Claude Code
  on your own computer) can receive a sign-in code.
- Nothing is stored: tokens are signed with your two secrets. **Changing
  either secret disconnects every Claude connection at once.**
- A wrong passphrase gets a deliberate delay, to slow down guessing. Use a
  passphrase of 4+ random words that you don't use anywhere else.

## One-time setup

You need the Firebase CLI (`npm install -g firebase-tools`, then
`firebase login`), as for publishing the security rules.

1. **Upgrade to the Blaze plan.** Firebase console > your project > Upgrade
   (bottom left). Cloud Functions require it. It's pay-as-you-go, but the free
   monthly allowance (2 million calls) is far beyond what this uses, so expect
   $0. Set a budget alert while you're there (e.g. $1): Google Cloud console >
   Billing > Budgets & alerts.
2. **Find your user id.** Firebase console > Authentication > Users > copy the
   **User UID** of your Google account.
3. **Set the two secrets** (from the repo folder; each command prompts you to
   paste the value):
   ```bash
   firebase functions:secrets:set MCP_PASSPHRASE --project <your-project-id>
   # your passphrase: at least 12 characters, 4+ random words is ideal

   openssl rand -hex 32   # copy what this prints
   firebase functions:secrets:set MCP_SIGNING_SECRET --project <your-project-id>
   # paste the random value (at least 32 characters)
   ```
4. **Deploy:**
   ```bash
   npm --prefix functions install
   firebase deploy --only functions --project <your-project-id>
   ```
   The first time, it asks for `OWNER_UID` (paste the User UID from step 2)
   and `TIME_ZONE` (press Enter for America/New_York), may ask to turn on a
   few Google Cloud services (say yes), and asks how long to keep old build
   images (the default is fine). At the end it prints a **Function URL**
   ending in `.a.run.app`.
5. **Add it to Claude.** Claude > Settings > Connectors > **Add custom
   connector**. Name it "Astro Project Tracker" and paste the Function URL
   **with `/mcp` added to the end**, e.g.
   `https://mcp-abc123xyz-uc.a.run.app/mcp`. Click **Connect**, enter your
   passphrase, click **Allow**.

Use the `.a.run.app` URL, not a `cloudfunctions.net` one: the sign-in pages
must sit at the root of the address.

Pushing to `main` deploys the app, **not** this server. After changing
anything in `functions/` or the shared `src/lib` rules it uses, run step 4's
deploy again.

## Disconnecting

Remove the connector in Claude > Settings > Connectors. To cut off every
connection everywhere, set a new passphrase (step 3) and deploy again (step 4).

## Testing

`npm run test:mcp` (from the repo root, after `npm --prefix functions install`)
runs the connector's tests against the local Firestore emulator: the status,
gear and frame rules of every change, the whole sign-in flow over HTTP, and
calling the tools with a real MCP client.

To try it by hand, put test values in `functions/.secret.local`
(`MCP_PASSPHRASE=...` and `MCP_SIGNING_SECRET=...`) and
`functions/.env.local` (`OWNER_UID=...`), then
`firebase emulators:start --only auth,functions,firestore`. Those files are
git-ignored.

## Limits

- Claude needs a connection, so this can't help at the telescope with no
  signal. The app still works offline as always.
- If you change something in the app while offline and Claude changes the
  same thing, whichever change reaches Firestore last wins.
- A sign-in code can be reused for its 5-minute life, but only by whoever
  holds the secret PKCE verifier that Claude generated, so that is safe.
