<p align="center">
  <img src="public/mark.svg" alt="" width="56">
</p>

<h1 align="center">MediCare AI</h1>

<p align="center"><strong>Healthcare management portal for patients, doctors, and administrators</strong></p>

<p align="center">
  <a href="https://medicare-ai-portal.vercel.app/"><img alt="Open the live Vercel portal" src="https://img.shields.io/badge/Live%20Portal-Vercel-0F766E?style=for-the-badge&amp;logo=vercel&amp;logoColor=white"></a>
  <img alt="React frontend" src="https://img.shields.io/badge/Frontend-React-087EA4?style=for-the-badge&amp;logo=react&amp;logoColor=white">
  <img alt="Express API" src="https://img.shields.io/badge/API-Express-5145CD?style=for-the-badge&amp;logo=express&amp;logoColor=white">
  <img alt="Neon PostgreSQL" src="https://img.shields.io/badge/Database-PostgreSQL-336791?style=for-the-badge&amp;logo=postgresql&amp;logoColor=white">
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Styling-Tailwind%20CSS-0369A1?style=for-the-badge&amp;logo=tailwindcss&amp;logoColor=white">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-B45309?style=for-the-badge"></a>
</p>

---

## 📌 Overview

MediCare AI brings appointments, medical records, prescriptions, and health readings into one portal. Patients can see their next visit, follow their care timeline, and find verified doctors. Clinicians manage availability and records for patients in their care, and administrators verify clinician accounts.

**[Open the live MediCare AI portal](https://medicare-ai-portal.vercel.app/)** and create a patient account to try it. The hosted portal accepts private report uploads up to **4 MB**. The Care assistant currently gives labeled, scripted educational guidance.

## ✨ Key features

- 📅 **Appointments** — search verified doctors by specialty, book a visit, reschedule, or cancel. Confirmed visits show a reminder within 24 hours of the appointment.
- 🗂️ **Care timeline** — open visits, reports, prescriptions, and clinician notes from a single chronological view.
- 📈 **Health trends** — log resting heart rate, systolic blood pressure, and daily steps. Charts show the latest reading and the change from the previous one.
- 🔒 **Private reports** — upload and download PDFs, PNGs, or JPEGs through authenticated routes with storage and record-access controls.
- 🩺 **Clinician tools** — publish 30-minute slots, manage visits, and add notes, prescriptions, and reports. A confirmed or completed visit establishes the clinician's access to a patient's records. For video visits, the clinic shares the meeting link separately.
- 🛡️ **Administration** — search accounts, verify clinicians, and activate or deactivate users.
- 💬 **Care assistant** — ask about a health term, prepare for a visit, or find the right type of clinician to speak with. Live OpenAI replies are available through server-side configuration.
- 🌙 **Responsive layout** — use the portal on desktop or mobile with light and black dark themes.

## 🛠️ Technology stack

| Layer | Technologies |
| --- | --- |
| Interface | React, Vite, Tailwind CSS, Framer Motion, Lucide, Recharts |
| API | Node.js, Express, Zod, Helmet |
| Authentication | PostgreSQL-backed sessions, secure HTTP-only cookies, scrypt password hashing |
| Database | Neon PostgreSQL in production and PGlite for the local demo |
| Report storage | Private Vercel Blob in production and private S3-compatible storage for Docker |
| Assistant and email | Optional OpenAI Responses API and SMTP |
| Deployment and tests | Vercel Functions, Docker, Node.js test runner |

## 🏗️ Architecture

```mermaid
flowchart LR
    Users["Patients · Doctors · Administrators"] --> Portal["React care portal"]
    Portal --> API["Express API<br/>Vercel Functions"]
    API --> DB[("Neon PostgreSQL")]
    API --> Blob[("Private Vercel Blob")]
    API -.-> AI["OpenAI<br/>when configured"]
    API -.-> Email["SMTP<br/>when configured"]

    classDef people fill:#dbeafe,stroke:#2563eb,color:#172554;
    classDef application fill:#ccfbf1,stroke:#0f766e,color:#134e4a;
    classDef storage fill:#ede9fe,stroke:#7c3aed,color:#2e1065;
    classDef optional fill:#fef3c7,stroke:#b45309,color:#451a03;
    class Users people;
    class Portal,API application;
    class DB,Blob storage;
    class AI,Email optional;
```

The browser calls the Express API at the same origin. PostgreSQL stores accounts, sessions, appointments, records, and readings. Report files stay in private object storage and are retrieved through an authenticated download route. The API enforces role and record ownership checks and audits clinician record access and report operations.

## 🚀 Run the demo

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

## 🧪 Development and tests

Run `npm ci` to install dependencies. Optionally copy `.env.example` to `.env`. Run `npm run dev` and open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite forwards API requests to port 3001. Set `PUBLIC_ORIGIN=http://127.0.0.1:5173` if testing password reset emails from Vite.

- Without `DATABASE_URL`, development uses persistent embedded PostgreSQL through PGlite. With a URL, Express uses a pooled PostgreSQL connection.
- Without configured object storage, local development stores reports under `.data/private-reports`.
- `npm run migrate` applies the schema. The server also runs the migration on startup under a database advisory lock.
- `npm test` covers sessions and roles, booking conflicts, rescheduling and cancellation, private files, access auditing, clinician verification, password resets, and assistant safeguards. Tests use synthetic data in memory by default. Set `TEST_DATABASE_URL` to run the same tests against a dedicated, empty PostgreSQL database.
- `npm run build` compiles the frontend into `dist/`. `npm start` serves the application and API on one origin.

## ☁️ Deployment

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

## 💬 Healthcare assistant

With a server-side key, the chatbot uses the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) and passes up to 11 recent messages for context. The application keeps the active conversation in browser memory. It does not save chat history in PostgreSQL. The API request sets `store: false`. Use an approved provider configuration and review its data handling before enabling the assistant for real users.

Users can ask about general health topics, report terms, broad specialties, and booking steps. The assistant accepts typed de-identified excerpts and never automatically reads or sends records or report files. Its instructions prohibit diagnosis, prescriptions, and definitive report interpretation. It also displays an emergency notice and routes recognized emergency phrases directly to a local-emergency-services message. The phrase check cannot recognize every emergency. [MedlinePlus emergency guidance](https://medlineplus.gov/ency/article/001927.htm)

## 📁 Project structure

| Directory | Purpose |
| --- | --- |
| `src/` | React pages, reusable UI, Tailwind CSS, Framer Motion, Lucide icons, and Recharts |
| `api/` | Vercel Function adapter for the Express API |
| `server/` | Express routing, PostgreSQL schema, server-side sessions, report storage, and AI integration |
| `scripts/` | Demo, migration, and administrator setup |
| `test/` | HTTP integration tests using embedded PostgreSQL |
| `public/` | Application mark and dashboard artwork |

The built-in image generation tool created `public/care-hero.jpg`. The brief called for a cinematic teal stethoscope with a silver chestpiece on dark emerald satin, concentrated on the right with a quiet dark-teal area on the left for the dashboard copy, without text or logos.

## ⚖️ License

MediCare AI is available under the [MIT License](LICENSE).
