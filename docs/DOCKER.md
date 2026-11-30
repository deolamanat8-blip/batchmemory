# Run BatchMemory with Docker

Install and start Docker Desktop, or Docker Engine with the Compose plugin. From the repository folder, run:

```sh
docker compose up --build
```

Open **http://localhost:3000**. The startup logs print a random first-run administrator setup code. Enter that code, your actual name and email, and a password of 12–128 characters. Then enter the unit name and register your actual batches and machines. No accounts, example measurements, or production records are preloaded.

The setup code is needed only until the first administrator account is created. It changes if the application restarts before setup finishes. After setup, sign in using your local email and password. No API key, ChatGPT account, or cloud database is needed for this installation.

To run in the background instead:

```sh
docker compose up --build -d
docker compose logs app
```

## Storage and stopping

SQLite records, local account password hashes, and sessions are stored in the named volume `batchmemory-data` at `/data/batchmemory.sqlite`. The volume survives container restarts and ordinary `docker compose down`. Do not remove that volume if you need its records. Use Settings → Download workspace records for an application export, and arrange a separate volume backup for disaster recovery.

```sh
docker compose down
```

The image runs as the unprivileged `node` user with a read-only root filesystem. Only `/data` and temporary storage are writable. The default published port accepts connections from this computer only. A public GitHub repository does not expose your running workspace or database.

## Staff accounts

The host administrator creates each local staff account with:

```sh
docker compose exec -it app node server/create-user.mjs operator@example.com "Operator name"
```

Enter the new staff password at the hidden prompt, then assign that email an Operator, Production manager, Quality engineer, or Administrator role under Settings → Staff access. Creating a local account alone grants no workspace role. No invitation email is sent. Share credentials directly with the intended staff member using your unit's normal process.

Local sessions expire after eight hours. Sign out appears in the sidebar. Passwords are stored as salted scrypt hashes; session cookies are HttpOnly and SameSite=Strict. The server ignores client-supplied hosting identity headers and derives identity from the local session.

## Ports, speech, and remote hosting

Set `BATCHMEMORY_PORT` in an optional `.env` file to change the host port. Restart Compose after a change. Keep that file out of source control.

Browser microphone access works on localhost in supported browsers. Speech recognition and installed Hindi/English voices remain browser-dependent; typed input is available throughout. Docker does not add a paid transcription provider or a Hindi voice pack.

For access from other computers, configure a trusted HTTPS reverse proxy, set the container's `APP_ORIGIN` to the exact external HTTPS origin, and deliberately configure the network binding. Secure cookies are used for HTTPS origins. This local default is not an internet-facing deployment configuration. Account verification, password recovery, production monitoring, and your backup/retention process remain deployment responsibilities.

## Verification and troubleshooting

```sh
docker compose ps
docker compose exec app node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>console.log(r.status))"
```

The image build runs the test suite and client/Worker build. Schema-only Drizzle migrations run once at server startup; their hashes prevent applied migrations from being silently rewritten. The build context excludes credentials, local databases, private hosting metadata, and generated artifacts.

- **Docker daemon unavailable:** open Docker Desktop and wait until its engine is running. On Linux, start the Docker service.
- **Port already in use:** set another `BATCHMEMORY_PORT` and restart Compose.
- **Setup code incorrect:** use the most recent startup log, or sign in normally if setup is already complete.
- **Voice cannot connect:** try a supported Chrome/Edge browser, check its permissions and installed voices, or continue by typing.
- **No workspace access:** the administrator must assign the signed-in email a workspace role.

## Without Docker

Requires Node.js 24:

```sh
npm ci
npm test
npm run build
npm start
```

The standalone server uses `.work/docker-data` by default. Hosted Sites deployments use the same client and API with their managed D1 database and ChatGPT gateway identity; those records and accounts are separate from the local Docker installation.
