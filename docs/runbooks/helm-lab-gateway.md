# Học Helm qua gateway Lab: từ values đến YAML

## Bước này giải quyết việc gì?

Gateway đã chạy bằng manifest `local/kubernetes/lab/api-gateway.yaml`.
Helm giúp sinh cùng cấu hình Kubernetes từ template và values. Bài này chỉ
lint/render trên Ubuntu-D; không dùng credentials AWS, không cần kubeconfig
và không gửi lệnh triển khai lên K3s. Người học đã cài Helm v4.3.2.

Kiểm tra cục bộ bằng Helm v4.3.2 đã đạt: lint --strict không lỗi; ba resource
render cho Lab khớp toàn bộ cấu trúc YAML đã parse với manifest gốc; nhánh tắt
HPA chỉ sinh Deployment/Service với replicas theo cấu hình; digest=latest bị
từ chối đúng dự kiến. Chưa thực hiện kiểm tra API server hoặc chuyển ownership.

```text
Chart.yaml + templates/ + values mặc định
                         ↓ ghi đè bằng -f
             common/services/api-gateway.yaml
                         ↓ ghi đè bằng -f
             environments/lab/api-gateway.values.yaml
                         ↓ helm template
                 Deployment + Service + HPA
```

Thư mục không tự merge. Helm tự đọc values.yaml của chart, sau đó đọc từng
file -f theo thứ tự; file bên phải ưu tiên hơn. Map được merge, list như env
được thay toàn bộ khi override, không tự nối từng phần tử theo name.

## Các file và lý do tách

| Đường dẫn tính từ repo root | Vai trò |
| --- | --- |
| gitops/charts/microservice/Chart.yaml | Tên chart, loại application, version 0.1.0 |
| gitops/charts/microservice/values.yaml | Mặc định: resources, probes, security context, HPA |
| gitops/charts/microservice/templates/deployment.yaml | Template chạy container và cấu hình rollout |
| gitops/charts/microservice/templates/service.yaml | Template Service nội bộ, port 80 đến named port http |
| gitops/charts/microservice/templates/hpa.yaml | Template HPA, chỉ sinh khi autoscaling.enabled=true |
| gitops/values/common/services/api-gateway.yaml | Port 3000 và env riêng của gateway |
| gitops/environments/lab/api-gateway.values.yaml | Repository/digest ECR của Lab, tên pull Secret, giới hạn HPA |

Chart hiện hỗ trợ workload HTTP stateless, một container. Bản đầu chỉ đối chiếu
với gateway; chưa áp dụng đại trà cho các service, chưa có Ingress, database,
Secret, ServiceAccount hoặc Argo Application. user 1000 và probes phải phù hợp
với image nếu dùng chart cho service khác.

Chart version 0.1.0 là phiên bản gói template. Image digest xác định artifact
ứng dụng. Hai giá trị phục vụ hai việc khác nhau. apiVersion: v2 trong Chart.yaml
là định dạng chart, không có nghĩa phải dùng Helm CLI 2.

## Đọc template bằng một ví dụ

Trong Service có dòng:

```yaml
port: {{ .Values.service.port }}
```

Chart defaults đặt service.port=80, nên output là port: 80. Trong Deployment,
containerPort lấy từ values, common file đổi từ mặc định 8080 thành 3000.
Tên api-gateway trong lệnh helm template là release name dự kiến, không phải
tên chart. .Release.Name được dùng cho tên resource, container và label app;
.Release.Namespace lấy từ --namespace trekvn-lab.

Các hàm đang dùng:

- required: báo lỗi nếu thiếu repository hoặc digest, không âm thầm dùng latest.
- regexMatch/fail: kiểm tra digest có dạng sha256 và 64 ký tự hex.
- printf: ghép repository@digest thành image reference.
- toYaml/nindent: chuyển map/list values thành YAML và thụt lề đúng.
- if: bỏ spec.replicas khi HPA quản lý replicas; bỏ HPA khi autoscaling tắt.
- with: chỉ sinh env/imagePullSecrets khi list có giá trị.

HPA bật: cùng request 100m, target 70%, min 1/max 2 và cửa sổ scale-down 60 giây
như bài đã thử. Chart không ghi replicas vào Deployment để tránh ghi đè HPA.
Nếu tắt HPA, chart dùng replicaCount. Image giữ nguyên digest đã kiểm tra.
Secret ecr-pull chỉ được tham chiếu bằng tên; token vẫn do quy trình Ansible
registry-auth quản lý. Chart không giải quyết việc đổi phiên credentials Lab.

## Thực hành trong Ubuntu-D

Chạy từ repo root, không phải thư mục infrastructure/ansible:

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN

helm lint gitops/charts/microservice \
  -f gitops/values/common/services/api-gateway.yaml \
  -f gitops/environments/lab/api-gateway.values.yaml \
  --kube-version 1.37.2 --strict
```

Lệnh này kiểm tra cấu trúc chart và các lỗi render/lint. Repository/digest để
trống trong chart defaults là có chủ đích: phải truyền file values môi trường.
Tiếp theo sinh YAML để đọc:

```bash
mkdir -p .audit

helm template api-gateway gitops/charts/microservice \
  --namespace trekvn-lab \
  --kube-version 1.37.2 \
  -f gitops/values/common/services/api-gateway.yaml \
  -f gitops/environments/lab/api-gateway.values.yaml \
  > .audit/api-gateway.helm.yaml

less .audit/api-gateway.helm.yaml
```

Trong less, dùng phím mũi tên để đọc, q để thoát. .audit/ đã được Git ignore;
output chỉ là sản phẩm render để xem, không phải nguồn cấu hình mới cần commit.

Đọc và tìm: có đúng ba resource không, namespace/name/selector có khớp không,
image có đúng ECR@sha256 không, containerPort=3000, resources/probes như manifest
gốc không, HPA min=1/max=2/CPU=70 không, Deployment có bỏ replicas không.
Helm có thể thay đổi thứ tự resource hoặc thứ tự key. So sánh nội dung YAML
đã parse, không dùng khác biệt thứ tự dòng để kết luận cấu hình bị đổi.

## Bài tập thay values mà không deploy

Thử render lần nữa với --set autoscaling.maxReplicas=3 và --show-only
templates/hpa.yaml để nhìn thay đổi trong output; các flag còn lại giữ nguyên.
Đây chỉ là ví dụ ghi đè trên CLI, không lưu vào file hoặc tăng số pod thật.
Không cần chạy load test lại cho bài học render này.

Người học đã chạy thành công lint và render, rồi thử --set maxReplicas=3:
output chỉ có HPA với maxReplicas=3. File Lab vẫn đặt maxReplicas=2.

## Bước tiếp theo: API server dry-run qua Ansible

Mục đích: kiểm tra YAML đã render có được Kubernetes API hiện tại chấp nhận
không. Khác helm template cục bộ, server dry-run đi qua validation/admission
và quá trình xử lý request nhưng không lưu thay đổi resource.
Đây vẫn không phải bài kiểm tra kubelet kéo image hoặc endpoint ứng dụng.

Playbook `infrastructure/ansible/playbooks/validate-lab-helm.yml` thực hiện:

1. Dùng preflight đã có để kiểm tra account Lab của WSL trước khi mở SSM.
2. Delegate Helm tới localhost (Ubuntu-D), nạp common rồi Lab values.
   Không dùng file render tạm hoặc override maxReplicas=3 của bài tập.
3. Kiểm tra đúng ba tài nguyên api-gateway/trekvn-lab, HPA 1–2 pod,
   Deployment bỏ replicas và image ECR có digest.
4. Dùng kết nối SSM hiện có, chạy trên EC2:
   `sudo k3s kubectl apply --dry-run=server --validate=strict -f -`.
   Dấu - cuối nhận YAML qua stdin, không cần chép file thủ công hoặc mở cổng 6443.
5. Đọc trạng thái workload thật để báo riêng với kết quả validation.

Helm chạy trên máy người học. Ansible vận chuyển YAML và điều khiển lệnh từ xa.
K3s API server là bên kiểm tra request. Chưa cài Helm lên EC2 hoặc tạo Helm release.
SSM/Ansible vẫn có hoạt động session và file trung chuyển bình thường; cam kết
không persist ở đây nói về Kubernetes resources, không phải toàn bộ AWS/OS.

Trong Ubuntu-D, dùng credentials Lab hiện tại và chạy:

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/validate-lab-helm.yml --syntax-check
ansible-playbook playbooks/validate-lab-helm.yml
```

Mong đợi ba dòng có `(server dry run)` và recap changed=0, failed=0.
Chữ configured/created/unchanged trong output có thể khác theo resource hiện tại;
với flag server dry-run chúng mô tả kết quả mô phỏng, không phải thay đổi đã lưu.
changed=0 là cách Ansible báo task đọc/kiểm tra; chính flag --dry-run=server mới
ngăn Kubernetes persist, không phải changed_when: false.
Đã kiểm tra syntax và chạy riêng bốn task render/assert thực tế trên localhost:
ok=4, changed=0, failed=0, không gọi AWS/K3s.
Lần người học chạy đầy đủ đầu tiên dừng trước khi API server kiểm tra YAML:
kubectl nhận -f "[None]" và báo path không tồn tại. Nguyên nhân là viết phần tử
argv cuối thành `- -` thay vì `- "-"`; YAML hiểu nó là list chứa null chứ không
phải chuỗi dấu gạch ngang. Syntax-check vẫn qua vì đây là YAML hợp lệ về cú pháp.
Đã sửa dấu - thành chuỗi có nháy. Chưa có kết quả API server dry-run thành công
cho tới khi người học chạy lại bản sửa.
Sau sửa, đã kiểm tra argv đều là chuỗi và chạy Ansible cục bộ với chương trình
xác minh thay cho k3s: nhận đúng -f -, cùng YAML của ba resource qua stdin;
recap ok=6, changed=0, failed=0. Bài kiểm tra này không gọi AWS hoặc API K3s.

Người học đã chạy lại thành công ngày 25/11/2026: ok=10, changed=0,
unreachable=0, failed=0. Service, Deployment và HPA đều trả unchanged
(server dry run). Workload thật lúc đọc trạng thái: Deployment Ready 1/1,
pod api-gateway-86dc568679-7kjtj Running/Ready, restart=0; HPA CPU 6%/70%,
min 1/max 2, replicas=1. Đã xác nhận API chấp nhận chart render cho cấu hình
hiện tại; chưa tạo Helm release hoặc chuyển desired state sang Argo CD.

Nếu lỗi voc-cancel-cred, cần làm mới credentials Lab; nếu API báo lỗi YAML,
giữ output lỗi để sửa nguồn chart/values rồi render lại.

## Ranh giới trước bước triển khai

helm lint và helm template mặc định không chứng minh admission/API server chấp
nhận cấu hình, kubelet kéo được image hoặc ứng dụng healthy. Bước kiểm tra này
không tạo Helm release, không thực hiện upgrade hay rollback trên cluster.

Deployment/Service/HPA tên api-gateway đã tồn tại và đang được apply qua
Ansible/kubectl. Chưa chạy helm install/upgrade hoặc kubectl apply output trong
bài này. Trước chuyển giao phải chọn ai giữ desired state (Helm release hoặc
Argo CD render chart), kiểm tra quyền sở hữu resource và dừng luồng apply cũ
khi hoàn tất chuyển giao. Không xóa workload để né việc chuyển quyền quản lý.

Nếu triển khai Argo CD sau này, Argo có thể dùng Helm để render rồi tự sync;
không mặc định có một Helm release với lịch sử helm rollback cho luồng đó.

## Tham khảo

- [Định dạng chart](https://helm.sh/docs/topics/charts/)
- [helm lint](https://helm.sh/docs/helm/helm_lint/)
- [helm template và giới hạn kiểm tra cục bộ](https://helm.sh/docs/helm/helm_template/)
- [Kubernetes API dry-run](https://kubernetes.io/docs/reference/using-api/api-concepts/#dry-run)
