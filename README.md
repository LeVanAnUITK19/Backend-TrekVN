# TrekViet Backend

TrekViet cung cấp API cho ứng dụng trekking: tài khoản, cung đường, check-in và cộng đồng. Repository gồm năm Node.js services, bao gồm API Gateway, cùng một Python Agent Service. [Admin portal](https://github.com/LeVanAnUITK19/web-admin-TrekVN) được quản lý trong repository riêng.

## Kiến trúc backend

Ứng dụng dùng mô hình microservices. Client gọi API Gateway; Gateway định tuyến request đến các service. Các service sử dụng MongoDB Atlas theo cấu hình của từng service.

```mermaid
flowchart LR
    Client[Mobile app / Web admin] --> Gateway[API Gateway]
    Gateway --> Auth[Auth Service]
    Gateway --> Trekking[Trekking Service]
    Gateway --> Checkin[Check-in Service]
    Gateway --> Community[Community Service]
    Gateway --> Agent[Python Agent Service]
    Auth --> Mongo[(MongoDB Atlas)]
    Trekking --> Mongo
    Checkin --> Mongo
    Community --> Mongo
    Agent --> Mongo
```

## Kiến trúc triển khai

### Render — deployment hiện tại

Render là môi trường backend đang được sử dụng trên nhánh `main`. Sơ đồ backend phía trên mô tả luồng logic; trạng thái từng Render service và Root Directory được quản lý trong Render Dashboard.

```text
Client → API Gateway trên Render → các backend service → MongoDB Atlas
```

Repo đã chuyển service từ `backend/services/...` sang `services/...`. Trước khi deploy thay đổi cấu trúc này, cập nhật Root Directory của từng Render service sang đường dẫn tương ứng, ví dụ `services/auth-service`.

### AWS Cloud/DevOps V1 — Learner Lab

Sơ đồ sau thể hiện kiến trúc AWS V1 mục tiêu. Lab hiện chạy tại `us-east-1`; sơ đồ mục tiêu dùng `ap-southeast-1`.

<p align="center">
  <img src="docs/architecture/images/trekviet-cloud-native-devsecops-v1.png"
       alt="Kiến trúc mục tiêu TrekViệt Cloud-Native DevSecOps V1 trên AWS"
       width="100%" />
</p>

Các phần chính trong mục tiêu V1:

- **CI/CD và GitOps:** GitHub Actions kiểm tra thay đổi; image được lưu trong Amazon ECR; Argo CD đồng bộ Kubernetes resources từ Git.
- **Infrastructure as Code:** Terraform quản lý AWS infrastructure; Ansible và cloud-init cấu hình EC2/K3s; Helm quản lý cấu hình workload.
- **Runtime:** K3s chạy API Gateway và microservices; HPA điều chỉnh số pod theo CPU.
- **Observability:** Prometheus thu thập metrics; Grafana hiển thị dashboard.

#### Trạng thái Lab đã xác minh

Tại lần kiểm tra ngày **09/12/2026**:

- Lab chạy trên một EC2 node với K3s.
- Bốn Argo CD Applications `trekvn-lab-auth`, `trekvn-lab-gateway`, `trekvn-lab-grafana` và `trekvn-lab-prometheus` đều `Synced / Healthy`.
- API Gateway và Auth Service chạy; HPA đọc được CPU metrics.
- Grafana có dashboard theo dõi availability, request rate, p95 latency, CPU và memory.
- Argo CD hiện theo dõi cấu hình Lab từ nhánh `test`.

Lab này là môi trường học tập, **không phải triển khai production HA hoàn chỉnh**. Một số thành phần trong sơ đồ như nhiều AZ/node, worker Auto Scaling Group, ALB, Route 53, WAF và CloudFront chưa được xác minh là đang chạy trong Lab. Loki, Alloy, Tempo và Alertmanager notifications đang được hoãn để giới hạn tải trên node đơn.

ECR pull credentials trong Learner Lab có thời hạn; khi token hết hạn, cần cấp token mới và cập nhật Secret `ecr-pull` để Kubernetes kéo lại image.

## Monitoring

- **Render/local:** cấu hình Prometheus, Grafana và Alertmanager nằm trong `local/monitoring/`.
- **AWS Lab:** cấu hình Prometheus và Grafana nằm trong `gitops/observability/`.
- **AWS Lab hiện chưa triển khai:** Loki/Alloy/Tempo và Alertmanager notifications.

## Cấu trúc repository

```text
Backend-TrekVN/
├── .github/                 # GitHub Actions, filters và PR templates
├── services/                # Node.js services và Python Agent Service
├── infrastructure/
│   ├── terraform/           # AWS modules và môi trường
│   ├── ansible/             # Hardening, bootstrap K3s và Lab playbooks
│   └── cloud-init/          # Bootstrap EC2
├── gitops/                  # Helm charts, values và Argo CD Applications
│   ├── bootstrap/
│   ├── projects/
│   ├── charts/
│   ├── environments/
│   └── observability/
├── local/                   # Cấu hình chạy và monitoring cục bộ
├── tests/                   # Smoke, E2E và performance tests
├── scripts/                 # CI và vận hành
└── docs/                    # Architecture, API, database và runbooks
```

## Chạy service cục bộ

Yêu cầu: Node.js 22+, Docker nếu cần chạy dependency bằng container, và MongoDB theo cấu hình service.

Ví dụ chạy Auth Service:

```bash
cd services/auth-service
npm ci
cp .env.example .env
# Điền cấu hình local vào .env
npm run dev
```

Không commit file `.env` hoặc credentials.

## CI/CD

GitHub Actions workflows nằm trong `.github/workflows/`. Workflow hạ tầng kiểm tra Helm, Terraform và cú pháp Ansible. Các workflow service phụ trách kiểm tra/build theo cấu hình CI của repository.

Kết quả CI của từng commit được xem trong tab **Actions** trên GitHub. CI xanh không thay thế việc kiểm tra trạng thái deployment thực tế trong Argo CD hoặc Render.

## Tài liệu liên quan

- [Repository layout](docs/architecture/repository-layout.md)
- [Service inventory](docs/services/README.md)
- [API inventory](docs/api/route-inventory.md)
- [Database documentation](docs/database/README.md)
- [Terraform](infrastructure/terraform/README.md)
- [GitOps](gitops/README.md)
- [AWS Lab observability](gitops/observability/README.md)