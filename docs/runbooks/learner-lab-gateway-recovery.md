# Phục hồi gateway sau khi mở lại Learner Lab

## Lỗi đã xác nhận

Pod Events ngày 25/11/2026 cho thấy ECR trả `403 Forbidden` cho
`ecr:BatchGetImage`, với explicit deny từ policy `voc-cancel-cred`.
Hai pod gateway đang `ImagePullBackOff`. HPA thiếu CPU metric trong lúc
container không chạy; chưa đủ bằng chứng kết luận metrics-server bị hỏng.

Credentials AWS trong terminal Ubuntu-D và token ECR trong Kubernetes Secret
`ecr-pull` là hai nơi riêng biệt. Nạp credentials mới vào terminal không cập
nhật Secret. Cần dùng phiên Lab hiện tại để lấy token ECR mới và cập nhật Secret.
Không sửa policy của trường hoặc thêm Allow nhằm vượt explicit deny.

Token ECR thông thường có thời hạn 12 giờ, nhưng quyền của nó gắn với principal
đã lấy token. Lỗi quan sát được ở đây là explicit deny; không kết luận chỉ do
đã quá 12 giờ. Với imagePullPolicy=Always, kubelet vẫn liên hệ registry khi
khởi động container dù image đã có trong cache.

Events cũng ghi nhận Flannel từng thiếu `/run/flannel/subnet.env`. Pod sau đó
đã có IP và sandbox Ready, nên cần kiểm tra tình trạng hiện tại trước khi kết
luận lỗi mạng còn tiếp diễn. Không tự tạo file subnet.env để che lỗi.

## Playbook phục hồi làm gì?

**Sau khi gateway chuyển sang Argo CD**, dùng
`playbooks/recover-lab-gitops-gateway.yml`: refresh ECR Secret rồi đợi rollout,
HTTP health và HPA; không apply manifest gateway hoặc rollout restart. Luồng
này cũng dùng được trước lần sync đầu. Kubelet có thể cần khoảng năm phút để
thử pull lại sau ImagePullBackOff. Xem [bài chuyển sang Argo](argocd-lab-gateway.md).

Phần dưới mô tả playbook cũ cho giai đoạn trước chuyển giao. Nó nay có guard
kiểm tra Deployment/Service/HPA và dừng trước restart/apply nếu có tracking-id
hoặc instance label của Argo/Helm. Không xóa metadata để bypass guard.

File `infrastructure/ansible/playbooks/recover-lab-gateway.yml` ghép ba bước:

1. Gọi `prepare-lab-registry.yml`: kiểm tra account Lab, lấy token ECR bằng
   credentials hiện tại và cập nhật Secret qua role `registry-auth` đã có.
   Các task mang credentials vẫn dùng no_log; không in nội dung Secret.
2. Đợi node Ready, kiểm tra file Flannel tồn tại rồi gọi `kubectl rollout restart`
   cho Deployment `api-gateway` trong namespace `trekvn-lab`. Bước này tạo pod
   thay thế để thử pull ngay, thay vì chờ chu kỳ backoff của pod cũ.
   Nếu file Flannel thiếu, playbook dừng để chẩn đoán mạng.
3. Gọi `deploy-lab-gateway.yml`: áp dụng manifest Lab hiện tại, đợi rollout,
   HPA ScalingActive và kiểm tra HTTP `/health` qua ClusterIP Service.

Playbook không restart K3s, không tạo EC2, không build/push image và không tạo
Job tải. HPA tiếp tục quản lý số replica; manifest không ghi replicas cố định.
Đây là thao tác phục hồi có chủ đích restart gateway nên chạy lại vẫn có changed,
khác bài kiểm tra idempotency của bootstrap.

## Chạy trong Ubuntu-D

Nếu đang ở shell EC2 qua SSM, gõ `exit` để về terminal Ubuntu-D trước.
Lab phải đang chạy và terminal phải có đủ ba credentials của phiên hiện tại.
Không dùng credentials account cá nhân. Nếu vừa kết nối SSM thành công bằng
credentials mới trong chính terminal này, có thể dùng tiếp chúng.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/recover-lab-gateway.yml --syntax-check
ansible-playbook playbooks/recover-lab-gateway.yml
```

Mong đợi recap failed=0, gateway Ready, HTTP health OK và HPA đọc được metric.
HPA có thể vẫn giữ hai replica một lúc, rồi giảm khi tải thấp và qua cửa sổ
ổn định; không dùng kubectl scale để ép kết quả. Chỉ thử lại bài tải khi baseline
đã về một replica Ready và không còn Job tải đang chạy.

Người học đã chạy phục hồi thành công trên AWS ngày 25/11/2026:
`ok=30 changed=2 unreachable=0 failed=0 skipped=0 rescued=0`.
Hai thay đổi là cập nhật pull Secret và rollout restart gateway.
Node Ready, file Flannel tồn tại; Deployment đạt 1/1, pod
`api-gateway-7968c75846-rgzmp` Running/Ready, restart=0. HTTP qua Service
trả `status=ok, service=api-gateway`; HPA đọc CPU 6%/70%, một replica.
Đây là bằng chứng phục hồi gateway và metric; chưa xác nhận bài tải mới 1→2→1.

Lần mở lại Lab tiếp theo cũng phục hồi thành công với recap ok=30, changed=2,
failed=0; pod api-gateway-86dc568679-7kjtj Ready 1/1, HPA CPU 7%/70%.
Sau đó Job api-gateway-load-fmvw7 Complete và observer thấy hai pod Ready rồi
trở về một. Xem [kết quả và giới hạn quan sát](k3s-hpa-load-test.md).

## Nếu vẫn lỗi

- `voc-cancel-cred` khi lấy token hoặc mở SSM: kiểm tra phiên Lab và nạp lại đủ
  ba credentials. STS đúng account không chứng minh mọi thao tác được phép.
- Flannel vẫn thiếu file: đọc `sudo journalctl -u k3s --no-pager -n 100` trên EC2.
- Pull image vẫn 403 sau refresh: đọc Events mới để phân biệt lỗi hiện tại với
  lịch sử; giữ lại action bị deny và tên policy. Không in Secret.
- Pod đã Ready nhưng HPA vẫn unknown: kiểm tra trạng thái metrics-server và
  `sudo k3s kubectl top pods -n trekvn-lab` trước khi sửa cấu hình HPA.

Job cũ hiển thị Failed dù completions=1/1 chưa có nguyên nhân xác nhận.
Cần Conditions/Reason của Job; không xem pod Completed là đủ để bài tải đạt.

## Tham khảo

- [ECR private registry authentication](https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html)
- [Kubernetes image pull policy và ImagePullBackOff](https://kubernetes.io/docs/concepts/containers/images/)
