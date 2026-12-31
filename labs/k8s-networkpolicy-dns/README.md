# Lab · Zero-Trust NetworkPolicy & CoreDNS Egress Pitfalls

## Scenario & Incident Symptom

After applying a strict default-deny `NetworkPolicy` in namespace `atlas-netpol-lab` for compliance hardening, the `frontend` service immediately starts failing 100% of calls to `http://backend-api.atlas-netpol-lab.svc.cluster.local:8080/health/ready` with:

- `dial tcp: lookup backend-api.atlas-netpol-lab.svc.cluster.local on 10.96.0.10:53: i/o timeout`
- Even after fixing DNS, requests still hang with `connect: i/o timeout` because neither frontend egress nor backend ingress allows TCP port `8080`

Your goal is to inspect how Kubernetes `NetworkPolicy` selection semantics work across both Ingress and Egress directions, restore DNS resolution safely without opening wildcard internet egress, and permit strictly scoped `frontend -> backend-api` TCP `8080` traffic.

## Architecture & Topology

```text
Namespace: atlas-netpol-lab
  ┌───────────────┐   TCP 8080 (Allowed)    ┌────────────────┐
  │   frontend    │ ──────────────────────► │  backend-api   │
  │ component=web │                         │ component=api  │
  └───────┬───────┘                         └───────┬────────┘
          │ UDP/TCP 53 (Allowed)                    │ UDP/TCP 53 (Allowed)
          ▼                                         ▼
  ┌──────────────────────────────────────────────────────────┐
  │  Namespace: kube-system  (k8s-app=kube-dns / CoreDNS)    │
  └──────────────────────────────────────────────────────────┘
  [All other Ingress & Egress dropped by default-deny-all]
```

## Workspace Files

- `manifests/00-namespace.yaml` — Namespace `atlas-netpol-lab` with explicit `kubernetes.io/metadata.name` label
- `manifests/10-workloads.yaml` — `frontend` and `backend-api` Deployments + Services (non-root, pinned image, bounded resources)
- `manifests/20-netpol-broken-deny-all.yaml` — Default-deny policy that breaks CoreDNS lookup and inter-pod calls
- `manifests/30-netpol-fixed-allow-dns-and-api.yaml` — Zero-trust baseline + scoped CoreDNS UDP/TCP 53 egress + `frontend -> backend-api` TCP 8080 rules
- `scripts/verify.sh` — Validates all NetworkPolicy invariants and prints the deterministic proof token

## Step-by-Step Investigation & Reproduction

1. **Apply the namespace, workloads, and broken default-deny policy:**

   ```bash
   kubectl --context kind-stack-atlas apply -f manifests/00-namespace.yaml
   kubectl --context kind-stack-atlas apply -f manifests/10-workloads.yaml
   kubectl --context kind-stack-atlas apply -f manifests/20-netpol-broken-deny-all.yaml
   ```

2. **Inspect active NetworkPolicies and test DNS + TCP connectivity from a frontend pod:**

   ```bash
   kubectl --context kind-stack-atlas get networkpolicy -n atlas-netpol-lab -o wide
   kubectl --context kind-stack-atlas describe networkpolicy default-deny-all -n atlas-netpol-lab
   kubectl --context kind-stack-atlas get pods -n kube-system -l k8s-app=kube-dns --show-labels
   ```

3. **Diagnose why traffic fails in two independent hops:**
   - **Hop 1 (DNS):** `policyTypes: [Ingress, Egress]` with empty `ingress: []` and `egress: []` drops outbound UDP/TCP port `53` packets to `kube-system` pods carrying `k8s-app=kube-dns`.
   - **Hop 2 (East-West TCP 8080):** Kubernetes NetworkPolicies are enforced independently on the source pod's Egress and the destination pod's Ingress. Allowing Ingress on `backend-api` alone still fails until `frontend` also gets matching Egress permission.

## Applying the Fix

Apply the least-privilege policy bundle and verify both CoreDNS resolution and `frontend -> backend-api` reachability:

```bash
kubectl --context kind-stack-atlas apply -f manifests/30-netpol-fixed-allow-dns-and-api.yaml
kubectl --context kind-stack-atlas get networkpolicy -n atlas-netpol-lab
```

Notice two critical subtleties in `manifests/30-netpol-fixed-allow-dns-and-api.yaml`:
- DNS egress allows **both UDP and TCP on port 53** (TCP 53 is required for truncated/large DNS responses and DNSSEC).
- Both `namespaceSelector` (`kubernetes.io/metadata.name: kube-system`) and `podSelector` (`k8s-app: kube-dns`) are combined in the **same** `to` item (logical `AND`), not as two separate list items (which would be logical `OR` and accidentally allow traffic to every pod in `kube-system`!).

## Verification

Run the verification script locally (or with `LIVE_CLUSTER=1` on kind + a NetworkPolicy-enforcing CNI such as Calico/Cilium):

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:k8s-networkpolicy-dns:<sha256-prefix>
```

## Production Takeaways

- **Beware YAML dash placement in NetworkPolicy `from`/`to` rules:** combining `namespaceSelector` and `podSelector` under one `-` entry is logical `AND`; placing a second `-` turns it into logical `OR` and silently widens blast radius.
- **Always allow both UDP 53 and TCP 53 to CoreDNS** (or NodeLocal DNSCache IP) whenever Egress default-deny is enabled.
- **Kind's default `kindnet` CNI does not enforce NetworkPolicy:** validate policies in CI with a policy-enforcing CNI (Cilium or Calico) and static policy linting.
