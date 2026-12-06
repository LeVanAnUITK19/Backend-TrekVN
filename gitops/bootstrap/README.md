# Bootstrap nền tảng GitOps

root-app.yaml là file trống được chuyển từ gitops/argocd/root-app.yaml và giữ nguyên
nội dung; chưa phải Application triển khai được.

argocd-lab.lock.yml và argocd-lab.values.yaml hiện dùng cho playbook
infrastructure/ansible/playbooks/install-lab-argocd.yml: bootstrap Argo CD
nhỏ cho một node, có version/checksum cố định và resources.
Xem [hướng dẫn và phạm vi thay đổi](../../docs/runbooks/argocd-lab-bootstrap.md).
Chưa cấu hình repository, Application hoặc sync gateway trong bước bootstrap.
