# DUROZEN SMARTPRICE – Deployment Checklist

Operational checklist for staging and production releases of **DUROZEN SMARTPRICE** (`apps/backend`, `apps/owner-web`, `apps/display-app`, `packages/shared`).

> **Safety Rules:** Never commit `.env` or secret files. Never run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push --force-reset` against staging or production PostgreSQL.

---

## 1. Pre-Deployment Checklist

- [ ] Confirm clean release commit in Git (no local `.env`, `.env.local`, or temporary test artifacts).
- [ ] Confirm Node.js version compatibility:
  - Runtime/build minimum in [`package.json`](../package.json): `node >= 20.0.0`, `npm >= 10.0.0`.
  - **Bootstrap seed note:** `apps/backend` `db:seed` executes `prisma/seed.ts` directly with Node (`node --env-file-if-exists=.env prisma/seed.ts`), which requires **Node >= 22.18 / 24 LTS** for native TypeScript execution.
- [ ] Verify pre-release workspace checks pass cleanly in CI:
  - `npm run typecheck`
  - `npm run lint`
  - `npm --workspace=@smartprice/display-app test`
  - `npm --workspace=@smartprice/backend test` *(against dedicated staging/CI test DB)*
- [ ] Generate unique 64-char random secrets (`openssl rand -hex 32`) for:
  - `JWT_ACCESS_SECRET`
  - `JWT_REFRESH_SECRET`
  - `DEVICE_TOKEN_SECRET`
- [ ] Prepare exact environment variables without `localhost` fallbacks:
  - Backend: `NODE_ENV=production`, `PORT=4000`, `DATABASE_URL`, `CORS_ORIGINS`, `PAIRING_CODE_TTL_SECONDS=300`, `QR_PAIRING_TTL_SECONDS=120`
  - Owner Portal build: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME="DUROZEN SMARTPRICE"`, `NEXT_PUBLIC_APP_VERSION`
  - Display App build: `VITE_API_URL`, `VITE_WS_URL`, `VITE_APP_VERSION`

---

## 2. Server Setup Checklist

- [ ] Provision server resources (minimum `2 vCPU`, `4 GB RAM`, `40 GB SSD` on Ubuntu 22.04/24.04 LTS for single-node staging; or separated API / Web / Static CDN / Managed PostgreSQL).
- [ ] Install **Node.js (22/24 LTS)**, **npm >= 10**, **PostgreSQL 16+ / 18**, **Nginx** (or Caddy), and process manager (`pm2` or `systemd`).
- [ ] Configure OS firewall (`ufw`): allow only SSH (`22`), HTTP (`80` redirect), and HTTPS (`443`); keep ports `3000`, `4000`, and `5432` bound strictly to localhost / private VPC.
- [ ] Configure three separated Nginx server blocks:
  - **API + Socket.IO (`https://staging-api.smartprice.durozen.in` → `127.0.0.1:4000`)**:
    - Forward `/api/v1/` with `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto $scheme`.
    - Forward `/socket.io/` with `proxy_http_version 1.1`, `Upgrade $http_upgrade`, `Connection "upgrade"`, `proxy_read_timeout 86400s`.
  - **Owner Portal (`https://staging-owner.smartprice.durozen.in` → `127.0.0.1:3000`)**:
    - Reverse-proxy all routes to `next start -p 3000`.
    - Do not override `/sw.js` headers (`next.config.ts` serves `Cache-Control: no-cache, no-store, must-revalidate` + `Service-Worker-Allowed: /`).
  - **Display App (`https://staging-display.smartprice.durozen.in` → static `apps/display-app/dist`)**:
    - `index.html` served with `Cache-Control: no-cache`; `/assets/` served with `max-age=31536000, immutable`; SPA fallback `try_files $uri $uri/ /index.html;`.

---

## 3. DNS & HTTPS Checklist

- [ ] Point DNS A/AAAA/CNAME records for all three hostnames under the **same root domain** (recommended for `HttpOnly; SameSite=Lax; Secure` cookie compatibility without CSRF weakening):
  - `staging-owner.smartprice.durozen.in`
  - `staging-display.smartprice.durozen.in`
  - `staging-api.smartprice.durozen.in`
- [ ] Issue valid TLS certificates (Let's Encrypt / Certbot or managed TLS) for all three domains.
- [ ] Force HTTP → HTTPS (`301` redirect) on all domains.
- [ ] Verify HSTS / modern TLS (`TLS 1.2+` / `1.3`) and confirm camera permissions (`getUserMedia`) & PWA installation (`manifest.webmanifest`) load over `https://` with zero mixed-content warnings.

---

## 4. Database Setup Checklist

- [ ] Provision target PostgreSQL database (`smartprice_staging`) and least-privilege non-superuser role (`smartprice_staging`).
- [ ] Require SSL for remote DB connections (`?sslmode=require` in `DATABASE_URL`).
- [ ] Confirm automated encrypted daily backups are enabled (`NFR-010`).
- [ ] Take a pre-deployment backup before applying any migrations:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges \
    --file="smartprice_pre_deploy_$(date -u +%Y%m%dT%H%M%SZ).dump"
  ```

---

## 5. Application Deployment Order

Deploy strictly in this order so schema, shared contracts, backend APIs, and frontends align:

1. **Install Workspace Dependencies & Build Shared Types (`packages/shared`)**
   ```bash
   npm ci
   npm --workspace=@smartprice/shared run build
   ```
2. **Generate Prisma Client & Run Database Migrations (`apps/backend`)** — *(see Section 6)*.
3. **Build & Start Backend API + WebSocket Service (`apps/backend`)**
   - Verify `NODE_ENV=production`, `CORS_ORIGINS` (exact HTTPS URLs of Owner Web + Display App), and JWT secrets are loaded.
   ```bash
   npm --workspace=@smartprice/backend run build
   NODE_ENV=production npm --workspace=@smartprice/backend run start:prod
   ```
4. **Verify Backend Health** (`/api/v1/health` returns `database: "connected"`).
5. **Build & Start Owner Portal PWA (`apps/owner-web`)**
   - Export `NEXT_PUBLIC_API_URL` **before** building (`npm --workspace=@smartprice/owner-web run build`), ensuring `.env.local` is not present on the server.
   ```bash
   NEXT_PUBLIC_API_URL="https://staging-api.smartprice.durozen.in/api/v1" \
   npm --workspace=@smartprice/owner-web run build

   NODE_ENV=production npm --workspace=@smartprice/owner-web run start
   ```
6. **Build & Publish Display App (`apps/display-app`)**
   - Export `VITE_API_URL` and `VITE_WS_URL` **before** building (`npm --workspace=@smartprice/display-app run build`), then sync `apps/display-app/dist/` to Nginx/CDN root.
   ```bash
   VITE_API_URL="https://staging-api.smartprice.durozen.in/api/v1" \
   VITE_WS_URL="https://staging-api.smartprice.durozen.in" \
   npm --workspace=@smartprice/display-app run build
   ```
7. **Reload Nginx** (`sudo nginx -t && sudo systemctl reload nginx`).

---

## 6. Migration Commands

- Check migration state first:
  ```bash
  npx prisma migrate status --schema=apps/backend/prisma/schema.prisma
  ```
- Generate client & apply committed migrations safely (`0001_init`, `0002_super_admin_update`, `0003_add_qr_pairing_token`):
  ```bash
  npm --workspace=@smartprice/backend run db:generate
  npm --workspace=@smartprice/backend run db:migrate:deploy
  ```
- *(First-time staging seed only, with `SEED_*` configured in env)*:
  ```bash
  npm --workspace=@smartprice/backend run db:seed
  ```

---

## 7. Health-Check Commands

```bash
# 1. Backend API + PostgreSQL connectivity check
curl -fsS https://staging-api.smartprice.durozen.in/api/v1/health

# 2. Owner Portal SSR & PWA endpoints
curl -fsSI https://staging-owner.smartprice.durozen.in/login
curl -fsS  https://staging-owner.smartprice.durozen.in/manifest.webmanifest
curl -fsSI https://staging-owner.smartprice.durozen.in/sw.js

# 3. Display App static entry
curl -fsSI https://staging-display.smartprice.durozen.in/

# 4. WebSocket CORS sanity checks (allowed origin vs disallowed origin)
curl -fsSI -H "Origin: https://staging-display.smartprice.durozen.in" \
  "https://staging-api.smartprice.durozen.in/socket.io/?EIO=4&transport=polling"
```

---

## 8. Post-Deployment Testing

- [ ] **Authentication & Cookies:** Log in as Super Admin (`/login` → `/super-admin`), verify `HttpOnly; Secure; SameSite=Lax` cookies in DevTools, create a staging Store + Owner, test Owner first-login forced password reset (`/change-password` → `/dashboard`), and verify logout revokes refresh token.
- [ ] **Store Operations:** Create/edit a category and bilingual (`EN / தமிழ்`) product, confirm price update, verify `/history` and `/notifications` unread count, and update store logo/settings in `/settings`.
- [ ] **QR & Manual Device Pairing:** Open `staging-display` on TV/Android TV Chromium, scan TV QR code from mobile phone Owner Portal (`/displays` → **Scan QR Code**), approve device name, and verify TV transitions to `PriceBoardView`. Test 6-character manual fallback pairing too.
- [ ] **Real-Time Sync & Offline Resilience:** Update a product price in Owner Portal and verify automatic WebSocket refresh (`1–5s`). Disconnect TV network, verify `OFFLINE • CACHED` persists across browser reload, reconnect network, and verify automatic re-sync.
- [ ] **Revocation & Isolation:** Revoke the paired display in Owner Portal → verify instant WebSocket disconnect and return to pairing screen. Confirm Store A owner/device cannot read Store B data.
- [ ] **PWA Check:** Verify Chrome/Android install prompt on Owner Portal and confirm DevTools → Cache Storage caches only app shell (`smartprice-owner-shell-v2`) with zero `/api/` entries.

---

## 9. Rollback Checklist

- [ ] **Stop impacted service(s)** before reverting artifacts (`backend` / `owner-web`).
- [ ] **Revert application artifact** to last known-good Git release tag / container image, verify matching env vars, rebuild, and restart `start:prod` / `next start` / previous `display-app/dist` snapshot.
- [ ] **Database rollback (only if schema migration broke compatibility):**
  - Do **not** run ad-hoc `DROP` commands on live staging/prod DB.
  - Restore the pre-deployment `pg_dump` artifact into the target database before restarting previous backend version:
    ```bash
    pg_restore --clean --if-exists --no-owner --no-privileges \
      --dbname="$DATABASE_URL" smartprice_pre_deploy_<timestamp>.dump
    ```
- [ ] **Verify recovery:** Confirm `/api/v1/health`, Owner login, and paired Display App sync succeed cleanly after rollback.
