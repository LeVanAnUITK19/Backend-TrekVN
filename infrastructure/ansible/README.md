# Ansible

Bước đã hiện thực: kiểm tra kết nối một EC2 Lab qua SSM bằng
`inventories/lab/hosts.yml` và `playbooks/verify-lab.yml`; bootstrap K3s server
đơn node bằng `playbooks/bootstrap-lab.yml` và role `k3s-server`.
Bootstrap hiện chạy role `os-hardening` (baseline nhỏ cho kernel) trước K3s.
Xem [hướng dẫn thực hành và giải thích](../../docs/runbooks/ansible-lab-ssm.md).
Xem [cài và chạy lại role K3s](../../docs/runbooks/ansible-k3s-bootstrap.md).
Xem [baseline Linux và cách kiểm tra](../../docs/runbooks/ansible-linux-baseline.md).
`playbooks/prepare-lab-registry.yml` tạo namespace Lab và làm mới ECR
imagePullSecret bằng role `registry-auth`. Xem
[xác thực ECR cho K3s](../../docs/runbooks/k3s-ecr-pull.md).
`playbooks/deploy-lab-gateway.yml` áp dụng manifest Lab đầu tiên và kiểm tra
HTTP nội bộ; xem [bài triển khai workload đầu tiên](../../docs/runbooks/k3s-first-workload.md).
Manifest hiện có HPA 1–2 replica theo CPU; playbook đợi HPA đọc được metric.
Xem [bài HPA](../../docs/runbooks/k3s-hpa-lab.md).
`playbooks/test-lab-hpa.yml` tạo một Job tải nội bộ có deadline và quan sát
vòng HPA 1→2→1; xem [bài kiểm chứng HPA](../../docs/runbooks/k3s-hpa-load-test.md).
`playbooks/recover-lab-gateway.yml` làm mới ECR Secret, kiểm tra node/Flannel,
restart gateway và kiểm tra lại HTTP/HPA sau khi đổi phiên Lab; xem
[hướng dẫn phục hồi](../../docs/runbooks/learner-lab-gateway-recovery.md).
`playbooks/validate-lab-helm.yml` render chart trên WSL rồi gửi YAML tới K3s
bằng kubectl apply --dry-run=server; không apply thật hoặc chuyển ownership.
Xem [bài Helm](../../docs/runbooks/helm-lab-gateway.md).
`playbooks/install-lab-argocd.yml` bootstrap nền tảng Argo CD trong namespace
argocd bằng Helm release riêng; dùng lock/values tại gitops/bootstrap/.
Đây là thao tác cài thật, khác playbook validate dry-run; chưa chuyển gateway
sang Argo. Xem [bài Argo CD](../../docs/runbooks/argocd-lab-bootstrap.md).
`playbooks/verify-lab-argocd.yml` chỉ đọc metadata release và đợi rollout của
bốn thành phần chính; dùng để kiểm tra sau bootstrap, không chạy lại Helm upgrade.
`playbooks/register-lab-gitops.yml` kiểm tra rồi đăng ký AppProject/Application
gateway ở chế độ manual; không sync workload. Source runtime đã push tại
commit 9ca2ee4 trên branch test. Xem
[đăng ký và review diff](../../docs/runbooks/argocd-lab-gateway.md).
Hai playbook deploy/recover cũ dừng trước khi ghi vào gateway có ownership
marker của Argo/Helm. Sau chuyển giao, dùng
`playbooks/recover-lab-gitops-gateway.yml`: refresh ECR Secret rồi gọi
`playbooks/verify-lab-gateway.yml` để đợi rollout/HTTP/HPA, không apply hoặc
restart gateway. File `assert-lab-gateway-unmanaged.yml` là task dùng chung,
không phải playbook chạy độc lập.

`ansible.cfg` chọn inventory Lab, roles và một host chạy tại một thời điểm.
Instance ID và bucket truyền file lấy từ biến môi trường; credentials AWS cũng
lấy từ môi trường WSL, không ghi vào inventory.
Các playbook đều kiểm tra STS tại WSL và dừng nếu account khác Lab
`809198265709`, trước khi mở SSM/S3 hoặc lấy facts từ EC2.

Playbook kiểm tra không cài hoặc restart K3s. Bootstrap chỉ cài khi chưa có K3s;
máy đã có đúng version sẽ bỏ qua installer. Phiên bản khác hoặc cài dang dở
sẽ làm playbook dừng, không tự nâng/hạ phiên bản hay xóa dữ liệu.
Role `k3s-agent/` và inventories `dev/`, `prod/` vẫn là scaffold. Baseline Linux
hiện chỉ quản lý ba sysctl, chưa phải hardening/CIS đầy đủ.
Không commit token join hoặc credentials.
