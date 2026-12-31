# nestjs-modular-rls-api

Production-grade **NestJS Modular Monolith** reference architecture enforcing **Dual-Principal PostgreSQL Row-Level Security (`FORCE RLS`)** inside a strict transactional Unit-of-Work boundary.

## Architecture & Tenant Isolation Boundary

```text
Authenticated HTTP Request (Bearer Session / JWT + Idempotency-Key)
        │
        ▼
OrdersController (HTTP boundary, principal extraction, validation)
        │
        ▼
OrdersService (Domain use case + idempotency + transactional outbox)
        │
        ▼
RlsUnitOfWorkService.runInTenantTransaction(principal, fn)
   ├── BEGIN
   ├── SET LOCAL lock_timeout = '5s'
   ├── SET LOCAL statement_timeout = '15s'
   ├── SELECT set_config('app.current_org_id',     $orgId,     true)
   ├── SELECT set_config('app.current_account_id', $accountId, true)
   ├── fn(tx)  --> PostgreSQL FORCE RLS enforces tenant & actor policies!
   └── COMMIT (or ROLLBACK on error) + client.release() in finally
```

## Key Invariants

1. **Fail-closed Dual-Principal RLS:** Every database query runs inside a transaction that sets transaction-local (`is_local = true`) PostgreSQL session settings `app.current_org_id` and `app.current_account_id`. If either principal fails strict UUID validation, the UoW rejects the call before acquiring a connection.
2. **Connection-pool safety:** Using `set_config(..., true)` (equivalent to `SET LOCAL`) ensures tenant state clears automatically at `COMMIT` or `ROLLBACK` — eliminating cross-tenant context bleeding across pooled PgBouncer/pg connections.
3. **Single-transaction state + outbox:** `OrdersService.createOrder` records the idempotency row, inserts the order, and appends an `OrderCreated` outbox event inside the exact same RLS-scoped transaction.
4. **Optimistic concurrency control:** Order status transitions enforce `WHERE id = $1 AND version = $2` so concurrent updates never silently overwrite each other.

## Trade-Offs

| Approach | Benefit | Cost / Mitigation |
| :--- | :--- | :--- |
| PostgreSQL `FORCE RLS` + `SET LOCAL` | Database engine enforces isolation even if an application query omits `WHERE org_id = ...` | Requires running app role as `NOSUPERUSER NOBYPASSRLS` and indexing `org_id` on every tenant table |
| Strict per-request transaction UoW | Guarantees atomic state + outbox + clean pool release | Keep external HTTP/SMTP calls strictly OUTSIDE `runInTenantTransaction` |

## File Map

- `package.json` — NestJS 11 + `pg` TypeScript project manifest
- `src/database/rls-uow.service.ts` — Dual-Principal `SET LOCAL` transactional Unit-of-Work service
- `src/modules/orders/orders.controller.ts` — HTTP boundary controller enforcing principal & `Idempotency-Key` headers
- `src/modules/orders/orders.service.ts` — Domain service executing atomic idempotent order creation, optimistic version updates, and outbox inserts under RLS

## PostgreSQL Policy Pairing

Pair `RlsUnitOfWorkService` with a fail-closed table policy on `orders`:

```sql
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

CREATE POLICY orders_tenant_isolation ON orders
  USING (
    org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
  )
  WITH CHECK (
    org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
    AND created_by_account_id = NULLIF(current_setting('app.current_account_id', true), '')::uuid
  );
```
