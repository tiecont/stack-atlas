CLUSTER_NAME ?= stack-atlas
CONTEXT ?= kind-$(CLUSTER_NAME)
NAMESPACE ?= atlas-crashloop-lab
KUBECTL ?= kubectl

.PHONY: apply-broken apply-fixed verify reset

apply-broken:
	$(KUBECTL) --context $(CONTEXT) apply -f manifests/00-namespace.yaml -f manifests/30-service.yaml -f manifests/10-deployment-broken.yaml

apply-fixed:
	$(KUBECTL) --context $(CONTEXT) apply -f manifests/00-namespace.yaml -f manifests/30-service.yaml -f manifests/20-deployment-fixed.yaml
	$(KUBECTL) --context $(CONTEXT) rollout status deployment/atlas-demo-api -n $(NAMESPACE) --timeout=120s

verify:
	./scripts/verify.sh

reset:
	$(KUBECTL) --context $(CONTEXT) delete namespace $(NAMESPACE) --ignore-not-found --wait=true
