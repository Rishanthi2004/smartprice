# DUROZEN SMARTPRICE – Staging Deployment Guide

This guide covers deploying **DUROZEN SMARTPRICE** to a staging environment while keeping `apps/backend`, `apps/owner-web`, and `apps/display-app` strictly separated.

> **Important:** Never commit real `.env` files, database passwords, or JWT signing secrets to Git. Never run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push --force-reset` against staging or production databases.

---

## 1. Required Server Specifications

### Staging Topology Options
1. **Single Cloud VM (Recommended for initial staging / pilot)**
   - **OS:** Ubuntu 22.04 LTS / 24.04 LTS (64-bit)
   - **Compute:** 2 vCPU, 4 GB RAM (minimum; allows simultaneous NestJS API, Next.js SSR server, Nginx/Caddy reverse proxy, and PostgreSQL)
   - **Storage:** 40 GB SSD (with automated daily snapshots + database backup volume)
   - **Runtime:** Node.js `>= 20.0.0` (verified on Node `20.x` / `22.x` / `24.x`), npm `>= 10.0.0`, PM2 or `systemd`, Nginx or Caddy for TLS + WebSocket proxying
2. **Split Managed Architecture (Recommended for scale)**
   - **Backend (`apps/backend`):** Container or Node service (1–2 vCPU, 1–2 GB RAM, persistent outbound PostgreSQL access)
   - **Database:** Managed PostgreSQL 16+ or 18 (1–2 vCPU, 2 GB RAM, automated encrypted backups enabled)
   - **Owner Portal (`apps/owner-web`):** Node server (`next start`, 1 vCPU, 1 GB RAM)
   - **Display App (`apps/display-app`):** Static bundle (`apps/display-app/dist`) served via Nginx / CDN (minimal compute)

---

## 2. Required Environment Variables

### Backend (`apps/backend/.env` or secrets manager)
Template: [`apps/backend/.env.example`](../apps/backend/.env.example)

| Variable | Required | Staging Example / Guidance |
| --- | --- | --- |
| `NODE_ENV` | **Yes** | `production` (enables `Secure` auth cookies and disables dev CORS defaults) |
| `PORT` | **Yes** | `4000` |
| `DATABASE_URL` | **Yes** | `postgresql://<user>:<password>@<db-host>:5432/smartprice_staging?schema=public` (add `?sslmode=require` for remote DBs) |
| `JWT_ACCESS_SECRET` | **Yes** | Random 64-char hex (`openssl rand -hex 32`) |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` (default) |
| `JWT_REFRESH_SECRET` | **Yes** | Distinct random 64-char hex (`openssl rand -hex 32`) |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` (default) |
| `DEVICE_TOKEN_SECRET` | **Yes** | Distinct random 64-char hex (`openssl rand -hex 32`) |
| `CORS_ORIGINS` | **Yes** | Comma-separated exact HTTPS frontend origins, e.g. `https://staging-owner.smartprice.durozen.in,https://staging-display.smartprice.durozen.in` |
| `PAIRING_CODE_TTL_SECONDS` | No | `300` (5 minutes for 6-char codes) |
| `QR_PAIRING_TTL_SECONDS` | No | `120` (2 minutes for QR tokens) |
| `SEED_STORE_NAME`, `SEED_OWNER_*`, `SEED_SUPER_ADMIN_*` | Seed only | Required **only** during initial database bootstrap (`npm run db:seed`) |

### Owner Portal (`apps/owner-web` build-time + runtime)
Template: [`apps/owner-web/.env.example`](../apps/owner-web/.env.example)

> `NEXT_PUBLIC_*` values are embedded by Next.js during `npm run build`. Always export staging values **before** running the build.

| Variable | Required | Staging Example |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | **Yes** | `https://staging-api.smartprice.durozen.in/api/v1` (or `/api/v1` if reverse-proxied under same domain) |
| `NEXT_PUBLIC_APP_NAME` | No | `DUROZEN SMARTPRICE` |
| `NEXT_PUBLIC_APP_VERSION` | No | `1.0.0` |

### Display App (`apps/display-app` build-time)
Template: [`apps/display-app/.env.example`](../apps/display-app/.env.example)

> Vite embeds `VITE_*` variables statically into `dist/` during `npm run build`. Never let a production build fall back to `localhost`.

| Variable | Required | Staging Example |
| --- | --- | --- |
| `VITE_API_URL` | **Yes** | `https://staging-api.smartprice.durozen.in/api/v1` |
| `VITE_WS_URL` | **Yes** | `https://staging-api.smartprice.durozen.in` (root host without `/realtime`) |
| `VITE_APP_VERSION` | No | `1.0.0` |

---

## 3. PostgreSQL Setup

1. Create a dedicated least-privilege PostgreSQL role and database (avoid connecting as `postgres` superuser):
   ```sql
   CREATE USER smartprice_staging WITH PASSWORD '<STRONG_GENERATED_PASSWORD>';
   CREATE DATABASE smartprice_staging OWNER smartprice_staging;
   GRANT ALL PRIVILEGES ON DATABASE smartprice_staging TO smartprice_staging;
   ```
2. Restrict PostgreSQL `pg_hba.conf` / security groups to accept connections **only** from the backend server IP/VPC over TLS.
3. Enable daily encrypted backups before deploying application updates.

---

## 4. Build & Deployment Commands

First install dependencies cleanly at the monorepo root and build `@smartprice/shared`:

```bash
npm ci
npm --workspace=@smartprice/shared run build
```

### A. Backend Deployment (`apps/backend`)
```bash
npm --workspace=@smartprice/backend run db:generate
npm --workspace=@smartprice/backend run db:migrate:deploy
npm --workspace=@smartprice/backend run build
```

Optional first-time staging bootstrap seed (run once after setting `SEED_*` env vars; do **not** hardcode credentials):
```bash
npm --workspace=@smartprice/backend run db:seed
```

Start the production NestJS process (`dist/main.js`, via PM2 or `systemd`):
```bash
NODE_ENV=production npm --workspace=@smartprice/backend run start:prod
```

### B. Owner Portal Deployment (`apps/owner-web`)
Ensure staging `NEXT_PUBLIC_API_URL` is exported before building:
```bash
NEXT_PUBLIC_API_URL="https://staging-api.smartprice.durozen.in/api/v1" \
NEXT_PUBLIC_APP_NAME="DUROZEN SMARTPRICE" \
NEXT_PUBLIC_APP_VERSION="1.0.0" \
npm --workspace=@smartprice/owner-web run build
```

Start the Next.js server (`PORT=3000`):
```bash
NODE_ENV=production npm --workspace=@smartprice/owner-web run start
```

> Note: [`next.config.ts`](../apps/owner-web/next.config.ts) already sets `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js` so PWA updates propagate reliably.

### C. Display App Deployment (`apps/display-app`)
Ensure staging `VITE_API_URL` and `VITE_WS_URL` are exported before building:
```bash
VITE_API_URL="https://staging-api.smartprice.durozen.in/api/v1" \
VITE_WS_URL="https://staging-api.smartprice.durozen.in" \
VITE_APP_VERSION="1.0.0" \
npm --workspace=@smartprice/display-app run build
```

Deploy the generated static directory `apps/display-app/dist/` to Nginx / Caddy / static CDN:
- Serve `index.html` with `Cache-Control: no-cache`
- Serve `assets/*` with `Cache-Control: public, max-age=31536000, immutable`
- Configure SPA fallback to `/index.html` (`try_files $uri $uri/ /index.html;`)

---

## 5. HTTPS, Domain Topology & Cookie Rules

Recommended staging domains (sharing the same root domain `smartprice.durozen.in`):
- **Owner Portal (PWA):** `https://staging-owner.smartprice.durozen.in` → upstream `127.0.0.1:3000`
- **Display App (TV Kiosk):** `https://staging-display.smartprice.durozen.in` → static `apps/display-app/dist`
- **Backend API & Socket.IO:** `https://staging-api.smartprice.durozen.in` → upstream `127.0.0.1:4000`

### Why Subdomains Under One Root Domain (or Unified Proxy) Matter
1. **HTTP-only Refresh/Access Cookies (`SameSite=Lax; Secure; HttpOnly`):** Because `staging-owner.smartprice.durozen.in` and `staging-api.smartprice.durozen.in` share the same registrable domain, `SameSite=Lax` cookies are accepted cleanly by Chrome, Edge, and Safari without weakening CSRF protection (`SameSite=None` is only needed if frontend and backend use *completely different* registrable domains).
2. **Camera QR Scanner & PWA Install:** Mobile browsers (`navigator.mediaDevices.getUserMedia` + Web App `manifest.webmanifest` + Service Worker registration) strictly require **HTTPS** outside `localhost`.
3. **WebSocket Reverse Proxy (`Nginx` / `Caddy`):** Ensure the reverse proxy for `staging-api` forwards WebSocket upgrades for `/socket.io/`:
   ```nginx
   location /socket.io/ {
       proxy_pass http://127.0.0.1:4000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```

---

## 6. CORS Configuration

- HTTP CORS ([`apps/backend/src/main.ts`](../apps/backend/src/main.ts)) and Socket.IO WebSocket CORS ([`apps/backend/src/realtime/realtime.gateway.ts`](../apps/backend/src/realtime/realtime.gateway.ts)) share [`getAllowedCorsOrigins()`](../apps/backend/src/common/utils/cors.ts).
- Set `CORS_ORIGINS` to exact `https://` origins separated by commas (no trailing slashes, no wildcards `*`):
  ```env
  CORS_ORIGINS=https://staging-owner.smartprice.durozen.in,https://staging-display.smartprice.durozen.in
  ```
- When `NODE_ENV=production`, omitting `CORS_ORIGINS` rejects all cross-origin requests by design.

---

## 7. Database Migration & Backup Instructions

### Safe Production/Staging Migrations
- **Check migration status:**
  ```bash
  npx prisma migrate status --schema=apps/backend/prisma/schema.prisma
  ```
- **Apply pending committed migrations only:**
  ```bash
  npm --workspace=@smartprice/backend run db:migrate:deploy
  ```
- **Forbidden commands in staging/production:** `prisma migrate dev`, `prisma migrate reset`, `prisma db push --force-reset`.

### Database Backup & Restore (`PostgreSQL`)
Take a pre-migration backup before every deployment:
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges \
  --file="smartprice_staging_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Store backup files encrypted at rest with restricted access (SRS `NFR-010`).

---

## 8. Health-Check URLs

| Component | Endpoint | Expected Response |
| --- | --- | --- |
| **Backend + PostgreSQL** | `GET https://staging-api.smartprice.durozen.in/api/v1/health` | HTTP `200`, JSON `{ "success": true, "data": { "service": "smartprice-backend", "status": "ok", "database": "connected", ... } }` |
| **Owner Portal** | `GET https://staging-owner.smartprice.durozen.in/login` | HTTP `200` |
| **PWA Manifest** | `GET https://staging-owner.smartprice.durozen.in/manifest.webmanifest` | HTTP `200`, valid JSON (`application/manifest+json`) |
| **Service Worker** | `GET https://staging-owner.smartprice.durozen.in/sw.js` | HTTP `200`, `Cache-Control: no-cache, no-store, must-revalidate` |
| **Display App** | `GET https://staging-display.smartprice.durozen.in/` | HTTP `200` |

---

## 9. Rollback Instructions

1. **Application Rollback (Backend / Owner Web / Display App):**
   - Retain the previous release build artifact / Git commit tag.
   - Stop the faulty service, check out the previous tag (or switch symlink/container image), rebuild if needed with the exact staging env vars, and restart (`start:prod` / `next start` / swap `dist/`).
   - Verify `/api/v1/health` returns `status: "ok"` and `database: "connected"`.
2. **Database Rollback:**
   - Prisma schema migrations are forward-only (`0001_init`, `0002_super_admin_update`, `0003_add_qr_pairing_token`).
   - Do **not** run destructive schema drops on a live staging/production DB. For urgent recovery from a bad migration, restore the pre-deployment `pg_dump` file into a clean/restored database target before switching `DATABASE_URL`:
     ```bash
     pg_restore --clean --if-exists --no-owner --no-privileges \
       --dbname="$DATABASE_URL" smartprice_staging_<timestamp>.dump
     ```
