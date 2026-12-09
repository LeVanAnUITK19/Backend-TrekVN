# Chuẩn bị K3s kéo image private từ ECR

## Image đã xác minh

Ngày 2026-11-25, người học xác nhận image được push lên ECR:

```text
809198265709.dkr.ecr.us-east-1.amazonaws.com/trekvn-lab/api-gateway:lab-20261125022858
sha256:e0fe4ded077d0dc08a47570c6ff9ab55549119ea4be58e49328bb97436108c7c
```

Digest khớp image local đã kiểm tra /health. Push xong chưa tạo pod trên EC2.

Sau đó người học đã chạy prepare-lab-registry.yml thành công:
`ok=12 changed=2 unreachable=0 failed=0`, xác minh namespace trekvn-lab và
Secret ecr-pull đúng type. Sau đó deploy-lab-gateway.yml đã đạt
`ok=13 changed=1 unreachable=0 failed=0`, pod Running 1/1 và HTTP qua Service OK:
đã kiểm tra pull/chạy image thật. Xem [kết quả gateway đầu tiên](k3s-first-workload.md).

## Vì sao cần bước xác thực nữa?

Docker login trước đó áp dụng cho Docker trong Ubuntu-D trên máy bạn.
Kubelet/containerd trên EC2 là bên kéo image khi tạo pod; chúng cần credentials
riêng. EC2 có IAM instance profile chưa tự động đồng nghĩa kubelet đã được
cấu hình credential provider cho ECR.

Bài học đầu dùng Kubernetes `imagePullSecret`: một Secret chứa cấu hình đăng
nhập registry và được pod tham chiếu bằng tên. Namespace là phạm vi tổ chức
resource; Secret và pod dùng Secret phải ở cùng namespace.

```text
Ubuntu-D: credentials AWS Lab
   → AWS CLI lấy token ECR
   → Ansible qua SSM
   → namespace trekvn-lab / Secret ecr-pull
   → pod tham chiếu ecr-pull khi kéo image (bước triển khai kế tiếp)
```

Token ECR có hiệu lực 12 giờ và quyền phụ thuộc IAM principal cấp token.
Đây là cách xác thực thủ công phục vụ học Lab, chưa tự động refresh liên tục.
Mỗi lần Start Lab/đổi credentials và trước khi deploy lại, chạy playbook refresh.
Việc học credential provider dùng IAM tự refresh sẽ là bước riêng sau này.

## Các file Ansible

| File tính từ repo root | Vai trò |
| --- | --- |
| `infrastructure/ansible/playbooks/prepare-lab-registry.yml` | Chạy preflight đúng account rồi gọi role registry-auth |
| `infrastructure/ansible/roles/registry-auth/defaults/main.yml` | Namespace trekvn-lab, Secret ecr-pull, registry theo account/region Lab |
| `infrastructure/ansible/roles/registry-auth/tasks/main.yml` | Kiểm tra bucket truyền file, lấy token tại WSL, tạo namespace và cập nhật Secret trên EC2 |

Role chỉ tạo/cập nhật namespace và Secret. Không sửa cấu hình/restart K3s,
không tạo Deployment, Service hay HPA.

Ansible dùng AWS CLI/Python ở controller cho các task `delegate_to: localhost`,
`become: false`. Trên EC2, task dùng sudo gọi `k3s kubectl apply -f -` và truyền
manifest vào stdin, không đặt password trong đối số command hoặc file repo.
Task lấy token, kiểm tra password và apply Secret dùng `no_log: true`.

Secret dùng type `kubernetes.io/dockerconfigjson`; trường `.dockerconfigjson`
chứa JSON Docker auth được encode base64. Base64 không phải mã hóa bảo mật.
Không in Secret bằng `kubectl get secret ... -o yaml/json` rồi gửi vào chat.
Task cuối chỉ đọc `.type` để kiểm tra metadata, không đọc trường credential.

Plugin SSM truyền cả nội dung module/arguments qua S3; vì thế role kiểm tra
bucket truyền file thuộc account dự kiến và chưa từng bật versioning trước
khi lấy token. Bucket đã tạo cho Lab là `trekvn-ansible-lab-8736fc4cf833`,
khác bucket Terraform state. Plugin thường xóa file truyền khi kết thúc;
lifecycle dọn dự phòng nếu phiên bị ngắt. `no_log` chỉ ẩn log, không thay thế
quyền truy cập, mã hóa hay cấu hình bucket.

## Chạy thực hành trong Ubuntu-D

Credentials AWS Lab đã export phải còn hiệu lực và STS đúng account 809198265709.
EC2 phải có K3s sẵn sàng và SSM Online. Không cần cài thêm collection cho playbook này.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/prepare-lab-registry.yml --syntax-check
```

Nếu cú pháp đạt, chạy thật:

```bash
ansible-playbook playbooks/prepare-lab-registry.yml
```

Syntax check không gọi AWS hay thay đổi cluster. Không dùng `--check` để chứng
minh token mới và Secret đã hoạt động; bước này cần dữ liệu token thực lúc chạy.

Mong đợi failed=0, unreachable=0; báo namespace, tên Secret và registry.
Lần đầu thường có changed ở task namespace và Secret. Chạy lại có thể vẫn
changed nếu token mới làm Secret thay đổi; refresh credentials có vòng đời
khác với baseline Linux đã ổn định. Không yêu cầu changed=0 cho token rotation.

Task có token được ẩn output là chủ ý. Nếu task đó fail, gửi tên task và lỗi
AWS không chứa token; không tắt no_log chỉ để dán toàn bộ credential vào chat.

## Pod sẽ dùng Secret như thế nào?

Đây là đoạn minh họa trong Deployment tương lai, chưa áp dụng ở bước này:

```yaml
spec:
  template:
    spec:
      imagePullSecrets:
        - name: ecr-pull
```

Deployment sẽ ở namespace trekvn-lab và dùng image ECR đã ghi ở trên.
Khi pod được tạo, kubelet đọc Secret để xác thực với ECR rồi yêu cầu runtime
kéo image. Chỉ sau khi pod pull/chạy được mới xác nhận đường kéo image hoạt động;
Secret đúng type/đã tồn tại chưa chứng minh đủ quyền pull, token còn hạn hoặc
network tới ECR hoạt động.

## Tham khảo

- [Kubernetes: pull image private và imagePullSecrets](https://kubernetes.io/docs/tasks/configure-pod-container/pull-image-private-registry/)
- [AWS ECR: token và thời hạn 12 giờ](https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html)
- [Ansible SSM: truyền file qua S3 và lưu ý versioning](https://docs.ansible.com/projects/ansible/latest/collections/amazon/aws/aws_ssm_connection.html)
