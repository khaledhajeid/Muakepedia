# Operations

Setup that lives outside the repository. Secrets go in Vercel's environment variables, never in git.

## Media storage: Cloudflare R2 (P1-10)

Uploads go to R2 whenever `R2_BUCKET` is set. Without it, which is normal for local development, they stay on disk in `./media`.

**Two modes:**

- **No public address (no custom domain yet; the current setup).** Leave `R2_PUBLIC_URL` unset and the bucket's public access off (no custom domain, no `r2.dev`). Every file is served through Payload's file route (`/api/media/file/…`, `/api/documents/file/…`), which checks read access and redirects to a 5-minute signed R2 link. Pending images stay private without a WAF rule. Each image view costs a small function call, which is fine at low traffic.
- **Public address (custom domain).** Set `R2_PUBLIC_URL` and do steps 1.2 and 1.5: approved files then load straight from Cloudflare's CDN, and pending ones still go through Payload.

### 1. Bucket

1. In the Cloudflare dashboard, go to **R2 → Create bucket**. Use one bucket per environment, e.g. `muakepedia-media` for production and `muakepedia-media-preview` for previews.
2. In the bucket's **Settings → Public access**, connect a custom domain (e.g. `media.<domain>`; the domain must be on Cloudflare). That public URL is `R2_PUBLIC_URL`. **Keep the `r2.dev` subdomain disabled**: it bypasses the firewall rule in step 5, which would make pending uploads public.
3. In the bucket's **Settings → CORS policy**, add the rule below. Browsers upload directly to R2, past Vercel's 4.5 MB request limit, so R2 must accept `PUT` from the site:

   ```json
   [
     {
       "AllowedOrigins": [
         "https://<production-domain>",
         "https://*.vercel.app",
         "http://localhost:3000"
       ],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["Content-Type", "Content-Length", "If-None-Match"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

4. In the bucket's **Settings → Object lifecycle rules**, add a rule that aborts incomplete multipart uploads after 7 days.
5. **Block pending uploads (required, free).** A reviewer's upload is stored under `media/pending/` until an editor approves it, then moved to `media/` (`src/lib/mediaPlacement.ts`). On the media domain's zone, go to **Security → WAF → Custom rules → Create rule**:
   - Name: `Block pending media`
   - Expression (Edit expression), matching the decoded path and refusing encoded slashes, which Cloudflare leaves encoded but R2 decodes into the key:

     ```
     (http.host eq "media.<domain>" and (starts_with(lower(url_decode(raw.http.request.uri.path)), "/media/pending") or contains(lower(raw.http.request.uri.path), "%2f") or contains(lower(raw.http.request.uri.path), "%5c")))
     ```

   - Action: **Block**

   The free plan includes 5 custom rules. Check it afterwards: once an image is pending, its `media.<domain>/media/pending/…` address must answer 403, and so must the same address with the slashes written `%2F` (`/media%2Fpending/…`, `/media/pending%2F…`). Every other hostname that serves the bucket needs the same rule.

   Setting an approved image back to pending removes its public copy, but Cloudflare's cache may keep serving it until it expires: purge that URL (**Caching → Configuration → Custom purge**) when it matters. Staff still see pending images in the admin, served through `/api/media/file/…` after a permission check, then redirected to a short-lived signed R2 link.

### 2. API token

Go to **R2 → Manage API tokens → Create API token**, with permission **Object Read & Write** limited to the bucket(s) above. Cloudflare shows the Access Key ID and the Secret Access Key once. Paste them straight into Vercel.

### 3. Vercel environment variables

| Variable               | Value                                                                        | Sensitive |
| ---------------------- | ---------------------------------------------------------------------------- | --------- |
| `R2_BUCKET`            | Bucket name                                                                  | no        |
| `R2_ENDPOINT`          | `https://<account-id>.r2.cloudflarestorage.com` (bucket's S3 API, no bucket) | no        |
| `R2_PUBLIC_URL`        | Public URL from step 1.2, no trailing slash; leave unset without a domain    | no        |
| `R2_ACCESS_KEY_ID`     | From step 2                                                                  | yes       |
| `R2_SECRET_ACCESS_KEY` | From step 2                                                                  | yes       |

Set them for Production, plus Preview with the preview bucket, then redeploy. Files are stored under the `media/` key prefix (`media/pending/` while awaiting approval) and `documents/`.

### Notes

- **Approved media files are public by URL**; pending ones are not, as long as the WAF rule in step 1.5 is in place and `r2.dev` stays off. Documents (the policy PDF, under `documents/`) are public as soon as they are uploaded.
- Direct uploads are signed only for the accepted image types (`src/lib/clientUploadGuard.ts`). As defence in depth, add a Cloudflare **Transform Rule** on the media hostname that sets `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; img-src 'self'; sandbox`. Prefer a media hostname that cookies on the main site are not scoped to (don't set cookies on the parent domain).
- Accepted formats: JPEG, PNG, WebP, AVIF and GIF, up to 20 MB. SVG is refused because it can carry scripts.
- Each upload also gets `thumbnail` (400×300), `card` (768 wide) and `feature` (1600 wide) as WebP, plus `og` (1200×630 JPEG) for social previews.

## Scheduled publishing (P1-12)

Editors can schedule an article to be published or unpublished at a set time. Payload records each one as a job in its queue. The jobs run only when something calls `/api/payload-jobs/run`.

- **Vercel:** `vercel.json` sets up a Vercel Schedule (`payload-jobs`) that calls the endpoint every 15 minutes. Expect a scheduled article to appear up to about 30 minutes after its time: the schedule runs every 15 minutes, and on the Hobby plan each run can also be up to 15 minutes late. New schedules are active in production and inactive in Preview.
- **Access:** the endpoint runs only for a request with `Authorization: Bearer $CRON_SECRET` (Vercel sends it automatically) or for the Super Admin after 2FA. Without `CRON_SECRET`, only the Super Admin can run it.
- **Who it acts as:** each job publishes as the editor who scheduled it, with that editor's current permissions. If the article has since moved out of their scope, or their account was deactivated, the job fails and the article stays a draft. It also fails if a reviewer saved a newer draft after it was scheduled: an editor has to open the article, review that draft and publish it.

| Variable      | Value                                                        | Sensitive |
| ------------- | ------------------------------------------------------------ | --------- |
| `CRON_SECRET` | Random, at least 16 characters (e.g. `openssl rand -hex 32`) | yes       |

Set it for Production (and Preview if you enable the schedule there). Locally, no runner is needed: run a due job from the admin as Super Admin, or call the endpoint yourself.

## Review reports: files and retention (P2-23)

Review reports are confidential. Their files (PDF or Word) go to the private R2 bucket under `review-reports/` and are never on the public files domain, even once `R2_PUBLIC_URL` is set. Each download goes through Payload's file route (`/api/review-reports/file/…`), which checks read access and then redirects to a signed link that lasts 5 minutes. If a WAF rule protects `media/pending/` on the public domain, block `review-reports/` the same way.

The Super Admin sets how long reports are kept: **Editorial standards → Records → retention period (years)**. Left blank, reports are kept indefinitely. A Payload task (`purgeReviewReports`) is scheduled for 02:00 UTC each night. The next call to `/api/payload-jobs/run` after that time queues and runs it, so it needs no extra Vercel schedule. It deletes reports submitted before the cutoff, together with their files, and each deletion is written to the audit log. Payload records the scheduler's run dates in its `payload-jobs-stats` global, which only the Super Admin can read or change.

## Article codes (P1-12)

`MAA-` codes come from the Postgres sequence `articles_code_seq`. The P1-12 migration creates it. Never reset or recreate it by hand, because codes must never be reused. The app also recreates it if it's missing and moves it past the highest code in the table. Development databases need this, because schema push drops the sequence on every start.

## Email: Resend (P1-15)

Staff invites and password resets are sent through [Resend](https://resend.com). Without `RESEND_API_KEY` Payload sends nothing and only logs each email's recipient and subject. Until it is set up, the Super Admin gets each invite's link on screen and passes it on (below), and nobody can reset their own password by email.

1. In Resend, **add and verify the sending domain** (the DNS records go in Cloudflare). Use a subdomain such as `mail.<domain>` so the main domain's mail setup stays separate.
2. Create an API key with **Sending access** only, limited to that domain.
3. Set these in Vercel for Production (and Preview if previews should send email), then redeploy:

| Variable                 | Value                                                                | Sensitive |
| ------------------------ | -------------------------------------------------------------------- | --------- |
| `RESEND_API_KEY`         | From step 2                                                          | yes       |
| `EMAIL_FROM_ADDRESS`     | A sender on the verified domain, e.g. `noreply@mail.<domain>`        | no        |
| `NEXT_PUBLIC_SERVER_URL` | The site's public address, no trailing slash. Links in emails use it | no        |

**Invites:** an editor invites a reviewer from the users list (Super Admin can invite editors too). The account gets a random password nobody knows. The email links to the admin's set-password page and is valid for 7 days. After setting a password, the reviewer signs in and sets up 2FA. If the link expires or is lost, use **Send invite again** on the account's page: it issues a new link and the old one stops working. Deactivating an account cancels any pending link.

**When the email can't be sent** (Resend isn't set up, or it refused), the invite says so, and the Super Admin gets the set-password link once, with a copy button, to send to that person alone in a private chat. Whoever opens the link chooses the account's password, so editors never receive it: an editor who invites a reviewer then asks the Super Admin to open the account and press **Send invite again**. The same button serves someone who forgot their password while email is off.

**Links never use the request's address.** They are always built from `NEXT_PUBLIC_SERVER_URL`, so a forged `Host` header can't redirect a token to another site. On Preview this means links point to production unless the variable is set for Preview too.

### Emails and notices (P4-04)

Every email is set by one house template (`src/email/template.ts`): Arabic, right to left, the
site's name over a short rule, the action as a link, a dark scheme where the client supports it,
and the same words as plain text. No web fonts or images, so nothing in an email calls a third
party. What goes out:

| Email                           | To                                                                                                | Carries                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Invite, password reset          | The account                                                                                       | A set-password link                                                        |
| Revision request, node proposal | The other side of the step                                                                        | The step, the last comment or reasons, a link to the admin                 |
| New reader feedback             | The scope's editors; the Super Admins for a complaint or when no editor's scope holds the article | Kind, article, code and a link; nothing the reader wrote                   |
| Feedback closed                 | The sender                                                                                        | Outcome, the reply staff wrote, the article link; nothing the sender wrote |
| Contact message to the office   | The Super Admins                                                                                  | The message's number and a link; nothing the sender wrote                  |
| Contact message to a member     | The member (reply goes to the reader)                                                             | The message                                                                |
| Contact auto-reply              | The sender                                                                                        | Fixed words and the message's number                                       |

The reader-facing notices (feedback, contact) are sent only when `RESEND_API_KEY` is set, so a
date such as the feedback's `toldAt` or the contact message's `repliedAt` is never recorded for an
email that never left. **Closing a feedback message** emails the sender and fills `toldAt` (and a
complaint's decision-log `notifiedAt`), unless staff entered `toldAt` before closing because they
told the sender another way; if the email fails the message still closes and `toldAt` stays empty
for staff to fill. A failed email is logged by message number, never by address.

### Newsletter (P4-05)

Double opt-in, the list at Resend. The sign-up (footer, home block, `/النشرة`) shows only when
the Turnstile keys and `RESEND_API_KEY` are set; the home block also follows the Home global's
«إظهار الاشتراك في النشرة».

1. A reader leaves an address: checked, rate-limited (3 in 10 minutes, 10 a day from one
   connection) and verified with Turnstile. The address waits («بانتظار التأكيد») and gets a
   confirmation link, valid 7 days. The answer is the same whatever the address's standing, an
   address already subscribed gets nothing, and a second request within 10 minutes sends nothing.
2. The link opens `/النشرة?confirm=…`, where a button confirms (a bare visit does nothing: mail
   scanners open links). The address becomes «مشترك», is made a subscribed contact at Resend in
   `RESEND_NEWSLETTER_SEGMENT_ID`'s segment, and gets a welcome with the link to leave.
3. Leaving (`/النشرة?unsubscribe=…`, a button too) marks it «ألغى الاشتراك» here and
   unsubscribed at Resend.

Links are signed with `PAYLOAD_SECRET` (rotating it voids the links already sent). Requests
never confirmed are deleted once their link expires. The Super Admin reads the list under
«مشتركو النشرة» and may delete an address on its owner's request; the Resend contact goes with
it. `syncedAt` empty means Resend was not updated (logged); a later sign-up of a subscribed
address retries it.

**Sending an issue:** in Resend, a Broadcast to the newsletter segment, from
`EMAIL_FROM_ADDRESS`, with `{{{RESEND_UNSUBSCRIBE_URL}}}` in the footer. Someone who leaves from
a broadcast's link is unsubscribed at Resend only; our record still says «مشترك» until a sync
from Resend exists (not built), and Resend's status is the one that governs sending.

**Setup:** create the segment in Resend (Audience → Segments) and set
`RESEND_NEWSLETTER_SEGMENT_ID` on Vercel (Production). Optional: without it confirmed contacts
exist at Resend outside any segment.

## Reference import: Crossref and DataCite (P2-09)

Pasting a DOI on a new reference looks it up server-side in Crossref (`api.crossref.org`), then DataCite (`api.datacite.org`) for DOIs Crossref doesn't know. No account or key is needed. Optionally set `CROSSREF_MAILTO` (not sensitive) to a shared project contact address: Crossref then serves the requests from its "polite" pool, which is faster and more reliable. Without it lookups still work. If both services are down, editors see a message and can enter the reference by hand; BibTeX and RIS pastes never leave the server.

## Neon preview databases

The Vercel-managed Neon integration creates a database branch `preview/<git-branch>` for each branch with a preview deployment, and only deletes it once Vercel deletes that deployment (months, under its retention policy). The free plan allows 10 branches; when they run out, previews fail with "Resource provisioning failed".

`.github/workflows/neon-preview-cleanup.yml` deletes a PR's branch when the PR is closed or merged. It needs the repository variable `NEON_PROJECT_ID` (set) and the repository secret `NEON_API_KEY`: create an API key in the Neon Console (**Account settings → API keys**), then run `gh secret set NEON_API_KEY` in your own terminal and paste it at the prompt. To clean up by hand: `npx neonctl branches list --project-id <id>` and `npx neonctl branches delete <branch-id> --project-id <id>`.

## Search: Meilisearch (P3-12)

One index (default name `muakepedia`) holds every public entry: articles, concepts of the term base and approved classification nodes. Saves keep it current (hooks in `src/search/sync.ts`, run after the response); `pnpm search:reindex` rebuilds it from the database into `<index>_next` and swaps it in, so searching never stops. Without `MEILI_HOST` the site runs without search and saves skip the index.

**Set up (Meilisearch Cloud):** create a project, then in Vercel set, for **Production only**:

- `MEILI_HOST`: the project URL (e.g. `https://ms-….meilisearch.io`).
- `MEILI_ADMIN_KEY` (sensitive): the project's **Default Admin API Key**. Server-side only, never `NEXT_PUBLIC_`. Not the master key.
- `MEILI_SEARCH_KEY` (sensitive, optional): the project's **Default Search API Key**, used by the search page and the masthead's suggestions (P3-13), so reading never holds a key that can write. Also server-side only: the browser asks `/search/suggest`, never Meilisearch. Without it, queries use the admin key.

Then run `pnpm search:reindex` once with those values in your shell (or a pulled `.env`) and redeploy. To give Preview search as well, set the same host and key for Preview with `MEILI_INDEX=preview`: preview databases differ from production, and a shared index would mix them.

**Rebuild** after changing `src/search/` (settings, folding, document shape), after restoring a database, or when the log shows "Search sync failed". A sync that fails never fails the save, so the index can lag until then.

**Arabic:** Meilisearch's own Arabic handling (diacritics, alef forms, ة, the «ال» prefix) is kept; `src/search/fold.ts` adds ى/ي, ئ/ؤ, Persian letters, tatweel, Arabic-Indic digits and the article behind a proclitic («والكيمياء»), on documents and queries alike: every query goes through `foldQuery` and searches with `locales: ['ara', 'eng']` (`src/search/query.ts`). Synonyms come from the term base (a concept's terms) and the tree (a node's names and synonyms) and are written into the documents (`s_syn`), not into Meilisearch's synonym list, which stores many Arabic words in Persian spelling and then never matches.

## Cached pages and revalidation (P3-20)

Public pages are cached (ISR) and rebuilt on their first visit after a change, hourly at the latest. Anything published, unpublished, archived or withdrawn through the admin, the REST API or scheduled publishing refreshes the site by itself: no setting needed.

Writes made **outside the site** (a script run with `pnpm payload run`, a seed, a data fix) happen in another process and can't drop the site's cache themselves. Run such scripts with `REVALIDATE_URL` set to the site's endpoint, e.g. `REVALIDATE_URL=https://<site>/api/revalidate pnpm payload run <script>`: each write then asks the site to refresh. The request is signed with a key derived from `PAYLOAD_SECRET`, so the script needs the same secret as the site; without the variable, the pages catch up within the hour. The end-to-end tests set it to the server under test (`playwright.config.ts`).

## Reader feedback: Turnstile and the rate limit (P4-01)

Readers send suggestions, error reports and complaints from article pages; the form appears only
when both Turnstile keys are set, and the endpoint refuses everything without them.

1. Cloudflare dashboard → Turnstile → **Add widget**: mode _Managed_, hostnames the production
   domain (and `muakepedia.vercel.app` until the domain exists; add Preview hostnames if Preview
   should take feedback).
2. Vercel → Settings → Environment Variables: `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`
   (Production; Preview too, or Cloudflare's test keys there). Both are server-side only. Redeploy
   so the article pages are rebuilt with the form.
3. Local and CI use Cloudflare's test keys (always pass): site `1x00000000000000000000AA`, secret
   `1x0000000000000000000000000000000AA`.

The Turnstile script loads only when a reader opens the feedback leaf. Rate limit: 3 messages in
10 minutes and 10 a day per address, counted in the `feedback` table; the address is stored only
as a keyed hash (HMAC with `PAYLOAD_SECRET`), unreadable through the API. Messages go to the
active editors whose scope holds the article's node (complaints to the Super Admin only) and are
never deleted. They are worked in the inbox (P4-02); the emails are in «Emails and notices» below.

## Contact form: inbox, delivery and auto-reply (P4-03)

The contact page's form uses the same Turnstile keys (its own action, `contact`): it appears, and
the page joins the footer's sections, as soon as both keys are set; without them the endpoint
refuses everything. The script loads only once a reader starts writing.

- **Inbox:** every message is kept in «رسائل التواصل» (`contact-messages`), read and worked by
  the Super Admin only (notes, then closed); nobody changes what was sent or deletes a message.
- **To a team member** (one listed who agreed to messages): the message is also emailed to their
  address, with the reply going straight to the reader. Their address never reaches a browser.
- **Auto-reply:** the sender gets fixed words and the message's number, nothing they wrote, so the
  form can't send chosen text to someone else's address.
- **Email needs Resend** (`RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`): without it nothing is sent and
  the message is only kept in the inbox. `deliveredAt` and `repliedAt` on each message record what
  went; a failed email is logged and never loses the message.
- **Rate limit:** 3 in 10 minutes and 10 a day per address, counted in `contact_messages`, apart
  from feedback; the address stored only as the keyed hash.

## Performance budgets: Lighthouse CI (P5-02)

Every pull request builds the site on a database of its own, seeds one full article
(`pnpm perf:seed`: lead picture, equation, figure) and loads five pages five times each as a
phone on slow 4G. The job «Performance budgets» fails when a page's median passes a budget in
`lighthouserc.cjs`:

| Budget                         | Limit                                   |
| ------------------------------ | --------------------------------------- |
| Largest contentful paint (LCP) | 2.5 s                                   |
| Cumulative layout shift (CLS)  | 0.1                                     |
| Total blocking time            | 200 ms (stands in for INP, see below)   |
| First contentful paint         | 1.8 s                                   |
| Scripts · fonts · styles       | 195 KB · 290 KB · 25 KB, as transferred |

INP is measured on readers' own taps, so no lab run has it; its field figures are in Vercel's
Speed Insights (see Monitoring). The reports of a run are kept for a week as the artifact `lighthouse-reports`.

Locally, use a separate database, since the seed publishes an article: with `DATABASE_URL` set to
it, run `pnpm payload migrate`, `pnpm perf:seed`, `pnpm build`, then `pnpm perf`. A weight limit is
raised only on purpose, with the reason in the pull request.

## Security headers (P5-05)

Written in `src/security/headers.ts` and sent by `next.config.ts`; the admin's content policy comes from `src/proxy.ts`, which makes a nonce for each request.

| Where         | Scripts that may run                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin         | Only those carrying the request's nonce, and what they load                                                                                           |
| Public pages  | The site's own, inline ones, and Cloudflare Turnstile. The pages are cached, so they can't carry a nonce; what the policy limits is where data can go |
| API and files | None                                                                                                                                                  |

- **Adding an outside service** (analytics, error reports, another video player) means adding its address to that file; until then the browser blocks it and says so in its console.
- **R2:** the policies allow `R2_PUBLIC_URL` and `R2_ENDPOINT`. The public pages' policy is fixed when the site is built, so **redeploy after changing either**, or images are blocked.
- **After a Payload update**, `tests/unit/securityHeaders.test.ts` fails if Payload changed its inline theme script; it prints the new hash.
- **HSTS** covers every subdomain for two years. Before connecting a domain, check that all of its subdomains answer on HTTPS. `preload` is left out on purpose: it is hard to undo, so add it only once the domain has settled.

## Dependencies (P5-05)

`pnpm audit` should report nothing. Dependabot opens alerts and weekly update pull requests, and the "Dependency review" check refuses a pull request that brings in a dependency with a known high or critical fault. A fault in a package we don't install directly is fixed with an override in `pnpm-workspace.yaml`, with its advisory number; remove the override once the package above it catches up.

## Backups (P5-06)

| What               | Reaches back                                                                 | Covers                                            |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------- |
| Neon's own history | 6 hours on the free plan (or 1 GB of changes); 7 days on Launch, 30 on Scale | A mistake noticed quickly                         |
| Nightly dump to R2 | 30 days, and the first of each month for a year                              | Anything older, or losing the Neon project itself |

`.github/workflows/backup.yml` runs `scripts/db-backup.sh` each night at about 01:37 UTC (GitHub may start it late). It dumps production from one snapshot, uploads it, **downloads it again, restores it into a throwaway Postgres and compares every row and every sequence with production**. Any difference fails the run. On the first of the month it also opens the database as it was near the far end of Neon's history, on a throwaway branch, and checks that it reads and holds nothing newer. Both run by hand from **Actions → Database backup → Run workflow**.

A failed run is emailed to whoever last changed the workflow's schedule. **GitHub switches scheduled workflows off after 60 days without activity in a public repository**; the heartbeat below warns when a night passes without a run.

**Not covered:** uploaded files (images, documents, review reports). They live only in the media bucket; the dump holds their records, not the files.

### Set up

1. **Bucket.** Cloudflare → **R2 → Create bucket**: `muakepedia-backups`. Never the media bucket. Leave public access off (no custom domain, no `r2.dev`): a dump holds staff emails, password hashes, two-factor secrets and readers' messages.
2. **Rules**, in the bucket's **Settings**:
   - **Object lifecycle rules:** delete objects under `nightly/` after 30 days, and under `monthly/` after 365 days.
   - **Bucket lock rules:** retention 14 days, no prefix. Nobody can then delete or overwrite a fresh backup, even with the key below.
3. **Key.** **R2 → Manage API tokens → Create API token**: **Object Read & Write**, limited to `muakepedia-backups` only.
4. **GitHub.** In your own terminal, in the project folder; each `secret` line asks for the value:

   ```sh
   gh variable set R2_BACKUP_BUCKET --body muakepedia-backups
   gh secret set R2_BACKUP_ENDPOINT            # https://<account-id>.r2.cloudflarestorage.com
   gh secret set R2_BACKUP_ACCESS_KEY_ID
   gh secret set R2_BACKUP_SECRET_ACCESS_KEY
   ```

   `NEON_API_KEY` and `NEON_PROJECT_ID` are already there (Neon preview databases, above).

5. **Keep a copy of `PAYLOAD_SECRET`** in a password manager. It isn't in the database, and a new one signs everybody out.

### Recover

**A mistake in the last hours** (text deleted, a bad data fix): Neon Console → the project → **Backup & Restore** → choose the time → restore the production branch. The address stays the same. Whatever was written after that time leaves the site; Neon keeps the state before the restore as a backup branch.

**Anything older, or Neon itself is gone:**

1. Create an empty database: a new one in the Neon Console, or any Postgres of the same major version or newer. Copy its direct address (without `-pooler`).
2. Restore into it. You need Docker, `jq`, and the bucket's values in the shell (`read -rs NAME && export NAME` keeps them out of its history):

   ```sh
   export R2_BACKUP_BUCKET=muakepedia-backups R2_BACKUP_ENDPOINT=… R2_BACKUP_ACCESS_KEY_ID=… R2_BACKUP_SECRET_ACCESS_KEY=…
   scripts/db-backup.sh list
   TARGET_DATABASE_URL=… scripts/db-backup.sh restore latest     # or a key from the list
   ```

   It refuses a database that already holds tables, and ends with "identical to the original".

3. Point the site's `DATABASE_URL` at the new database on Vercel and redeploy, which also rebuilds the cached pages.
4. Rebuild the search index (`pnpm search:reindex`).

Never restore over the live database. Without `TARGET_DATABASE_URL`, the same command is a harmless drill.

**Free-plan traffic:** Neon allows 5 GB a month out of the database, and each dump leaves uncompressed. Once the database passes about 150 MB, nightly dumps use most of it: move to a paid plan or dump less often.

## Monitoring (P5-07)

| What            | Where                   | Tells you                                                                          |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Errors          | Sentry → Issues         | Faults on the server, in readers' browsers and in the admin                        |
| Uptime          | Sentry → Monitors       | `/api/health` stopped answering                                                    |
| Nightly backup  | Sentry → Monitors       | A backup failed, or no run by about 13:37 UTC (`scripts/backup-heartbeat.sh`)      |
| Visits          | Vercel → Analytics      | Pages read, countries, devices, referring sites                                    |
| Real page speed | Vercel → Speed Insights | LCP, CLS and INP as readers had them; the budgets above are the laboratory figures |

**What is sent.** Reports hold the error, its place in the code, the page's address without its query, and the browser's name. No cookies, form contents, query values, email addresses or IP addresses (`src/monitoring/options.ts`, `scrub.ts`). Analytics use no cookies and also drop the query, which can hold a search or a link's token. Name both services in the privacy policy.

**What is reported.** Errors nobody caught, and everything written with `payload.logger.error`; code that uses `console.error` instead calls `report()` from `src/monitoring/report.ts`. Refusals (wrong password, no access) are not faults and are left out. The same fault is sent once in 10 minutes per server instance. Readers' browsers fetch Sentry's code only after an error.

**The health check leaves the database alone:** asking it every few minutes would keep it awake and use up Neon's free compute hours. If the database is down, the job runner fails and reports it within 15 minutes.

### How it is set up

Done on 2026-12-30; to repeat only for a new account or domain.

1. **Account.** sentry.io, free Developer plan, data stored in the **European Union** (it can't be changed later): organization `khaled-7p`, project `muakepedia`.
2. **Privacy**, in the project's **Settings → Security & Privacy**: IP addresses are not stored, and an advanced rule removes `$user.geo`, the place Sentry works out from the address before dropping it.
3. **Vercel**, production only: `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` and the secret `SENTRY_AUTH_TOKEN`. Redeploy after a change: the address is built into the pages. The token is an organization token (Sentry → **Settings → Organization Tokens**); without it everything works, but reports from browsers show minified code.
4. **Uptime.** The monitor "Muakepedia answers" asks `/api/health` every 5 minutes and opens an issue after three failures. **Change its address when the domain changes.**
5. **Backup.** The GitHub variable `SENTRY_DSN`; the first run created the monitor `nightly-backup`.
6. **Alerts**, by email: high-priority issues, and "Site down or backup missed" for outages of any priority.
7. **Vercel.** **Analytics** and **Speed Insights** in the project.

From a terminal, `sentry issue list` shows the open issues (`sentry auth login` first).

**Free limits:** Sentry 5,000 errors a month, one uptime and one scheduled-job monitor; Vercel 50,000 page views a month and 10,000 speed measurements in 30 days, after which they pause and nothing is charged.

## Quality audit: link checks and the quarterly sample (P5-07a)

Both run from Payload's job queue through `/api/payload-jobs/run`, like the purge of review reports, so they need no schedule of their own and no environment variables. If the server is stopped in the middle of a scheduled task, the run is closed as failed after an hour, reported to Sentry, and the next one is queued as usual.

### External links (nightly, 03:00 UTC)

The task `checkLinks` (`src/links/`) checks the addresses and DOIs in the reference library and the external links in the text of published articles. Results are in the admin under **فحص الروابط الخارجية**, and broken links also appear on the dashboard. Editors and the Super Admin see them.

- **Broken** means a definite answer (404, 410, an unregistered DOI or a host that no longer exists) from two checks on different nights. Everything else that isn't fine is **unverified**: many publishers refuse robots, and some sites are down for a night or closed to other countries. Open those by hand.
- **What it can't see:** some sites answer "200 OK" with a page saying nothing was found (who.int does), and a page can change its content at the same address. Those count as working; the quarterly sample is where a person looks.
- **How often:** working links about once a month, the rest weekly. Up to 300 links and 150 seconds a night; what doesn't fit waits for the next night.
- **Archived copies:** for a link that is gone, the checker asks the Internet Archive for the copy nearest the date the page was read. An editor opens it, then ticks the approval box; saving adds it to the references that have no copy. If one of them is missing required details, the message names it: complete it, then approve again. When another reference starts using the same dead address, the box is cleared so the copy can be approved for it too. Readers then see «نسخة مؤرشفة (الرابط الأصلي لا يعمل)» after the entry. Nothing found automatically is shown to readers before that.
- **A broken link in an article's text** is corrected in the article itself.
- **What leaves the site:** a plain request to each address, naming the site; DOIs go to doi.org and broken addresses to archive.org. The checker contacts public addresses on ports 80 and 443 only, so a link can't be used to reach anything internal.

### Quarterly sample (first day of the quarter, 05:00 UTC)

The task `drawQualitySample` opens a report under **المراجعة العينية بعد النشر** with published articles and terms drawn at random, and at least one article from each level reviewed by yearly sample (level D). If nothing is published, no report is opened. The Super Admin can open the current quarter's report earlier by saving a new one. There is one report a quarter.

1. Editors open each row and mark metadata, sources, links and terminology, with a note on every error. The system lists what it noticed itself. Nobody can check an article they are credited on.
2. The Super Admin writes the conclusion and closes the report once every row is done. A closed report can't be changed, and no report can be deleted.

The sizes (10 articles and 20 terms) are starting values of ours, since the policy sets none: **Editorial standards → المراجعة العينية**.

## Importing existing content (P6-01)

`/admin/import` («استيراد المحتوى», under «المقالات» in the menu), for editors and the Super Admin. Nothing to configure. Files are read in the editor's browser (`mammoth`, `read-excel-file`, loaded when a file is chosen) and are not kept; what they hold is saved through the site's API as that editor, so an editor can only place articles inside their own scope. Everything created is in the audit log.

**Order:** authors and references first, then articles, since a sheet of articles names both.

**Word files.** One `.docx` for each article, 40 MB at most; `.doc` and password-protected files must be saved again first. Google Docs: File › Download › Microsoft Word. Headings are recognised by Word's styles (Heading 1, 2, 3), not by bold text; the title by the Title style, a lone opening Heading 1, or the file's name. A caption above a table («الجدول 1: …») becomes its title. What needs work afterwards is listed beside each file:

- Images: upload them to the media library with their alt text, credit and licence, then replace each `⟦صورة⟧` mark.
- Equations: enter them with the equation block in place of each `⟦معادلة⟧` mark. Equations made with MathType count as images.
- Typed references and author–date citations stay text: add the sources to References, cite them, and delete the typed list.

An article still holding a mark is refused when published.

**Sheets.** `.xlsx` (the first sheet) or `.csv`, 500 rows at most, the first row holding the headings; the template has them all, with the accepted values on its second sheet. Names: «العائلة، الاسم», separated by semicolons. Dates: `2026-12-31`. A source tier missing from the sheet can be chosen for all its rows. A row with a problem is left out and says why; correct the file and send it again, as rows already saved are skipped (authors by name or ORCID, references by DOI or title and year, articles by title). Two different authors of the same name have to be added by hand.

## Staff accounts: adding people (P6-02)

Only the Super Admin adds editors and gives them their areas. Send each new person the [Arabic guide](EDITOR_GUIDE.md) with their invite. Do it in this order, since a reviewer needs an editor to work under.

1. **Editors.** Users → «دعوة حساب جديد» → name, email, role «محرر». Without email set up, copy the link shown and send it to that person alone (see Email above).
2. **Their areas.** Open the new account and choose its areas of the tree. An area covers everything beneath it, so a whole domain is one choice. An editor with no area can't edit or publish any article.
3. **Extra duties**, on the same page, if they have them: knowledge engineer (the tree and its proposals) or terminologist (verifying terms).
4. **Reviewers.** Invite them with role «مراجع» and their supervising editor. They work in that editor's areas and need none of their own.
5. **Link authors to accounts.** If someone on the staff also writes, choose their account on their author record. That is what keeps them from approving their own work.
6. **When someone leaves**, untick «الحساب نشط». Never delete the account: its history stays.

Before launch, check that:

- every top-level domain with content has an editor;
- each article has someone other than its authors to publish it. Nobody publishes an article that credits them, the Super Admin included, so one person alone can't both write and publish;
- level D terms have two people to check them;
- there is a **second Super Admin** (invite an editor, then change the role on their account). Only another Super Admin can reset a lost authenticator or send a new password link from the admin. With a single one, keep the password and the authenticator's backup somewhere safe.

## Launch content gate (P6-07)

The Super Admin's dashboard has a widget, «جاهزية المحتوى للإطلاق», that checks what is published against the conditions of the editorial policy (chapter 15). If it isn't there, add it from the dashboard's own edit mode or reset the layout: a layout saved earlier doesn't pick up new widgets.

| Condition            | Met when                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Published articles   | There is at least one                                                                                                                              |
| Review               | Every one has its level's minimum review, or was published by a recorded exception. Its page then states the review it had, or «دون مراجعة مكتملة» |
| Checklists           | Every one has a signed checklist for its current version                                                                                           |
| Pilot dossier        | A dossier approved for production has at least one published article                                                                               |
| Term base            | There are published terms, and each has a source                                                                                                   |
| Framework and policy | Both documents are published with their version number                                                                                             |
| About page           | It has an introduction or text                                                                                                                     |

The system can't judge the rest, so a person checks it before launch: no filler content, and no figures, reviewers or partners that are invented or unconfirmed.

**The pilot dossier** follows the framework's appendix A:

1. Create the dossier as «مقترح» with its rationale and scope.
2. At least two people assess it independently, then the Super Admin records the selection decision, with the alternatives considered.
3. Complete the seven sections, then record the decision approving it for production.
4. Write, review and publish its first articles, and document their terms.
5. Write down what worked, what didn't and what to change in the framework. The values the documents mark as proposals are then adjusted in «المعايير التحريرية».

One person can't do it alone: it takes two assessors, and someone other than the author to review and publish.
