# Arenguade Paper Product — Vercel Deployment Guide

## Required Environment Variables

You MUST add these in your **Vercel project dashboard → Settings → Environment Variables**:

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL (e.g. `https://xyz.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret/service-role key from the same Supabase project, used to provision staff. Update it in the deployment environment and redeploy if Supabase reports an invalid API key. |
| `NEXT_PUBLIC_SITE_URL` | Canonical HTTPS storefront origin for recovery email redirects |
| `LIVEKIT_API_KEY` | LiveKit server API key (server-side only) |
| `LIVEKIT_API_SECRET` | LiveKit server API secret (server-side only) |
| `NEXT_PUBLIC_LIVEKIT_URL` | LiveKit websocket URL (e.g. `wss://your-project.livekit.cloud`) |
| `DATABASE_URL` | Supabase pooler connection string (for direct queries) |
| `DIRECT_URL` | Supabase direct connection string |

## How to Add in Vercel

1. Go to [vercel.com/dashboard](https://vercel.com/dashboard)
2. Click your project → **Settings** → **Environment Variables**
3. Add each variable above with its value from your `.env.local` file
4. Use separate Supabase credentials for production and for preview/development. Follow [the product release guide](PRODUCT_WORKFLOW.md) on staging before updating production.
5. Click **Save** then **Redeploy**

## Customer signup and email confirmation

Public registration uses the normal Supabase email/password flow and respects the project's confirmation setting. Configure `NEXT_PUBLIC_SITE_URL` to the actual HTTPS site, set the same Site URL in Supabase Auth, and allow that origin's `/auth/confirmed` callback with its `returnTo` query. Keep `{{ .ConfirmationURL }}` in the signup email. Confirm with a dedicated test inbox and sign in once in a second browser. A server-only service key is needed for staff provisioning, not for public signup or login.

## Password recovery rollout

1. Apply [`20261211000000_password_recovery_flows.sql`](supabase/migrations/20261211000000_password_recovery_flows.sql) to the database used by the app. It builds on the existing [`password_reset_requests` queue](supabase/migrations/20261202000001_password_reset_requests.sql). Keep the `private` schema outside the Supabase Data API's exposed schemas.
2. In **Supabase → Authentication → URL Configuration**, set the Site URL to `NEXT_PUBLIC_SITE_URL`. Allow the reset redirect under that origin including its flow query (for example `https://shop.example.com/reset-password?flow=*`, substituting your domain). Use a working SMTP sender for customer addresses. The standard Reset password template works; to add the workshop logo to the email, paste [the branded template](supabase/templates/recovery.html) into **Reset password**. Keep its `{{ .ConfirmationURL }}` link.
3. On staging, request a reset with a customer test mailbox. Approve it in **Admin → Users & Staff**. Open the delivered email on another device or in a browser already signed in as an admin; change the customer password and explicitly sign in as the customer. Reopening the used link must not allow a second change. Links issued before this release need to be requested again.

`npm run test:recovery` exercises approval, provider failure, recipient binding, retry, expiry and replay with isolated records. It does not send real email. The service holds the PKCE verifier for the emailed flow, so the customer does not need the approving administrator’s browser.

## Build Command
The build command should be: `npm run build`
Output directory: `.next` (Next.js default — leave as auto-detect)

## Explaining the npm Warning
The line `npm warn install-scripts 1 package has install scripts not yet covered by allowScripts` is a **harmless npm 10+ informational warning**. It does not break or fail the build. Your actual build failure is caused by missing environment variables, not this warning.

## Password Recovery — Supabase URL Allowlist (REQUIRED FIX)

If recovery emails are landing users on the homepage with a `#access_token=...` hash in the URL instead of `/reset-password`, it means the redirect URL is not on the Supabase allowlist. Fix:

1. Go to **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to your `NEXT_PUBLIC_SITE_URL` (e.g. `http://localhost:3000` for dev, `https://yourdomain.com` for production).
3. Under **Redirect URLs**, add ALL of these:
   - `http://localhost:3000/reset-password`
   - `http://localhost:3000/reset-password?flow=*`
   - `https://yourdomain.com/reset-password`
   - `https://yourdomain.com/reset-password?flow=*`
4. Also ensure `NEXT_PUBLIC_SITE_URL=http://localhost:3000` is set in your `.env.local` (already added).

The app now also handles the hash-fragment fallback automatically — `AuthHashHandler` detects `#access_token=...` on any page and redirects the user to `/reset-password` with the token as a query param. The reset page then completes the flow. Both flows (PKCE and implicit) now work.
