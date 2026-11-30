# BatchMemory

Voice-assisted production memory for textile dyeing units. React/TypeScript dashboard, an authenticated Cloudflare Worker API, and shared Cloudflare D1 storage. Production starts with an empty database: no example unit, staff, batches, machines, observations, measurements, or findings are inserted.

## Start with one command

With Docker running, open the repository folder and run:

```sh
docker compose up --build
```

Open **http://localhost:3000**. Use the setup code printed in the startup logs to create your actual administrator account. Then configure your unit, machines, and batches. Records persist in a Docker volume. No demo data or API key is required. See [Docker setup and staff accounts](docs/DOCKER.md).

The Docker installation uses local email/password sign-in and SQLite. A hosted Sites installation uses ChatGPT sign-in and managed D1 storage. Each installation has its own records and access assignments.

## What it does

- Operators capture Hindi, English, or Hinglish observations, correct critical details, and explicitly confirm saves.
- Quality engineers add measurements, record explanations as unverified, and approve findings separately.
- Managers retrieve previous incidents with supporting evidence, attempted fixes, and review status.
- Role-aware Home keeps recording, search, and quality review easy to find.

Browser speech support varies. Similarity retrieves evidence; it does not establish causation or generate chemical recipes.

## First use on a hosted Site

1. Open the private Site and sign in with ChatGPT as the configured site owner.
2. Enter your actual unit name on **Set up your production workspace**. This registers your real signed-in identity as administrator.
3. Open **Settings**, or use **Set up machines & batches** on Home. Register actual machine numbers and batch IDs. Fabric, material code, supplier, and aliases are optional; missing details stay unknown.
4. Assign staff using their actual sign-in emails. Separately share the private Site with approved staff using Sites access controls. A workspace assignment does not grant platform access, and no invitation email is simulated or sent.
5. Operators capture observations; managers search and export history; quality engineers attach results and separately approve findings. Administrators manage configuration and authorized records. There is no role-switching control.

## Daily use

Home shows one main action for the signed-in role: **Record an observation**, **Find past incidents**, or **Review observations**. Administrators and managers see setup guidance while machines or batches are missing. Below it are relevant shortcuts and up to three recent observations. Charts, duplicate dashboard tabs, table filters, and export controls are kept off Home.

Use the main navigation for **Record observation**, **Find past incidents**, and **Review quality**; capture and review entries appear only for assigned roles that can perform them. **Settings** contains catalogs, staff access, and exports. Voice settings are available on capture and search screens. The full incident history still contains search, review-status filters, evidence, and older-record loading.

## Data and trust

- Records are shared in D1, not localStorage. Every API write checks signed-in platform identity and the current server-side membership role. Unassigned users cannot read production records.
- `BOOTSTRAP_OWNER_EMAIL` is configured as a server runtime secret and limits first setup to the actual Site owner. It is never included in the browser bundle. It must match the verified ChatGPT sign-in email. The owner cannot be demoted or removed through the application.
- Capture requires a registered batch, a registered machine or explicit unknown, validated timestamps and fields, and explicit save approval. Supplied observations cannot set measured results or approve themselves.
- Save request IDs make retried captures idempotent. Database writes and audit events are transactional. Quality updates use record versions; stale or simultaneous changes receive HTTP 409 rather than overwriting another review. The UI refreshes the affected record after a conflict while preserving entered text. The incident panel also has a Refresh record action.
- Results, unverified explanations, and approvals are distinct operations. Changed evidence or explanation clears approval. Server audit events record actor ID, email, assigned role, server timestamp, and action. Operator-supplied capture-history notes are explicitly unverified and cannot impersonate a server approval.
- Staff revocation takes effect on subsequent requests. There are no record-deletion endpoints. There is no offline write queue or fallback that pretends disconnected input was saved.
- Initial loading retrieves the latest 500 incidents. Older pages use a timestamp-and-ID cursor so new saves do not shift the paging boundary. The UI labels incomplete loaded history and offers older records. A search over incomplete loaded history does not issue the insufficient-verified-history conclusion. Summary figures apply to loaded records when paging is incomplete. For large deployments, use server-side indexed retrieval before relying on exhaustive interactive searches.
- `/api/export` streams persisted records, batch metadata, and machine metadata for authorized managers, engineers, and administrators. Schedule and retain exports under your unit's backup process. Treat streaming exports during active edits as a live read, not an atomic point-in-time backup. Database recovery and retention policy must be managed with your hosting administrator.

## Earlier prototype records

The application no longer reads or imports the former `batchmemory-v1` history. On first load, explicitly marked demo incidents and the known assistant-created test incident are removed from that device's active legacy store. Other records are retained only as an **unverified local archive**, never uploaded into the live workspace. Download that archive from Workspace settings and review its provenance before entering any legitimate historical observations. If cleanup cannot write the archive, the old store is left intact but is never used for production history.

Synthetic test fixtures remain exclusively under `tests/`; they are not imported by the app, included in migrations, or inserted into the production database. Unit and API tests use isolated in-memory SQLite databases.

## Speech

Browser SpeechRecognition provides short, push-to-talk capture and SpeechSynthesis provides spoken prompts. Recognition service availability, accent handling, Hindi voices, network access, and microphone permission depend on the target browser/device. Codex's embedded browser previously failed to connect and exposed only English voices; test on the intended shop-floor browser before rollout. No paid/cloud transcription provider is configured.

Voice settings allow separate input and response languages, selection of an installed matching voice, and reply speed. Fixed Hindi/Hinglish prompts use Hindi pronunciation text. The app never substitutes an unrelated voice, invents speech confidence, silently changes unknown identifiers, or saves unclear input automatically. Permission failures, missing language packs, and service failures have visible recovery paths. A separate local recording/replay test diagnoses the microphone without simultaneously opening a second stream during transcription. Temporary audio is not stored as incident evidence. Written input remains available when speech cannot connect. Unconfirmed typed text stays in place during navigation; Cancel draft explicitly discards it. Whole-number durations in minutes or hours are converted for confirmation, while missing, negative, fractional, or ambiguous values remain unknown.

Similarity retrieves reported conditions and supporting evidence. It does not establish causation or generate chemical recipes. Validate operational decisions with authorized personnel.

## Development and deployment

Requires Node.js 24 and npm.

```sh
npm install
npm test
npm run build
```

The build creates Vite client assets and `dist/server/index.js`, a Worker containing its essential static assets. For hosted deployments, `.openai/hosting.json` declares the installation’s Site ID and logical D1 binding `DB`, with no static-only declaration. Installation-specific hosting metadata is excluded from the public source package; Docker builds do not require it. Sites provisions D1 and applies migrations packaged from `drizzle/` before deploying the Worker. Do not execute schema DDL from request handlers.

Schema source: `db/schema.ts`. For an actual schema change, run `npm run db:generate`, inspect the generated SQL and metadata, and commit them. Never edit an applied migration. Fresh migrations contain schema only, with no seed rows.

`npm run dev` is a frontend development server; production APIs require the Worker and a D1 binding. For local HTTP verification after a build, run `node scripts/preview-live.mjs` and supply a newline-terminated JSON object on stdin containing an actual developer `email`, `id`, optional `name`, and `port`. That harness binds only to loopback, starts an empty temporary database, and cannot modify production. Its explicit development identity injection is never part of the Worker bundle. Do not use that harness as a production server or enter live production records there.

Before staff rollout: configure the real unit and catalogs, assign and share staff access, verify microphone/Hindi voice support on target devices, confirm backup/recovery ownership, test approved operational procedures, and review deployment limits for your expected record volume. Shipping without fictional data does not substitute for those site-specific acceptance steps.

## UI attribution

The dashboard adapts MIT-licensed Card, Button, Badge, Table, theme, and utility components from [Sat Naing's shadcn-admin](https://github.com/satnaing/shadcn-admin), revision `0b401cae16ef309cf79a1fe1638f46c4778f06fa`. License copies are in `third-party/shadcn-admin-LICENSE` and `/licenses/shadcn-admin.txt`.
