# Bài đầu: một API Gateway trên K3s

## Mốc bắt đầu

Ngày 2026-11-25, người học chạy thành công prepare-lab-registry.yml:
`ok=12 changed=2 unreachable=0 failed=0`. Namespace `trekvn-lab` và Secret
`ecr-pull` đã có.

Sau đó deploy-lab-gateway.yml đã chạy thành công trên EC2:
`ok=13 changed=1 unreachable=0 failed=0 rescued=0`.
Deployment api-gateway READY 1/1; pod api-gateway-5bfb4f644-4qxq5 Running 1/1,
0 restart, nằm trên node trekvn-lab-k3s. Service ClusterIP tại thời điểm kiểm tra
là 10.43.9.245:80, pod IP 10.42.0.29. Các IP/tên pod này có thể đổi khi resource
được tạo lại, không dùng làm cấu hình cố định.
HTTP qua Service từ node trả status=ok, service=api-gateway.
Đã xác minh đường ECR pull → pod Ready → Service HTTP với digest đã ghi bên dưới.
changed=1 là một task apply cả Deployment và Service, không phải chỉ một resource.
Số đo đầu tiên người học gửi: node CPU 84m (~4%), RAM 1550Mi (~40%);
pod gateway CPU 6m, RAM 20Mi. Pod Ready, 0 restart; requests/limits khớp manifest.
Đây là snapshot lúc chưa có bài tạo tải chủ động, chưa xác nhận khả năng chịu tải.

Bài đầu dùng Deployment một replica, image ECR đã test, requests/limits,
probes và Service nội bộ. Bản source hiện tại đã bổ sung HPA 1–2 replica;
xem [bài HPA](k3s-hpa-lab.md) trước khi chạy lại playbook deploy.
Học YAML trực tiếp trước, rồi chuyển cùng cấu hình sang Helm/GitOps.

## File nào làm gì?

| File tính từ repo root | Vai trò |
| --- | --- |
| `local/kubernetes/lab/api-gateway.yaml` | Desired state hiện tại: Deployment, Service và HPA |
| `infrastructure/ansible/playbooks/deploy-lab-gateway.yml` | Từ WSL gọi kubectl trên EC2, áp dụng YAML và kiểm tra HTTP |

Manifest không chứa credentials. Pod tham chiếu Secret đã tạo trong cùng namespace.
Playbook không build/push image, không tạo EC2, không cài hay restart K3s.

## Đọc Deployment theo thứ tự

`kind: Deployment` nói Kubernetes quản lý vòng đời các bản sao ứng dụng.
Ở bài đầu, `replicas: 1` là số pod mong muốn. ReplicaSet/controller tạo hoặc
thay pod để đạt số mong muốn. Sau khi học scale tay, field này đã được bỏ để
nhường quyền điều chỉnh replicas cho HPA trong bản source hiện tại.

`selector.matchLabels` chọn các pod có label `app: api-gateway`.
`template` là bản mô tả pod để controller dùng khi cần tạo pod mới.

Image dùng digest ECR đã xác minh:

```text
809198265709.dkr.ecr.us-east-1.amazonaws.com/trekvn-lab/api-gateway@sha256:e0fe4ded077d0dc08a47570c6ff9ab55549119ea4be58e49328bb97436108c7c
```

Digest cố định artifact; tag dễ đọc đã push là `lab-20261125022858`.
`imagePullSecrets: ecr-pull` cung cấp credentials. `imagePullPolicy: Always`
yêu cầu kiểm tra registry khi khởi động container; token hết hạn có thể chặn
pod mới khởi động, dù pod đang chạy vẫn tiếp tục chạy. Refresh Secret mỗi phiên Lab.

Container chạy user/group 1000, không root, không nâng đặc quyền, bỏ capabilities
và không tự mount ServiceAccount token vì ứng dụng chưa cần gọi Kubernetes API.

## CPU, RAM và lưu trữ tạm

Các số sau là mức khởi đầu của bài Lab, chưa được xác nhận đủ cho tải thực tế:

| Tài nguyên mỗi container | Request | Limit |
| --- | --- | --- |
| CPU | 100m = 0,1 CPU | 500m = 0,5 CPU |
| RAM | 128 MiB | 256 MiB |
| Lưu trữ tạm | 128 MiB | 512 MiB |

Scheduler dùng requests để quyết định node còn đủ chỗ không. Requests không có
nghĩa ứng dụng dùng sẵn đúng lượng đó. CPU bị hạn chế khi cần vượt limit; vượt
giới hạn RAM có thể dẫn đến OOMKilled. Lưu trữ tạm gồm writable layer/log/loại
volume tạm phù hợp, không phải ổ đĩa EBS riêng hoặc PVC. Vượt giới hạn hoặc
node thiếu tài nguyên có thể làm pod bị evict.

Image cache trên node và OS/K3s vẫn dùng dung lượng node ngoài phần tài nguyên
ứng dụng này. Chưa đặt ResourceQuota/LimitRange cho cả namespace.

Khi ổn định chỉ có một pod ứng dụng mong muốn. Strategy RollingUpdate cho phép
maxSurge=1: khi cập nhật có thể tạm có hai pod trước khi pod cũ được thay.
Đó là cập nhật phiên bản. Bài HPA sau cho phép 1–2 replica theo CPU; node vẫn một.

## Ba loại probe

| Probe | Endpoint | Ý nghĩa |
| --- | --- | --- |
| startup | /health | Cho ứng dụng thời gian khởi động trước khi readiness/liveness bắt đầu |
| readiness | /ready | Chỉ đưa pod vào endpoint phục vụ của Service khi sẵn sàng |
| liveness | /health | Nếu thất bại liên tiếp, kubelet restart container |

Code gateway hiện trả /health và /ready trực tiếp. Chúng chưa kiểm tra sức khỏe
Auth/Trekking/Community và các upstream khác. Vì vậy pod Ready và /health OK
chỉ xác nhận gateway tự chạy được, chưa xác nhận luồng backend đầy đủ.

## Service nối vào pod thế nào?

Service `api-gateway` ở namespace `trekvn-lab` có type ClusterIP:

```text
EC2/node gọi Service ClusterIP:80
            ↓ selector app=api-gateway
      Pod Ready, cổng có tên http = 3000
            ↓
       Node.js /health
```

IP pod có thể thay đổi khi pod được thay. Service cung cấp điểm truy cập ổn
định và chọn các pod phù hợp. Chưa có Ingress/NodePort/ALB cho workload này;
không truy cập Service ClusterIP từ browser Windows hoặc Internet trực tiếp.
Port 13000 ở WSL là container local cũ, không phải endpoint của pod trên AWS.

## Chạy từ Ubuntu-D

Giữ terminal có credentials Learner Lab còn hạn. Nếu vừa mở phiên mới, nạp đủ
ba credentials và chạy prepare-lab-registry.yml trước để refresh Secret.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/deploy-lab-gateway.yml --syntax-check
```

Cú pháp đạt rồi mới chạy thật:

```bash
ansible-playbook playbooks/deploy-lab-gateway.yml
```

Playbook kiểm tra account và metadata Secret, gọi API dry-run kiểm tra manifest,
rồi apply Deployment/Service/HPA. Sau đó đợi rollout và HPA đọc được metric, đọc ClusterIP và dùng module
uri gọi HTTP từ EC2 tới Service. Không gửi credential của Secret ra output.
Syntax check ở WSL không gọi cluster; API dry-run nằm trong lần chạy thật.

Mong đợi:

- Bài đầu đã đạt Deployment READY 1/1. Với bản HPA mới, số replicas do HPA quyết
  định trong khoảng 1–2; các pod phải Ready/Running.
- Service type ClusterIP.
- HTTP qua Service trả `{"status":"ok","service":"api-gateway"}`.
- PLAY RECAP failed=0, unreachable=0. Lần đầu có changed ở task apply.

Chỉ khi pod mới pull/chạy thành công mới xác nhận đường kéo ECR thực sự hoạt động.
Playbook tự in trạng thái pod và các event gần nhất nếu rollout/HTTP thất bại,
sau đó vẫn fail; không tự xóa resource để che lỗi. Gửi recap hoặc lỗi đầu tiên.

## Xem tài nguyên sau khi deploy

Các lệnh dưới đây chạy **trong shell EC2 qua SSM**:

```bash
sudo k3s kubectl get deployment,service,pods -n trekvn-lab -o wide
sudo k3s kubectl describe pod -n trekvn-lab -l app=api-gateway
sudo k3s kubectl top pod -n trekvn-lab
```

describe hiển thị requests/limits và events; top là mức dùng thực tế ở thời điểm
đọc, có thể cần đợi metrics-server có mẫu cho pod mới. Idle metrics chưa đủ để
kết luận tải tối đa. Chưa thêm HPA ở bước này.

## Bài quan sát scale tay từ một lên hai pod

Đã thực hành trước khi có HPA: hai pod Running 1/1, 0 restart, cùng node;
IP quan sát 10.42.0.29 và 10.42.0.30. Sau đó lệnh giảm replicas=1 đã được chấp nhận.
Các lệnh dưới là ghi lại bài scale tay cũ; không chạy đồng thời với HPA đang bật:

```bash
sudo k3s kubectl scale deployment api-gateway -n trekvn-lab --replicas=2
sudo k3s kubectl rollout status deployment/api-gateway -n trekvn-lab --timeout=120s
sudo k3s kubectl get pods -n trekvn-lab -l app=api-gateway -o wide
```

Mong đợi hai pod Running/Ready trên cùng node trekvn-lab-k3s. Deployment yêu cầu
hai bản sao, ReplicaSet tạo pod bổ sung, scheduler xếp lên node hiện có. Không
tạo EC2/node mới và đây chưa phải HPA. Mỗi container vẫn giữ nguyên limits.
Tổng requests của hai container là 200m CPU, 256Mi RAM; tổng limits là 1 CPU,
512Mi RAM. Đây là tổng cấu hình, không phải số đo sử dụng thực tế.

Ở thời điểm thực hành này, file YAML còn đặt replicas=1. Người học đã yêu cầu
đưa về một pod bằng lệnh sau trước khi bắt đầu bài HPA:

```bash
sudo k3s kubectl scale deployment api-gateway -n trekvn-lab --replicas=1
sudo k3s kubectl get pods -n trekvn-lab -l app=api-gateway -o wide
```

Pod được giảm có thể hiện Terminating một lúc. Bản source hiện tại đã chuyển
sang HPA và không đặt replicas cố định; đọc bài HPA trước khi deploy lại.

## Khi chuyển Helm/GitOps

Đây là playbook apply cho bài Lab. Khi chuyển workload sang chart/values do Argo CD
đồng bộ, ngừng dùng playbook này cho cùng Deployment/Service và giữ selector nhất
quán hoặc lập kế hoạch thay resource. Tránh hai luồng cùng ghi desired state.

## Tham khảo

- [Deployment và replicas](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)
- [Requests/limits và ephemeral storage](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
- [Startup, readiness và liveness](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [Service](https://kubernetes.io/docs/concepts/services-networking/service/)
