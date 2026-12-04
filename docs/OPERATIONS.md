# Operations

Setup that lives outside the repository. Secrets go in Vercel's environment variables, never in git.

## Media storage: Cloudflare R2 (P1-10)

Uploads go to R2 whenever `R2_BUCKET` is set. Without it, which is normal for local development, they stay on disk in `./media`.

### 1. Bucket

1. In the Cloudflare dashboard, go to **R2 → Create bucket**. Use one bucket per environment, e.g. `muakepedia-media` for production and `muakepedia-media-preview` for previews.
2. In the bucket's **Settings → Public access**, connect a custom domain (recommended, e.g. `media.<domain>`). The `r2.dev` subdomain works for testing but is rate-limited. That public URL is `R2_PUBLIC_URL`.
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

### 2. API token

Go to **R2 → Manage API tokens → Create API token**, with permission **Object Read & Write** limited to the bucket(s) above. Cloudflare shows the Access Key ID and the Secret Access Key once. Paste them straight into Vercel.

### 3. Vercel environment variables

| Variable               | Value                                                                        | Sensitive |
| ---------------------- | ---------------------------------------------------------------------------- | --------- |
| `R2_BUCKET`            | Bucket name                                                                  | no        |
| `R2_ENDPOINT`          | `https://<account-id>.r2.cloudflarestorage.com` (bucket's S3 API, no bucket) | no        |
| `R2_PUBLIC_URL`        | Public URL from step 1.2, no trailing slash                                  | no        |
| `R2_ACCESS_KEY_ID`     | From step 2                                                                  | yes       |
| `R2_SECRET_ACCESS_KEY` | From step 2                                                                  | yes       |

Set them for Production, plus Preview with the preview bucket, then redeploy. Files are stored under the `media/` key prefix.

### Notes

- **Every file in the bucket is public by URL.** A reviewer's pending upload is kept out of the public API and from listings until an editor approves it, but anyone who knows its file URL can open it. Don't upload material that must stay confidential.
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

## Article codes (P1-12)

`MAA-` codes come from the Postgres sequence `articles_code_seq`. The P1-12 migration creates it. Never reset or recreate it by hand, because codes must never be reused. The app also recreates it if it's missing and moves it past the highest code in the table. Development databases need this, because schema push drops the sequence on every start.
