# Cài K3s một node trong Learner Lab

Thực hiện trong shell Linux của EC2 qua SSM, với user ssm-user có sudo. Không chạy
các lệnh Linux này ở PowerShell Windows. Máy đã kiểm tra là Ubuntu 24.04, RAM tổng
khoảng 3.7 GiB và root filesystem còn khoảng 17 GiB.

Mục tiêu buổi đầu là hiểu và kiểm tra cài đặt trực tiếp. Sau khi cluster chạy được,
chuyển các thao tác đã xác minh thành role Ansible để dựng lại sau destroy. Đây
chưa phải playbook Ansible, cấu hình production hay cluster HA.

## Chuẩn bị công cụ tải

```bash
sudo apt-get update
sudo apt-get install -y curl ca-certificates
```

update cập nhật danh sách package; install bảo đảm curl và bộ CA để tải qua HTTPS.
Không thực hiện nâng cấp toàn bộ OS trong bước này. Nếu một lệnh lỗi, dừng tại lỗi
đó thay vì chạy tiếp installer.

## Tải và chạy installer

Tải script chính thức thành file để tách bước tải khỏi bước thực thi:

```bash
curl -sfL https://get.k3s.io -o /tmp/install-k3s.sh
```

Cài server đơn node, đặt tên node và giữ kubeconfig chỉ root đọc được:

```bash
sudo env INSTALL_K3S_CHANNEL=stable sh /tmp/install-k3s.sh server --node-name trekvn-lab-k3s --write-kubeconfig-mode 600
```

stable chọn bản ổn định tại thời điểm cài; đây chưa phải pin một version cụ thể.
Ghi lại phiên bản ở bước kiểm tra để dùng version cố định khi viết Ansible.
server cài node có control plane và có thể chạy workload trong mô hình một node.
Installer đăng ký service systemd và cung cấp runtime/công cụ đi kèm. Tham khảo
[K3s quick start](https://docs.k3s.io/quick-start) và
[cấu hình installer](https://docs.k3s.io/installation/configuration).

Giữ các thành phần mặc định ở bài đầu. Không thay security group để public port
6443; quản trị bằng kubectl tại node qua SSM. Kubeconfig/token là thông tin quản
trị cluster, không đưa vào Git hoặc gửi vào chat.

## Xác minh

```bash
sudo systemctl is-active k3s
sudo k3s --version
sudo k3s kubectl wait --for=condition=Ready node/trekvn-lab-k3s --timeout=180s
sudo k3s kubectl get nodes -o wide
sudo k3s kubectl get pods -A
```

Mong đợi service active, node trekvn-lab-k3s Ready. Pod hệ thống có thể mất vài phút
để pull image và khởi động. Job cài chart ở trạng thái Completed là bình thường;
không yêu cầu mọi pod phải Running. Pending/ContainerCreating có thể là tạm thời;
CrashLoopBackOff/ImagePullBackOff cần đọc nguyên nhân, không cài lại cluster ngay.

K3s cần ít nhất 2 core/2 GB cho server theo tài liệu; baseline đó chưa tính ứng
dụng. Với máy lab hiện tại, thêm từng workload và theo dõi tài nguyên, chưa triển
khai cả Agent và toàn bộ bộ observability cùng lúc.
[K3s requirements](https://docs.k3s.io/installation/requirements)

## Khi kết thúc buổi

State Terraform giữ tài nguyên cloud, không giữ lại dữ liệu bên trong máy sau khi
terminate. Destroy root lab sẽ xóa EC2/EBS root nên cài đặt K3s này cũng mất.
Xem [quy trình kết thúc buổi](learner-lab-session.md). Nếu buổi sau dựng máy mới,
phải cài lại hoặc chạy role Ansible sau khi đã hiện thực role đó.
