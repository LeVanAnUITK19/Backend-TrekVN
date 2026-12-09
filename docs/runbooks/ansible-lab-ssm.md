# Ansible Lab: WSL kết nối EC2 qua SSM

Mục tiêu bước này: Ansible chạy được module Python trên EC2, dùng được sudo,
và đọc phiên bản K3s hiện có. Chưa cài/restart K3s, chưa deploy backend.

## Điều kiện đã kiểm tra

- Ubuntu WSL có ansible-core 2.21.6, Python 3.12 và AWS CLI Linux.
- Session Manager plugin được cài trong WSL.
- `pipx inject ansible-core boto3 botocore` đã thành công.
- Collection `amazon.aws` 12.1.0 đã được cài. Có thể dựng lại bằng
  `ansible-galaxy collection install -r collections/requirements.yml` trong thư mục Ansible.
- AWS Academy Lab đang chạy; đủ ba credentials của cùng phiên được export
  trong terminal WSL hiện tại. Không ghi chúng vào Git, inventory hoặc `.bashrc`.
- `aws sts get-caller-identity` đúng account dự kiến; EC2 báo SSM `Online`.
- EC2 có Python 3, curl, sudo; không cần cài Ansible trên EC2.

## Vì sao cần S3 riêng?

SSM vận chuyển lệnh; plugin Ansible còn truyền file module `.py` qua S3 bằng
presigned URL. Vì vậy, ngay cả `ansible.builtin.ping` cũng cần bucket.
Controller cần quyền `s3:GetObject`, `PutObject`, `DeleteObject`, `ListBucket`,
`GetBucketLocation`, cùng quyền SSM đã được Lab cấp. Script bootstrap cần thêm
quyền tạo và cấu hình bucket. Script không tạo/sửa IAM policy; nếu Lab deny
thì dừng và đọc action bị từ chối.

Không dùng bucket Terraform state: state cần versioning để khôi phục, còn
bucket truyền file nên không bật versioning để file tạm không lưu lại trong
lịch sử sau khi plugin xóa. Không đổi cấu hình bucket state hiện có.

## Tạo bucket truyền file (một lần)

Tất cả lệnh bên dưới chạy trong **Ubuntu WSL trên máy bạn**, không phải shell EC2.
Script trong repo chưa tự chạy; lệnh `bash` dưới đây sẽ tạo một bucket AWS thật.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN
export TREKVN_ANSIBLE_BUCKET="trekvn-ansible-lab-$(python3 -c 'import uuid; print(uuid.uuid4().hex[:12])')"

bash scripts/ops/create-ansible-transfer-bucket.sh \
  "$TREKVN_ANSIBLE_BUCKET" 809198265709
```

Chỉ chạy bước kế tiếp nếu có `Verified Ansible transfer bucket: ...`.
Script kiểm tra account; chỉ tạo sau khi `head-bucket` xác nhận 404; dừng ở 403.
Bucket có owner-enforced ownership, block public access, SSE-S3 AES256,
tags và lifecycle hết hạn file sau 1 ngày. Lifecycle xử lý bất đồng bộ, không
cam kết xóa đúng sau 24 giờ. Plugin thường tự xóa file khi chạy xong; lifecycle
là dự phòng cho phiên bị ngắt. Không bật versioning, không gọi Object Lock API.

Nếu script đã tạo bucket nhưng lỗi ở bước cấu hình, giữ tên đã in/lưu trong biến,
đọc lỗi rồi dùng lại đúng bucket với `--resume`; không tạo nhiều bucket mới để thử:

```bash
bash scripts/ops/create-ansible-transfer-bucket.sh \
  "$TREKVN_ANSIBLE_BUCKET" 809198265709 --resume
```

Lưu lại **tên bucket** (không phải credential). Terminal mới/ngày mai đặt lại:

```bash
# Thay tên ví dụ bằng bucket đã tạo; không chạy lại biểu thức UUID mỗi buổi.
export TREKVN_ANSIBLE_BUCKET='trekvn-ansible-lab-TEN-THUC-TE'
```

Bucket này nằm ngoài state Terraform Lab nên `terraform destroy` root Lab không
xóa nó. Chỉ lưu file truyền tạm, không đặt backup/state/media trong bucket này.

## Chọn inventory và cấu hình

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
ansible --version
ansible-inventory --graph
ansible-playbook playbooks/verify-lab.yml --syntax-check
```

ID trên là instance đã xác minh trong buổi học; sau khi tạo EC2 mới lấy ID mới từ
`terraform output -raw instance_id` ở root Terraform Lab trên PowerShell.

`ANSIBLE_CONFIG` chỉ rõ file trong repo vì filesystem `/mnt/c` có thể được xem là
world-writable và Ansible không tự nạp config tại đó. Chỉ dùng checkout do bạn
kiểm soát; không đổi quyền toàn bộ ổ đĩa để bỏ cảnh báo.
Output `ansible --version` phải trỏ đúng file `infrastructure/ansible/ansible.cfg`;
graph phải có group `k3s_servers` và host `trekvn-lab-k3s`.
Syntax check không kiểm tra credentials, quyền S3 hay kết nối thật.

## Chạy kiểm tra thực tế

```bash
ansible-playbook playbooks/verify-lab.yml
```

Playbook thực hiện lần lượt:

1. Kiểm tra định dạng instance ID/bucket trước khi mở kết nối.
2. `ansible.builtin.ping`: chạy Python qua SSM, trả về `pong`; đây không phải ICMP ping.
3. Dùng `become: true` chạy `id -un`, yêu cầu kết quả `root`.
4. Kiểm tra `/usr/local/bin/k3s`, đọc `k3s --version` nếu đã có.
5. In kết quả, không đọc kubeconfig hoặc join token.

Mong đợi `unreachable=0 failed=0 changed=0`. Dù không thay cấu hình ứng dụng,
kết nối vẫn tạo session SSM và dùng file tạm trên S3/EC2.
Máy mới chưa cài K3s vẫn có thể pass kiểm tra kết nối; task đọc version sẽ skipped.
Kết quả này không thay cho kiểm tra node Ready hoặc sức khỏe các workload.

## Giải thích các file

| File | Vai trò |
| --- | --- |
| `ansible.cfg` | Chọn inventory Lab và thư mục roles; chạy một host tại một thời điểm |
| `collections/requirements.yml` | Ghi lại collection AWS 12.1.0 đã dùng |
| `inventories/lab/hosts.yml` | Khai báo host, SSM transport, region, S3 và Python remote |
| `playbooks/verify-lab.yml` | Chuỗi task chỉ kiểm tra kết nối/quyền và đọc K3s |
| `scripts/ops/create-ansible-transfer-bucket.sh` (từ repo root) | Bootstrap bucket truyền file bằng AWS CLI |

`ansible_host` là instance ID vì SSM không kết nối theo Elastic IP.
Lookup `env` đọc biến ở WSL controller; `default=undef()` báo lỗi khi chưa có biến.
Credentials được SDK đọc từ môi trường, không nhúng trong YAML.
Không đặt `ansible_user` vì plugin SSM không dùng biến này để chọn remote user;
task cần root dùng `become_user: root`.
`gather_facts: false` tránh kết nối trước bước kiểm tra biến.
`changed_when: false` cho lệnh đọc thông tin để report không báo thay đổi giả.

## Nếu lỗi

- Thiếu biến: export lại instance ID và tên bucket thực tế trong cùng terminal.
- `ExpiredToken`, `InvalidClientTokenId`, `voc-cancel-cred`: Start Lab và nạp lại
  đủ ba credentials của phiên mới vào WSL; STS thành công chưa chứng minh đủ quyền SSM/S3.
- `AccessDenied` S3: đọc action và bucket trong lỗi; không sửa policy trường hoặc
  bật public access. Interactive SSM thành công chưa bảo đảm Ansible có quyền S3.
- `SessionManagerPlugin is not found`: kiểm tra `command -v session-manager-plugin`
  trong WSL; bản Windows không thay thế bản Linux.
- `UNREACHABLE`/timeout: kiểm tra EC2 đang running, SSM Online và outbound tới S3.
- Lỗi sudo: gửi lỗi của task, không cấp mật khẩu hoặc token cluster vào chat.

Sau khi bước này pass, tiếp tục [bootstrap K3s bằng Ansible](ansible-k3s-bootstrap.md).
Role server và baseline OS đã có code; role agent vẫn là scaffold.

## Tham khảo

- [Ansible SSM connection và yêu cầu S3](https://docs.ansible.com/projects/ansible/latest/collections/amazon/aws/aws_ssm_connection.html)
- [Ansible config trên WSL](https://docs.ansible.com/projects/ansible/latest/reference_appendices/config.html)
- [S3 lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html)
