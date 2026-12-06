# HPA Lab: API Gateway tự điều chỉnh từ một đến hai pod

## Mốc đã đạt

Người học đã scale tay gateway lên hai pod Running 1/1, 0 restart trên cùng
node trekvn-lab-k3s. Hai IP pod quan sát được là 10.42.0.29 và 10.42.0.30.
Sau đó lệnh scale --replicas=1 được chấp nhận. Đây là bài scale thủ công, chưa HPA.

Snapshot trước đó: gateway CPU 6m, RAM 20Mi; node CPU 84m, RAM 1550Mi.
Người học đã xác nhận HPA cpu 6%/70%, min 1/max 2, current=desired=1;
AbleToScale=True, ScalingActive=True, ScalingLimited=False. Đã xác minh HPA
đọc được metric. Chưa có kết quả bài tạo tải để chứng minh tự tăng/giảm.
Bước tiếp theo là [bài tạo tải có giới hạn](k3s-hpa-load-test.md).

## Cấu hình vừa bổ sung

`local/kubernetes/lab/api-gateway.yaml` hiện có ba document:

1. Deployment mô tả pod/image/resources/probes.
2. Service ClusterIP chọn các pod Ready.
3. HorizontalPodAutoscaler theo dõi CPU để chỉnh replicas của Deployment.

```yaml
minReplicas: 1
maxReplicas: 2
metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
```

Mỗi container có CPU request 100m nên mục tiêu 70% tương ứng khoảng 70m mỗi pod.
CPU limit vẫn là 500m. Mục tiêu không phải 70% của limit hoặc CPU của EC2.
Ví dụ CPU hiện 6m tương ứng 6% request, thấp hơn mục tiêu; giữ min 1 là bình thường.

HPA lấy metric từ metrics-server, tính số bản sao cần thiết và cập nhật Scale
của Deployment. ReplicaSet/controller tạo hoặc giảm pod theo số mong muốn.
HPA không đổi CPU/RAM limit của từng pod và không tạo thêm EC2/node.

## Vì sao xóa replicas cố định trong Deployment?

Trước bài HPA, manifest đặt replicas=1. Bản hiện tại bỏ field đó để số replicas
do HPA quản lý. Nếu còn cố định 1, mỗi lần apply có thể kéo số pod về 1 trong
khi HPA đang yêu cầu 2. Khi chuyển từ manifest cũ, việc bỏ field có thể reset
một lần về default 1; đây phù hợp mốc Lab đã yêu cầu giảm về 1 trước đó.

Từ đây không dùng các lệnh scale tay của bài trước để điều khiển đồng thời với
HPA. Thay min/max trong source khi muốn đổi phạm vi autoscaling.

Scale-up cho phép tăng một pod mỗi khoảng policy 30 giây. Scale-down dùng cửa
sổ ổn định 60 giây và policy giảm một pod mỗi 30 giây. Đây là giá trị Lab để
quan sát; không cam kết pod đổi đúng ngay sau 30/60 giây vì còn metric, vòng
điều khiển, readiness và các điều kiện khác. Chưa phải cấu hình production.
RollingUpdate vẫn có maxSurge=1, nên lúc cập nhật image có thể tạm có thêm pod
ngoài số replicas mong muốn của HPA; maxReplicas=2 không phải trần tổng pod
đang tồn tại ở mọi thời điểm rollout.

## Áp dụng từ Ubuntu-D

Nếu còn trong EC2 qua SSM, chạy exit để về Ubuntu-D. Trong terminal WSL có
credentials Lab còn hạn và biến Ansible:

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/deploy-lab-gateway.yml --syntax-check
```

Cú pháp đạt thì chạy thật:

```bash
ansible-playbook playbooks/deploy-lab-gateway.yml
```

Playbook kiểm tra ba document, gọi API dry-run trước khi apply, đợi rollout,
đợi HPA ScalingActive=True, kiểm tra HTTP qua Service rồi in cả bảng HPA.
Điều kiện ScalingActive xác nhận có metric dùng được; chưa chứng minh đã tăng
replica dưới tải. Nếu metric lỗi, playbook in HPA describe/pod/events rồi fail.

Mong đợi khi chưa có bài tạo tải: HPA min 1/max 2, TARGETS có CPU hiện tại/70%,
Deployment thường có một pod, failed=0 và HTTP OK. TARGETS unknown trong vài
vòng metric đầu có thể là tạm thời; cần đọc Conditions nếu kéo dài.

## Quan sát trên EC2 sau khi áp dụng

Các lệnh sau chỉ đọc, chạy trong shell EC2 qua SSM:

```bash
sudo k3s kubectl get hpa api-gateway -n trekvn-lab
sudo k3s kubectl describe hpa api-gateway -n trekvn-lab
sudo k3s kubectl get deployment,pods -n trekvn-lab -l app=api-gateway -o wide
```

Đọc Conditions: ScalingActive=True nghĩa HPA đang dùng được metric.
ScalingLimited=True có thể cho biết số mong muốn bị chặn bởi min/max.
Chưa tạo load generator ở bài này. Sau khi HPA hoạt động mới tạo tải có giới
hạn thời gian để quan sát 1→2 và giảm về 1; không kết luận từ idle rằng chịu tải tốt.

## File thay đổi

- `local/kubernetes/lab/api-gateway.yaml`: bỏ Deployment.spec.replicas, thêm HPA v2.
- `infrastructure/ansible/playbooks/deploy-lab-gateway.yml`: kiểm tra HPA, đợi
  metric và thêm HPA vào báo cáo/diagnostics.
- Image digest, requests/limits và Service vẫn dùng cấu hình đã chạy đạt trước đó.

## Nguồn tham khảo

- [HPA, CPU utilization, behavior và chuyển quyền quản lý replicas](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [Bài thực hành HPA chính thức](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/)
