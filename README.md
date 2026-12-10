# Shortly: a URL shortener with click analytics

Paste a long link, get a short one, and see who clicks it: by day, referrer, device and country. No sign-up needed.

## 👉 Try it: **[d1ulw027cd1sp2.cloudfront.net](https://d1ulw027cd1sp2.cloudfront.net)**

A one-minute walkthrough:

1. **Shorten a link.** Paste any `https://` URL. Optionally choose your own alias (for example `my-launch`) or an expiry date.
2. **Save the management token** shown with your short link. It is displayed only once, and you need it to see analytics or delete the link.
3. **Open the short link** a few times, ideally from a phone and from a different browser.
4. **Click "View analytics"** to see total clicks, unique visitors, clicks per day, top referrers, devices and countries.
5. **Delete the link** from the bottom of the dashboard. The short link stops working immediately.

To come back later, paste the short link into **"Already have a short link?"** on the home page and enter your token.

| Feature | Details |
|---|---|
| Custom aliases | 3–50 characters; system words such as `api` or `admin` are reserved |
| Expiry | Expired links return `410 Gone` |
| Analytics | Clicks, unique visitors, by day, referrer, device type and country |
| Ownership without accounts | A one-time management token; only its hash is stored |
| Safety checks | Rejects `javascript:`, private and cloud-metadata addresses, and `user@host` phishing URLs |
| Privacy | Visitor IPs are hashed and referrers reduced to their site before storage |

**Built with:** AWS CloudFront, API Gateway, Lambda (Node.js 24, TypeScript, Hono), DynamoDB, React 19, and AWS CDK.

**Read more:** [Engineering summary](docs/ENGINEERING_SUMMARY.md) (what was built, decisions, risks, how AI was used) · [Specification](docs/SPECIFICATION.md) · [Design](docs/DESIGN.md) · [Threat model](docs/THREAT_MODEL.md) · [Assumptions and decisions](docs/ASSUMPTIONS.md) · [Task list](docs/TASKS.md)

> This is a prototype. There are no per-user rate limits yet, so please don't load-test the public URL. See [Known limitations](#known-limitations).

## Architecture

```
Browser ──HTTPS──> CloudFront ──┬── /, /assets/*, /analytics/*, /*.*  ──> S3 (React SPA, private, OAC)
                                └── /api/*, /{code}, /health          ──> API Gateway (HTTP API)
                                                                              │
                                                                           Lambda (Node 24, Hono)
                                                                              │
                                                              DynamoDB: url-links, url-analytics
```

One CloudFront domain serves the UI, the API and the short links, so the browser needs no CORS. Short codes never contain a dot and SPA files always do, which is how CloudFront tells them apart.

| Folder | Contents |
|---|---|
| `backend/` | Lambda API (TypeScript, Hono). Routes, services, DynamoDB repositories, unit and security tests. |
| `frontend/` | React 19 + Vite + Tailwind SPA: shorten form and analytics dashboard. |
| `infra/` | AWS CDK stacks: DynamoDB, Lambda, API Gateway, CloudFront + S3. |
| `scripts/` | `deploy.sh` (build and deploy everything) and `smoke-test.sh` (end-to-end checks). |

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/links` | `x-api-key` | Create a short link (`url`, optional `customAlias`, optional `expiresAt`) |
| `GET` | `/{code}` | none | 302 redirect to the original URL; records the click |
| `GET` | `/api/links/{code}/analytics` | `x-api-key` + `x-management-token` | Aggregated click analytics |
| `DELETE` | `/api/links/{code}` | `x-api-key` + `x-management-token` | Delete a link |
| `GET` | `/health` | none | Liveness check |

The management token is returned once, when the link is created. Only its SHA-256 hash is stored. The `x-api-key` ships in the public frontend: it limits casual scripted abuse but is not a secret.

## Prerequisites

- Node.js 20 or later (tested with 24) and npm
- AWS CLI configured for the target account and region
- CDK bootstrapped in that region: `npx cdk bootstrap` (run from `infra/`)

## Setup

```bash
git clone https://github.com/abinashpaudel/url_shortner
cd url_shortner
(cd backend && npm install)
(cd frontend && npm install)
(cd infra && npm install)
```

## Deploy

```bash
scripts/deploy.sh                       # asks before IAM/security changes
REQUIRE_APPROVAL=never scripts/deploy.sh   # non-interactive
```

The script builds the backend, deploys the DynamoDB, Lambda and API stacks, fetches the generated API key from Secrets Manager, builds the frontend with it, and deploys CloudFront and S3. It prints the public URL at the end.

## Test

```bash
cd backend  && npm test               # 680+ unit tests
cd backend  && npm run test:security  # security suite, each test tagged with a THREAT_MODEL.md ID
cd frontend && npm test               # component and API-client tests
cd infra    && npm test               # CDK assertions on every stack

# End-to-end against a deployment
export BASE=https://d1ulw027cd1sp2.cloudfront.net
export API_KEY=$(aws secretsmanager get-secret-value --secret-id url-shortener/api-key \
  --query SecretString --output text)
scripts/smoke-test.sh
```

## Local development

```bash
# Backend against the deployed tables
cd backend
AWS_REGION=us-west-2 LINKS_TABLE=url-links ANALYTICS_TABLE=url-analytics PORT=3456 npm run dev

# Frontend: /api is proxied to VITE_DEV_API_TARGET (see frontend/.env.example)
cd frontend
cp .env.example .env     # then fill in VITE_API_KEY
npm run dev              # http://localhost:5173
```

## Known limitations

- **No WAF:** skipped for now (ASSUMPTIONS.md DI3), so there are no per-IP rate limits. Only API Gateway throttling (500 burst, 100 requests/second) protects the API.
- **Lambda concurrency:** the AWS account allows 10 concurrent executions; bursts above that are throttled until the quota is raised.
- **Analytics are computed when requested,** which is fine at prototype volumes but slows down for links with very many clicks.
- **IP hashes are unsalted SHA-256** (ASSUMPTIONS.md DI1), so they can be reversed by brute force.
- **The default `execute-api` URL stays enabled** (ASSUMPTIONS.md DI2); requests through it bypass CloudFront.
