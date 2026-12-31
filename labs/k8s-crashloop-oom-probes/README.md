# Lab · CrashLoopBackOff, OOMKilled (Exit 137) & Probe Tuning

## Scenario & Incident Symptom

During a routine traffic spike on the `atlas-crashloop-lab` namespace, pods running `atlas-demo-api` enter an endless **`CrashLoopBackOff`** cycle. Operators inspecting the deployment observe:

- `LAST STATE: Terminated — Reason: OOMKilled (Exit Code: 137)`
- Readiness flapping and `Liveness probe failed: HTTP probe failed with statuscode: 503`
- Upstream callers seeing intermittent `502 Bad Gateway` / `connection reset by peer` responses during rolling restarts

Your objective is to diagnose why the broken deployment crashes under load, understand how Kubernetes liveness/readiness/startup probes interact with container memory limits and termination lifecycles, apply the hardened manifest, and verify every production invariant.

## Architecture & Topology

```text
ClusterIP Service (atlas-demo-api:80 -> :8080)
        │
        ▼
Deployment: atlas-demo-api (namespace: atlas-crashloop-lab)
  ├── startupProbe   -> GET /health/live   (protects slow cold starts)
  ├── livenessProbe  -> GET /health/live   (restarts deadlocked process ONLY)
  ├── readinessProbe -> GET /health/ready  (removes pod from Service Endpoints)
  ├── preStop hook   -> sleep 5s           (waits for kube-proxy/iptables drain)
  └── resources      -> requests 50m/64Mi, limits 300m/256Mi (prevents OOMKill)
```

## Workspace Files

- `manifests/00-namespace.yaml` — Isolated namespace `atlas-crashloop-lab`
- `manifests/10-deployment-broken.yaml` — Incident manifest reproducing OOMKilled + aggressive probe kill loop
- `manifests/20-deployment-fixed.yaml` — Production-hardened Deployment with split probes, startup grace, right-sized memory, and graceful shutdown
- `manifests/30-service.yaml` — ClusterIP Service exposing port `80` -> `http` (`8080`)
- `scripts/verify.sh` — Validates all production invariants and emits a deterministic verification token

## Step-by-Step Investigation & Reproduction

1. **Create the lab namespace and deploy the broken workload** (using the local kind cluster `kind-stack-atlas`):

   ```bash
   kubectl --context kind-stack-atlas apply -f manifests/00-namespace.yaml
   kubectl --context kind-stack-atlas apply -f manifests/30-service.yaml
   kubectl --context kind-stack-atlas apply -f manifests/10-deployment-broken.yaml
   ```

2. **Observe the failure modes in real time:**

   ```bash
   kubectl --context kind-stack-atlas get pods -n atlas-crashloop-lab -w
   kubectl --context kind-stack-atlas describe pod -n atlas-crashloop-lab -l app.kubernetes.io/name=atlas-demo-api
   kubectl --context kind-stack-atlas get events -n atlas-crashloop-lab --sort-by=.metadata.creationTimestamp
   ```

3. **Trigger memory pressure and inspect the exit code:**

   ```bash
   kubectl --context kind-stack-atlas port-forward -n atlas-crashloop-lab svc/atlas-demo-api 18080:80 &
   curl -i "http://127.0.0.1:18080/memory?mb=32"
   kubectl --context kind-stack-atlas logs -n atlas-crashloop-lab -l app.kubernetes.io/name=atlas-demo-api --previous
   ```

4. **Identify the three root causes in `manifests/10-deployment-broken.yaml`:**
   - **Coupled liveness & readiness:** `livenessProbe` targets `/health/ready` with `initialDelaySeconds: 1` and `failureThreshold: 1`. Any transient dependency outage or slow startup triggers a hard `SIGKILL` restart instead of simply removing the pod from Service endpoints.
   - **Undersized memory ceiling (`24Mi`):** Container heap + runtime overhead exceeds `limits.memory`, causing the Linux OOM killer to send `SIGKILL` (Exit Code `137`).
   - **Abrupt termination:** Without a `preStop` delay and adequate `terminationGracePeriodSeconds`, kubelet sends `SIGTERM` concurrently with EndpointSlice removal, causing in-flight requests to hit a closing socket.

## Applying the Fix

Compare `manifests/10-deployment-broken.yaml` against `manifests/20-deployment-fixed.yaml`, then apply the hardened Deployment:

```bash
diff -u manifests/10-deployment-broken.yaml manifests/20-deployment-fixed.yaml || true
kubectl --context kind-stack-atlas apply -f manifests/20-deployment-fixed.yaml
kubectl --context kind-stack-atlas rollout status deployment/atlas-demo-api -n atlas-crashloop-lab --timeout=120s
```

Key improvements in `manifests/20-deployment-fixed.yaml`:
- Separates `/health/live` (process liveness only) from `/health/ready` (traffic readiness).
- Adds a `startupProbe` giving slow starts bounded headroom before liveness checks begin.
- Sizes `resources.requests` (`50m` / `64Mi`) and `resources.limits` (`300m` / `256Mi`) so normal bursts never OOMKill.
- Adds `preStop` drain + `terminationGracePeriodSeconds: 30` and non-root `securityContext`.

## Verification

Run the verification script locally (or with `LIVE_CLUSTER=1` against your kind cluster) to confirm all invariants and obtain your proof token for `POST /api/v1/learning/labs/k8s-crashloop-oom-probes/verify`:

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:k8s-crashloop-oom-probes:<sha256-prefix>
```

## Production Takeaways

- **Never point `livenessProbe` at downstream dependencies:** if PostgreSQL or Redis blips, restarting every healthy API pod turns a minor dependency slowdown into a self-inflicted outage.
- **Treat Exit Code 137 as a cgroup memory limit signal first:** inspect `kubectl describe pod` (`Last State: OOMKilled`) and container RSS curves before blaming application crashes.
- **Always pair `readinessProbe` with graceful drain:** EndpointSlice propagation is asynchronous with `SIGTERM`, so a brief `preStop` pause prevents 502 spikes during deploys.
