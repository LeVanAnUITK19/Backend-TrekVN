# TrekViet backend

TrekViet provides APIs for hiking routes, check-ins and community features. This repository contains five Node.js services, including the gateway, and a Python agent service. The [admin portal](https://github.com/LeVanAnUITK19/web-admin-TrekVN) is maintained separately.

## Implemented service architecture

```mermaid
flowchart TD
    Client[Client applications] --> GW[API gateway]
    GW --> Auth[Auth service]
    GW --> Routes[Trekking service]
    GW --> Checkin[Check-in service]
    GW --> Community[Community service]
```

The agent service has its own Python workflows for preparing maps and places. Inspect `backend/services/api-gateway/src/routes/proxy.js` for gateway routing and `backend/docs/database/` for storage responsibilities. The diagram describes the code organization. The set of live production instances requires separate deployment evidence.

## Delivery and observability

The CI workflow selects jobs by changed service. Reusable workflows handle Node.js, Python and Render-related tasks. Service directories include Dockerfiles and tests. Prometheus and Grafana configuration lives under `backend/infrastructure/monitoring/`. The k6 workload is under `backend/performance/k6/`.

For a local gateway check, enter `backend/services/api-gateway/`, install locked dependencies with `npm ci` and run `npm test`. See the service configuration and database notes before starting a complete environment.

## Target AWS architecture

```mermaid
flowchart TD
    TF[Terraform configuration] --> Net[VPC and security groups]
    Net --> Host[EC2 host]
    TF --> Registry[ECR]
    Host -. planned .-> Cluster[K3s]
    GitOps[Argo CD scaffold] -. planned .-> Cluster
```

The Terraform modules describe networking, IAM, EC2 and ECR. The documented target uses a single EC2 host. K3s installation, Helm releases and Argo CD application deployment are future work. The repository provides no proof that these resources are operating on AWS.

[Original Vietnamese documentation](README.vi.md) · [Service inventory](backend/docs/services.md) · [Terraform](backend/infrastructure/terraform/README.md) · [GitOps status](gitops/README.md) · [Google Play](https://play.google.com/store/apps/details?id=com.trekviet.app)
