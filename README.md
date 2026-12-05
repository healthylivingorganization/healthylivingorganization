# Healthy Living Organization — new website (static rebuild)

This folder (`site/`) is the whole new HLO website, built as plain
static files: HTML + one stylesheet + one small JavaScript file. No
build step, no frameworks, no paid services, no trackers. It is meant
to replace the current Base44 site, which cannot be edited without
spending limited AI credits and does not let us take the code out.

## What is in here

- `index.html` — Home: hero, featured Mobile Sauna initiative, the
  six projects (goals only), Join the Movement, free-hosting note.
- `our-mission.html` — Our Mission, Three Pillars, Our Vision,
  Join Our Mission, Our Story.
- `blog.html` — Blog index + "Share your story" submission form.
- `blog/welcome.html` — The approved welcome post (exact text),
  dated December 4, 2026.
- `donate.html` — One-time/monthly, $10 / $25 / $50 / custom,
  designation dropdown, fee-free ways to give, in-kind and large
  gifts, tax-deductible trust text. Card giving is honestly marked
  "being set up — no real payment is taken yet."
- `games.html` — Two working games: Memory Match and ESP Trainer
  (5 symbols, 25 rounds, score shown).
- `register.html` — Full customer registration (name, email,
  password + confirm password, interests, consent).
- `assets/styles.css` — the one shared stylesheet (dark emerald
  green + orange).
- `assets/main.js` — the one shared script (mobile nav, forms,
  donate picker, both games). Every form posts JSON to its matching
  `/api/...` Pages Function (see "Backend" below).
- `schema.sql` — the Cloudflare D1 database schema (all tables).
- `functions/api/*.js` — the backend: one Pages Function per
  endpoint, backed by the D1 database bound as `DB`.
- `wrangler.toml` — documents the D1 binding for local dev only;
  the live binding is set in the Cloudflare dashboard (Pages
  projects ignore `wrangler.toml` for bindings).
- `assets/logo.webp` — the HLO logo (leaf-heart with rising sun).
- `robots.txt`, `sitemap.xml` — search-engine files. The sitemap
  uses `https://healthylivingorganization.pages.dev/` as the
  planned address — **update both files if the deployed address
  turns out different.**

## What was added in phase 2 (2026-12-04)

- `projects.html` — all six projects with links to their detail
  pages, plus the "Launch a Health Initiative" proposal form
  (`#propose`).
- `projects/*.html` — one detail page per project, each with its
  goal only and a "Support this project" button that preselects the
  project on the Donate page (`donate.html?project=<slug>`).
- `services/alternative-health.html`, `services/law-clinic.html`
  (with a `#cnap` section), `services/senior-care.html` — program
  pages: what each service does, who it helps, how to reach it.
- `patents.html` (no patent numbers invented), `leadership.html`
  (Nick Krasilinikov, Joseph Pyatkovich, board recruitment),
  `giving-guarantee.html`, `franchise.html`, `vendors.html`,
  `corporate-wellness.html`, `partners.html` (open invitation only
  — no partnership is claimed), `sauna.html` (fundraiser,
  accessory pre-order interest form, waiting list),
  `contact.html`, `privacy.html`, `terms.html`, `legal.html`,
  `signin.html`.
- `register.html` is now full customer registration: full name,
  email, password + confirm password, interests, consent.
  Sign-in and registration are honest placeholders until the
  backend in "Next build" exists: nothing is sent or stored yet.
- Every page now shares the full header (Home, Our Mission,
  Explore Projects, Blog, Donate, Brain Games, Register, Sign In,
  Launch Health Initiative) and the full footer (About HLO,
  Services & Programs, Franchise & Partners, Contact, plus
  Privacy / Terms / Legal links).

**Note:** the Privacy Policy, Terms & Conditions, and Legal Notice
are plain-language pages written for a small nonprofit. They should
be reviewed by a lawyer before HLO relies on them.

## Backend — D1 database + Pages Functions (built 2026-12-04)

The backend is now built and wired in. The D1 database is **created and
bound** (database `hlo-db`, ID `e8082702-f259-4db4-908c-2ddd5e7f7956`,
bound to Pages project `healthylivingorganization` Production as `DB`,
free tier). It is **empty — no tables yet**. It is **not live until the
schema is applied and the site redeployed** (see "To go live" below) —
until then every endpoint honestly returns a 503 saying the database
is not connected yet.

### Database

- **D1 database name:** `hlo-db` (free tier). **Binding variable:** `DB`
  (`context.env.DB` in every function).
- **Schema:** `schema.sql` at the site root. Tables:
  `supporters` (name, email UNIQUE, `password_hash`, interests, consent),
  `donation_intents` (amount_cents, frequency, designation, optional
  name/email — never card or payment data), `blog_submissions` and
  `community_ads` (both start `status = 'pending'` for human moderation),
  `contact_messages`, `sauna_preorders`, `sauna_waiting_list`,
  `project_proposals`, `vendor_inquiries`, `franchise_inquiries`,
  `corporate_inquiries`, `partnership_inquiries`. All use TEXT/INTEGER
  and `created_at TEXT DEFAULT (datetime('now'))`.

### Endpoints (`functions/api/*.js`, all POST, all JSON in/out)

| Endpoint | Form / page | Table |
|---|---|---|
| `/api/register` | Register (`register.html`) | `supporters` |
| `/api/signin` | Sign In (`signin.html`) | `supporters` (read-only check) |
| `/api/blog-submit` | Blog submission (blog pages) | `blog_submissions` |
| `/api/contact` | Contact (`contact.html`) | `contact_messages` |
| `/api/proposal` | Project proposal (`projects.html`) | `project_proposals` |
| `/api/vendor` | Vendor (`vendors.html`) | `vendor_inquiries` |
| `/api/franchise` | Franchise (`franchise.html`) | `franchise_inquiries` |
| `/api/corporate` | Corporate wellness (`corporate-wellness.html`) | `corporate_inquiries` |
| `/api/partnership` | Partnership (`partners.html`) | `partnership_inquiries` |
| `/api/sauna-preorder` | Accessory interest (`sauna.html`) | `sauna_preorders` |
| `/api/sauna-waitlist` | Sauna waiting list (`sauna.html`) | `sauna_waiting_list` |
| `/api/donate-intent` | *(no form yet — ready for Stripe)* | `donation_intents` |
| `/api/ad-submit` | Community ad form (`blog.html`) | `community_ads` |

`functions/api/_lib.js` is the shared helper (JSON responses, body
parsing for JSON / urlencoded / multipart, validation, rate-limit-lite
of 20 requests/minute per IP per endpoint — best-effort per isolate,
not a hard global limit). Every endpoint validates required fields,
email format, and length limits (long text max 5,000 chars), and
returns `{ok:true, message}` or `{ok:false, error}` with
`Content-Type: application/json`. Passwords are never echoed back.

### Passwords

`POST /api/register` requires name, email, password (min 8 chars) and
consent; a duplicate email is rejected with 409. The password is
hashed **server-side** with SHA-256 + a per-user random 16-byte salt
(Web Crypto `crypto.subtle`), stored as `salt:hash` in
`supporters.password_hash`. Plain passwords are never stored.
`POST /api/signin` verifies against the hash and always answers
"Invalid email or password" on failure — it never says whether the
email exists. **Sessions — DONE (2026-12-05).** A successful sign-in
returns a random session token (30-day expiry) stored in the
`sessions` table (`token, user_id, expires_at, created_at`); the
browser keeps it in localStorage and sends it as
`Authorization: Bearer <token>`. `GET /api/session` returns the
current user (or 401); `POST /api/signout` deletes the token. The
site header shows "Sign out (Firstname)" while signed in.
**Password reset — admin-only, no email flow:** there is no
self-service reset by email, because HLO has no custom domain for
sending mail. Instead, the site owner (signed in as
healthylivingorganization@outlook.com) can set a new temporary
password for any supporter from the moderation page
(`POST /api/admin/reset-password`), and give it to them directly.
Note: SHA-256 is a fast hash, not a purpose-built password hash like
bcrypt/argon2 (unavailable in Workers without a dependency); the
stored `salt:hash` format can be upgraded later, e.g. by re-hashing
on the next sign-in.

### Donations

`POST /api/donate-intent` records an *intent* only (amount in dollars
→ `amount_cents`, frequency one-time/monthly, designation from the
site's seven values, optional name/email). It takes **no payment** and
stores **no card data**. `donate.html` has no form wired to it yet —
the card button still honestly says card payments are being set up —
so nothing calls it today. It is ready for when Stripe Payment Links
arrive. `/api/ad-submit` is wired to the Community Ads form on
`blog.html` (fields title, body, name, email), saved as `pending` for
moderation.

### To go live (parent / human steps)

1. **Database — DONE (2026-12-04).** D1 database `hlo-db` created
   (ID `e8082702-f259-4db4-908c-2ddd5e7f7956`) and bound to the Pages
   project `healthylivingorganization` (Production) with variable
   name `DB`. Free tier, no payment involved. The ID is also filled
   in `wrangler.toml` for local dev.
2. **Apply the schema — REQUIRED, before or at deploy time.** The
   database is empty, so none of the tables exist yet and every
   endpoint will fail until this runs. From this `site/` folder,
   with Wrangler logged in to the HLO Cloudflare account:
   `npx wrangler d1 execute hlo-db --file=schema.sql --remote`
   (the `--remote` flag targets the real cloud database; without it
   Wrangler only touches a local copy). Alternative, no CLI needed:
   Cloudflare dashboard → Workers & Pages → D1 → `hlo-db` →
   Console → paste the contents of `schema.sql` → Execute.
   Re-running it is safe (`CREATE TABLE IF NOT EXISTS`).
   **Do this before or at the same time as the redeploy in step 3**
   — deploying the functions without the tables means forms will
   error instead of saving.
3. **Redeploy** the site (push to GitHub `main` redeploys
   automatically, or redeploy in the dashboard). The functions ship
   with the site; no separate deploy is needed. (The binding in
   step 1 is already set in the dashboard — Pages projects ignore
   `wrangler.toml` for bindings, so if the binding ever goes
   missing, re-add it at Workers & Pages →
   `healthylivingorganization` → Settings → Functions → D1
   database bindings, variable `DB` → database `hlo-db`.)
4. **Test** each form on the live site and check the rows land in D1
   (dashboard → D1 → `hlo-db` → Console, e.g.
   `SELECT * FROM contact_messages;`).

### Still a next step (not built yet)

- **Moderation view — DONE (2026-12-05).** `moderation.html`
  lists pending blog submissions and community ads with
  Approve/Reject buttons, plus the supporters list with an
  admin-only password reset per user. It calls
  `GET /api/admin/pending`, `POST /api/admin/moderate`,
  `GET /api/admin/users`, and `POST /api/admin/reset-password` —
  all of them require a valid session AND the admin email
  (healthylivingorganization@outlook.com); anyone else gets 403.
  Approving only flips the status in D1 — approved posts/ads are
  then published on the site by the owner (blog/ files, community
  board), not by the endpoint.
- **Stripe Payment Links:** once HLO has its own Stripe account,
  create one-time and monthly Payment Links and paste them into
  `donate.html` (replacing the "being set up" button). Keep the USD
  currency. Do not go live with card payments before then.
  `/api/donate-intent` can then record the donor's intent alongside
  checkout if wanted — it must never handle card data.
- **Doctors' referral list** and the **on-site AI assistant**
  (locked-in rule: it must never give medical advice).

## Honesty rules built into this site (do not break them)

- No invented "money raised" figures, no supporter counts, no
  progress bars anywhere. Projects show their GOAL only, with
  "Be a founding donor / Help us get started" wording.
- No Toronto contact anywhere. Every footer shows the
  Massachusetts contact: 24 Beach St, Unit 3, Quincy, MA 02170,
  (781) 654-5522, healthylivingorganization@outlook.com.
- No claims about what any dollar amount buys.
- No medical advice anywhere. There is no fake AI chat widget;
  the on-site AI assistant is a future item, not a fake feature.
- No invented bank account numbers, phone numbers, or emails.

## How to deploy

### Option A — drag and drop (quickest, no Git needed)

1. Create a free Cloudflare account (see "Still needed" below).
2. In the Cloudflare dashboard, go to **Workers & Pages → Create →
   Pages → Upload assets** (direct upload).
3. Name the project `healthylivingorganization`.
4. Drag this whole `site/` folder onto the upload area and deploy.
5. The site goes live at
   `https://healthylivingorganization.pages.dev/`. Check every page,
   then update `robots.txt` and `sitemap.xml` if the address differs.

### Option B — Git (better for the long run)

1. Create a free GitHub account and a new repository, e.g.
   `healthy-living-organization`.
2. Upload this whole `site/` folder into the repository (the
   repository root should contain `index.html`, `assets/`, etc.).
3. In the Cloudflare dashboard, go to **Workers & Pages → Create →
   Pages → Connect to Git**, pick the repository, and set:
   - **Framework preset:** None
   - **Build command:** (leave empty)
   - **Build output directory:** `/` (the repository root)
4. Deploy. Every future `git push` redeploys the site
   automatically.

## Still needed — things a human has to do later

1. **Free Cloudflare account** under the organization's email
   (sign-up sends a verification code to that email).
2. **Free GitHub account** (only needed for Option B) under the
   organization's email.
3. **Stripe Payment Links** — once HLO has its own Stripe account,
   create one-time and monthly Payment Links and paste them into
   `donate.html` (replacing the "being set up" button). Keep the
   USD currency. Do not go live with card payments before then.
4. **A form endpoint** — done: the Pages Functions in
   `functions/api/` (see "Backend" above). They need the D1
   database created, bound as `DB`, and the schema applied before
   they can store anything.
5. **The on-site AI assistant** — to be added later, with the
   locked-in rule: it must never give medical advice and must refer
   medical questions to the doctors' referral list.
6. **What each donation amount does** — still to be worked out
   with the user; nothing is claimed on the site until then.
7. **A custom domain** (optional, costs money — not needed while
   staying free). The free `*.pages.dev` address works fine.
8. **Google Business Profile** for Quincy, MA, with the same name,
   address, and phone as the site.
9. **New blog posts** — the welcome post is the only one so far;
   add new posts as files under `blog/` and list them in `blog.html`.
