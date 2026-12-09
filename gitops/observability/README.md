# K3s observability for the Learner Lab

This is a deliberately small first phase for the single-node Lab. It adds
Prometheus, Grafana, kube-state-metrics and node-exporter. Prometheus scrapes
the existing `api-gateway` and `auth-service` ClusterIP Services, Kubernetes
object metrics and the node exporter. Loki, Alloy, Tempo and Alertmanager are
not installed in this phase because the node was already using about 62% of its
memory before monitoring was added.

The existing `local/monitoring/` Compose stack is aimed at Render service
metrics. It is separate from this in-cluster K3s stack.

## GitOps objects

- `project.yaml` is a dedicated Argo CD AppProject. It allows only the two
  pinned Helm repositories, the existing `trekvn-lab` namespace, and the
  resource kinds needed by these charts.
- `prometheus.application.yaml` pins the Prometheus Community chart and caps
  Prometheus, kube-state-metrics and node-exporter resources. Prometheus keeps
  one day of metrics in a 2 GiB PVC using K3s `local-path` storage.
- `grafana.application.yaml` pins the Grafana Community chart. It uses a
  pre-created `grafana-admin` Secret, a ClusterIP Service and a 1 GiB PVC.
- The Grafana Helm values provision a read-only `TrekVN Lab Observability`
  dashboard with service availability, request rate, p95 latency, in-flight
  requests, node CPU and node memory panels. Dashboard changes follow the same
  Argo CD review and manual-sync flow as the Grafana release.
- Both Applications use manual sync. Registering them does not install or sync
  workloads.

## Register, review, then sync

From WSL Ubuntu-D, after AWS credentials and the SSM transfer bucket are set:

```bash
cd /mnt/c/doan1/TrekVN/Backend-TrekVN/infrastructure/ansible
export ANSIBLE_CONFIG="$PWD/ansible.cfg"
export TREKVN_LAB_INSTANCE_ID=i-03ae77d17d9043dd8
export TREKVN_ANSIBLE_BUCKET=trekvn-ansible-lab-8736fc4cf833
ansible-playbook playbooks/register-lab-observability.yml --syntax-check
ansible-playbook playbooks/register-lab-observability.yml
```

The playbook checks the Lab account, validates the AppProject and both
Applications with the Kubernetes API, then registers them without requesting
a sync. Review the manifests in Argo CD before manually syncing.

Before syncing Grafana for the first time, create its admin Secret in the EC2
SSM shell. Start Bash first because the SSM shell may be `sh`:

```bash
bash
read -r -s -p "Grafana admin password: " GRAFANA_ADMIN_PASSWORD; printf '\n'
if [ -z "$GRAFANA_ADMIN_PASSWORD" ]; then echo "Password is empty"; unset GRAFANA_ADMIN_PASSWORD; exit 1; fi
umask 077
secret_file="$(mktemp /dev/shm/grafana-admin.XXXXXX)" || exit 1
printf 'admin-user=admin\nadmin-password=%s\n' "$GRAFANA_ADMIN_PASSWORD" > "$secret_file"
sudo k3s kubectl create secret generic grafana-admin -n trekvn-lab --from-env-file="$secret_file"
result=$?
rm -f "$secret_file"
unset GRAFANA_ADMIN_PASSWORD secret_file
test "$result" -eq 0 && echo "Grafana secret created"
```

The password is not stored in Git or printed by the command. If the Secret
already exists, do not overwrite it casually; inspect metadata only and use the
existing password.

Before syncing the gateway, Auth, or Prometheus Applications, create the
shared bearer token Secret once from the same SSM Bash shell:

```bash
read -r -s -p "Metrics scrape token: " METRICS_TOKEN; printf '\n'
if [ -z "$METRICS_TOKEN" ]; then echo "Token is empty"; unset METRICS_TOKEN; exit 1; fi
umask 077
secret_file="$(mktemp /dev/shm/metrics-scrape-auth.XXXXXX)" || exit 1
printf 'token=%s\n' "$METRICS_TOKEN" > "$secret_file"
sudo k3s kubectl create secret generic metrics-scrape-auth -n trekvn-lab --from-env-file="$secret_file"
result=$?
rm -f "$secret_file"
unset METRICS_TOKEN secret_file
if [ "$result" -ne 0 ]; then echo "Secret was not created; stop before syncing."; exit 1; fi
echo "Metrics scrape Secret created"
```

The same Secret supplies the `METRICS_TOKEN` environment variable to both
services and a read-only token file to Prometheus. It is required before
syncing the service Applications because the services will not start without
their referenced Secret.

## First-sync checks

After the Secret exists, manually sync the gateway and Auth Applications so
their `/metrics` endpoints require the token. Then sync Prometheus, confirm the
service scrape targets are `UP`, and finally sync Grafana. Access Grafana only
through an SSM port-forward; the Service is not public.

Expected initial targets include Prometheus, K3s API/node/service discovery,
node-exporter, kube-state-metrics, `api-gateway` and `auth-service`. If an app
target is down, check its `/metrics` endpoint from inside the namespace and
inspect the Prometheus target page before changing scrape configuration.
The HTTP rate and latency panels need request traffic; an empty graph during a
quiet period does not by itself mean scraping is broken. The availability
panel should show both services as `UP` when the `trekvn-lab-services` targets
are healthy.

The PVCs use node-local storage. They survive pod replacement but are not a
backup and can be lost if Terraform destroys the EC2 root volume. This remains
a lab setup, not a production monitoring service.
