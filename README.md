# ClassForge

ClassForge is a web application for English teachers. It keeps classes and students in one place and uses AI to draft lesson presentations, answer class-specific questions, transcribe live classes, and score oral exams.

Product scope, feature list, and milestones live in [CLASSFORGE.md](CLASSFORGE.md). The database schema is in [SCHEMA.md](SCHEMA.md).

## Architecture

The browser talks only to the API gateway. The gateway checks a Clerk session and proxies to Go services on the cluster network. Services do not call each other for user requests; the gateway orchestrates when more than one service is involved. The oral-exam service can start a separate processor job for long audio.

```
Browser (React)
    |
    |  HTTPS
    v
API gateway :8080          Clerk JWT check, CORS, routing
    |
    +-- class-service :8081       teachers, classes, students
    +-- ai-service :8082          presentations and the class agent
    +-- oral-exam-service :8083   oral exams and live transcription
```

PostgreSQL is shared. Each service owns its tables and its own migration history.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Auth | Clerk |
| Backend | Go microservices |
| AI | Azure OpenAI (GPT-4o) and Azure AI Speech |
| Database | PostgreSQL 17 |
| Local runtime | Docker Compose |
| Cluster | Kubernetes, Helm, Argo CD, Traefik, cert-manager |
| Runtime secrets | HashiCorp Vault Agent Injector, with a Kubernetes Secret fallback |
| Images | GitHub Actions manual release workflow |

## Run locally

Prerequisites: Docker, Node.js 22+, and a Clerk development application.

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

Edit both files. The database password in `.env.example` is the local-only placeholder `change-me-local-only`. Replace every `replace-me` and `YOUR_*` value you actually need. Leave AI and speech keys as `replace-me` if you only want the class and student APIs.

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Frontend, after the Vite command below | http://localhost:5173 |
| API gateway | http://localhost:8080 |
| class-service | http://localhost:8081 |
| ai-service | http://localhost:8082 |
| oral-exam-service | http://localhost:8083 |
| Postgres | localhost:5432 |

The frontend dev server runs on the host so Vite can reload:

```bash
cd frontend
npm ci --legacy-peer-deps
npm run dev
```

`frontend/.env` must define `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_URL` (the example points at `http://localhost:8080`).

Services started with `go run` outside Compose use the same local database defaults: user `classforge`, password `change-me-local-only`, database `classforge`, SSL disabled only in Compose. Do not reuse that password anywhere else.

### Tests

```bash
cd frontend && npm test
cd backend/gateway && go test ./...
cd backend/class-service && CGO_ENABLED=1 go test ./...
cd backend/ai-service && CGO_ENABLED=1 go test ./...
cd backend/oral-exam-service && CGO_ENABLED=1 go test ./...
```

Playwright smoke tests:

```bash
cd frontend
npm run build
npx playwright test --project=smoke
```

Authenticated end-to-end tests read `E2E_EMAIL` and `E2E_PASSWORD` from the environment. They are not stored in the repo.

## Deploy with Helm and Argo CD

The chart is `helm/classforge`. `values.yaml` holds shared defaults. `values-dev.yaml` and `values-prod.yaml` override the environment. Every real infrastructure value in those files is a placeholder.

Render a manifest before you point a cluster at it:

```bash
helm lint helm/classforge
helm template classforge helm/classforge \
  -f helm/classforge/values.yaml \
  -f helm/classforge/values-dev.yaml
```

Argo CD applications live in `infra/argocd/`. Set `repoURL` to your Git repository (`https://github.com/YOUR_ORG/ClassForge` is the placeholder) and apply the Application for the environment you want. Each Application renders the chart with `values.yaml` plus the environment file, and creates the namespace.

Image builds are manual. In the GitHub repository, set:

| Name | Kind | Purpose |
| --- | --- | --- |
| `CONTAINER_REGISTRY` | Actions variable | Registry host, such as `myregistry.azurecr.io` |
| `ACR_USERNAME` | Actions secret | Registry username |
| `ACR_PASSWORD` | Actions secret | Registry password |
| `VITE_CLERK_PUBLISHABLE_KEY_DEV` / `_PROD` | Actions secret | Baked into the frontend image |
| `VITE_API_URL_DEV` / `_PROD` | Actions secret | API origin baked into the frontend image |

Run **Release Images**, then **Deploy To Dev** or **Deploy To Prod** with the same release id. Those deploy workflows commit the image tags from `.github/releases/<release_id>.json` into the environment values file. Example manifests in `.github/releases/` use the placeholder host `YOUR_REGISTRY.azurecr.io`.

The migration notes in [infra-rework.md](infra-rework.md) describe how the chart replaced hand-written manifests.

## Configuration placeholders

Replace these before a real deploy. Search the repo for `YOUR_` and `example.com`.

| Placeholder | Set it in | Meaning |
| --- | --- | --- |
| `YOUR_REGISTRY.azurecr.io` | Helm `image.repository`, `AZURE_JOB_IMAGE`, release manifests | Container registry host and image prefix |
| `postgres.example.com` | `config.DB_HOST` | PostgreSQL hostname |
| `YOUR_AZURE_SUBSCRIPTION_ID` | `config.AZURE_SUBSCRIPTION_ID` or `.env` | Azure subscription for the oral-exam job |
| `YOUR_AZURE_RESOURCE_GROUP` | `config.AZURE_RESOURCE_GROUP` or `.env` | Resource group that contains the job |
| `YOUR_VAULT_ROLE_DEV` / `YOUR_VAULT_ROLE_PROD` | environment values `vault.role` | Vault Kubernetes auth role |
| `kv/YOUR_APP/dev/app` and `kv/YOUR_APP/prod/app` | environment values `vault.secretPath` | KV v2 path for that environment |
| `classforge.example.com` and `api.classforge.example.com` | `config.CORS_ORIGIN` and `ingress.hosts` | Public app and API hostnames. Dev uses the `dev.` and `api.dev.` names |
| `https://github.com/YOUR_ORG/ClassForge` | `infra/argocd/*-app.yaml` `repoURL` | Git repository Argo CD reads |
| `replace-me` | `.env` and `frontend/.env` | API keys and other local secrets |

Non-secret defaults such as model deployment names (`gpt-4o`), container names (`oral-exams`), and in-cluster service URLs can stay as they are.

## Security design

Runtime secrets are not committed.

**Vault Agent Injector (preferred).** Set `vault.enabled` and the workload's `vault.enabled` to `true`. The chart annotates the pod with a Vault role and a KV path. The injector writes an env file to `/vault/secrets/app-env`, and the container sources that file before exec. Dev and prod use different roles and paths so one environment cannot read the other. Create the roles, policies, and KV data in your own Vault. `vault-values.yaml` is a small example of a standalone Vault server; it is not wired to a real cluster.

**Kubernetes Secret fallback.** When Vault injection is off, backend pods load `secrets.existingSecretName` (default `classforge-secrets`) through `envFrom`. You create that Secret out of band. The chart never renders secret values into a ConfigMap. Non-secret settings (`DB_HOST`, service URLs, model names, public hostnames) are the only keys in the ConfigMap.

**Registry pull.** `imagePullSecrets` references a Secret named `acr-pull-secret`. Create it in the app namespace. The release workflow logs in with `ACR_USERNAME` and `ACR_PASSWORD` and does not store those values in Git.

**Local development.** Copy the example env files. `.gitignore` ignores `.env`, `.env.*` (except `.env.example`), test results, Playwright output, and frontend and backend build directories.

Keys the services expect from Vault or the Kubernetes Secret include `DB_PASSWORD`, `CLERK_SECRET_KEY`, `OPENAI_API_KEY`, Azure OpenAI settings, `UNSPLASH_ACCESS_KEY`, `SPEECH_KEY`, `SPEECH_REGION`, `AZURE_STORAGE_CONNECTION_STRING`, `JOB_SECRET`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`, and `IMPERSONATE_SECRET`.

## License

[MIT](LICENSE). Copyright (c) 2026 Cristiam Acuña.
