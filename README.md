# Astro Project Tracker

A project tracker for astrophotography: plan projects, log imaging sessions
across multiple nights/locations/filters, and see integration-time totals per
target. Built as an installable web app (PWA) so it works on your phone or in
a browser, **online or off**, and syncs across every device you sign into.

## Why this shape

- **PWA, not native apps.** One React codebase, installable to your phone's
  home screen and usable in any desktop browser. No app store fees.
- **Offline-first, with real sync.** Data lives in Firestore's local
  persistent cache (backed by IndexedDB) and syncs automatically once you're
  back online. It works standing at the telescope with zero signal, and the
  same data shows up on your other devices without you doing anything.
- **One sign-in, one free Firebase project.** Sync needs to know whose data
  it's syncing, so there's a one-time "Sign in with Google" step per device.
  Firebase's free tier (1 GiB storage, 50K reads/20K writes per day) is far
  more than one person's astrophotography log will ever use - see
  **Setting up your own Firebase project** below.
- **Free hosting.** Deploys to GitHub Pages via GitHub Actions — `$0/month`.

## What's tracked today

The data model mirrors an existing AppSheet app tracking the same projects,
so the two can be reconciled or synced later without another reshape:

- **Projects** — a target (e.g. "M31 - Andromeda Galaxy"), goal
  hours, and a status (see **Status** below). A project has no equipment of its own - that belongs to each
  session. Two free-text fields, each kept exactly as pasted:
  - **Target info** — the framing every session shoots, pasted from the
    ASIAIR target export (`Name,RA,DEC,Angle`). It shows on the project and on
    each of its sessions. Use the export rather than a session log: the export
    gives J2000 coordinates (what catalogs and AstroBin use) and always has the
    angle, while the log gives today's (JNow) coordinates and only mentions the
    angle when the rotator turns.
  - **Inspiration** — images that inspired the project, e.g. the text AstroBin
    gives you for an image. Links in it are clickable.

  On the project page, long Target info or Inspiration text scrolls inside its
  card instead of stretching the page.

  A project can also carry an **AstroBin link** to the finished image. Only
  full `http(s)://` addresses are accepted. Once set, it shows as **View on
  AstroBin** on the project page and next to the project in Complete lists.

  Projects made before these fields existed had a single **Notes** field. Its
  text shows under Inspiration, and moves there for good the next time the
  project is saved. Nothing is deleted.
- **Sessions** — one entry per night/outing, under a project: date,
  location, the equipment used (mount, telescope, camera and filters), a file path (where that night's raw files live), notes, and its
  own status.
- **Frames** — under a session, one record per batch of subs of the same
  type/filter/settings: frame type (Light/Dark/Flat/Flat Dark/Bias), filter,
  count, exposure length, gain, offset, temperature, binning, a file path,
  and its own status (a new batch starts at its session's status). Deleting a project deletes all of its sessions
  and frames with it.
- **Deleting several at once** — the Sessions table on a project and the
  Frames table on a session each have a **Select** button. It adds a checkbox
  to each row (tapping a row ticks it), a select-all box, and **Delete
  selected**, which asks first and says how many go. Deleting sessions takes
  their frame batches and logs with them. On the session page, only the
  batches the current Type/Filter view shows can be deleted. Afterwards
  statuses roll up as they do after a single delete (only ever forward).
- **Cameras / Telescopes / Mounts / Filters / Locations** — manage your own
  gear, filter list, and imaging locations under Settings, so session
  setup is just picking from them. See **Gear and history** below for
  what happens when you sell or replace something. A camera can also carry its
  manufacturer-published default/optimal gain, prefilled for known catalog
  models, which then prefills new frame batches under that project.
- Automatic **integration-time totals** (Light frames only — calibration
  frames don't count), overall and broken down by filter, per project, per
  session, and on the dashboard and project page - where each active
  project also shows days since its last capture and a progress bar toward
  its goal hours (again, Light frames only), so you can see what's stalled
  and what's close to done at a glance.

## Projects on the dashboard and Projects page

Projects are shown in three groups, each with only what it needs:

- **Active** (Capturing, Transferring or Processing) - the full card: days
  since last capture, captured vs. planned time, and the pipeline progress
  bar. The dashboard's "Active projects" count means these.
- **Planning** - just the name, A-Z on the dashboard. Nothing's captured yet,
  so there's no progress to show.
- **Complete** - final stats on one line: total integration time (Light
  frames only) and nights captured (separate session dates up to today), plus
  an AstroBin button when the project has a link. The dashboard shows the 5
  most recently updated, with **See all** opening the Projects page on
  Complete.

The **Projects** page has the same groups, plus buttons to show All, Active,
Planning or Complete, and a **Sort by** menu: Recently updated (the default),
Name A-Z (M8 before M31), Most integration time, or Most recent capture. The
choice is kept in the page address, so Back returns to the same view.

## Status

Projects, sessions and frame batches share one status, in pipeline order:
**Planning → Capturing → Transferring → Processing → Complete**.

- **Down:** changing a session's status updates its frame batches. Moving
  forward brings batches that are behind up to the new status (ones already
  ahead are left alone); moving backward pulls back any batch that's further
  along. You can change a session's status straight from the dropdown on its
  page, without opening the edit form; the same rules apply.
- **Up:** a session advances by itself once *every* one of its batches has
  reached the next stage, and a project once *every* session has. This only
  ever moves forward, so a session you leave as Planning (say, clouded out)
  holds its project where it is. You can set a project's status by hand as far
  as its most-advanced session (one night captured lets it move to Capturing
  while later nights are still planned), but not past it.

## Gear and history

Selling or replacing gear must never rewrite your past work, so:

- **Retire, don't delete.** In Settings, the archive button on a camera,
  telescope, mount or filter *retires* it: it disappears from every picker
  (and from auto-matching on log import) but stays on record. Retired gear
  sits behind a "Show retired" toggle and can be restored. The delete button
  only appears for gear that nothing uses.
- **Every session owns its equipment.** A session stores the mount,
  telescope, camera and filters used that night, copied in when the session
  is saved, so a project can use a different rig from one night to the next.
  New sessions start from the project's most recent session; Copy session
  starts from the source session. Frame batches draw on their session:
  the filter picker offers that session's filters and a new batch's gain
  defaults from the session's camera. Each frame batch also stores its
  filter's name. Renaming or editing a catalog entry later doesn't change
  what an old session says it used, and gear a session already uses stays
  selectable (marked "retired") when you edit it.
- **Filters lock once a session leaves Planning.** While a session is Planning you can change
  its filters; batches on a filter you remove move to a replacement you pick
  (swapping S for H in a copied session pairs them automatically). Once the
  session moves past Planning its filters are fixed - set it back to Planning
  to change them.

## Tonight, at a glance

The dashboard opens with a **Tonight** card: if a session is already dated
for today, it links straight to it (or lists all of them, with a link to the
evening's order, if more than one project is imaging tonight). After midnight
it stays on the evening in progress until noon; if nothing's planned yet, it offers a quick
project picker to start one. Below that, an **Upcoming sessions** list
shows every session dated today or later across all projects, soonest
first - so a night you already planned next week doesn't get lost in a
single project's session list.

## Running it locally

Needs a `.env.local` with Firebase config first - see **Setting up your own
Firebase project** below, or **Testing sync locally** to run against the
local emulator instead of a real project.

```bash
npm install
npm run dev       # dev server at http://localhost:5173
npm run build     # production build to dist/
npm run preview   # serve the production build locally
```

## Setting up your own Firebase project

This app needs a Firebase project to sync through - a one-time setup, done
in your own Google account:

1. Go to the [Firebase console](https://console.firebase.google.com/) →
   **Add project** → give it any name (e.g. "astro-project-tracker") →
   you can decline Google Analytics, it's not needed.
2. **Build → Firestore Database → Create database** → start in
   **production mode** (the rules in `firestore.rules`, already in this
   repo, lock every document to its owner - see below for how to publish
   them) → pick any region close to you.
3. **Build → Authentication → Get started → Sign-in method → Google** →
   enable it.
4. **Project settings** (gear icon) → scroll to **Your apps** → click the
   web icon (`</>`) → register an app (any nickname, no hosting needed) →
   copy the `firebaseConfig` values shown.
5. Set those values as **GitHub Actions repository secrets**
   (repo → Settings → Secrets and variables → Actions → New repository
   secret), one per line in `.env.example`: `VITE_FIREBASE_API_KEY`,
   `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`,
   `VITE_FIREBASE_APP_ID`. The deploy workflow reads these at build time.
6. Publish the security rules so only you can read/write your data: install
   the Firebase CLI (`npm install -g firebase-tools`), run `firebase login`,
   then from this repo run `firebase deploy --only firestore:rules --project
   <your-project-id>`.
7. For local development, copy `.env.example` to `.env.local` and fill in
   the same values (leave `VITE_USE_FIREBASE_EMULATOR=false` unless you're
   running `firebase emulators:start` for testing).

None of these config values are secret - Firestore access is controlled by
`firestore.rules`, not by hiding them - but they're still cleaner to manage
as secrets/env vars than hardcoded in source.

## Deploying (GitHub Pages, free)

A workflow at `.github/workflows/deploy.yml` builds and deploys `main` to
GitHub Pages automatically. One-time setup in the repo on GitHub:
**Settings → Pages → Source → GitHub Actions**. After that, every push to
`main` publishes to `https://<your-username>.github.io/AstroProjectTracker/`.

Install it on your phone from that URL: open it in the browser and choose
"Add to Home Screen" (iOS Safari) or "Install app" (Android Chrome). It then
launches full-screen and works offline.

## Session log files

A session's page has a **Log files** card where you can upload the
`Autorun_Log_*.txt` file ASIAIR writes during a session - typically after the
session is over. The file is stored exactly as uploaded (gzipped, then kept
in Firestore alongside your other data, so it syncs and works offline) and can
be downloaded or removed from the same card. A session can hold several logs.

Uploading a log does **not** read it or change anything: frame batches,
counts and temperatures are entered by hand (or from a sample FITS file or
filename, below). Logs are kept so they can be put to use later. Each log must
compress to under about 900 KB, which is far more than a night's log needs;
a larger file is rejected with a message. Deleting a session or project
deletes its logs. Copying a session does not copy them.

The old log parser (`src/lib/asiairLogParser.ts`) is no longer wired into the
app but is left in place for that later use.

## Loading a frame batch from a FITS file

When adding or editing a frame batch, **"Load from a sample FITS file"**
reads frame type, exposure, binning, gain, filter, and temperature straight
out of an actual captured `.fit` file's own header - not just its filename.
Runs entirely client-side (a FITS header is plain ASCII, parsed by hand, no
imaging library needed) and is more reliable than filename parsing for
temperature specifically: FITS's `CCD-TEMP` keyword is unambiguously
Celsius by convention, where ASIAIR's own filename convention labels its
temperature field "F" even though it's actually Celsius. Only the batch's
count still needs entering by hand, since a header describes one frame, not
a batch.

## Duplicating sessions and frame batches

Most nights on the same target reuse the same location, file path, and frame
settings - only the light frame counts (and sometimes which filter) tend to
change. Two shortcuts avoid re-entering everything by hand:

- **Duplicate session** (on a session's page) clones that session - location,
  file path, notes, and every frame batch - into a brand new session dated
  today, so you only need to adjust the date and any counts that changed.
- **Also create identical batches for...** (when adding or editing a frame
  batch) copies everything about that batch - exposure, binning, gain,
  temperature - into a new batch per filter you check, for mono imaging
  through a filter set like S/Ha/OIII where only the filter (and maybe the
  count) differs between batches.
- **Also create a matching flat frame batch** (when adding or editing a
  Light frame batch) creates a Flat batch through the same filter and at
  the same temperature, with its own count and exposure - flats are always
  shot at a different (usually much shorter, often auto-exposure)
  exposure than the lights they calibrate.

## Capture order

Each session's frame batches are numbered in the order they're shot, and the
session page lists them that way by default. Tap **Reorder** to move a batch
earlier or later. Any type can go anywhere, so flats and flat darks can come
before the lights.

- New batches go at the end. Flats added together come first, then all their
  flat darks.
- Shooting a filter in two separate stretches of the night takes two batches.
- Copying a session keeps its order.
- Sessions from before the order was saved are listed by type, then filter,
  until you reorder them (or Claude does, through the connector).
- On a night with several targets, the order also runs across them: see below.

## The whole evening

Each session is one target, so a night with several is several sessions. The
evening page puts them together: every frame batch from every target on a date,
in one running order, with a heading each time the target changes. Open it from
the dashboard's Tonight card, or from any session that shares its date with
another. Tap **Reorder** to move a batch, including in between another target's
(lights for two targets, then flats for both). The arrows on a heading move all
the batches under it at once.

- It's the same saved order as the session pages, so a change in one shows in
  the other. Reordering on a session page only trades that session's own places.
- Until an evening has been put in order, its targets are listed one after
  another. The first move numbers the whole evening.
- New batches, copied sessions and sessions moved to a new date go at the end of
  that evening.

## Sorting and filtering frames

A session's frame batch list can get long fast (a light batch per filter,
plus darks/flats/bias). The Type and Filter dropdowns above it narrow the
list down, and Sort by reorders it by capture order (the default), by frame type, by filter (in the same
S/Ha/OIII/L/R/G/B convention used everywhere else), or by most recently
added.

## Target autocomplete

The project "target" field suggests matches as you type, from a small
offline catalog (the full Messier catalog plus ~50 popular NGC/IC/Sharpless
astrophotography targets) bundled with the app - not a live API call. That's
deliberate: a public astronomy name-lookup API (like the one a similar
open-source project uses) generally requires an API key, and a client-only
app like this one has no backend to hide that key behind - embedding it in
the browser bundle would expose it to anyone who opens dev tools. The
catalog is just a starting point, not a constraint - the field stays plain
free text for anything not listed.

The camera description field in Settings works the same way: type or pick a
known model (e.g. "ASI2600MM") and its sensor size, pixel size, and
resolution fill in automatically from a small bundled catalog of common
astrophotography cameras. Same reasoning - offline, free, and every field
stays editable since the catalog won't have every camera.

## Importing a project plan

**Projects > Import plan** turns an idea from an AI chat into a project you
can come back to later. It is a copy-and-paste flow, so it works offline and
needs no API key:

1. Give your AI a target or an AstroBin link, using one of the two copy
   buttons. **Copy astrobin-extractor command** is for ChatGPT with the
   `astrobin-extractor` skill. **Copy full prompt (any AI)** spells the format
   out for any other AI. The answer is a small JSON plan: target, goal hours,
   equipment names, the image's centre and field of view (if known), and a
   list of filters with number of subs and exposure length. If the AI can't
   finish, its `{"error": ...}` reply is shown here as-is.
2. Paste the answer and tap **Read plan**. The preview shows what was found.
   The title is split for you: a known designation at the start (M, NGC, IC,
   Sh2, LBN, LDN, vdB, Barnard, ...) becomes the **target** ("NGC 1333 - A
   Dusty Region in Taurus" gives the target "NGC 1333", written the way the
   target autocomplete does where the object is in its list), and the whole
   title becomes the **project name**. A title with no designation up front is
   left as the target, untouched. Both boxes are editable before you create.
   Each filter is matched to your Settings catalog ("Lum / Clear" becomes L,
   "H-alpha" becomes Ha); anything that doesn't match is left for you to pick
   or skip - nothing is added to your catalog automatically.
3. Set the hours you can shoot per night (8 by default) and a location if
   you like. The preview lays out the nights: **each night is one filter**,
   and a filter with more hours than fit in a night is spread over as many
   nights as it needs, its subs split evenly (a 10-hour filter at 8 hours a
   night becomes two 5-hour nights). Tick **Let short filters share a night**
   if you'd rather pack filters that fit together into one night, in plan
   order. Then set each night's date.

Create makes the project plus one session per night, all in **Planning**:
each session has a Light batch for its filter (or filters), and a Flat batch (20 frames,
exposure left at 0 until you capture it) with a matching Flat Dark per filter.
Because everything is Planning, none of it counts toward integration time
until you capture it.

Equipment in a plan is **not** matched to your gear catalog and nothing is
attached to the sessions; the names go into the project's Inspiration only.
It opens with "Imported from AstroBin" when the source link is an AstroBin one
("Imported plan" otherwise), then the original title, the source link, the
equipment names ("Equipment (from AstroBin)"), the image's centre and field of
view, and the acquisition table. The centre is kept as text for now, ready for
future planning tools.

## Exporting to AstroBin

**Export to AstroBin** on a project page builds the CSV that AstroBin's
[acquisition import](https://welcome.astrobin.com/importing-acquisitions-from-csv/)
accepts. Tap **Copy CSV**, then in AstroBin edit your image, open
Acquisition, choose to import from CSV and paste. It works offline.

AstroBin identifies filters by number, not name. Put each filter's number
from AstroBin's equipment database in **Settings > Filters > AstroBin ID**
(once per filter; it applies to past sessions too). Filters without one are
exported with a blank filter column. The export screen names them, with a
link straight to **Settings > Filters**.

What's in the file:

- Only captured light frames; batches still in Planning are left out.
- One row per night and set of light settings (filter, exposure, gain,
  binning, temperature), adding batches that match.
- Calibration counts from the same session: flats and flat darks matched by
  filter, darks by exposure length, bias on every row. Two rows that share a
  set of flats both show its count. Calibration logged in a separate session
  with no matching light frames isn't included.
- `sensorCooling` is the batch's temperature converted to whole °C.
- ISO, f-number, Bortle, SQM, seeing and air temperature aren't recorded by
  the app, so they aren't exported.
- Values that can't be used (an odd binning, a bad date, a gain beyond
  ±999,999.99) are left blank, and
  light batches with no count or exposure are left out; the screen says so.

## Downloading all your data

**Settings > Download CSV** saves every project, session and frame batch as
one CSV file (`astro-project-tracker-<date>.csv`) for a backup or for working
with the data in a spreadsheet. It works offline. To use it in Google Sheets,
choose File > Import > Upload.

- One row per frame batch, with its session and project repeated on each row,
  so the file sorts, filters and pivots cleanly. A session with no batches or
  a project with no sessions still gets its own row.
- Gear is the copy saved with each session (mount, telescope, camera), and the
  filter is the name the batch was logged with.
- **Integration (min)** follows the app's rule: captured light frames only.
  **Total exposure (min)** is every batch's count times exposure.
- Text that a spreadsheet would treat as a formula (starting with `=`, `+`,
  `-` or `@`) gets a leading apostrophe, so it can't run as one.
- The gear catalog, locations and session log files aren't in the file.

## Night mode

The moon icon in the header switches to a monochrome red palette (black
background, red-only text and status colors) for preserving night vision at
the eyepiece, and remembers your choice on that device.

## Starfront status

The **Starfront** button in the bottom menu opens Starfront Observatories'
live status page (status.starfront.space: roof status, all-sky camera,
forecast, tonight's schedule) full screen, above the bottom menu. Close it
with the round ✕, by tapping Starfront again, or with your phone's back
gesture, and you return to the screen you were on (or the Dashboard, if the
app was opened straight onto it).

It's Starfront's own site shown in a frame, so it needs a connection (offline
it says so, and loads by itself when you reconnect), and its look and text
size are theirs; the app's Night mode doesn't tint it.

## Claude connector

A small server in `functions/` lets Claude read and update this data from a
chat: log a session, add frame batches, update or complete a project, or ask
how a target is going. It applies the same status, gear and integration rules
as the app, has no delete tools, and only answers to you (a passphrase you set
when connecting). It runs as a Firebase Cloud Function, which needs the
Firebase **Blaze** plan. Setup steps are in
[`functions/README.md`](functions/README.md).

## Roadmap

Rough order, biased toward what's cheapest to run:

1. **Planning tools** — target visibility windows, moon-phase-aware
   scheduling, and a backlog of "up next" targets.
2. **Publishing links** — richer tracking of where/when a finished image
   was published (beyond the single AstroBin link).

## Tech stack

React + TypeScript + Vite, React Router (hash-based routing, so it works
from any subpath without server config), Firebase Auth (Google sign-in) +
Firestore (with persistent local cache for offline support and realtime
sync across devices), and `vite-plugin-pwa` for the service worker/manifest
that make it installable.

## Testing sync locally

`firebase emulators:start` runs Firestore + Auth locally (no real Firebase
project needed - `.env.local` points the app at `demo-astro-tracker`, a
purely local project ID). The emulator's Google sign-in popup can't
complete without real network access to Google, so a small "Emulator test
sign-in" form appears on the sign-in screen when
`VITE_USE_FIREBASE_EMULATOR=true` - it's compiled out of any real
deployment, where that env var is unset.

## Automated tests

- `npm test` - fast checks that need no network or Firebase: the status
  rules (how a change moves through project -> session -> frame batches,
  and when a parent advances) and integration-time totals (Light frames
  only; darks, flats, and bias never count; batches still in Planning
  aren't captured time yet), plus the plan import (reading the pasted
  plan, splitting the title into target and project name, matching filter
  names, laying filters out over nights, and building the project, sessions and
  frame batches), the AstroBin CSV export, and how projects are grouped,
  totalled (nights captured, integration time) and sorted in lists.
- `npm run test:rules` - checks `firestore.rules` against the local
  Firestore emulator: you can read/write only your own `users/<uid>/...`
  data, and signed-out visitors and other accounts get nothing. Needs the
  Firebase CLI (`npm install -g firebase-tools`) and Java; the first run
  downloads the emulator.

- `npm run test:mcp` - tests for the Claude connector (see
  `functions/README.md`), also against the local Firestore emulator.

Any new Firestore collection needs a rules change and a matching test here.
