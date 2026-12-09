# Baseline Linux nhỏ cho EC2 Lab bằng Ansible

## Mục tiêu và trạng thái

Role K3s đã chạy hai lần trên node hiện có, cả hai lần `changed=0 failed=0`.
Ngày 2026-11-24, lần chạy thực tế đầu tiên có baseline mới đã đạt
`ok=21 changed=2 unreachable=0 failed=0 skipped=1` trên account Lab 809198265709.
Hai task thay đổi là ghi file sysctl và áp dụng các giá trị runtime;
trong loop, kptr_restrict và suid_dumpable được chỉnh, dmesg_restrict đã đúng.
Cả ba giá trị được đọc lại thành công và node K3s vẫn Ready.
Lần chạy thứ hai đã đạt `ok=21 changed=0 unreachable=0 failed=0 skipped=1`.
Cả ba giá trị runtime và file cấu hình giữ nguyên, K3s vẫn đúng version và node
Ready. Đã xác minh idempotency của baseline và role K3s trên instance hiện tại.
Nhánh cài K3s từ đầu trên EC2 mới vẫn chưa được kiểm thử thực tế.
Đây chưa phải CIS hoặc hardening đầy đủ.

Ngày 2026-11-24, người học cũng đã build image local
`trekvn/api-gateway:lab-01`, chạy container `trekvn-api-gateway-lab` và gọi
`http://127.0.0.1:13000/health` nhận `{"status":"ok","service":"api-gateway"}`.
Đó là mốc kiểm tra container local ngày 24/11. Ngày 25/11, người học đã xác nhận
push ECR thành công; xem [image đã xác minh và bước xác thực K3s](k3s-ecr-pull.md).
Gateway vẫn chưa được deploy lên K3s tại mốc này.

## Các thay đổi sẽ áp dụng trên EC2

| Sysctl | Giá trị | Ý nghĩa |
| --- | --- | --- |
| `kernel.kptr_restrict` | `2` | Che địa chỉ kernel được xuất qua định dạng `%pK`, kể cả với user có đặc quyền |
| `kernel.dmesg_restrict` | `1` | Đọc kernel log bằng dmesg cần quyền CAP_SYSLOG |
| `fs.suid_dumpable` | `0` | Tắt core dump cho tiến trình có thay đổi đặc quyền hoặc thuộc trường hợp kernel đánh dấu không dumpable |

`fs.suid_dumpable=0` không có nghĩa tắt mọi core dump của mọi process thường.
Các giới hạn này giảm thông tin debug có thể đọc; cần biết chúng khi debug
kernel hoặc tiến trình đặc quyền. Không cần reboot để áp dụng ba sysctl.

Role quản lý file riêng `/etc/sysctl.d/90-trekvn-security.conf`, thuộc root và
mode 0644. Cấu hình được nạp lại khi boot; module cũng áp dụng ngay giá trị
runtime nếu đang khác mong muốn. Role không sửa sysctl mạng, firewall, SSH,
quyền sudo hoặc cài agent mới. K3s tiếp tục được role server kiểm tra ở cuối.

## Cách code hoạt động

Các file tính từ repo root:

| File | Vai trò |
| --- | --- |
| `infrastructure/ansible/roles/os-hardening/defaults/main.yml` | Ba giá trị sysctl, dạng chuỗi theo yêu cầu module |
| `infrastructure/ansible/roles/os-hardening/templates/security-sysctl.conf.j2` | Render cấu hình lâu dài theo thứ tự ổn định |
| `infrastructure/ansible/roles/os-hardening/tasks/main.yml` | Kiểm tra Ubuntu/systemd, ghi file, áp dụng và đọc lại giá trị |
| `infrastructure/ansible/collections/requirements.yml` | Thêm collection `ansible.posix` 2.2.2 cung cấp module sysctl |
| `infrastructure/ansible/playbooks/bootstrap-lab.yml` | Chạy role OS trước, role K3s sau |

`template` chỉ báo changed khi nội dung hoặc metadata file khác mong muốn.
`sysctl_set: true` kiểm tra/sửa runtime ngay cả khi file đã đúng, nên xử lý được
trường hợp ai đó thay sysctl runtime ngoài Ansible. `reload: false` tránh nạp lại
toàn bộ file sysctl; từng key đã được cập nhật bởi sysctl_set.
Task cuối đọc lại bằng `sysctl -n` và fail nếu giá trị không đúng.
Khi file và runtime đều đúng, chạy lại mong đợi changed=0.

## Chuẩn bị terminal đúng

Máy người học có hai distro: `Ubuntu` và `Ubuntu-D`. Các công cụ thực hành nằm
trong **Ubuntu-D**. Mở từ PowerShell Windows:

```powershell
wsl -d Ubuntu-D
```

Đã bật systemd trong Ubuntu-D và xác minh Docker CLI/Engine/Buildx hoạt động.
WSL là máy điều khiển; các sysctl của role chỉ áp dụng trên EC2 qua inventory SSM.

Sau khi restart distro, nạp lại đủ ba credentials của phiên AWS Academy còn
hiệu lực. Chạy từng lệnh sau trong Ubuntu-D, nhập giá trị khi được hỏi:

```bash
read -r -s -p "Access key ID: " AWS_ACCESS_KEY_ID; echo
read -r -s -p "Secret access key: " AWS_SECRET_ACCESS_KEY; echo
read -r -s -p "Session token: " AWS_SESSION_TOKEN; echo
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
export AWS_DEFAULT_REGION=us-east-1
export AWS_REGION=us-east-1
export AWS_PAGER=""
aws sts get-caller-identity
```

Không lưu credential vào file repo, shell profile hoặc gửi vào chat.

STS phải trả account **809198265709**, thường là assumed-role/voclabs.
Nếu thấy account **242770804826**, user devops-admin, đó là credentials của
tài khoản khác, không phải Lab chứa EC2/bucket hiện tại. Không sửa bucket policy
hoặc tạo bucket thay thế để xử lý tình huống này; nạp đủ ba credentials Lab mới.
Biến môi trường đã export sẽ ưu tiên hơn credentials trong profile mặc định.
`unset AWS_PROFILE AWS_DEFAULT_PROFILE` trước khi nạp có thể giúp bỏ lựa chọn
profile khác ở terminal hiện tại; không xóa file `~/.aws/credentials`.

Cả verify và bootstrap hiện import `preflight-lab.yml`: chạy AWS CLI STS ở
controller với `become: false` và Python của Ansible, so account với biến
`lab_expected_account_id` trong group_vars, rồi mới cho kết nối SSM/S3.
`check_mode: false` ở task STS chỉ để truy vấn read-only vẫn chạy trong check mode.
Kiểm tra account không thay thế kiểm tra quyền S3/SSM của đúng account.

## Cài dependency và kiểm tra cú pháp

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-galaxy collection install -r collections/requirements.yml
ansible-playbook playbooks/bootstrap-lab.yml --syntax-check
```

Dùng ID mới nếu đã tạo lại EC2. Syntax check chỉ kiểm tra cú pháp/phân giải role,
không áp dụng sysctl hoặc gọi EC2. Dừng ở lỗi đầu tiên.

## Chạy thực tế và chạy lại

```bash
ansible-playbook playbooks/bootstrap-lab.yml
```

Lần đầu có thể có changed do tạo file và chỉnh giá trị kernel. Kết thúc phải
`failed=0 unreachable=0`, có kết quả kiểm tra ba sysctl, node K3s Ready.
Sau khi thành công, chạy lại cùng lệnh:

```bash
ansible-playbook playbooks/bootstrap-lab.yml
```

Mong đợi lần sau changed=0 nếu không có thay đổi từ bên ngoài. Gửi PLAY RECAP
hai lần để ghi nhận kết quả thực tế. Không cài lại K3s khi nó đã đúng version.

Nếu bị AccessDenied hoặc token lỗi, sửa phiên/quyền AWS trước; không đổi kernel
để xử lý lỗi xác thực. Nếu sysctl fail, gửi lỗi task và dừng, không đặt ignoreerrors.

## Nguồn tham khảo

- [Ansible sysctl, sysctl_set và reload](https://docs.ansible.com/projects/ansible/latest/collections/ansible/posix/sysctl_module.html)
- [Kernel sysctl: kptr_restrict và dmesg_restrict](https://docs.kernel.org/admin-guide/sysctl/kernel.html)
- [Kernel fs sysctl: suid_dumpable](https://docs.kernel.org/admin-guide/sysctl/fs.html)
