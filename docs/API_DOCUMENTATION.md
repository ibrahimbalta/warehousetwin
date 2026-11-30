# API Documentation

All REST endpoints are prefixed with `/api/v1` and documented interactively via OpenAPI at `/docs`.
Authenticated requests require `Authorization: Bearer <access_token>` and `X-Organization-Id: <org_id>`.

## System & Demo
- `GET /health` — Service health check
- `POST /api/v1/demo/seed` — Seed explicitly labeled demo workspace
- `WS /ws/live?token=<jwt>&org_id=<org_id>` — Tenant-scoped live events

## Authentication (`/api/v1/auth`)
- `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /mfa/setup`

## Tenants, Team & Notifications
- `GET /organizations/current`, `PATCH /organizations/current`
- `GET /roles`
- `GET /team/members`, `POST /team/members`, `PATCH /team/members/{membership_id}`
- `GET /audit-logs`
- `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`

## Warehouses & Locations
- `GET /warehouses`, `POST /warehouses`, `GET /warehouses/{id}`, `PATCH /warehouses/{id}`, `DELETE /warehouses/{id}?confirm_code=<CODE>`
- `POST /warehouses/{id}/zones`, `POST /warehouses/{id}/aisles`, `POST /warehouses/{id}/racks`
- `GET /warehouses/{id}/bins`, `POST /warehouses/{id}/bins`, `PATCH /bins/{bin_id}`

## Inventory & Products
- `GET /categories`, `POST /categories`
- `GET /products`, `POST /products`, `PATCH /products/{id}`
- `GET /inventory/balances`, `GET /inventory/movements`, `GET /inventory/serials`
- `POST /inventory/adjust`, `POST /inventory/transfer`
- `POST /inventory/import`, `GET /inventory/imports`

## Orders & Fulfilment
- `GET /orders`, `POST /orders`
- `POST /orders/{id}/receive`, `POST /orders/{id}/allocate`, `POST /orders/{id}/pick-pack`, `POST /orders/{id}/ship`
- `GET /pick-lists`

## 3D Digital Twin
- `GET /digital-twin/{warehouse_id}?sku_query=<optional>`

## ERP Integrations (`/api/v1/integrations`)
- `GET /catalog`, `GET ""`, `POST ""`, `PATCH /{id}`
- `POST /{id}/test`, `POST /{id}/sync`, `GET /{id}/jobs`
- `GET /conflicts`, `POST /conflicts/{id}/resolve`, `POST /{id}/webhook`

## AI Assistant (`/api/v1/ai`)
- `POST /chat`, `GET /conversations`, `GET /conversations/{id}/messages`

## Routing & Simulation
- `POST /routing/optimize`
- `GET /simulations`, `POST /simulations`

## Analytics & Exports (`/api/v1/analytics`)
- `GET /dashboard`, `GET /export/csv`, `GET /export/pdf`

## IoT & Devices (`/api/v1/iot`)
- `GET /devices`, `POST /devices`
- `POST /ingest` (header `X-Device-Key`)
- `GET /rules`, `POST /rules`, `GET /alerts`

## Billing (`/api/v1/billing`)
- `GET /plans`, `GET /subscription`, `POST /subscription/change`, `POST /stripe/webhook`
