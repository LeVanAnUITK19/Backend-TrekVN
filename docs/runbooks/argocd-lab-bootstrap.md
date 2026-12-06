# Argo CD trên Lab một node: bootstrap trước, đồng bộ ứng dụng sau

## Điểm bắt đầu và phạm vi

Tiếp tục kiến trúc V1, không thêm Cloudflare và không đổi region/CIDR.
Người học đã mở lại Lab và chạy recover-lab-gateway.yml thành công ngày
26/11/2026: ok=30, changed=2, failed=0; gateway 1/1 Ready, HTTP health OK,
HPA CPU 6%/70%, một replica. Máy báo 3.7 GiB RAM, khoảng 2.6 GiB available;
kubectl top nodes báo 88m CPU và 1627Mi memory. Đây là snapshot trước cài.

Bước này cài nền tảng Argo CD vào namespace argocd. Chưa kết nối repository,
chưa tạo Application/AppProject, chưa sync gateway và chưa thay thế luồng
apply workload hiện tại. Root Application scaffold vẫn giữ nguyên.

## Argo CD bổ sung những gì?

| Thành phần | Chức năng | Replicas / RAM request / RAM limit |
| --- | --- | --- |
| application-controller | So sánh desired state và trạng thái cluster, điều phối sync | 1 / 256Mi / 512Mi |
| repo-server | Đọc source Git và sinh manifests từ chart/values | 1 / 128Mi / 512Mi |
| server | API và giao diện quản lý | 1 / 96Mi / 256Mi |
| Redis | Cache phục vụ Argo CD | 1 / 32Mi / 128Mi |

Tổng bốn pod ổn định: request RAM 512Mi, CPU 275m; tổng limit RAM 1408Mi,
CPU 1350m. Đây là cấu hình khởi đầu cho Lab, không phải mức sử dụng thực tế
hoặc giới hạn tổng RAM của node. Cần đo lại sau khi cài và khi thêm ứng dụng.
Job redis-secret-init chạy tạm để tạo thông tin xác thực Redis: request 32Mi,
limit 64Mi. Repo-server có init container dùng cùng resource settings của nó;
init container chạy trước container chính.

Không dùng Redis HA; Dex/SSO, notifications và commit-server tắt ở bước này.
ApplicationSet controller có Deployment với replicas=0, nên thấy 0/0 là dự kiến;
chart phiên bản này không có switch applicationSet.enabled. CRD ApplicationSet
vẫn được tạo cùng Application và AppProject, nhưng chưa có ApplicationSet object.

Argo CD cần Kubernetes RBAC để đọc và điều khiển resource trong cluster. Chart
tạo CRDs, ServiceAccounts, Roles/ClusterRoles, bindings, ConfigMaps, Secrets,
NetworkPolicies, Services và workload của riêng nền tảng. CRDs/RBAC cấp cluster
không bị giới hạn phạm vi chỉ vì các pod nằm trong namespace argocd.

## Vì sao dùng Helm để cài Argo CD?

Argo CD chưa tồn tại nên cần một bước bootstrap. Ở đây:

```text
Ubuntu-D: Helm kiểm tra chart + Ansible điều khiển
                    ↓ SSM/S3 transfer
EC2: Helm release argocd → Kubernetes API → các pod Argo CD

Sau này, bước riêng:
Git chart/values → Argo CD render + sync → gateway
```

Helm quản lý nền tảng Argo CD bằng release argocd; Argo CD sẽ quản lý ứng dụng
gateway sau khi chuyển giao. Hai công cụ không cùng quản lý gateway ở bước này.
Helm binary cũng được cài trên EC2 để chạy cạnh kubeconfig K3s root-only;
không chép kubeconfig admin về laptop hoặc mở cổng Kubernetes 6443 ra Internet.
Đây là trường hợp cần Helm trên EC2, khác bài render cục bộ trước đó.

## Các file cần đọc

| File tính từ repo root | Ý nghĩa |
| --- | --- |
| gitops/bootstrap/argocd-lab.lock.yml | Ghim chart 10.20.0, Argo CD v3.6.3, Helm v4.3.2 và SHA256 của archive |
| gitops/bootstrap/argocd-lab.values.yaml | Số replica, resources, thành phần bật/tắt, UI ClusterIP và TLS |
| infrastructure/ansible/playbooks/install-lab-argocd.yml | Các bước kiểm tra, vận chuyển và cài release qua SSM |
| infrastructure/ansible/playbooks/verify-lab-argocd.yml | Đọc release metadata, kiểm tra version/status và rollout sau khi cài |

Archive tải từ repository argo-helm vào .audit/argocd-bootstrap/ đã được ignore.
Checksum lock được ghi từ archive phiên bản đã tải và kiểm tra; đây là kiểm tra
nội dung archive, không phải xác minh chữ ký PGP. Không commit binary/cache/render.
Image tag Argo CD được ghim patch version; Redis dùng image/tag trong chart cố định.
Chart được cộng đồng argo-helm duy trì, được tài liệu Argo CD tham chiếu.
Argo CD 3.6 có Kubernetes 1.37 trong bảng tested versions của dự án.

## Playbook hoạt động theo thứ tự nào?

1. Kiểm tra account 809198265709 trên WSL trước mọi kết nối SSM.
2. Trên localhost: kiểm tra Helm version, tải chart ghim nếu cache chưa có,
   kiểm tra SHA256 và lint bằng Lab values.
3. Trên EC2: đợi node Ready; đọc kiến trúc, MemAvailable và dung lượng đĩa.
   Dừng nếu không phải x86_64, RAM available dưới 1536MiB hoặc đĩa còn dưới 3GiB.
   Gate này chỉ kiểm tra headroom, không tự resize EC2 hoặc bảo đảm không bao giờ OOM.
4. Nếu EC2 chưa có Helm, copy binary Linux đã kiểm tra từ Ubuntu-D. Nếu có Helm
   khác version, dừng thay vì ghi đè. Copy chart và values vào
   /var/lib/trekvn-bootstrap/argocd/ với quyền root-only.
5. Chạy helm upgrade --install argocd với kubeconfig K3s, namespace argocd,
   --create-namespace, --reset-values, --history-max 3, --wait=watcher,
   --wait-for-jobs và --timeout 300s. --hide-notes tránh in hướng dẫn đăng nhập
   không cần thiết; playbook không đọc mật khẩu hoặc nội dung Secret.
6. Nếu cài và readiness đạt, in bảng Deployments/StatefulSets/Pods/Services.
   Nếu lỗi, in pod/Job status và Events rồi dừng; không tự uninstall hoặc xóa resource.

Lệnh upgrade --install tạo release nếu chưa có, hoặc cập nhật release đã có.
Chạy lại bước này chủ động thực hiện Helm upgrade và có thể tăng revision;
đây không phải bài kiểm tra idempotency changed=0 như bootstrap K3s.
Không có --take-ownership hoặc force-replace. Nếu tài nguyên khác đang chiếm
tên release/resource, cần đọc lỗi ownership trước khi xử lý.

## Lệnh người học chạy trong Ubuntu-D

Nếu terminal đang ở EC2 qua SSM (sau Starting session), chạy exit trước.
Lệnh aws ssm start-session chạy trên Ubuntu-D, không chạy lồng bên trong EC2.
aws: not found trong EC2 không có nghĩa AWS CLI trong Ubuntu-D bị mất.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/install-lab-argocd.yml --syntax-check
```

Nếu cú pháp đạt, dùng credentials Lab hiện tại trong cùng terminal:

```bash
ansible-playbook playbooks/install-lab-argocd.yml
```

Lần chạy này thay đổi EC2/cluster thật: có thể copy Helm và tạo nền tảng Argo CD.
Task install có thể chờ vài phút để tải image, chạy hook Job và đợi pod Ready.
Không chạy hai phiên bootstrap song song. Chưa cần chạy lại HPA load test.
Gửi PLAY RECAP và bảng trạng thái cuối; nếu lỗi, gửi task lỗi đầu và Events,
không gửi admin password, token hoặc Secret YAML/JSON.

## Thành công ở bước này nghĩa là gì?

Lần cài đầu người học đã chạy Helm upgrade --install thành công, nhưng task
đọc bảng trạng thái bị lỗi. argv viết dạng flow list với tên resource không
có nháy khiến YAML tách deployments,statefulsets,pods,services thành bốn đối số.
kubectl hiểu ba đối số sau là tên Deployment và trả NotFound. Lệnh rescue
pods,jobs cũng có cùng lỗi và đã được sửa sang block list giữ nguyên một chuỗi.
Recap lần đó ok=22, changed=4, failed=1, rescued=1; không xem recap này là
bằng chứng cài Argo thất bại. Helm đã trả mã 0 sau --wait/--wait-for-jobs;
cần xác minh release và trạng thái hiện tại bằng lệnh chỉ đọc.

Trong Ubuntu-D, tại thư mục infrastructure/ansible với cùng biến Lab, chạy:

```bash
ansible-playbook playbooks/verify-lab-argocd.yml --syntax-check
ansible-playbook playbooks/verify-lab-argocd.yml
```

Playbook mới đọc helm list (Helm 4 mặc định liệt kê mọi status) để yêu cầu status
deployed và đúng chart/app
version, rồi đọc rollout status cho controller, repo-server, server, Redis.
Cuối cùng in bảng các resource. Không chạy install/upgrade, không apply hoặc
đọc nội dung Secret. Mong đợi changed=0, failed=0. Chưa có kết quả xác minh
trên AWS cho tới khi người học chạy và gửi output.

Người học đã xác minh thành công ngày 26/11/2026: recap ok=9, changed=0,
unreachable=0, failed=0. Helm release argocd deployed, chart 10.20.0,
Argo CD v3.6.3. Controller, repo-server, server, Redis đều 1/1 Ready/Running,
restart=0; ApplicationSet controller 0/0 đúng cấu hình. Service argocd-server
là ClusterIP 10.43.180.71, có cổng 443. Chưa kết nối repository hoặc sync gateway.

Bản sửa đã qua syntax-check. Đã chạy các task thực tế với runtime mô phỏng
trên localhost để kiểm tra argv của cả lệnh summary/rescue, trường hợp release
deployed và trường hợp pending phải bị từ chối: recap ok=12, changed=0, failed=0,
rescued=1 (lỗi pending được mong đợi và kiểm tra). Kiểm tra này không kết nối AWS/K3s.

- Release cài xong, failed=0; controller, repo-server, server và Redis Ready.
- ApplicationSet controller 0/0 là chủ đích, không phải lỗi scheduling.
- UI giữ HTTPS phía trong, Service ClusterIP; chưa tạo Ingress hoặc LoadBalancer.
- Chưa có GitOps deployment; gateway vẫn chạy như trước và chưa được Argo quản lý.

Sau đó mới thực hành mở UI bằng đường hầm SSM, đăng nhập trên máy người học,
kết nối repository, tạo AppProject/Application giới hạn phạm vi và xem diff
trước khi sync. Không đưa mật khẩu vào chat hoặc file Git. Không dùng kubectl
apply namespace/applications scaffold trống để thử kết nối.

## Mở UI qua SSM sau khi verify đạt

Dùng cùng terminal Ubuntu-D còn credentials Lab hợp lệ. Mở shell EC2:

```bash
aws ssm start-session --target i-03ae77d17d9043dd8 --region us-east-1
```

Trên EC2, người học tự xem mật khẩu khởi tạo, không gửi output vào chat:

```bash
sudo k3s kubectl get secret argocd-initial-admin-secret \
  -n argocd -o jsonpath='{.data.password}' | base64 --decode
printf '\n'
```

Username là admin. Ghi nhận mật khẩu tại máy người học, không lưu vào Git.
Nếu Secret không tồn tại, dừng để kiểm tra trạng thái tài khoản; không reset
password tự động. Có thể đọc lại IP Service nếu được tạo lại ở phiên sau:

```bash
sudo k3s kubectl get service argocd-server -n argocd -o wide
exit
```

Sau exit, đã về Ubuntu-D. Tạo tunnel từ cổng local 18443 tới Service IP/cổng
443 qua EC2. IP dưới đây là giá trị đã xác nhận, thay bằng IP mới nếu khác:

```bash
aws ssm start-session \
  --target i-03ae77d17d9043dd8 \
  --region us-east-1 \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["10.43.180.71"],"portNumber":["443"],"localPortNumber":["18443"]}'
```

Giữ terminal chạy và mở https://localhost:18443 trên máy người học. Luồng:
browser local → Session Manager plugin → SSM Agent trên EC2 → ClusterIP Argo.
Phương án này dùng kết nối IP nội bộ có sẵn từ node, không cần kubectl
port-forward thứ hai. Không đổi Service sang NodePort/LoadBalancer hoặc mở SG.
Trình duyệt có thể cảnh báo certificate tự ký của Argo tại địa chỉ Lab này.
Đăng nhập admin bằng mật khẩu vừa xem. UI chưa có Application là dự kiến.
Chưa bấm tạo/sync ứng dụng trước bước cấu hình Git và AppProject.

Remote-host forwarding cần SSM Agent hỗ trợ và quyền StartSession đối với
document tương ứng. Nếu gặp AccessDenied, gửi thông báo lỗi mà không kèm
mật khẩu/token; không sửa policy của trường. Nếu tunnel mở nhưng UI không
truy cập được, kiểm tra IP Service và kết nối cổng 443 từ node trước.
Ctrl+C kết thúc tunnel, không tắt pod Argo CD. Luồng UI chưa được người học
xác nhận truy cập thành công tại thời điểm bổ sung hướng dẫn này.

## Nếu không đạt

- Lỗi STS/SSM voc-cancel-cred: kiểm tra phiên Lab và nạp đủ ba credentials mới.
- SHA256 khác lock: kiểm tra archive/version/source; không bỏ bước kiểm tra.
- Pending: đọc Events để tìm Insufficient memory/CPU hoặc lỗi khác.
- ImagePullBackOff của Argo: đọc Events và registry đích. Image Argo/Redis là
  public, khác image gateway private ECR và Secret ecr-pull trong trekvn-lab.
- OOMKilled: xem usage và limit của đúng thành phần trước khi chỉnh values.
- Timeout/hook failed: kiểm tra Job redis-secret-init và pod status. Release có
  thể đã tạo một phần. Không xóa namespace/Helm Secrets hoặc force upgrade để né lỗi.
- Operation in progress: kiểm tra helm status trên EC2 bằng kubeconfig K3s;
  không chạy lặp một bản upgrade khác trong khi bản trước chưa kết thúc.

## Kiểm tra đã thực hiện trước khi giao lệnh

Đã tải chart 10.20.0, đọc metadata, pin SHA256, lint --strict và render cho
Kubernetes 1.37.2. Kiểm tra output có đúng bốn replica chạy, ApplicationSet=0,
mọi Service ClusterIP, không tạo Application/Ingress hoặc tài nguyên gateway.
Đã kiểm tra cú pháp Ansible; block chuẩn bị controller và lệnh đọc capacity
chạy riêng trên localhost đạt ok=8, changed=0, failed=0. Mọi argv literal đã
kiểm tra là chuỗi để tránh lỗi YAML dấu - của bài trước.
Chưa cài Argo CD trên AWS bằng công cụ của trợ lý; kết quả thực tế cần output
lần người học chạy playbook này. Kiểm tra cục bộ không chứng minh readiness runtime.

## Tham khảo

- [Argo CD installation và tested Kubernetes versions](https://argo-cd.readthedocs.io/en/stable/operator-manual/installation/)
- [Chart argo-cd](https://github.com/argoproj/argo-helm/tree/main/charts/argo-cd)
- [Argo CD với Helm khi quản lý ứng dụng](https://argo-cd.readthedocs.io/en/stable/user-guide/helm/)
- [SSM remote-host port forwarding](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html#sessions-remote-port-forwarding)
- [Argo CD initial admin login](https://argo-cd.readthedocs.io/en/stable/getting_started/#4-log-in-using-the-cli)
