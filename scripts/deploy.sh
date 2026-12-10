#!/usr/bin/env bash
# Builds and deploys the whole URL shortener: backend, infrastructure and frontend.
#
# Usage:  scripts/deploy.sh
# Needs:  Node 20+, AWS credentials for the target account, CDK bootstrapped in the region.
# Set REQUIRE_APPROVAL=never to skip CDK's confirmation for IAM/security changes.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPROVAL="${REQUIRE_APPROVAL:-broadening}"
REGION="${AWS_REGION:-$(aws configure get region)}"

step() { printf '\n==> %s\n' "$1"; }

step "Building the backend bundle"
(cd "$ROOT/backend" && npm run build)

step "Deploying data, compute and API stacks"
(cd "$ROOT/infra" && npx cdk deploy UrlShortener-DynamoDb UrlShortener-Lambda UrlShortener-Api \
  --require-approval "$APPROVAL")

step "Building the frontend with the API key"
# The key is a public client identifier (it ships in the bundle); see SPECIFICATION.md 9.2.
API_KEY="$(aws secretsmanager get-secret-value --secret-id url-shortener/api-key \
  --region "$REGION" --query SecretString --output text)"
(cd "$ROOT/frontend" && VITE_API_KEY="$API_KEY" VITE_API_BASE_URL="" npm run build)

step "Deploying CloudFront and the frontend"
(cd "$ROOT/infra" && npx cdk deploy UrlShortener-Frontend --require-approval "$APPROVAL")

URL="$(aws cloudformation describe-stacks --stack-name UrlShortener-Frontend --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='PublicUrl'].OutputValue" --output text)"
step "Done. Public URL: $URL"
