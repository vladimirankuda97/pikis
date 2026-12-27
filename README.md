# Pikis

A private app for two people, named after a cat. Steps, gym, weight and goals, in Lithuanian.

## What works now

- **Login** with Face ID, fingerprint or a phone PIN (passkeys). There are no passwords, and only two accounts can exist.
- **Šiandien:** steps for both of you, a shared weekly total and workouts. Steps are typed in for now.
- **Sportas:** log sets with last time's weights filled in, a rest timer, and changes kept on the phone if the signal drops.
- **Progresas:** weight trend, average steps per month and strength.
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
| Weight goal (lose, keep, don't track) | No | Yes |
| Weight | No | Only encrypted text |
| Weight trend | Only while you share it | Only while you share it |

Weight is encrypted on the phone with a passphrase that is never sent anywhere. If it's forgotten, the weight history can't be recovered. This protects the stored data, but you still have to trust whoever publishes the app's code.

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
