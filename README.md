# MediCare AI

MediCare AI is a healthcare management portal for patients, doctors, and administrators. It combines appointment scheduling, records and prescriptions, health trends, and an educational assistant in a responsive React interface.

**[Open the live MediCare AI portal](https://medicare-ai-portal.vercel.app/)**

The live app uses React and Vite on Vercel, an Express API on Vercel Functions, Neon PostgreSQL, and private Vercel Blob storage. Create a patient account to try the live portal. Hosted report uploads are limited to 4 MB, and the Care assistant currently provides labeled, scripted educational guidance.

## Run the demo

Use Node.js 22+ and npm. On Windows, open the project folder and double-click **Start MediCare AI.cmd**. The launcher installs and builds on the first run, then opens the browser when the server responds. Keep the launcher window open while using the demo.

To start it from a terminal, run these commands from the project directory.

```sh
npm ci
npm run build
npm run demo
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). The demo opens the patient dashboard on the first visit. Use **Account menu → Sign out or switch demo** to try the doctor and admin views. All sample health information is fictional. The demo keeps its PostgreSQL data and uploads in separate folders under `.data/`. Demo access is disabled when using a remote database or production mode.

| Demo role | Account | What to try |
| --- | --- | --- |
| Patient | `alex@demo.medicare.test` | Book or move a visit, log a reading, upload a report, and open the assistant |
| Doctor | `sarah@demo.medicare.test` | Publish availability, open a patient chart, create a prescription or visit note |
| Admin | `admin@demo.medicare.test` | Filter user accounts, verify a doctor, or deactivate a test user |

The demo password is `MediCare-demo-27!` if you prefer to use the sign-in form. Without an OpenAI key the demo assistant uses a small set of labeled, scripted replies.

## Development

Run `npm ci` to install dependencies. Optionally copy `.env.example` to `.env`. Run `npm run dev` and open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite forwards API requests to port 3001. Set `PUBLIC_ORIGIN=http://127.0.0.1:5173` if testing password reset emails from Vite.

- Without `DATABASE_URL`, development uses persistent embedded PostgreSQL through PGlite. With a URL, Express uses a pooled PostgreSQL connection.
- Without configured object storage, local development stores reports under `.data/private-reports`.
- `npm run migrate` applies the schema. The server also runs the migration on startup under a database advisory lock.
- `npm test` covers sessions and roles, booking conflicts, rescheduling and cancellation, private files, access auditing, clinician verification, password resets, and assistant safeguards. Tests use synthetic data in memory by default. Set `TEST_DATABASE_URL` to run the same tests against a dedicated, empty PostgreSQL database.
- `npm run build` compiles the frontend into `dist/`. `npm start` serves the application and API on one origin.

## Workflows

- **Patients** can search for verified doctors by specialty, book or reschedule a visit, cancel future visits, open records and prescriptions, upload and download reports, log readings, and see appointment notifications and reminders. One reading is recorded per metric and date. The blood pressure chart tracks systolic readings.
- **Doctors** can update their specialization and profile, publish 30-minute appointment slots, manage visits, and create visit notes, reports, and written prescriptions for connected patients. A doctor must be verified by an administrator. Record access requires a confirmed or completed visit with that patient. Video visits track the visit type and require the clinic to provide a meeting link.
- **Administrators** can search, verify, activate, and deactivate accounts. Administrative account management excludes clinical records.
- **Reminders** appear in the portal during the 24 hours before a confirmed visit. The notification panel refreshes when opened and while the portal is visible. SMTP is used for password reset emails.

## Deploy

### Docker with a same-origin Express API

Deploy the Node container behind an HTTPS reverse proxy and use managed PostgreSQL and a private S3-compatible bucket. The app uses a single HTTPS origin for the frontend and API.

1. Copy `.env.production.example` to a secret-managed environment, and provide the variables for your deployment. Use `DATABASE_URL` with certificate-verified TLS and `DB_CA_FILE` when a custom CA is needed. Set `PUBLIC_ORIGIN` to the exact external HTTPS origin and `TRUST_PROXY` to the ingress hop count. Block direct external access to the application port.
2. Configure a private bucket with public access blocked, default server-side encryption, and credentials scoped to the reports bucket. Use workload credentials where supported. Add a report malware-scanning or quarantine process before accepting uploads from real users.
3. Configure `SMTP_URL` and `EMAIL_FROM` for reset emails. Configure `OPENAI_API_KEY` and `OPENAI_MODEL` server-side to enable live AI responses. Credentials belong in a secret manager and should be rotated outside the app.
4. Build and deploy. Example for a single container behind a proxy on its host:

```sh
docker build -t medicare-ai .
docker run -d --name medicare-ai --env-file .env.production -p 127.0.0.1:3001:3001 medicare-ai
```

5. Provision the first administrator by injecting `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` as one-time secrets and running `node scripts/admin.js` from the application image with the database environment. There is no default production administrator. Remove the bootstrap password from the deployment environment after provisioning.
6. Point the ingress health check to `GET /api/health`. Configure backing-service backups, log and audit retention, and gateway rate limiting. The in-process rate limits are per instance, so enforce a shared ingress limit for a multi-instance deployment.

The application uses server-side sessions with hashed random tokens, HTTP-only cookies, passwords hashed with scrypt, same-origin mutation checks, one-time reset links, server-side role and ownership checks, private report downloads, and audit events for doctor record access and report file operations. Production also sets secure cookies and transport security headers. Uploaded files are checked for supported signatures and size, and served as attachments.

For real patient use, have clinical, security, and privacy owners review the deployment, care-relationship and retention rules, data processing agreements, and operational controls. The project has no regulatory certification. Run provider-connected smoke checks before rollout.

### Vercel with an integrated API

Vercel serves the Vite build and runs the Express API on a Node.js Function at the same origin. Link the project in the Vercel CLI and configure these production environment variables before deploying.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | TLS-enabled pooled connection URL for managed PostgreSQL |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN` | Credentials for a **private** Vercel Blob store. A store ID uses the Vercel runtime OIDC token. The Docker deployment's private S3 option is also supported. |
| `PUBLIC_ORIGIN` | Canonical HTTPS origin for browser requests and password reset links. Vercel uses `VERCEL_PROJECT_PRODUCTION_URL` when this override is absent. |
| `ADDITIONAL_PUBLIC_ORIGINS` | Optional comma-separated list of approved HTTPS origins, such as `https://care-alias.example.com`. Use exact origins without trailing slashes, paths, or wildcards. |
| `OPENAI_API_KEY` | Optional, enables live Care assistant answers. |
| `CARE_GUIDANCE_MODE` | Set to `scripted` to offer labeled educational guidance without an OpenAI key. |
| `SMTP_URL` and `EMAIL_FROM` | Optional, enable password reset email. |

```sh
npx vercel login
npx vercel link
npx vercel deploy --prod
```

Open the canonical production URL and create a fresh patient account. The hosted setup caps reports at 4 MB to leave room for multipart form data within the Vercel Function payload limit. Verify `/api/health`, registration, and upload and download of a fictional report before sharing the URL. [Vercel Functions payload limit](https://vercel.com/docs/functions/limitations#request-body-size)

### Vercel frontend with an HTTPS Express API

Deploy the Docker service and backing services above first. Set the backend's `PUBLIC_ORIGIN` to the exact production Vercel project origin or custom domain. Set `MEDICARE_API_ORIGIN` in the build shell to the Docker service's reachable HTTPS origin. Database, storage, email, and OpenAI credentials belong in the backend environment.

From this directory, sign into the Vercel CLI and link the frontend project. Build the frontend and upload its prebuilt artifact.

```sh
npm ci
npx vercel login
npx vercel link
node scripts/build-vercel.mjs
npx vercel deploy --prebuilt --prod
```

The artifact serves static assets on Vercel and proxies browser requests under `/api` to the Express service with caching disabled. The browser stays on the Vercel origin for secure session cookies, origin checks, and authenticated report downloads. Use the configured production URL for sign-in. Before sharing it, verify `/api/health`, sign in, and test upload and download with a fictional report near the 8 MB limit. [Vercel external rewrites](https://vercel.com/docs/routing/rewrites) · [Prebuilt deployments](https://vercel.com/docs/cli/deploy#prebuilt)

## Healthcare assistant

With a server-side key, the chatbot uses the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) and passes up to 11 recent messages for context. The application keeps the active conversation in browser memory. It does not save chat history in PostgreSQL. The API request sets `store: false`. Use an approved provider configuration and review its data handling before enabling the assistant for real users.

Users can ask about general health topics, report terms, broad specialties, and booking steps. The assistant accepts typed de-identified excerpts and never automatically reads or sends records or report files. Its instructions prohibit diagnosis, prescriptions, and definitive report interpretation. It also displays an emergency notice and routes recognized emergency phrases directly to a local-emergency-services message. The phrase check cannot recognize every emergency. [MedlinePlus emergency guidance](https://medlineplus.gov/ency/article/001927.htm)

## Stack and layout

| Directory | Purpose |
| --- | --- |
| `src/` | React pages, reusable UI, Tailwind CSS, Framer Motion, Lucide icons, and Recharts |
| `api/` | Vercel Function adapter for the Express API |
| `server/` | Express routing, PostgreSQL schema, server-side sessions, report storage, and AI integration |
| `scripts/` | Demo, migration, and administrator setup |
| `test/` | HTTP integration tests using embedded PostgreSQL |
| `public/` | Application mark and dashboard artwork |

The built-in image generation tool created `public/care-hero.jpg`. The brief called for a cinematic teal stethoscope with a silver chestpiece on dark emerald satin, concentrated on the right with a quiet dark-teal area on the left for the dashboard copy, without text or logos.
