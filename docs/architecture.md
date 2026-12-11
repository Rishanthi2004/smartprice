# DUROZEN SMARTPRICE – Architecture Overview

This monorepo implements the **DUROZEN SMARTPRICE** MVP architecture defined in **SRS v1.1 (07 December 2026)** with the **Super Admin Platform Update**.

## Platform Identities

1. **DUROZEN SUPER ADMIN (`SUPER_ADMIN`)**: Platform-level administrator managing stores, store owners, platform admins, global device monitoring/revocation, audit logs, and platform defaults via `/super-admin`. Cannot silently modify store prices.
2. **STORE OWNER (`STORE_OWNER`)**: Authenticated tenant administrator scoped strictly to their assigned `store_id` via `/dashboard` and store management routes.
3. **DISPLAY DEVICE**: Kiosk display authenticated with dedicated device credentials (`apps/display-app`), scoped strictly to its paired `store_id`.
4. **CUSTOMER / WORKER**: Read-only in-store viewer on the 43-inch Full HD display; no login required.

## Monorepo Layout

- `apps/backend` (`@smartprice/backend`): NestJS REST API (`/api/v1`), Prisma ORM, PostgreSQL schema, unified JWT + RBAC (`JwtAuthGuard`, `RolesGuard`), and Socket.IO WebSocket gateway (`/realtime`).
- `apps/owner-web` (`@smartprice/owner-web`): Next.js App Router portal hosting both the Store Owner PWA (`/dashboard`, `/products`, `/categories`, `/displays`, `/history`, `/settings`) and the separate Super Admin platform console (`/super-admin/*`), sharing a single `/login` entry point with role-based routing.
- `apps/display-app` (`@smartprice/display-app`): React + Vite kiosk display application optimized for 1920×1080 (16:9) landscape displays with offline caching and bilingual `EN_TA` support.
- `packages/shared` (`@smartprice/shared`): Shared TypeScript types, API contracts, role/language constants, and real-time event definitions.
- `docs`: Architecture and operational documentation.

## Default Development Ports

| Service | Package | Port | URL |
| --- | --- | --- | --- |
| Backend API & WS | `@smartprice/backend` | `4000` | `http://localhost:4000/api/v1` |
| Owner / Super Admin Portal | `@smartprice/owner-web` | `3000` | `http://localhost:3000` |
| Display Kiosk App | `@smartprice/display-app` | `5173` | `http://localhost:5173` |
| PostgreSQL | Docker (`docker-compose.yml`) | `5432` | `postgresql://smartprice:smartprice_dev_password@localhost:5432/smartprice` |
