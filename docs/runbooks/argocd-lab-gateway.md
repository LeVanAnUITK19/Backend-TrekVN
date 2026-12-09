# Đăng ký gateway vào Argo CD và review trước khi sync

## Trạng thái hiện tại

Argo CD v3.6.3 đã cài và verify thành công; gateway đang healthy theo luồng
Ansible/kubectl. Lần phục hồi mới nhất người học gửi: recover ok=30 changed=2
failed=0, verify Argo ok=9 changed=0 failed=0. Argo có restart=1 trên các pod
nhưng đều Ready sau khi mở lại Lab; chưa xác nhận riêng nguyên nhân restart.

Repo origin: https://github.com/LeVanAnUITK19/Backend-TrekVN.git.
Người học đã commit và push thành công chín file runtime lên branch `test`:
`9ca2ee4 Add Lab gateway Argo CD configuration`. Argo đọc source trên Git,
không đọc thư mục làm việc Windows/WSL. Git credentials dùng để push từ Windows
không tự được chuyển vào pod Argo CD; repo private cần cấp quyền đọc riêng.

Người học đã chạy register-lab-gitops.yml thành công: ok=11, changed=1,
unreachable=0, failed=0, skipped=1. Hai object qua server dry-run và apply;
changed=1 là một task có vòng lặp apply cả AppProject và Application, không
phải chỉ một object được xử lý. Task kiểm tra Application cũ bị skip vì chưa có.

Argo đã resolve revision `9ca2ee4b40ed6af9ca83f976650ce1d135e4faa5`, báo
`Sync: OutOfSync; health: Healthy`, conditions rỗng. Đây là bằng chứng Argo đã
đọc source và thực hiện compare tại thời điểm báo cáo; không cần thêm Git
credentials cho lần đọc đang thành công. Chưa có kết quả review diff hoặc sync.
Healthy là đánh giá tài nguyên live, còn OutOfSync nói về chênh lệch desired/live;
hai trạng thái này có thể xuất hiện cùng nhau. Chưa kết luận nguyên nhân diff
chỉ là tracking metadata khi chưa xem diff thực tế.

## Hai file mới có mục đích gì?

`gitops/projects/trekvn-lab.yaml` là AppProject:

- Chỉ chấp nhận repository TrekVN.
- Destination chỉ là cluster nội bộ, namespace trekvn-lab.
- Không cho phép chart triển khai resource cấp cluster.
- Cho phép Deployment, Service, HPA; thêm ReplicaSet và Pod để xem các resource
  con trong cây UI. Chart vẫn chỉ render ba resource gốc như trước.
- Đây là policy của Argo CD, không thu hẹp Kubernetes ClusterRole của controller.

`gitops/environments/lab/api-gateway.application.yaml` là Application:

- Tên trekvn-lab-gateway trong namespace argocd; project trekvn-lab.
- Đọc branch test, chart tại gitops/charts/microservice.
- helm.releaseName=api-gateway giữ nguyên tên resource và selector của gateway.
- valueFiles tính từ thư mục chart: ../../values/common/services/api-gateway.yaml
  rồi ../../environments/lab/api-gateway.values.yaml.
- Destination namespace trekvn-lab; đây khác metadata.namespace=argocd, là nơi
  lưu object Application để controller đọc.
- Không bật automated sync, không đặt finalizer xóa dây chuyền tài nguyên.
- Bỏ qua /spec/replicas của Deployment api-gateway và dùng
  RespectIgnoreDifferences=true khi sync để tôn trọng HPA của workload đã tồn tại.
- FailOnSharedResource=true ngăn sync chồng resource đã thuộc Application Argo
  khác; không tự ngăn Ansible/kubectl ghi vào cùng resource.

Giữ namespace và Secret ecr-pull đã có; project không cho chart tạo Namespace
hoặc quản lý Secret. Không lưu token ECR, AWS credentials hoặc Git token trong Git.

## Trình tự thực hành

1. Chart/values và hai manifest đã kiểm tra ở local.
2. Chín file runtime đã publish trong commit 9ca2ee4 trên branch test.
3. Chốt ownership và luồng phục hồi cho GitOps đã bổ sung ở local; xem bên dưới.
4. Đã kiểm tra với CRD/API server và apply AppProject trước Application.
   Application đã compare; chưa yêu cầu sync vì giữ manual policy.
5. Git access đã hoạt động cho revision 9ca2ee4. Chỉ xử lý credentials riêng
   nếu một lần đọc sau xuất hiện lỗi authentication; không cần tạo token mới lúc này.
6. Xem đúng commit và diff; kiểm tra chỉ ba resource gateway, image/namespace
   không đổi; lần đầu sync thủ công, không bật prune/force.
7. Kiểm tra Synced, Healthy, rollout, HTTP health và HPA, rồi mới học auto-sync.

Thành công của local render hoặc CRD schema không chứng minh Git remote đọc
được hay sync đã thành công. Git access/compare đã có bằng chứng runtime ở
trên; các bước 6–7 chưa có kết quả thực tế.
Khi source còn nằm trên branch test, người học cần review commit được Argo
resolve trước mỗi manual sync. Production có thể pin commit/tag theo quy trình
promotion riêng; không dùng manifest Lab này nguyên xi cho prod.

## Chạy bước đăng ký hiện tại

Chạy trong **Ubuntu-D trên máy cá nhân**, không chạy trong shell EC2. Nếu đang
ở shell EC2 qua SSM, gõ `exit` trước. Dùng đủ ba credentials của phiên Lab hiện tại.

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833

ansible-playbook playbooks/register-lab-gitops.yml --syntax-check
ansible-playbook playbooks/register-lab-gitops.yml
```

`register-lab-gitops.yml` thực hiện:

1. Kiểm tra STS đúng account Lab trước khi kết nối EC2; kiểm tra source,
   project/destination và giữ Application manual, không có operation sync.
2. Đợi hai CRD Established và application-controller Ready. Không cài lại Argo.
3. Đọc Application nếu đã có; dừng nếu source/project/destination khác, đang
   có operation hoặc đã bật automated sync, thay vì ghi đè cấu hình đó.
4. Gửi AppProject và Application qua server dry-run trước khi ghi object nào.
5. Apply AppProject trước, Application sau, trong namespace argocd. Không apply
   Deployment/Service/HPA; controller có thể bắt đầu compare nhưng không tự sync.
6. Đọc status một lần. `pending comparison` ngay sau khi tạo là bình thường;
   mở UI và refresh để xem kết quả compare. Recap thành công xác nhận đăng ký,
   không xác nhận Git access, render, sync hoặc sức khỏe gateway.

Nếu `ComparisonError` hoặc repo authentication failed, đăng nhập UI Argo CD,
vào Settings → Repositories → Connect Repo using HTTPS. Dùng đúng URL
`https://github.com/LeVanAnUITK19/Backend-TrekVN.git`, GitHub username và token
có quyền đọc repo. Nhập token tại UI, không thêm vào repoURL, file values hoặc
chat. Repo public có thể được đọc ẩn danh; không cần tạo token chỉ để đọc nó.
Xem cách mở UI qua SSM tại [bài bootstrap](argocd-lab-bootstrap.md).

Sau khi repo kết nối được, mở Application **trekvn-lab-gateway** và kiểm tra:

- Revision được resolve đúng commit đã review; mốc hiện tại là 9ca2ee4.
- Desired resources chỉ có Deployment, Service và HPA của api-gateway trong
  namespace trekvn-lab; image vẫn đúng digest đã kiểm chứng.
- Diff có thể có tracking metadata của Argo và xóa annotation rollout restart
  cũ. Đọc diff trước, không coi mọi thay đổi metadata là lỗi ứng dụng.
- /spec/replicas do HPA quản lý. Không bật automated/prune/force cho lần đầu.

Ở bước đăng ký, giữ manual và đọc diff trước khi nhấn Sync. Sau lần sync được
thực hiện riêng, kiểm tra Synced/Healthy trong Argo, rồi chạy
`ansible-playbook playbooks/verify-lab-gateway.yml` để kiểm tra HTTP và HPA.

## Thực hành lần sync đầu qua UI

Mở UI qua đường hầm SSM theo [hướng dẫn bootstrap](argocd-lab-bootstrap.md),
không cần chạy lại playbook cài hoặc đăng ký. Trong Applications, mở
**trekvn-lab-gateway** và xem **Diff**; chọn resource để xem Live/Desired nếu cần.

Trước khi sync, kiểm tra revision là commit 9ca2ee4 đã review. Ba resource gốc
từ Git phải là Deployment/api-gateway, Service/api-gateway và
HorizontalPodAutoscaler/api-gateway, cùng namespace trekvn-lab. Pod/ReplicaSet
trong cây UI là resource con do Kubernetes tạo, không phải chart có thêm manifest.
Giữ image digest, selector app=api-gateway, Service 80→3000, resources và HPA
1–2 pod/CPU 70% đúng baseline. Khác biệt tracking metadata là điều có thể gặp
khi nhận quản lý resource cũ; không mặc định coi mọi khác biệt là metadata.
Nếu có thay đổi ngoài baseline chưa hiểu, đọc diff đó trước khi sync.

Khi diff đã khớp phạm vi trên, chọn **Sync**, kiểm tra revision trong panel vẫn
là commit đã review (có thể chọn/pin SHA đầy đủ cho operation lần này), giữ
Prune/Force/Replace tắt và chọn **Synchronize**. Không đổi Application sang
automated ở bài này. Argo sẽ render chart rồi apply ba resource hiện có, thêm
tracking metadata để theo dõi; không yêu cầu tạo EC2 hoặc cài lại K3s. Nếu diff
thay đổi Pod template thì Deployment có thể rolling update dù image không đổi.

Đợi operation **Succeeded**, Sync **Synced**, Health **Healthy**. Sau đó ở
Ubuntu-D, trong thư mục infrastructure/ansible và cùng biến Lab, chạy:

```bash
ansible-playbook playbooks/verify-lab-gateway.yml
```

Nếu terminal đang giữ tunnel UI, dùng Ctrl+C sau khi xem xong để trả lại prompt;
thao tác này đóng tunnel, không dừng Argo CD. Playbook verify chỉ đợi node,
rollout, HPA metric và GET /health qua Service; mong đợi changed=0, failed=0.
Nó không tự xác nhận operation/revision của Argo, vì vậy cần cả status UI lẫn
kết quả HTTP/HPA. Ghi nhận kết quả trước khi đánh dấu chuyển giao GitOps hoàn tất.

## Ai quản lý gateway sau lần sync đầu?

Argo CD ghi tracking annotation lên tài nguyên khi sync. Hai playbook cũ
`deploy-lab-gateway.yml` và `recover-lab-gateway.yml` nay kiểm tra Deployment,
Service và HPA bằng `assert-lab-gateway-unmanaged.yml` trước apply/restart.
Nếu thấy tracking-id hoặc instance label của Argo/Helm, chúng dừng với hướng
dẫn dùng GitOps; không xóa metadata để tiếp tục luồng cũ. Đây là guard của
playbook Lab, không phải policy chặn mọi kubectl ghi tay hoặc mọi tracking key
tùy chỉnh ở một cluster khác.

Sau khi dùng Argo, mỗi lần mở lại Lab và nạp credentials mới, chạy:

```bash
ansible-playbook playbooks/recover-lab-gitops-gateway.yml
```

Playbook này refresh Secret ecr-pull rồi gọi verify-lab-gateway.yml: đợi node,
rollout, HPA metric và kiểm tra HTTP qua Service. Không apply manifest gateway,
không scale, không rollout restart. Kubelet tự thử pull lại với Secret mới;
ImagePullBackOff có thể cần khoảng năm phút trước lần thử tiếp theo. Nếu vẫn
thất bại, đọc Events mới thay vì tự cài lại K3s hay force sync. Luồng này cũng
dùng được trước lần sync đầu, vì chỉ làm mới registry access và kiểm tra app.

Chart/values trong Git quản lý Deployment/Service/HPA; HPA quản lý số replica.
Ansible vẫn quản lý Linux/K3s và token registry của Lab. Helm release argocd
quản lý nền tảng Argo; gateway được Argo render từ chart, không có Helm release
gateway riêng trong luồng này.

## Chín file runtime cần publish

```text
gitops/charts/microservice/Chart.yaml
gitops/charts/microservice/values.yaml
gitops/charts/microservice/templates/deployment.yaml
gitops/charts/microservice/templates/service.yaml
gitops/charts/microservice/templates/hpa.yaml
gitops/values/common/services/api-gateway.yaml
gitops/environments/lab/api-gateway.values.yaml
gitops/projects/trekvn-lab.yaml
gitops/environments/lab/api-gateway.application.yaml
```

Không cần publish .audit, chart Argo tải về, kubeconfig, .env hoặc file Terraform
state. GitOps bootstrap platform và tài liệu có thể review/commit riêng.

## Tự kiểm tra cục bộ

Từ repo root trong Ubuntu-D:

```bash
helm lint gitops/charts/microservice \
  -f gitops/values/common/services/api-gateway.yaml \
  -f gitops/environments/lab/api-gateway.values.yaml \
  --kube-version 1.37.2 --strict

git branch --show-current
git status --short -- gitops
```

Kiểm tra nguồn Application chỉ render chart gateway, không trỏ vào thư mục
gitops/bootstrap hoặc toàn bộ gitops/environments/lab. Hai thư mục đó chứa
loại resource/cấu hình khác; source.path sai có thể render sai loại hoặc không
render được. root-app.yaml vẫn để trống ở bước này, không dùng app-of-apps.

Kiểm tra cục bộ đã đạt: AppProject/Application hợp cấu trúc OpenAPI schema từ
CRD của chart Argo CD 10.20.0; tên project, repo/destination, đường dẫn và thứ tự
values khớp; không có automated sync/finalizer. Render bằng release name và
đường dẫn values trong Application khớp ba resource của manifest Lab gốc.
Quét pattern secret riêng chín file runtime không có finding; đây không phải
cam kết phát hiện mọi loại secret. Commit đã publish; hai object Argo đã qua
API server và được apply, Argo đã resolve source như báo cáo runtime ở đầu file.
Lần sync và kiểm tra HTTP/HPA sau sync chưa có kết quả.

Kiểm tra cục bộ mới: syntax của các playbook; tình huống giả lập tài nguyên
chưa có owner và đã có tracking trên từng loại Deployment/Service/HPA; kiểm
tra argv/stdin thực của Ansible khi đăng ký; từ chối Application đang automated,
đổi source hoặc đang sync. Stub thay toàn bộ kubectl, không dùng AWS credentials.
Các kiểm tra này không thay thế lần chạy thực tế mà người học sẽ thực hiện.

## Tham khảo

- [Argo CD Projects](https://argo-cd.readthedocs.io/en/stable/user-guide/projects/)
- [Application specification](https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/)
- [RespectIgnoreDifferences và FailOnSharedResource](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/)
- [Resource tracking](https://argo-cd.readthedocs.io/en/stable/user-guide/resource_tracking/)
- [Private repositories](https://argo-cd.readthedocs.io/en/stable/user-guide/private-repositories/)
- [Sync qua UI](https://argo-cd.readthedocs.io/en/stable/getting_started/#syncing-via-ui)
