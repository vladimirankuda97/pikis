# Pikis

A private app for two people, named after a cat. Steps, gym, weight and goals, in Lithuanian.

## What works now

- **Login** with Face ID, fingerprint or a phone PIN (passkeys). There are no passwords, and only two accounts can exist.
- **Šiandien:** your own checklist: steps, a workout when the week needs one, the weekly weigh-in, and anything you add yourself. Below it, your shared weekly steps.
- **Kalendorius:** one shared calendar. Events are for one person or both, and can repeat or last several days. Weekends and Lithuanian public holidays are marked (`src/shared/holidays.ts`).
- **Maistas:** one shared monthly food budget. Claude reads receipt photos, you check them, and the app shows where the money went. Photos aren't stored. A second view compares calories eaten with an estimate of calories burned (`src/shared/energy.ts`).
- **Sportas:** log sets with last time's weights filled in, a rest timer, and changes kept on the phone if the signal drops.
- **Progresas:** step history, weight, waist and hips for both people, and your own strength.
- **Tikslai:** personal goals, a shared weekly goal, pause, data download and account deletion.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open http://localhost:5173 and create your account with the code from `.dev.vars`.
For made-up steps and workouts, run `npm run demo` in a second terminal and refresh the page.

## Put it online

Do this once, from this folder.

1. Sign in to Cloudflare: `npx wrangler login`
2. Create the database in the EU: `npx wrangler d1 create pikis --jurisdiction=eu`
3. Copy the `database_id` it prints into `wrangler.jsonc`, replacing the zeros. The id is not a secret.
4. Publish: `npm run deploy`. It prints the app's address.
5. Set the setup code: `npx wrangler secret put SETUP_CODE`. Use a long random one (at least 16 characters) and keep it in your password manager.
6. Open the address on your phone, create your account with that code, then tap **Pakviesti antrą žmogų** to invite the second person.
7. Add it to the home screen: on iPhone, Share → Add to Home Screen.

Keep `SETUP_CODE` set after that. It can't create any more accounts, but the login still uses it.

**Pick the address before you create accounts.** Passkeys belong to one address, so moving to another one means setting up both phones again.

### Without a terminal

1. In the Cloudflare dashboard, create a D1 database called `pikis`. Under Data location, choose the EU jurisdiction. It can't be changed later.
2. Open its Console, paste everything from `scripts/setup-dashboard.sql` and run it.
3. Put the database ID into `wrangler.jsonc` on GitHub.
4. In Workers & Pages, create an application from this repository. Name: `pikis`. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
5. Add `SETUP_CODE` as a secret in the app's settings.

Every push to `main` then goes live by itself. Database changes don't: when a new file appears in `migrations`, run `npx wrangler d1 migrations apply pikis --remote` first.

## Who can see what

| Data | Your partner | Whoever has the Cloudflare account |
| --- | --- | --- |
| Steps, workout names and step/workout goals | Yes | Yes |
| Exercises, sets and strength progress | No | Yes |
| When your phone last sent steps | No | Yes |
| Your own checklist | No | Yes |
| Calendar | Yes, and can change it | Yes |
| Food budget and receipts | Yes, and can change them | Yes |
| Meals, calories eaten and burned | Yes | Yes |
| Height, year of birth, sex | No | Yes |
| Weight, waist and hips | Yes, unless you chose "Nesekti" | Yes |
| Weight goal (lose, keep) | No, only whether you track | Yes |

Pikis starts on December 1, 2026 (`START` in `src/shared/dates.ts`). Older days are not kept or shown.

## Reading receipts with Claude

Add a secret named `ANTHROPIC_API_KEY` to the Worker (a key from the Claude Console, with a monthly spend limit set there). Without it, everything else works and receipts are typed in. Pikis asks Claude at most 40 times a day.

## Automatic steps

In **Tikslai → Automatiniai žingsniai**, each person makes a key and follows the steps for their phone. Nothing here costs money.

- **iPhone:** a Shortcut reads Apple Health and sends the last 7 days.
- **Weight on iPhone:** a copy of that Shortcut sends `{dates, weights}` instead of `{dates, steps}`.
- **Samsung and other Android phones:** [Life Dashboard Companion](https://f-droid.org/packages/com.owen282000.lifedashboard/) (free, open source) reads Health Connect and sends daily step totals, and weight if it's switched on.

Phones post to `/api/sync/steps` with `Authorization: Bearer <key>`. The key can only add its owner's steps and weight. It can't read anything, and only its hash is stored. The phone's newest number for a day wins, so a correction on the phone reaches Pikis, except that 0 never replaces steps already received. Typing a number corrects a day until the phone sends again. For weight, the day's last measurement counts, and a correction by hand stays until the phone sends a different number.

## Celebrating and notifications

Reaching the daily step goal, finishing the week's workouts and lifting a new record are written to `wins`. The other person gets a notification and can celebrate with one tap. Weight is never announced. Between 23:00 and 7:00 nothing is sent; the achievement waits in the app.

Notifications go through Apple's or Google's own service, encrypted so that only the phone can read them (`src/worker/push.ts`). The app makes the key for this by itself. On an iPhone they only work when Pikis is opened from its Home Screen icon.

## Lost phone or passkey

Passkeys usually sync through iCloud Keychain or Google Password Manager. If one is really gone, make a one-time code:

```sh
npm run recover -- Laura --remote
```

## For development

- `src/worker`: the backend (Hono on Cloudflare Workers, D1 database)
- `src/client`: the screens (React)
- `migrations`: database changes. Add new files, never edit published ones.
- `npm test`: checks privacy rules and calculations against a real local D1 database
- `npm run build`: checks types and builds the app

Every new route needs a test that it refuses strangers and the other person where it should. The tests fail if a route is missing from the list.

## Pictures

The drawings are in `design/`. After changing one, run `python3 scripts/make-icons.py` to remake every icon, or `python3 scripts/make-moods.py` for the moods.
