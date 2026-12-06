# Bootstrap K3s Lab bằng Ansible

## Mốc đã kiểm tra và mục tiêu tiếp theo

Buổi học đã chạy thành công `verify-lab.yml` trên EC2 qua SSM:
`ok=6 changed=0 unreachable=0 failed=0`. Python chạy được, sudo ra root,
K3s hiện tại là `v1.37.2+k3s1`.

Ngày 2026-11-24, người học đã chạy syntax check và chạy `bootstrap-lab.yml`
hai lần trên instance hiện có. Cả hai lần đều đạt
`ok=15 changed=0 unreachable=0 failed=0 skipped=1`.
Task install được skip vì binary và service đã tồn tại đúng phiên bản;
service enabled/running, kubeconfig đã đúng quyền, node `trekvn-lab-k3s` Ready.
Đây là kết quả trước khi bổ sung role `os-hardening`. Bản bootstrap hiện tại
chạy baseline Linux trước role K3s; xem [phạm vi và cách kiểm tra mới](ansible-linux-baseline.md).
Đã xác minh role K3s chạy lại không thay đổi trên máy đã cài. Nhánh cài mới trên
EC2 trắng chưa được kiểm thử thực tế; không suy ra nhánh này đã đạt từ hai log trên.

Role `k3s-server` chuyển quy trình cài K3s thủ công thành các task có thể chạy
lại. Phạm vi hiện tại là một Ubuntu 24.04 x86_64/systemd trong Lab, chưa HA,
chưa worker, chưa Linux hardening đầy đủ và chưa deploy backend TrekVN.

## Chạy trên máy hiện có

Thực hiện trong Ubuntu WSL với credentials Lab còn hiệu lực. Nếu vẫn dùng
terminal đã chạy verify thành công thì các biến có thể còn; đặt lại cấu hình
không chứa secret bên dưới để dễ theo dõi:

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-galaxy collection install -r collections/requirements.yml
ansible-playbook playbooks/bootstrap-lab.yml --syntax-check
ansible-playbook playbooks/bootstrap-lab.yml
```

Lệnh thứ hai thực sự chạy task trên EC2: có thể enable/start service nếu đang
disabled/stopped và chỉnh kubeconfig về root:root/0600. Với máy hiện tại đã
cài đúng phiên bản, installer không được chạy lại; service đang active không
bị restart. Không có task uninstall hoặc xóa thư mục/dữ liệu cluster.

Mong đợi `failed=0 unreachable=0`; các task đọc thông tin hiện `ok`.
`changed=0` nếu máy đã đáp ứng mọi cấu hình, hoặc có thay đổi hợp lệ ở baseline
Linux, trạng thái enabled/running/quyền kubeconfig. Node phải có tên
`trekvn-lab-k3s` và Ready.

Chạy lại một lần để quan sát tính chạy lại không thay đổi khi đã đạt cấu hình:

```bash
ansible-playbook playbooks/bootstrap-lab.yml
```

Nếu không có thay đổi bên ngoài giữa hai lần, mong đợi lần sau `changed=0`.
Đó là idempotency: công cụ đưa máy về trạng thái mong muốn, thay vì cài lại
mỗi lần gọi. Chỉ ghi nhận đã đạt sau khi xem output thực tế.

Không dùng `--check` để khẳng định máy trắng sẽ cài thành công: các task sau
phụ thuộc service/binary/kubeconfig được tạo thật. Syntax check cũng không
chứng minh cài đặt mới hoặc kết nối sẽ thành công.

## Các file và cách hoạt động

| File | Nội dung |
| --- | --- |
| `infrastructure/ansible/playbooks/bootstrap-lab.yml` | Chọn group server, sudo root, kiểm tra biến, lấy facts và gọi role |
| `infrastructure/ansible/inventories/lab/group_vars/k3s_servers.yml` | Pin `v1.37.2+k3s1` và tên node Lab |
| `infrastructure/ansible/roles/k3s-server/defaults/main.yml` | Giá trị mặc định; version để trống buộc môi trường chọn rõ |
| `infrastructure/ansible/roles/k3s-server/tasks/main.yml` | Kiểm tra máy/version, quyết định có cài, bảo đảm service/quyền file và kiểm tra Ready |
| `infrastructure/ansible/roles/k3s-server/tasks/install.yml` | Các task chỉ chạy trên máy chưa có binary và service K3s |

Luồng xử lý:

```text
Kiểm tra OS, input và binary/service
    ├─ Cài đặt dang dở → dừng để kiểm tra
    ├─ Đã có K3s khác version → dừng để review nâng/hạ phiên bản
    ├─ Đã có đúng version → bỏ qua installer
    └─ Chưa có K3s → kiểm tra không còn data cũ → apt → tải installer → cài
                         ↓
            Bảo đảm service enabled/started
                         ↓
            Đợi kubeconfig → giữ quyền 0600
                         ↓
               Đợi node Ready → in kết quả
```

- `group_vars` gán biến cho toàn bộ host trong group cùng tên. Ngày mai instance
  ID thay đổi nhưng vẫn dùng tên node/phiên bản của môi trường Lab.
- `stat` chỉ kiểm tra file/thư mục. Binary và service không đồng nhất sẽ dừng
  trước bước thay đổi; không đoán cách sửa một lần cài dang dở.
- `when` chỉ cho nhánh install chạy khi chưa có binary. `creates` thêm một
  điều kiện chặn chạy installer khi service đã có; kiểm tra version độc lập
  giúp không bỏ qua một bản cài khác phiên bản.
- `apt state: present` cài curl/CA khi bootstrap mới, không upgrade toàn bộ OS.
- `get_url` tải HTTPS script vào thư mục root quản lý. `command argv` chạy
  `/bin/sh` với các đối số rõ ràng, không pipe curl trực tiếp vào shell.
- `INSTALL_K3S_VERSION` yêu cầu đúng binary version. Không dùng channel stable
  thay đổi theo thời gian. Script installer vẫn được tải từ URL hiện tại;
  đây chưa phải quy trình khóa checksum của chính script.
- `systemd_service state: started` chỉ start khi chưa chạy; không dùng restarted.
- `wait_for` đợi file kubeconfig xuất hiện; module `file` chỉ chỉnh owner/mode,
  không in nội dung kubeconfig. Token và kubeconfig không đưa về WSL/Git.
- `kubectl wait` được retry vì API/node có thể chưa sẵn sàng ngay sau cài.
- `changed_when: false` ở lệnh đọc thông tin tránh báo thay đổi giả. Những
  bước có thể đổi cấu hình vẫn báo changed thực tế.

Role này bootstrap và kiểm tra một node; không tự sửa mọi sai lệch flag của
một cluster đã cài thủ công, không quản lý nâng cấp, snapshot/restore hoặc
reset cluster. Node Ready cũng chưa xác nhận tất cả pod ứng dụng khỏe.

## Máy EC2 mới sau Terraform destroy/apply

1. Lấy instance ID mới từ `terraform output -raw instance_id` trong PowerShell
   tại root Terraform Lab, rồi export vào WSL.
2. Nạp đủ credentials của phiên Lab mới vào terminal WSL; dùng lại bucket
   truyền file đã tạo nếu vẫn tồn tại và truy cập được.
3. Đợi SSM Online, chạy `verify-lab.yml`, tiếp theo `bootstrap-lab.yml`.
4. Lần đầu trên máy trắng có `changed > 0` vì thực sự cài phần mềm/service.
   Chạy lại để kiểm tra `changed=0`.

Không cần cài Ansible lên EC2; Ansible ở WSL điều khiển EC2 qua SSM.
Không mở thêm port 22 hoặc 6443. Terraform chịu trách nhiệm tài nguyên AWS;
Ansible chịu trách nhiệm cài K3s bên trong máy.

Nếu tải đúng version bị lỗi, dừng và đọc lỗi tải/quyền/network; không tự đổi
sang stable hoặc xóa cluster để thử. Nếu installer bị ngắt và còn binary mà
chưa có service, role sẽ dừng ở kiểm tra cài dang dở trong lần chạy sau.

## Nguồn tham khảo

- [K3s installer variables](https://docs.k3s.io/reference/env-variables)
- [K3s installation configuration](https://docs.k3s.io/installation/configuration)
- [Ansible command và creates](https://docs.ansible.com/projects/ansible/latest/collections/ansible/builtin/command_module.html)
- [Ansible systemd_service](https://docs.ansible.com/projects/ansible/latest/collections/ansible/builtin/systemd_service_module.html)
