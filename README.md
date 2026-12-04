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
  donate picker, both games). The form endpoint is a single
  constant at the top: `FORM_ENDPOINT`. It is empty for now, so
  forms show an honest "not sent yet" message and send nothing.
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

## Next build — the backend still needed for real accounts and checkout

1. **Accounts:** a Cloudflare D1 database + Pages Functions to
   store accounts (name, email, securely hashed password — never
   plain text), handle sign-in sessions, and let people reset
   passwords. Until then, `register.html` and `signin.html` are
   honest placeholders.
2. **Checkout and donations:** Stripe Payment Links pasted into
   `donate.html` (see "Still needed" below); an account makes
   checkout faster by prefilling the donor's details, but card
   payments themselves still go through Stripe, not through HLO.
3. **Forms:** a form endpoint URL in `FORM_ENDPOINT` at the top
   of `assets/main.js`, so the contact, proposal, vendor,
   corporate, partnership, sauna, and registration forms actually
   send. Until then they honestly say nothing was sent.
4. **Doctors' referral list** and the **on-site AI assistant**
   (locked-in rule: it must never give medical advice).

## Honesty rules built into this site (do not break them)

- No invented "money raised" figures, no supporter counts, no
  progress bars anywhere. Projects show their GOAL only, with
  "Be a founding donor / Help us get started" wording.
- No Toronto contact anywhere. Every footer shows the
  Massachusetts contact: 120 North St, Newtonville, MA 02460,
  (781) 654-5522, nikitaallhlo@gmail.com.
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
4. **A form endpoint** for every form on the site (blog
   submission, registration, contact, project proposal, franchise,
   vendor, corporate, partnership, sauna accessory interest, sauna
   waiting list) — for example a Cloudflare Pages Function or a
   free Formspree endpoint. Put its URL in `FORM_ENDPOINT` at the
   top of `assets/main.js`. Until then, forms honestly say they are
   not sent yet.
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
