# Deployment Guide

## Docker Compose (Production-Oriented Stack)

1. Copy the environment template and set strong secrets:
   ```bash
   cp infra/.env.example infra/.env
   ```
2. Update `POSTGRES_PASSWORD`, `SECRET_KEY`, `ENCRYPTION_KEY`, `MINIO_ROOT_PASSWORD`, and `CORS_ORIGINS`.
3. Build and start all services (PostgreSQL 16 + PostGIS, Redis 7, MinIO, FastAPI backend, Celery worker, Next.js frontend, Nginx):
   ```bash
   cd infra
   docker compose up -d --build
   ```
4. Apply database migrations:
   ```bash
   docker compose exec backend alembic upgrade head
   ```

## Services & Ports

| Service | Port | Purpose |
| --- | --- | --- |
| `nginx` | 80 | Reverse proxy (`/api`, `/docs`, `/ws` → backend; `/` → frontend) |
| `frontend` | 3000 | Next.js standalone server |
| `backend` | 8000 | FastAPI + Uvicorn (4 workers) |
| `postgres` | 5432 | PostgreSQL 16 + PostGIS 3.4 |
| `redis` | 6379 | Cache & Celery broker |
| `minio` | 9000 / 9001 | S3-compatible object storage |

## Production Checklist
- Replace default `SECRET_KEY` and `ENCRYPTION_KEY`
- Configure TLS termination in Nginx or load balancer
- Set `ENVIRONMENT=production` and restrict `CORS_ORIGINS`
- Do not enable demo seeding in production tenants
