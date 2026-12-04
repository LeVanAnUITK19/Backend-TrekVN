# TrekViet backend

The API platform behind TrekViet, a mobile application for discovering hiking destinations and tracking trips in Vietnam.

[Google Play](https://play.google.com/store/apps/details?id=com.trekviet.app) · [Web admin](https://web-admin-trek-vn.vercel.app) · [Admin source](https://github.com/LeVanAnUITK19/web-admin-TrekVN) · [Vietnamese README](README.vi.md)

## Service architecture

```mermaid
flowchart TD
    Client[Mobile and admin clients] --> Gateway[Express API gateway]
    Gateway --> Auth[Authentication]
    Gateway --> Trekking[Trekking catalog]
    Gateway --> Checkin[Check-ins]
    Gateway --> Community[Community]
    Gateway --> Agent[Python agent]
```

| Service | Responsibility |
| --- | --- |
| API gateway | Routes client requests, applies authentication rules and rate limits, and records HTTP metrics |
| Auth | Authentication, user profiles and gamification |
| Trekking | Places, routes, journeys and hiking catalog data |
| Check-in | Check-ins, visits and related activity |
| Community | Posts, comments and community administration |
| Agent | FastAPI service for assistant requests, place enrichment and offline map preparation |

See the [gateway routes](backend/services/api-gateway/src/app.js), [service inventory](backend/docs/services.md) and [database notes](backend/docs/database/README.md) for routing and storage details. The diagram describes the services present in source control. Google Play and the admin URL are public product entry points. Confirm the host and release of each live service against the deployment dashboard.

## Development and delivery

Services have individual Dockerfiles. Start the service dependencies from their configuration examples and set gateway upstream URLs before testing cross-service requests. See the [agent development Compose file](backend/services/agent-service/docker-compose.dev.yml) for local agent development.

```sh
cd backend/services/api-gateway
npm ci
npm test
```

The [CI workflow](.github/workflows/ci.yml) selects checks by changed service. Reusable Node.js and Python workflows run tests, Trivy filesystem and image scans, and SonarQube analysis. Render deployment is guarded by a successful CI result, a push to `main` and service-change conditions.

## Monitoring and performance

The [monitoring stack](backend/infrastructure/monitoring/) includes Prometheus scrape configuration, Grafana and Alertmanager routing. Service metrics and alert delivery depend on configuration for the environment. The [k6 guide](backend/performance/k6/README.md) documents service and workload selection, authentication and export options. Supply an explicit local or authorized test origin.

```sh
k6 run -e BASE_URL=http://localhost:3000 -e SERVICE=gateway -e PROFILE=smoke backend/performance/k6/load.js
```

## AWS infrastructure and implementation status

The [Terraform development environment](backend/infrastructure/terraform/README.md) defines VPC and subnet resources, routing, security groups, IAM and SSM access, ECR and one EC2 host. Optional bootstrap configuration provisions an S3 state backend. A single EC2 host is the current Terraform target. K3s installation and deployment of the services to that host are future steps. The [GitOps directory](gitops/README.md) is a scaffold for Argo CD and Helm. This repository contains no verified Multi-AZ implementation.
