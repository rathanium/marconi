# Marconi

Chat, voice/video calls and push alerts for a small group of friends.
One React codebase runs as a website, an installable Android PWA, and (later) a desktop app via Tauri.
Everything runs on free tiers.

| Piece | Service | Free tier |
|---|---|---|
| Sign-in, database, live chat, call signaling | Supabase | 500 MB DB, 50k users. Pauses after 7 days with no activity (one click to resume) |
| Push alerts | Web Push (VAPID) from a Supabase Edge Function | Free |
| Call relay (TURN) for mobile networks | Cloudflare Realtime TURN | Generous free monthly allowance |
| Hosting the web app | Cloudflare Pages or Netlify | Free |

## How it works
- **Chat**: rows in `messages`, delivered live with Supabase Realtime. Row-level security means you only see your own conversations and can only message accepted friends.
- **Calls**: WebRTC peer-to-peer. Signaling goes over a private realtime channel per friend pair (`pair:<id>:<id>`), locked to those two friends. The caller re-rings every 2.5 s for 45 s, so a friend who opens the app from the alert still catches the call.
- **Alerts**: the `notify` function sends Web Push to every device the friend turned alerts on for. Calls and pings use high urgency and long vibration.

## Setup (testing phase, four people)
Everything is configured from GitHub repository secrets; the two workflows do the rest.

| Secret | From |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Supabase > Project Settings > API |
| `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` | Supabase project id and the database password chosen at creation |
| `SUPABASE_ACCESS_TOKEN` | supabase.com/dashboard/account/tokens |
| `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` |
| `GOOGLE_SERVICES_JSON` | Firebase > Android app `app.marconi.chat` > google-services.json (whole file) |
| `FCM_SERVICE_ACCOUNT` | Firebase > Project settings > Service accounts > Generate new private key (whole file) |
| `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` | Cloudflare > Realtime > TURN key |
| `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD` | Signing key (keep a backup: updates need the same key) |

- `.github/workflows/supabase.yml` creates the tables, sets function secrets and deploys `notify` and `turn`.
- `.github/workflows/android.yml` builds the APK and attaches it to the `android-latest` release.
- Web app: Cloudflare Pages connected to this repo, build `npm run build`, output `dist`, with the three `VITE_*` variables and `NODE_VERSION=24`.

**Two apps**: `VITE_EDITION=admin` builds COHA Workflow (DAIMONION's disguised app, package `app.marconi.chat.coha`); the default builds Marconi for friends and the web. Register both package names in Firebase.

**Accounts**: in Supabase keep sign-ups on and turn off *Confirm email*. Friends create an account in Marconi; it stays locked until the admin approves it in Settings, giving it the name the admin will see (e.g. Adi, Vasu, Manu; table `admin_aliases`, admin-only). Friends keep their own chosen name for each other. Approved people automatically become friends with each other.

**Admin**: after creating your account, run in the SQL editor:
```sql
select public.make_admin('your_username');
```

**Local dev**: copy `.env.example` to `.env.local`, then `npm install && npm run dev` (Node 24).

## Using it on Android
Install the APK from the private download link, allow *Install unknown apps* once, sign in, then turn on alerts. Battery savers can delay alerts; set Marconi to *Unrestricted* battery use if they arrive late.
