# Infra Rework

This document tracks the infrastructure migration from:

- raw Kubernetes manifests under `infra/`
- ArgoCD app-of-one pointing at the `infra/` directory
- External Secrets Operator syncing from Azure Key Vault into Kubernetes `Secret` objects

To:

- a Helm chart for ClassForge
- ArgoCD deploying Helm releases per environment
- Vault Agent Injector providing runtime secrets
- separate `dev` and `prod` environments with mirrored structure

## Goals

- Replace duplicated raw manifests with a reusable Helm chart.
- Support at least two environments: `dev` and `prod`.
- Remove long-lived application secrets from Kubernetes `Secret` objects.
- Use Vault paths and policies to isolate secrets by environment.
- Keep ArgoCD as the GitOps deployment controller.
- Preserve current application behavior while improving environment management.

## Current State

- ArgoCD now deploys Helm applications for:
  - `dev-classforge`
  - `classforge`
- The active deployment source of truth is `helm/classforge`.
- Backend workloads now use Vault Agent Injector for secrets.
- Vault paths are active for:
  - `kv/YOUR_APP/dev/app`
  - `kv/YOUR_APP/prod/app`
- Frontend images are built separately for `dev` and `prod`.
- Legacy raw manifests under `infra/*.yaml` and ESO manifests still exist in the repo as cleanup follow-up items.

## Milestone 1 Output

### Resource Inventory

| Path | Kind | Scope | Category | Notes |
| --- | --- | --- | --- | --- |
| `infra/namespace.yaml` | `Namespace` | cluster-scoped | application bootstrap | Creates the current `classforge` namespace. |
| `infra/configmap.yaml` | `ConfigMap` | namespace-scoped | application resource | Shared runtime configuration for all services. |
| `infra/class-service.yaml` | `Deployment`, `Service` | namespace-scoped | application resource | Backend service on port `8081`. |
| `infra/gateway.yaml` | `Deployment`, `Service` | namespace-scoped | application resource | API gateway on port `8080`. |
| `infra/ai-service.yaml` | `Deployment`, `Service` | namespace-scoped | application resource | AI service on port `8082`. |
| `infra/frontend.yaml` | `Deployment`, `Service` | namespace-scoped | application resource | Frontend on port `80`. |
| `infra/oral-exam-service.yaml` | `Deployment`, `Service`, `PersistentVolumeClaim` | namespace-scoped | application resource | Oral exam service plus `oral-exam-uploads` PVC. |
| `infra/ingress.yaml` | `Ingress` | namespace-scoped | application resource | Routes `classforge.example.com` and `api.classforge.example.com`. |
| `infra/argocd/classforge-app.yaml` | `Application` | namespace-scoped in `argocd` | ArgoCD bootstrap | Current GitOps entrypoint pointing to raw manifests. |
| `infra/argocd/argocd-cm-health-patch.yaml` | `ConfigMap` patch | namespace-scoped in `argocd` | platform integration | Only needed because ArgoCD tracks `ExternalSecret` health. |
| `infra/eso/cluster-secret-store.yaml` | `ClusterSecretStore` | cluster-scoped | shared platform resource | Connects ESO to Azure Key Vault. |
| `infra/eso/external-secrets.yaml` | `ExternalSecret` | namespace-scoped | application secret integration | Produces `classforge-secrets`. |
| `infra/eso/acr-pull-secret.yaml` | `ExternalSecret` | namespace-scoped | application secret integration | Produces `acr-pull-secret`. |
| `infra/eso/rbac.yaml` | `Role`, `RoleBinding` | namespace-scoped | shared platform resource | Restricts ESO access to `azure-kv-credentials`. |
| `infra/eso/README.md` | documentation | n/a | documentation | Current ESO + Azure Key Vault runbook. |
| `infra/secrets.yaml` | legacy placeholder | n/a | deprecated | Explicitly superseded by ESO. |

### Milestone 1 Decisions

- [x] Inventory every current Kubernetes resource under `infra/`.
- [x] Classify each resource as:
  - namespace-scoped application resource
  - cluster-level shared platform resource
  - ArgoCD bootstrap resource
- [x] Decide final directory structure for the Helm chart.
  Recommendation: create `helm/classforge` with:
  - `Chart.yaml`
  - `values.yaml`
  - `values-dev.yaml`
  - `values-prod.yaml`
  - `templates/`
- [x] Decide final ArgoCD layout:
  Recommendation: one `Application` per environment.
  Initial targets:
  - `dev-classforge`
  - `classforge-prod`
  Reason: simpler rollout, simpler debugging, and direct mapping from one values file to one namespace.
- [x] Decide naming conventions for:
  - namespaces
    Recommendation:
    - `dev-classforge`
    - `classforge-prod`
  - Helm release names
    Recommendation:
    - `dev-classforge`
    - `classforge-prod`
  - Vault roles
    Recommendation:
    - `YOUR_VAULT_ROLE_DEV`
    - `YOUR_VAULT_ROLE_PROD`
  - Vault secret paths
    Recommendation:
    - `kv/YOUR_APP/dev/app`
    - `kv/YOUR_APP/prod/app`
  - service accounts
    Recommendation:
    - `classforge-app`
    Later, split per workload only if least-privilege needs become stronger than operational simplicity.
- [x] Confirm whether ACR credentials will remain as a Kubernetes image pull secret or move to a different auth model.
  Current recommendation: keep an image pull secret during the first migration phase and treat ACR auth as a separate follow-up if needed.
- [x] Confirm whether Vault itself is managed inside the cluster or externally.
  Decision: Vault will be self-hosted inside the cluster, but managed separately from the ClassForge app Helm chart.
  Constraints:
  - deploy Vault in its own namespace
  - do not bundle Vault into `helm/classforge`
  - treat Vault as platform infrastructure that must be available before app rollout
- [x] Confirm ingress hostnames for `dev` and `prod`.
  Current state:
  - prod frontend: `classforge.example.com`
  - prod API: `api.classforge.example.com`
  Recommendation for dev:
  - dev frontend: `dev.classforge.example.com`
  - dev API: `api.dev.classforge.example.com`

### Milestone 1 Recommended Execution Order

1. Build the Helm chart around the current namespace-scoped application resources only.
2. Keep ArgoCD application manifests outside the app chart, under a dedicated ArgoCD bootstrap directory.
3. Keep Vault bootstrap, roles, and policies outside the app chart unless they are managed by a separate platform repo.
4. Migrate application deployments away from `secretRef` and onto Vault Agent Injector.
5. Remove ESO resources only after `dev` is stable on Vault injection.

## Target State

- A Helm chart renders all application Kubernetes resources.
- ArgoCD deploys one Helm release per environment.
- `dev-classforge` and `classforge` are the active environment namespaces.
- Vault Agent Injector injects app secrets at pod runtime.
- Environment-specific settings come from Helm values files.
- Secrets live in Vault paths, not in Git and not as long-lived app `Secret` objects in Kubernetes.

## Milestone 1: Inventory And Design

- [x] Inventory every current Kubernetes resource under `infra/`.
- [x] Classify each resource as:
  - namespace-scoped application resource
  - cluster-level shared platform resource
  - ArgoCD bootstrap resource
- [x] Decide final directory structure for the Helm chart.
- [x] Decide final ArgoCD layout:
  - one `Application` per environment, or
  - one parent application managing child applications
- [x] Decide naming conventions for:
  - namespaces
  - Helm release names
  - Vault roles
  - Vault secret paths
  - service accounts
- [x] Confirm whether ACR credentials will remain as a Kubernetes image pull secret or move to a different auth model.
- [x] Confirm whether Vault itself is managed inside the cluster or externally.
- [x] Confirm ingress hostnames for `dev` and `prod`.

## Milestone 2: Helm Chart Scaffold

- [x] Create a Helm chart, recommended path: `helm/classforge`.
- [x] Add `Chart.yaml`.
- [x] Add `values.yaml` with shared defaults.
- [x] Add `values-dev.yaml`.
- [x] Add `values-prod.yaml`.
- [x] Add `_helpers.tpl` for shared labels, names, selectors, and annotations.
- [x] Add templates for:
  - namespace if managed by chart, otherwise document namespace ownership
  - config map
  - deployments
  - services
  - ingress
  - persistent volume claim for oral exam uploads
  - service accounts
- [x] Parameterize image repository, tag, pull policy, replicas, resources, probes, ports, hosts, and env-specific config.
- [x] Keep template output close to the current behavior to reduce migration risk.

Milestone 2 implementation notes:

- Chart scaffold created under `helm/classforge`.
- The chart currently preserves the existing `envFrom` pattern using:
  - rendered ConfigMap
  - existing Kubernetes secret name `classforge-secrets`
- This is intentional for scaffold parity and will be replaced in later milestones by Vault Agent Injector integration.
- Namespace creation is supported through `namespace.create`, but defaults to `false`.
- A shared service account scaffold is included and will later carry Vault annotations if needed.

## Milestone 3: Convert Existing Manifests Into Templates

- [x] Convert [infra/class-service.yaml](infra/class-service.yaml) into Helm templates.
- [x] Convert [infra/gateway.yaml](infra/gateway.yaml) into Helm templates.
- [x] Convert [infra/ai-service.yaml](infra/ai-service.yaml) into Helm templates.
- [x] Convert [infra/frontend.yaml](infra/frontend.yaml) into Helm templates.
- [x] Convert [infra/oral-exam-service.yaml](infra/oral-exam-service.yaml) into Helm templates.
- [x] Convert [infra/configmap.yaml](infra/configmap.yaml) into Helm templates.
- [x] Convert [infra/ingress.yaml](infra/ingress.yaml) into Helm templates.
- [x] Ensure the oral exam PVC stays configurable by environment.
- [x] Ensure all current environment variables are represented either as:
  - plain config values, or
  - Vault-injected secrets

## Milestone 4: Define Secret Ownership And Injection Strategy

- [x] Inventory every secret currently expected by the services.
- [x] Split values into:
  - non-secret config
  - secret values injected by Vault
- [x] Define the canonical Vault paths, for example:
  - `kv/YOUR_APP/dev/app`
  - `kv/YOUR_APP/prod/app`
- [x] Decide whether secrets are grouped into one document per environment or split by service.
- [x] Define the file format injected by Vault Agent:
  - env file
  - JSON
  - multiple files
- [x] Decide how containers will load injected secrets:
  - entrypoint sourcing an env file
  - app changes to read mounted files
  - wrapper command in pod spec
- [x] Map every existing secret key to its future Vault key name.
- [ ] Document secret rotation expectations.

## Milestone 5: Vault Kubernetes Auth And Policy Model

- [x] Enable Vault Kubernetes auth for the cluster.
- [x] Decide auth mount naming if not using the default.
- [x] Create Vault policies for `dev` and `prod`.
- [x] Scope policies to environment-specific paths only.
- [x] Create Vault roles bound to Kubernetes service accounts and namespaces.
- [x] Create dedicated service accounts for workloads that need Vault access.
- [x] Document role-to-service-account mapping.
- [x] Ensure `dev` workloads cannot read `prod` secrets.
- [x] Ensure `prod` workloads cannot read `dev` secrets.
- [ ] Decide audit logging expectations in Vault.

## Milestone 6: Add Vault Agent Injector To Workloads

- [x] Add Vault annotations to each deployment template.
- [x] Add service account references to each deployment template.
- [x] Add templated Vault role configuration per environment.
- [x] Add templated Vault secret path configuration per workload or per environment.
- [x] Add Vault Agent template blocks for injected files.
- [x] Add startup commands or entrypoint wrappers if needed so apps load secrets correctly.
- [x] Verify no backend application pod depends on `secretRef` from `classforge-secrets` anymore.
- [x] Remove backend dependence on the `classforge-secrets` Kubernetes secret.

## Milestone 7: Refactor Config Separation

- [x] Move all non-secret shared settings into Helm values and rendered ConfigMaps.
- [x] Review current values in [infra/configmap.yaml](infra/configmap.yaml).
- [x] Separate per-environment values such as:
  - database host
  - CORS origin
  - ingress host
  - Azure resource settings
  - storage container name if environment-specific
- [x] Ensure no secret values remain in ConfigMaps.
- [x] Ensure no environment-specific production defaults leak into `dev`.

## Milestone 8: ArgoCD Rework For Helm

- [x] Replace directory-based sync with Helm-based sync.
- [x] Create ArgoCD `Application` manifests for `dev` and `prod`.
- [x] Set each application to the correct namespace and values file.
- [x] Decide whether ArgoCD should create namespaces automatically.
- [x] Add any required sync options for Helm deployment.
- [x] Remove ArgoCD ignore rules that only existed because ESO mutated Kubernetes secrets.
- [x] Re-evaluate whether the custom ExternalSecret health patch is still needed.
- [ ] Delete or archive obsolete ArgoCD resources under `infra/argocd/` once the new model is live.

## Milestone 9: Decommission ESO And Azure Key Vault Integration

- [ ] Remove [infra/eso/external-secrets.yaml](infra/eso/external-secrets.yaml) from the deployment flow.
- [ ] Remove [infra/eso/acr-pull-secret.yaml](infra/eso/acr-pull-secret.yaml) if no longer needed.
- [ ] Remove [infra/eso/cluster-secret-store.yaml](infra/eso/cluster-secret-store.yaml) from the deployment flow.
- [ ] Remove [infra/argocd/argocd-cm-health-patch.yaml](infra/argocd/argocd-cm-health-patch.yaml) if it becomes obsolete.
- [ ] Remove ESO setup steps from documentation.
- [ ] Decide whether External Secrets Operator remains installed for any other workloads.
- [ ] Decide whether Azure Key Vault remains as a fallback or is fully retired for this app.
- [ ] Remove the in-cluster `azure-kv-credentials` secret if no longer needed.

## Milestone 10: Environment Bootstrap

- [x] Create `dev-classforge` namespace strategy.
- [x] Create `classforge` namespace strategy.
- [x] Bootstrap Vault policy and role for `dev`.
- [x] Bootstrap Vault policy and role for `prod`.
- [x] Write initial secrets into Vault for `dev`.
- [x] Write initial secrets into Vault for `prod`.
- [x] Ensure `dev` secrets mirror production structure with safe values.
- [ ] Define promotion process for adding new secret keys across environments.

Current progress:

- [x] Dev database created: `classforge-dev`
- [x] Dev blob storage container created: `oral-exams-dev`
- [x] Dev frontend host created: `dev.classforge.example.com`
- [x] Dev API host created: `api.dev.classforge.example.com`
- [x] Dev Azure Container Apps job created: `oral-exam-processor-dev`
- [x] Dev Vault KV path populated: `kv/YOUR_APP/dev/app`
- [x] Prod Vault KV path populated: `kv/YOUR_APP/prod/app`

## Milestone 11: CI/CD And Release Workflow

- [x] Decide how image tags are set in Helm values.
- [ ] Decide whether ArgoCD Image Updater will be used.
- [x] If not using Image Updater, define how image tags are promoted into Git.
- [x] Ensure `dev` and `prod` can advance independently if needed.
- [x] Validate that chart changes and image updates are auditable through Git history.

## Milestone 12: Validation And Testing

- [ ] Run `helm lint` on the new chart.
- [x] Run `helm template` for `dev` and verify rendered manifests.
- [x] Run `helm template` for `prod` and verify rendered manifests.
- [x] Confirm no rendered application manifest contains plaintext secret values.
- [x] Deploy to `dev` first.
- [x] Verify Vault injection works in every pod.
- [x] Verify all services start successfully with Vault-injected secrets.
- [x] Verify ingress routing in `dev`.
- [ ] Verify oral exam persistent storage still works.
- [x] Verify ArgoCD health and sync status are clean.
- [x] Promote to `prod` only after `dev` validation passes.

## Milestone 13: Cleanup

- [ ] Remove obsolete raw manifests from active deployment flow.
- [ ] Remove or archive [infra/argocd/classforge-app.yaml](infra/argocd/classforge-app.yaml).
- [ ] Remove or archive legacy ESO manifests once no longer needed for any namespace.
- [ ] Decide final handling for `acr-pull-secret` outside ESO.
- [ ] Update docs so Helm + ArgoCD + Vault is the documented default path.

- [ ] Remove obsolete raw manifests from `infra/` after Helm rollout is stable.
- [ ] Remove obsolete docs that describe ESO + Azure Key Vault as the active path.
- [ ] Add new operational docs for:
  - Helm chart usage
  - ArgoCD applications
  - Vault secret path conventions
  - Vault role and policy conventions
  - adding a new secret
  - adding a new environment variable
- [ ] Ensure the repo clearly documents the source of truth for:
  - app manifests
  - environment values
  - secrets
- [ ] Record rollback strategy in case Vault injection fails during rollout.

## Open Decisions

- [x] Whether Vault is self-hosted or externally managed.
  Decision: self-hosted in-cluster, managed separately from the app release.
- [ ] Whether ACR pull credentials will still be stored as a Kubernetes secret.
- [ ] Whether injected secrets will be shared across all services or split per service.
- [ ] Whether applications will load secrets from files directly or via sourced env files.
- [ ] Whether ArgoCD structure will be app-of-apps or one application per environment.
- [ ] Whether namespace creation belongs to ArgoCD, Helm, or a separate bootstrap step.

## Definition Of Done

- [ ] `dev` and `prod` are deployed via ArgoCD from Helm, not raw manifests.
- [ ] Application pods receive secrets through Vault Agent Injector.
- [ ] Application runtime no longer depends on ESO-generated Kubernetes secrets.
- [ ] Environment configuration is separated cleanly through Helm values.
- [ ] Vault paths, roles, and policies enforce environment isolation.
- [ ] Old ESO and Azure Key Vault app integration is removed or explicitly deprecated.
- [ ] Documentation matches the new operational model.
