# Kết thúc và tiếp tục buổi Learner Lab

Áp dụng cho root infrastructure/terraform/environments/lab/. Hết phiên lab hoặc
End Lab không được xem là terraform destroy. Đối chiếu Readme của lớp về việc dừng
EC2, thời hạn tài khoản và tài nguyên còn tồn tại. Ngân sách hiển thị trong lab
không nên được xem là tự làm mới chỉ vì bắt đầu một phiên mới.

## Chọn giữ máy hay dựng lại

| Cách | Giữ được gì | Đánh đổi |
| --- | --- | --- |
| Stop EC2 | EBS và cấu hình đã cài trên ổ đĩa | EBS và EIP vẫn có thể phát sinh phí; vẫn còn tài nguyên |
| Destroy workload bằng Terraform | Source code, S3 backend và state được giữ riêng | Máy/EIP/mạng/ECR bị dọn; lần sau cần tạo và cấu hình lại |

Root hiện tại dùng delete_on_termination=true cho EBS root. Destroy instance làm
mất dữ liệu trên volume đó. Cài K3s hoặc sửa Linux thủ công sẽ phải làm lại nếu
chưa có Ansible/cloud-init hoặc backup phù hợp. Khi mới chỉ dựng hạ tầng, destroy
rồi tạo lại là bài thực hành phù hợp để kiểm tra khả năng tái tạo.

## Dọn workload khi thực sự kết thúc buổi

Các lệnh apply bên dưới xóa tài nguyên thật. Không chạy chỉ để thử đọc tài liệu.
Thực hiện khi lab và credentials còn hiệu lực, dành thời gian hoàn tất trước khi
phiên hết hạn.

```powershell
Set-Location 'C:\doan1\TrekVN\Backend-TrekVN\infrastructure\terraform\environments\lab'
aws sts get-caller-identity --region us-east-1
terraform state list
terraform plan -destroy '-var-file=terraform.tfvars' '-out=destroy-lab.tfplan'
terraform show 'destroy-lab.tfplan'
```

Review đúng account/root/state. Nếu đủ 24 resource của bài trước vẫn đang được quản
lý, dự kiến 0 to add, 0 to change, 24 to destroy. Plan thực tế là căn cứ; dừng nếu
có tài nguyên ngoài phạm vi dự định hoặc AWS báo lỗi. Data sources không phải resource
bị xóa.

Khi đã đọc đúng kế hoạch và sẵn sàng kết thúc:

```powershell
terraform apply 'destroy-lab.tfplan'
```

Apply saved plan không hỏi yes lần nữa. Chờ thông báo hoàn tất, rồi kiểm tra:

```powershell
terraform state list
```

Sau khi dọn hết managed resources, có thể vẫn thấy data source đọc profile/AMI;
điều cần xác minh là không còn managed resource của workload. Kiểm tra Console/API
cho EC2 đã terminated, EIP được release và ECR/mạng của root này được dọn. Nếu apply
lỗi giữa chừng, giữ state, đọc lỗi và tạo lại destroy plan cho phần còn lại; không
xóa state để làm mất bản ghi tài nguyên.

ECR đang force_delete=false. Nếu đã push image, repository có thể không xóa được.
Khi đó dừng để quyết định giữ registry hoặc xóa đúng các image lab đã xác định;
không tự đổi sang force_delete=true chỉ để vượt lỗi.

## Những phần không thuộc destroy này

- Bucket state mới do AWS CLI tạo không nằm trong root lab, nên được giữ lại.
- State S3 vẫn được cập nhật sau destroy. Không xóa object state, bucket, .tf hoặc
  lockfile provider để chuẩn bị hôm sau.
- LabRole/LabInstanceProfile có sẵn không bị xóa.
- Root dev, bootstrap-state và tài nguyên cũ ngoài state lab không bị dọn bởi lệnh này.
  Bucket cũ từ lần apply lỗi có thể vẫn tồn tại; nếu cần dọn phải kiểm tra riêng.
- Các volume/snapshot/resource tạo thủ công ngoài root cũng không tự biến mất.

Sau khi xác minh dọn xong mới End Lab. Không dùng Reset Lab thay cho việc dọn theo
state: Reset có thể tác động rộng và làm state không còn khớp tài nguyên.

## Ngày mai dựng lại

1. Start Lab, đợi AWS sẵn sàng và lấy bộ credentials mới từ AWS Details.
2. Nhập lại cả access key, secret key và session token trong PowerShell dùng chạy
   Terraform. Credentials hôm trước có thể không còn hiệu lực.
3. Giữ nguyên backend.hcl: cùng bucket, region và key trekvn/lab/terraform.tfstate.
4. Chạy từ root lab:

```powershell
Set-Location 'C:\doan1\TrekVN\Backend-TrekVN\infrastructure\terraform\environments\lab'
aws sts get-caller-identity --region us-east-1
terraform init '-backend-config=backend.hcl'
terraform validate
terraform plan '-var-file=terraform.tfvars' '-out=lab.tfplan'
```

Nếu workload đã dọn hết và code giữ nguyên, dự kiến tạo lại 24 resource. Review plan
mới rồi mới chạy terraform apply 'lab.tfplan'. Không dùng lại saved plan ngày trước.
ID instance/VPC/subnet và EIP có thể thay đổi; lấy outputs mới để kết nối, không dùng
IP cũ. Data source AMI most_recent có thể chọn image mới; review lại AMI trong plan.

Bucket/state hoặc quyền IAM có thể thay đổi nếu tài khoản lab bị reset/hết hạn;
nếu init báo không đọc được backend, kiểm tra phiên/account/quyền trước, không tự
đổi sang state rỗng và apply lại.

## Nguồn tham khảo

- [Terraform destroy](https://developer.hashicorp.com/terraform/cli/commands/destroy): phạm vi dọn theo cấu hình/state của root.
- [EC2 stop và start](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/Stop_Start.html): stop khác terminate, EBS-backed instance có thể khởi động lại.
- [Elastic IP](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html): EIP được tính phí khi dùng hoặc để không, cho tới khi release.
