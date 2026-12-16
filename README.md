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

## Setup (about 20 minutes)
1. **Supabase**: create a free project at supabase.com. In *Authentication > URL configuration*, set Site URL to your app URL (and add `http://localhost:5173` for local dev).
2. **Database**: install the Supabase CLI, then
   ```sh
   supabase link --project-ref YOUR_REF
   supabase db push
   ```
   (or paste `supabase/migrations/*.sql` into the SQL editor).
3. **Push keys**: `npx web-push generate-vapid-keys`
4. **TURN** (optional but recommended for calls over mobile data): Cloudflare dashboard > Realtime > TURN > create key.
5. **Function secrets and deploy**:
   ```sh
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com \
     CF_TURN_KEY_ID=... CF_TURN_API_TOKEN=...
   supabase functions deploy notify
   supabase functions deploy turn
   ```
6. **App env**: copy `.env.example` to `.env.local` and fill in the project URL, anon key, and VAPID public key.
7. **Run**: `npm install && npm run dev`. Build with `npm run build` and deploy `dist/` to Cloudflare Pages (set the same `VITE_*` variables there).

## Using it on Android
Open the site in Chrome, tap *Install app* (or menu > Add to Home screen), sign in, then tap **Turn on alerts on this device**.

Limits of a PWA on Android: an incoming call shows as a loud, vibrating notification, not a full-screen ringing screen, and tapping it opens the app to answer. Battery savers can delay alerts; set Chrome to *Unrestricted* battery use if alerts arrive late.

## Desktop app (next step)
Wrap the same build with Tauri 2 (`npm create tauri-app` pointing at `dist/`). Until then, installing the PWA from Chrome or Edge on desktop gives a desktop window with alerts.
