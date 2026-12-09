# Lab deployment status

Last verified: **2026-12-06** in the AWS Academy Learner Lab, region `us-east-1`.

This page records the deployed learning slice separately from the V1 target diagram. The Lab has a short-lived session and is not a production environment.

## Verified in the Lab

- Terraform outputs identified the Lab VPC, subnet, one EC2 instance, Elastic IP, and ECR repositories.
- Ansible verified and configured the Ubuntu host and K3s server.
- The K3s cluster currently has one server node; this is not a high-availability cluster.
- Argo CD manually synced both Applications from branch `test` at revision `fe2ce82`:
  - `trekvn-lab-gateway`: `Synced / Healthy`
  - `trekvn-lab-auth`: `Synced / Healthy`
- The API Gateway and Auth Service Deployments each had one ready Pod. Both Services are `ClusterIP` Services.
- CPU metrics were available to the API Gateway and Auth Service HPAs.
- Auth Service logs confirmed a successful MongoDB Atlas connection and `/health` responses with HTTP 200.
- A request from the API Gateway Pod to the Auth Service health endpoint returned HTTP 200.
- A request through the API Gateway auth verification route with an intentionally invalid bearer token returned HTTP 401, the expected rejection.
- The ECR image pull secret and `auth-runtime` Kubernetes Secret are runtime cluster resources. Secret values are not committed to Git.

## Not verified as deployed

The V1 diagram is a target architecture. The following items are not evidenced by this Lab run:

- Multiple K3s server nodes, worker Auto Scaling Group, or multi-AZ workload availability.
- Public ingress through Route 53, AWS WAF, ACM, and an Application Load Balancer.
- CloudFront media delivery with a private S3 origin.
- Trekking, Check-in, Community, Agent, and Media workloads running in this K3s cluster.
- The full Prometheus, Grafana, Loki/Alloy, OpenTelemetry/Tempo, and Alertmanager stack on K3s.
- Automated image build, security scan, and promotion through a production GitOps environment.

Do not use the target diagram as proof that these resources exist. Verify each item against Terraform state, AWS resources, Kubernetes objects, and CI run history before describing it as deployed.
