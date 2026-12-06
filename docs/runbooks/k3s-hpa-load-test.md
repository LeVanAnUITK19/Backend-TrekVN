# Kiểm chứng HPA bằng tải nội bộ có giới hạn

## Kết quả mới nhất: đạt điều kiện quan sát, thiếu đoạn CPU dưới tải

Ngày 25/11/2026, sau lần mở lại Lab tiếp theo, người học phục hồi gateway:
`ok=30 changed=2 failed=0`; pod `api-gateway-86dc568679-7kjtj` Ready 1/1,
HTTP health OK, HPA CPU 7%/70%, một replica.
Bài test tạo Job `api-gateway-load-fmvw7`, recap
`ok=12 changed=1 unreachable=0 failed=0 skipped=1`.
Job kết thúc sau 180 giây, ghi nhận 166113 HTTP thành công và 0 lỗi.
Observer báo passed, observed_two_ready=true, returned_to_one_ready=true:
lúc elapsed_s=0 có hpa_desired=2 và ready_pods=2; sau 10 giây cả hai về 1.

Giới hạn bằng chứng: ngay snapshot đầu của observer, job_complete đã là true.
elapsed_s tính từ khi observer bắt đầu, không phải từ lúc Job bắt đầu tải.
peak_cpu_percent_of_request=7 chỉ là đỉnh CPU trong đoạn observer nhìn thấy,
không phải đỉnh CPU của toàn bài tải. Baseline một replica đã được preflight
xác nhận, nhưng observer không ghi lại trực tiếp thời điểm tăng 1→2 hoặc CPU
vượt 70% dưới tải. Có thể đọc HPA Events nếu còn lưu để đối chiếu lý do scale.
Kết quả chỉ áp dụng endpoint health nội bộ; chưa phải benchmark API nghiệp vụ
hoặc bằng chứng tự tăng số EC2. Không cần tạo tải lại chỉ để có số peak đẹp hơn.

## Điểm bắt đầu

Người học đã xác nhận HPA api-gateway hoạt động: CPU 6% (6m)/70%, min 1,
max 2, current=desired=1. AbleToScale=True, ScalingActive=True,
ScalingLimited=False. Đây là kiểm tra metric/control loop, chưa phải kết quả
tự scale dưới tải.

Lần thử AWS đầu tiên đã tạo Job thành công nhưng không khởi động được observer:
ssm:StartSession bị explicit deny bởi policy voc-cancel-cred. Recap
`ok=9 changed=1 unreachable=0 failed=1 skipped=1`. Chưa có timeline để xác nhận
vòng 1→2→1; kết quả thử chưa kết luận được, không ghi nhận là HPA failed.
Playbook đã bổ sung in tên Job ngay sau create để hỗ trợ kiểm tra khi phiên ngắt.

Sau khi kết nối lại, người học thấy event HPA SuccessfulRescale với New size: 2
vì CPU vượt mục tiêu. Đây là bằng chứng controller tăng replicas mong muốn,
chưa chứng minh hai pod đều Ready. Cả hai pod gateway lúc kiểm tra đang
ImagePullBackOff; CPU metric unknown và ScalingActive=False. Job load hiển thị
Failed dù completions=1/1; cần đọc Conditions/Reason của Job trước khi kết luận
vì sao failed. Chưa có đủ bằng chứng cho cả vòng 1→2→1.
Pod Events gửi tiếp đã xác nhận ECR 403 cho ecr:BatchGetImage với explicit deny
từ policy voc-cancel-cred. Secret kéo image cần được làm mới bằng credentials
phiên Lab hiện tại. Events cũng có lỗi Flannel thiếu subnet.env trước đó;
kiểm tra trạng thái mạng hiện tại trước khi restart workload. Xem
[quy trình phục hồi gateway](learner-lab-gateway-recovery.md).
Chỉ chẩn đoán metric tiếp khi pod chạy lại; chưa thử lại tải trong lúc pull lỗi.

Sau đó người học chạy recover-lab-gateway.yml thành công: ok=30, changed=2,
failed=0. Gateway trở lại 1/1 Ready, HTTP health OK và HPA CPU 6%/70%,
replicas=1. Baseline đã phục hồi; có thể chạy bài tải mới sau khi playbook
kiểm tra không còn Job trước đang chạy. Chưa ghi nhận vòng tải mới là đạt.

## Bài thử sẽ làm gì?

```text
Một pod gateway ở trạng thái nền
       ↓
Job gửi HTTP tới Service api-gateway/health trong 180 giây
       ↓
HPA nhận metric CPU → yêu cầu hai replicas → hai pod Ready
       ↓
Job tự kết thúc → CPU giảm → HPA đưa về một pod Ready
```

Không dùng kubectl scale trong bài này. Image gateway, requests/limits, min/max
HPA và số EC2 giữ nguyên. Bài thử không gọi API nghiệp vụ hoặc dịch vụ bên ngoài.

## Job khác Deployment như thế nào?

Deployment giữ ứng dụng chạy liên tục. Job chạy công việc có điểm kết thúc.
Job tạm này dùng lại image ECR có Node, nhưng override command để chạy HTTP
client thay vì khởi động server gateway. Không build/push thêm image.

| Giới hạn của Job tạo tải | Giá trị |
| --- | --- |
| HTTP đích | http://api-gateway/health, cùng namespace trekvn-lab |
| Thời gian tạo tải | 180 giây |
| Deadline ở Kubernetes | 210 giây |
| Request đồng thời | 8 |
| CPU request / limit | 50m / 250m |
| RAM request / limit | 32Mi / 128Mi |
| Tự retry Job thất bại | Không, backoffLimit=0 |
| Dọn Job/Pod test sau kết thúc | TTL 600 giây |

Trong lúc thử có thể thấy **hai pod gateway và một pod load generator**.
Pod load dùng label app=api-gateway-load, nên không bị Service gateway chọn
nhầm và không nằm trong metric của Deployment gateway.

Client dùng keep-alive và đếm HTTP 200/lỗi, không in từng request. Đây là bài
kiểm chứng phản ứng của HPA, chưa phải benchmark RPS/latency hay test cân bằng
kết nối hoàn chỉnh. CPU limit không phải mức CPU client luôn sử dụng.

## Các file

| File tính từ repo root | Vai trò |
| --- | --- |
| `local/kubernetes/lab/api-gateway-load.yaml` | Job có deadline, tài nguyên và JavaScript tạo request |
| `scripts/ops/observe-lab-hpa.py` | Đọc HPA/Deployment/Job để ghi timeline và xác nhận tăng/giảm |
| `infrastructure/ansible/playbooks/test-lab-hpa.yml` | Kiểm tra baseline, tạo Job, chạy observer trên EC2 |

Observer chỉ đọc Kubernetes, không ghi replicas. Nó đợi tối đa 420 giây,
in trạng thái khi chuyển phase hoặc mỗi khoảng 30 giây. Khi thành công sẽ
ghi observed_two_ready=true và returned_to_one_ready=true. Job phải Complete.
Nếu Job failed, observer báo lỗi. Nếu CPU chưa đủ cao để tạo hai pod, hết thời
gian sẽ báo chưa quan sát được scale-up; đó chưa đủ để kết luận HPA hỏng.

## Chạy trong Ubuntu-D

Nếu đang ở EC2 qua SSM, gõ exit trước để quay về Ubuntu-D. Giữ credentials
Lab và biến Ansible của terminal hiện tại; nếu phiên mới, nạp credentials lại.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/test-lab-hpa.yml --syntax-check
```

Nếu cú pháp đạt, chạy thật:

```bash
ansible-playbook playbooks/test-lab-hpa.yml
```

Playbook chỉ bắt đầu khi HPA active ở một replica và không còn Job test trước
đang chạy. Nó validate manifest bằng API dry-run trước khi tạo một Job tên
api-gateway-load-<suffix>. Khác playbook apply ứng dụng, mỗi lần chạy thật
đây là một bài thử mới, nên tạo Job mới và có changed.

Task Observe có thể chờ vài phút: 3 phút tải, thêm thời gian metric, readiness
và scale-down. Đừng chạy thêm một bản test song song. Trong thời gian quan sát,
không đổi replicas hoặc deploy image mới vì sẽ làm mất ý nghĩa phép thử.

Ví dụ cuối output khi đã quan sát đủ (chưa phải kết quả thực tế):

```json
{"result":"passed","observed_two_ready":true,"returned_to_one_ready":true}
```

Output thật còn có peak CPU, tên Job và log đếm request. Gửi timeline cuối và
PLAY RECAP. Có thể có một pod test Completed tạm thời sau khi gateway về một;
TTL controller sẽ dọn Job/Pod đó, không xóa Deployment/Service của gateway.

## Nếu bài thử không đạt

Nếu lỗi StartSession có voc-cancel-cred, kiểm tra phiên AWS Academy và nạp đủ
ba credentials của phiên hiện tại vào cùng terminal Ubuntu-D. STS đúng account
chưa chứng minh StartSession được phép; thử kết nối SSM sau khi refresh.
Không sửa policy trường hoặc thêm Allow để xử lý một explicit deny.
Job đã tạo trước lỗi có thể vẫn hoạt động, đã kết thúc, hoặc đã được TTL dọn;
cần kiểm tra trạng thái thực tế trước khi tạo bài thử mới. Nếu Lab tắt EC2,
các controller không tiếp tục xử lý bình thường cho tới khi node chạy lại.

Sau khi kết nối SSM lại, đọc HPA/Job/Pod và HPA Events. Event SuccessfulRescale
có thể cho biết đã tăng/giảm trong lúc observer không chạy; lịch sử và Job có
thể đã hết thời gian lưu nên không giả định luôn khôi phục đủ bằng chứng.

Các lệnh đọc sau chạy trên EC2 qua SSM:

```bash
sudo k3s kubectl get hpa,deployments,pods,jobs -n trekvn-lab
sudo k3s kubectl describe hpa api-gateway -n trekvn-lab
sudo k3s kubectl get events -n trekvn-lab --sort-by=.metadata.creationTimestamp
```

Nếu chỉ thấy một pod, đọc CPU hiện tại/target và peak trước khi tăng tải.
Nếu thấy hai pod nhưng chưa giảm, kiểm tra Job đã Complete chưa và chờ metric/
cửa sổ ổn định. Nếu lỗi pull/auth, refresh imagePullSecret rồi kiểm tra lại.
Nếu muốn dừng một Job test cụ thể trước deadline, dùng tên Job mà playbook in
ra, kiểm tra đúng namespace/tên trước khi xóa riêng Job đó. Không dọn namespace.

## Tham khảo

- [Kubernetes Jobs và activeDeadlineSeconds](https://kubernetes.io/docs/concepts/workloads/controllers/job/)
- [TTL sau khi Job kết thúc](https://kubernetes.io/docs/concepts/workloads/controllers/ttlafterfinished/)
- [Ansible script module](https://docs.ansible.com/projects/ansible/latest/collections/ansible/builtin/script_module.html)
