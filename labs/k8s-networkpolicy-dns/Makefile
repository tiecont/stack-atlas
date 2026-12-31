CLUSTER_NAME ?= stack-atlas
CONTEXT ?= kind-$(CLUSTER_NAME)
NAMESPACE ?= atlas-netpol-lab
KUBECTL ?= kubectl

.PHONY: apply-broken apply-fixed verify reset

apply-broken:
	$(KUBECTL) --context $(CONTEXT) apply -f manifests/00-namespace.yaml -f manifests/10-workloads.yaml -f manifests/20-netpol-broken-deny-all.yaml

apply-fixed:
	$(KUBECTL) --context $(CONTEXT) apply -f manifests/00-namespace.yaml -f manifests/10-workloads.yaml -f manifests/30-netpol-fixed-allow-dns-and-api.yaml

verify:
	./scripts/verify.sh

reset:
	$(KUBECTL) --context $(CONTEXT) delete namespace $(NAMESPACE) --ignore-not-found --wait=true
