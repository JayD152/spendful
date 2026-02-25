# app-template

A modern web application template with Bun, React, TanStack Router/Query, and Vite.

## Development

To install dependencies:

```bash
bun install
```

To run in development mode:

```bash
bun run dev
```

### Database (SQLite)

Spendful now uses a local SQLite database by default.

1. Copy `.env.example` to `.env`
2. Ensure this value exists:

```bash
DB_FILE=private/spendful.sqlite
```

On first app start, required tables are created automatically.

For schema changes with Drizzle migrations:

```bash
bun run db:generate
bun run db:migrate
```

To inspect the DB in Drizzle Studio:

```bash
bun run db:studio
```

### Teller Setup (Real Data)

Spendful now uses a real Teller integration for account and transaction data.

1. Copy `.env.example` to `.env`
2. Set your Teller app ID:

```bash
TELLER_APPLICATION_ID=app_xxxxx
TELLER_ENV=sandbox
TELLER_PRODUCTS=transactions,balance
```

3. Restart the dev server
4. Open `Accounts` and click `Link Account` to launch Teller Connect

Notes:
- `sandbox` works without mTLS client certificates.
- `development` and `production` require Teller mTLS certificates for end-user data APIs.

### Google OAuth + Admin Setup

Add these to `.env`:

```bash
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
ADMIN_EMAILS=you@example.com,finance-admin@example.com
```

- Ensure the callback URI is whitelisted in Google Cloud OAuth settings.
- Any user whose email is in `ADMIN_EMAILS` gets access to `/admin` for user management.

To build for production:

```bash
bun run build
```

To start the production server:

```bash
bun run start
```

## Docker + Portainer + GHCR

This project is set up to:

- Build the frontend and server into one production image
- Persist SQLite data in a Docker volume
- Publish images to GitHub Container Registry (GHCR)

### 1) Publish image to GHCR

The workflow in [.github/workflows/publish-ghcr.yml](.github/workflows/publish-ghcr.yml) runs on pushes to `main`, tags (`v*`), or manual dispatch.

Published image name:

```bash
ghcr.io/<owner>/<repo>
```

Examples of tags created:

- `latest` (default branch)
- branch name
- git tag (for tag pushes)
- commit SHA

### 2) Deploy in Portainer (recommended)

Use [docker-compose.yml](docker-compose.yml) as your stack file.

Key settings:

- Service image: `ghcr.io/<owner>/<repo>:latest` (or a pinned tag)
- SQLite volume: `spendful_sqlite:/app/private`
- Container DB path: `DB_FILE=/app/private/spendful.sqlite`

### 3) Required environment variables

Provide your app variables in Portainer (or an `.env` file), including:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `ADMIN_EMAILS`
- `TELLER_APPLICATION_ID`
- `TELLER_ENV`
- `TELLER_PRODUCTS`
- `TELLER_CERT_PATH` and `TELLER_KEY_PATH` (for Teller `development`/`production`)

If using mTLS cert files in containers, mount them into the service and point `TELLER_CERT_PATH` / `TELLER_KEY_PATH` at those mounted paths.

## Features

- ⚡️ Bun runtime for fast JavaScript/TypeScript execution
- ⚛️ React 19 for building user interfaces
- 🛣️ TanStack Router for type-safe routing
- 📡 TanStack Query for data fetching and caching
- 🎨 Tailwind CSS for styling
- 🔥 Vite for lightning-fast development
- 🔧 TypeScript for type safety
- 🌐 Hono for server-side API

This project was created using `bun init` in bun v1.3.4. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
