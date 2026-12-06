<div align="center">

<img src="https://img.shields.io/badge/TrekViệt-Backend-2D7D46?style=for-the-badge&logo=mountain&logoColor=white" alt="TrekViệt Backend" />

# 🏔️ TrekViệt — Backend

**Nền tảng backend microservices cho ứng dụng trekking Việt Nam**

[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.x-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://mongodb.com)
[![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?style=flat-square&logo=docker&logoColor=white)](https://docker.com)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=flat-square&logo=github-actions&logoColor=white)](/.github/workflows)

</div>

---

## 📖 Giới thiệu

**Cấu trúc thư mục cập nhật ngày 13/10/2026; API/database được review ngày 12/10/2026:** [Services hiện có](backend/docs/services.md), [API/Swagger inventory](backend/docs/api-route-inventory.md), [database runtime](backend/docs/database/README.md), [báo cáo trước khi push](backend/docs/pre-push-audit-2026-10-12.md).

**TrekViệt** là ứng dụng mobile hỗ trợ người dùng khám phá, lên kế hoạch và theo dõi các hành trình trekking trên khắp lãnh thổ Việt Nam — từ những cung đường đèo hùng vĩ ở Tây Bắc đến các cánh rừng nguyên sinh ở Tây Nguyên.

Ứng dụng được thiết kế với triết lý **offline-first**: hoạt động đầy đủ trong điều kiện mạng yếu hoặc mất kết nối hoàn toàn, đảm bảo người dùng luôn có thể ghi lại từng bước chân của mình dù ở giữa vùng núi không có sóng.

### ✨ Tính năng nổi bật

| Tính năng | Mô tả |
|-----------|-------|
| 🗺️ **Bản đồ Offline** | Tải trước bản đồ MBTiles, hoạt động không cần Internet |
| 📍 **GPS Tracking** | Ghi lại toàn bộ lộ trình bằng GPS theo thời gian thực |
| 🏁 **Check-in Cột mốc** | Xác minh vị trí GPS khi đến từng milestone |
| 🔄 **Backtrack** | Xem lại và đi ngược đường đã đi |
| 🌏 **Bản đồ Tỉnh thành** | Theo dõi số tỉnh/thành đã khám phá trên bản đồ Việt Nam |
| 🏅 **Hệ thống Huy hiệu** | Nhận thành tích theo quãng đường, độ cao, số tỉnh... |
| 👥 **Cộng đồng (dự kiến)** | Chưa có service chạy được; hiện chỉ có schema thiết kế |
| 🔁 **Đồng bộ Offline** | Lưu check-in và GPS khi mất mạng, đồng bộ tự động khi có kết nối |

---

## 🏗️ Kiến trúc hệ thống

TrekViệt Backend theo mô hình **Microservices**, mỗi service độc lập, giao tiếp qua REST API và được quản lý qua API Gateway.

```
┌─────────────────────────────────────────────────────────────┐
│                        CLIENT (Flutter)                     │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                       API Gateway                           │
│              (Routing · Auth · Rate Limit)                  │
└────┬──────────────┬──────────────┬──────────────┬───────────┘
     │              │              │              │
     ▼              ▼              ▼              ▼
┌─────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐
│  Auth   │  │ Trekking │  │ Check-in │  │  Community   │
│ Service │  │ Service  │  │ Service  │  │  Service     │
└────┬────┘  └────┬─────┘  └────┬─────┘  └──────┬───────┘
     │              │              │              │
     └──────────────┴──────────────┴──────────────┘
                           │
                    ┌──────▼───────┐
                    │  MongoDB     │
                    │  Atlas       │
                    └──────────────┘
```

### Kiến trúc Cloud / DevOps mục tiêu — V1

<p align="center">
  <img src="docs/architecture/images/trekviet-cloud-native-devsecops-v1.png" alt="Kiến trúc mục tiêu TrekViệt Cloud-Native DevSecOps V1 trên AWS" width="100%" />
</p>

Sơ đồ V1 bổ sung phần triển khai cloud cho kiến trúc microservices ở trên:

- **CI/CD và GitOps:** GitHub Actions kiểm tra PR, build và scan image; image bất biến được đẩy lên ECR. GitOps repo lưu Helm values theo môi trường, Argo CD đối chiếu trạng thái mong muốn trong Git với K3s. Cùng một image digest được promote giữa các môi trường.
- **Infrastructure as Code:** Terraform quản lý tài nguyên AWS và remote state trên S3; Ansible cùng cloud-init harden máy và bootstrap K3s; Helm đóng gói cấu hình workload. AWS Budgets và resource tags hỗ trợ theo dõi chi phí.
- **Luồng API:** Route 53 trỏ tới AWS WAF/ACM và ALB; ALB chuyển request vào Traefik Ingress trên K3s, rồi tới API Gateway và service đích. Node K3s nằm trong private subnets, không có public IP.
- **Luồng media:** CloudFront phân phối nội dung từ S3 private qua HTTPS và Origin Access Control (OAC). Upload đi trực tiếp tới S3 bằng presigned URL.
- **Dữ liệu và egress:** Ứng dụng dùng các dịch vụ quản lý như S3, DynamoDB, Secrets Manager/KMS và SQS/SNS; MongoDB Atlas và API ngoài đi qua NAT khi cần. VPC endpoints giảm đường đi qua Internet cho các dịch vụ AWS được hỗ trợ.
- **Vận hành:** Prometheus, Grafana, Loki/Alloy, OpenTelemetry/Tempo và Alertmanager theo dõi workload; CloudWatch/CloudTrail ghi nhận metric và sự kiện AWS.

> **Phân biệt mục tiêu với lab hiện tại:** sơ đồ đặt mục tiêu ở `ap-southeast-1`; lab học tập hiện được cấu hình ở `us-east-1` và chạy ở quy mô nhỏ. Sơ đồ không có nghĩa mọi thành phần — ví dụ Route 53, WAF, CloudFront, nhiều AZ, ba K3s server hay worker Auto Scaling Group — đã được tạo trong lab. Chỉ xác nhận một thành phần đã triển khai khi kiểm tra được cấu hình Terraform và tài nguyên thực tế.

> **Lưu ý luồng ingress:** mũi tên từ ALB trong ảnh có thể trông như đi thẳng tới API Gateway. Luồng V1 dự kiến là **ALB → Traefik Ingress → API Gateway → microservice**; Traefik là điểm nhận traffic từ ALB trong cluster.

### Trạng thái triển khai Lab đã xác minh

Tại lần kiểm tra ngày 06/12/2026, hai Argo CD Application `trekvn-lab-gateway` và `trekvn-lab-auth` đều **Synced / Healthy** trên nhánh `test`. API Gateway và Auth Service chạy `1/1` trên một node K3s; HPA nhận được CPU metrics. Auth Service kết nối MongoDB Atlas, Gateway gọi health endpoint của Auth nhận HTTP 200, và request xác thực với token giả trả HTTP 401 như mong đợi.

Đây là lát triển khai Lab đã kiểm chứng, **không phải toàn bộ kiến trúc V1**. Lab hiện dùng một EC2/K3s node; các service còn lại, HA nhiều node, public ingress qua ALB, Route 53/WAF/CloudFront và bộ observability V1 chưa được xác nhận triển khai. Xem [chi tiết trạng thái và phạm vi Lab](docs/architecture/lab-deployment-status.md).

### Offline-First Flow

```
Flutter App
 ├── SQLite (local)
 │    ├── Cached Routes & Places
 │    ├── GPS Track Points
 │    ├── Offline Check-ins
 │    └── Sync Queue  ──────► Server (khi có mạng)
 └── MBTiles
      └── Offline Maps
```

---

## 📁 Cấu trúc thư mục

```
Backend-TrekVN/
├── backend/
│   ├── services/             # Auth, checkin, trekking, community, gateway, agent
│   ├── docs/                 # API, Swagger and database documentation
│   ├── scripts/              # Contract export and secret scanning
│   ├── deployment/           # Deployment placeholder
│   └── infrastructure/
│       └── terraform/        # AWS bootstrap, dev environment and reusable modules
├── gitops/                   # Argo CD/Helm skeleton, not yet deployable
│   ├── argocd/
│   ├── charts/
│   └── environments/
└── .github/workflows/        # CI pipelines
```

### Auth Service — cấu trúc chi tiết

```
auth-service/
├── src/
│   ├── config/          # Database, Logger, Mailer
│   ├── controllers/     # Request handlers
│   ├── middlewares/     # Auth, Validate, ErrorHandler
│   ├── models/          # Mongoose schemas (User, RefreshToken, OTP...)
│   ├── repositories/    # Data access layer
│   ├── routes/          # Express route definitions + Swagger JSDoc
│   ├── services/        # Business logic
│   ├── utils/           # Helpers, email templates, error classes
│   └── validators/      # Joi validation schemas
└── tests/
    ├── integration/     # Supertest + mongodb-memory-server
    ├── unit/
    └── setup/
```

### CheckIn Service — cấu trúc chi tiết

```
checkin-service/
├── src/
│   ├── config/          # Database, Logger
│   ├── models/          # Province, ProvinceVisit, PlaceVisit, MilestoneCheckin
│   ├── providers/       # TrekkingProvider abstraction (Mock / HTTP)
│   │   └── trekking/
│   ├── mocks/           # milestones.json (development/test data)
│   ├── repositories/    # Data access layer
│   ├── routes/          # Express route definitions + Swagger JSDoc
│   ├── services/        # Business logic (Haversine, GPS validation)
│   ├── utils/           # Error classes, Haversine formula
│   └── validators/      # Joi validation schemas
└── tests/
    ├── integration/     # 45 tests — Supertest + mongodb-memory-server
    └── setup/
```

---

## 🛠️ Công nghệ sử dụng

<table>
<tr>
<td valign="top" width="50%">

**📱 Mobile**
- Flutter / Dart
- SQLite (offline storage)
- MapLibre + OpenStreetMap
- MBTiles (offline maps)

**⚙️ Backend (Node.js services)**
- Node.js 22 + Express.js
- REST API · Microservices
- JWT · bcryptjs · Nodemailer
- Swagger / OpenAPI 3.0

**🤖 Agent Service (Python)**
- Python 3.11 + FastAPI + Pydantic v2
- Motor (async MongoDB)
- UIT LLM / Groq / OpenAI
- Tilemaker + GDAL (map pipeline)
- Cloudflare R2 (S3-compatible)

</td>
<td valign="top" width="50%">

**🗄️ Database**
- MongoDB Atlas
- SQLite (client-side)

**🚀 DevOps**
- Docker + Docker Compose
- GitHub Actions (CI/CD)
- Trivy (container security scan)
- npm audit (dependency audit)

**📊 Monitoring**
- Prometheus + Grafana (dự kiến, chưa có cấu hình triển khai)
- Winston (structured logging)

</td>
</tr>
</table>

---

## 🚀 Khởi chạy nhanh

### Yêu cầu

- **Node.js** >= 22
- **Docker** & Docker Compose
- **MongoDB** (Atlas hoặc local)

### 1. Clone & cài đặt

```bash
git clone https://github.com/your-org/Backend-TrekVN.git
cd Backend-TrekVN/backend/services/auth-service

npm install
```

### 2. Cấu hình môi trường

```bash
cp .env.example .env
# Chỉnh sửa .env với thông tin MongoDB, JWT secret, email config...
```

### 3. Chạy development

```bash
npm run dev
# Server khởi động tại http://localhost:3001
# Swagger UI tại  http://localhost:3001/api-docs
```

### 4. Chạy với Docker

```bash
docker build -t trekvn-auth-service .
docker run -p 3001:3001 --env-file .env trekvn-auth-service
```

---

## 🧪 Kiểm thử

```bash
# Tất cả tests
npm test

# Chỉ integration tests (Supertest + in-memory MongoDB)
npm run test:integration

# Coverage report
npm run test:coverage

# Lint
npm run lint
```

---

## 🔄 CI/CD Pipeline

Workflow `ci.yml` phát hiện thay đổi và gọi reusable Node/Python jobs cho auth, checkin, trekking, community, gateway và agent. Sonar Quality Gate yêu cầu cấu hình repository secrets và project tương ứng.

```
Push / Pull Request
        │
        ▼
  ┌─── test ──────────────────────────────┐
  │  ESLint → Unit Tests → Integration   │
  │  Tests → Coverage → npm audit        │
  └───────────────────────────────────────┘
        │ (pass)
        ▼
  ┌─── docker ────────────────────────────┐
  │  Build Image → Trivy Security Scan   │
  └───────────────────────────────────────┘
```

---

## 📡 API Endpoints (Auth Service)

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| `POST` | `/api/v1/auth/register` | Đăng ký tài khoản |
| `POST` | `/api/v1/auth/verify-email` | Xác minh email bằng OTP |
| `POST` | `/api/v1/auth/login` | Đăng nhập |
| `POST` | `/api/v1/auth/refresh` | Làm mới access token |
| `POST` | `/api/v1/auth/logout` | Đăng xuất |
| `POST` | `/api/v1/auth/forgot-password` | Quên mật khẩu |
| `POST` | `/api/v1/auth/reset-password` | Đặt lại mật khẩu |
| `GET`  | `/api/v1/users/me` | Lấy thông tin người dùng |
| `PATCH`| `/api/v1/users/me` | Cập nhật hồ sơ |
| `GET`  | `/health` | Health check |

> 📄 Tài liệu đầy đủ: [`docs/auth-service-api.md`](backend/docs/auth-service-api.md) hoặc Swagger UI tại `/api-docs`

---

## 📡 API Endpoints (CheckIn Service)

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| `POST` | `/api/v1/checkins` | Check-in GPS tại milestone |
| `POST` | `/api/v1/checkins/sync` | Đồng bộ offline check-ins (idempotent) |
| `GET`  | `/api/v1/checkins/me` | Lịch sử check-in (filter + pagination) |
| `GET`  | `/api/v1/checkins/me/recent` | Check-in gần đây |
| `GET`  | `/api/v1/checkins/:checkinId` | Chi tiết một check-in |
| `GET`  | `/api/v1/journeys/:journeyId/checkins` | Check-in trong một Journey |
| `GET`  | `/api/v1/visits/me/summary` | Tổng hợp tỉnh / địa điểm / check-in |
| `PATCH`| `/api/v1/visits/provinces/me/:provinceId` | Tick/bỏ tick tỉnh thủ công |
| `GET`  | `/api/v1/visits/places/me/recent` | Địa điểm đến gần đây (Home screen) |
| `GET`  | `/health` | Health check |

> 📄 Tài liệu đầy đủ: [`docs/checkin-service-api.md`](backend/docs/checkin-service-api.md) hoặc Swagger UI tại `http://localhost:3002/api-docs`

---

## 🗺️ Roadmap

- [x] Auth Service — Đăng ký, đăng nhập, JWT, OTP, quản lý người dùng
- [x] CheckIn Service — GPS check-in, offline sync, province/place visit tracking
- [x] Trekking Service — Địa điểm, cung đường, hành trình, marker, đóng góp, huy hiệu, bản đồ offline
- [x] Community Service — Bài viết, bình luận, reactions, WebSocket; [hướng dẫn cấu hình](backend/services/community-service/README.md)
- [x] API Gateway — Routing, authentication, rate limiting
- [x] Agent Service — Assistant, phê duyệt badge, Map Builder, task history (Place Builder HTTP tạm tắt)
- [ ] Monitoring — Prometheus + Grafana dashboard
- [ ] Deployment — Docker Compose full stack

---

<div align="center">

Made with ❤️ for the Vietnamese trekking community

</div>
