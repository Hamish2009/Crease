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

## Before launch
- Add a privacy policy page (you're collecting emails; under-18s will sign up).
- Only email people who joined, and include an unsubscribe link (Australian Spam Act).
