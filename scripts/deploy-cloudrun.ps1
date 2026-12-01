# Deploy BayTwin FastAPI Backend to Google Cloud Run (project: warehouse-a92fa)
# Prerequisite: Install Google Cloud CLI (https://cloud.google.com/sdk/docs/install) & enable Blaze billing on warehouse-a92fa
param(
  [string]$ProjectId = "warehouse-a92fa",
  [string]$Region = "europe-west1",
  [string]$ServiceName = "baytwin-api",
  [string]$DatabaseUrl = "sqlite:///./warehouse_twin.db"
)

$ErrorActionPreference = "Stop"

Write-Host "1/3 Enabling Cloud Run & Cloud Build APIs on $ProjectId..."
gcloud config set project $ProjectId
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

Write-Host "2/3 Building & deploying $ServiceName to Cloud Run ($Region)..."
Copy-Item "infra/backend.Dockerfile" "backend/Dockerfile" -Force
try {
  gcloud run deploy $ServiceName `
    --source ./backend `
    --region $Region `
    --allow-unauthenticated `
    --memory 1Gi `
    --set-env-vars "ENVIRONMENT=development,WORKERS=1,DATABASE_URL=$DatabaseUrl,CORS_ORIGINS=https://$ProjectId.web.app,https://$ProjectId.firebaseapp.com"
} finally {
  Remove-Item "backend/Dockerfile" -Force -ErrorAction SilentlyContinue
}

$ApiUrl = gcloud run services describe $ServiceName --region $Region --format "value(status.url)"
Write-Host "3/3 Rebuilding Firebase Hosting frontend pointed at $ApiUrl..."
Push-Location frontend
$env:NEXT_STATIC_EXPORT = "1"
$env:NEXT_PUBLIC_API_URL = $ApiUrl
pnpm build
Pop-Location

firebase deploy --only hosting --project $ProjectId
Write-Host "Done! Live full-stack app: https://$ProjectId.web.app (API: $ApiUrl)"
