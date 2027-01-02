# Crease website + admin

Pre-order website for **Crease**, the AI cricket coaching app, plus a private admin page.

| File | What it is |
| --- | --- |
| `index.html` | The public website with the waitlist form |
| `admin.html` | Admin: dashboard, waitlist (search, CSV export) and site content editor |
| `config.js` | Your Supabase keys (empty = demo mode) |
| `data.js` | Talks to the database, or to demo data in your browser |
| `supabase/schema.sql` | Database tables and security rules |
| `logo.svg` | App icon / favicon |

## 1. Put it online with GitHub Pages
1. In this repo on GitHub: **Settings → Pages**.
2. Under *Build and deployment*, pick **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
3. After a minute your site is at `https://<your-username>.github.io/crease/` and the admin at `.../crease/admin.html`.

Until step 2 below is done, both pages run in **demo mode**: the admin shows sample sign-ups stored only in your browser, and real visitors' emails are **not** saved anywhere.

## 2. Make the waitlist real (free, about 10 minutes)
1. Make a free account at [supabase.com](https://supabase.com) and create a project.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, press **Run**.
3. Go to **Project Settings → API**. Copy the **Project URL** and the **anon public** key into `config.js`, then commit.
4. Create your admin login: **Authentication → Users → Add user** (email + password). Copy the new user's **UID**.
5. Back in **SQL Editor**, run (with your UID):
   ```sql
   insert into public.admins (user_id) values ('PASTE-YOUR-UID-HERE');
   ```
6. Open `admin.html`, sign in, done. New sign-ups show up straight away, and anything you change under *Site content* goes live on the website when you save.

The anon key is meant to be public. The rules in `schema.sql` let anyone *join* the waitlist, but only admins can read the list or edit the site.

## 2b. Visitor stats on the dashboard
1. In Supabase, open **SQL Editor**, paste everything from `supabase/analytics.sql`, press **Run**.
2. Refresh `admin.html`. The dashboard now shows visitors per day, sign-up rate, where visitors came from and phone vs computer.
3. Add `?ref=` to the links you share so you can tell them apart, e.g. `https://creasecricket.app/?ref=instagram` in your Instagram bio and `?ref=tiktok` on TikTok.

Your own visits aren't counted once you've opened the admin page on that browser. No IP addresses or emails are stored for visitors.

## 2c. Ambassadors
1. In Supabase, open **SQL Editor**, paste everything from `supabase/codes.sql`, press **Run**. Then do the same with `supabase/ambassador_tracking.sql`.
2. In `admin.html`, open the **Ambassadors** tab and add them: their name, a code like `JAKE10`, the discount for their followers and their commission (0 for none).
3. Press **Copy link** and send it to them. It looks like `https://creasecricket.app/?code=JAKE10`. Followers can also type the code under the sign-up form.
4. The Ambassadors tab counts link opens, app sign-ups, sales and what you owe. Waitlist sign-ups also show in a Code column on the Waitlist (and in the CSV). Pause a code to stop it working without losing its sign-ups.

The website only checks whether a code is valid. It never shows the list of codes or the players' names. Make the same code as a promo code in Stripe, or it won't take money off.

## 3. Automatic welcome email (sent the second someone joins)
Uses [Resend](https://resend.com) (free for up to 3,000 emails a month) and the Supabase Edge Function in `supabase/functions/welcome-email/`.
1. In Resend, verify your domain (creasecricket.app) and create an **API key**.
2. In Supabase: **Edge Functions → Secrets**, add `RESEND_API_KEY` with that key. (Optional: `FROM_EMAIL` and `REPLY_TO` to change the sender.)
3. **SQL Editor**: run `supabase/email.sql`.
4. **Edge Functions → Deploy a new function → Via editor**, name it `welcome-email`, paste `index.ts`, deploy. In its settings, turn **Enforce JWT verification** off.
5. **Database → Webhooks → Create a new hook**: table `waitlist`, event **Insert**, type **Supabase Edge Functions**, function `welcome-email`.
6. Join the waitlist with your own email. The welcome email should land within seconds. If not, check **Edge Functions → welcome-email → Logs**.

No shared password is needed: the function only emails someone who is really on the waitlist, joined in the last 15 minutes and hasn't been welcomed yet.

The email changes its middle line for players, parents, coaches and clubs. Edit the wording in `supabase/functions/welcome-email/index.ts`.

## 4. The Crease app (v0.1, early access)
A phone web app at `creasecricket.app/app/`: sign in, daily readiness check-in, log nets/matches/gym with overs, a bowling-load ring with spike warnings, and a training diary. Players can add it to their home screen.
1. **SQL Editor**: run `supabase/app.sql` (profiles, check-ins and sessions; each player can only see their own).
2. **Authentication → URL Configuration**: Site URL `https://creasecricket.app/app/`, and add `https://creasecricket.app/**` to Redirect URLs, so confirm and reset-password links open the app.
3. Supabase's built-in email sender only allows a few emails an hour. Before inviting lots of players, set **Authentication → Emails → SMTP** to Resend (host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key, sender `hello@creasecricket.app`).
4. After running the app feature SQL files that add profile columns, run `supabase/profile_security.sql`. This removes broad profile-update rights while keeping user-editable fields working. Re-run it after adding future profile columns.

## Before launch
- Add a privacy policy page (you're collecting emails; under-18s will sign up).
- Only email people who joined, and include an unsubscribe link (Australian Spam Act).

## Stripe sales (admin Sales tab)

1. **SQL Editor**: run `supabase/premium.sql` if it has not been run, then paste `supabase/stripe_sales.sql` and press **Run**. Re-run `supabase/profile_security.sql` afterwards if you add profile columns.
2. **Edge Functions → Deploy a new function → Via editor**, name it `stripe-webhook`, paste `supabase/functions/stripe-webhook/index.ts`, deploy. In its settings turn **Enforce JWT verification** off.
3. **Stripe → Developers → Webhooks → Add endpoint**: URL `https://ohiettgkfpmjbusvnrmw.supabase.co/functions/v1/stripe-webhook`, events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `charge.refunded`. Copy the **Signing secret** (starts `whsec_`).
4. **Supabase → Edge Functions → Secrets**: add `STRIPE_WEBHOOK_SECRET` = that signing secret. (Paste it yourself; never send it to anyone.)

Every paid pre-order then shows on the admin page's Sales tab (totals, last 30 days, buyer list, copy emails, CSV). Premium access is based on an active Stripe subscription, a non-refunded one-off Premium purchase, or an admin gift; recurring access ends when the subscription is canceled, expires, or is refunded. The migration preserves manually gifted flags for accounts without a linked Premium purchase. Review accounts that have both a gift and a Premium purchase. Existing recurring purchase rows start without a current subscription status; reconcile them against Stripe before relying on the new entitlement check, since unverified subscriptions are conservatively not granted access.
