import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  RlsUnitOfWorkService,
  type TenantPrincipal,
} from '../../database/rls-uow.service';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';

export interface CreateOrderInput {
  readonly idempotencyKey: string;
  readonly sku: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export interface OrderRecord {
  readonly id: string;
  readonly orgId: string;
  readonly createdByAccountId: string;
  readonly sku: string;
  readonly quantity: number;
  readonly totalCents: number;
  readonly status: OrderStatus;
  readonly version: number;
  readonly createdAt: string;
}

interface OrderRow {
  readonly id: string;
  readonly org_id: string;
  readonly created_by_account_id: string;
  readonly sku: string;
  readonly quantity: number;
  readonly total_cents: string;
  readonly status: OrderStatus;
  readonly version: number;
  readonly created_at: Date;
}

@Injectable()
export class OrdersService {
  constructor(private readonly uow: RlsUnitOfWorkService) {}

  async createOrder(
    principal: TenantPrincipal,
    input: CreateOrderInput,
  ): Promise<{ order: OrderRecord; replayed: boolean }> {
    return this.uow.runInTenantTransaction(principal, async (tx) => {
      // 1. Check idempotency record inside the same RLS-scoped transaction.
      const existing = await tx.query<OrderRow>(
        `SELECT id, org_id, created_by_account_id, sku, quantity, total_cents, status, version, created_at
         FROM orders
         WHERE idempotency_key = $1`,
        [input.idempotencyKey],
      );
      if (existing.rows.length > 0) {
        return { order: this.mapRow(existing.rows[0]), replayed: true };
      }

      const orderId = randomUUID();
      const totalCents = input.quantity * input.unitPriceCents;

      // 2. Insert order — PostgreSQL FORCE RLS WITH CHECK verifies org_id & created_by_account_id.
      const inserted = await tx.query<OrderRow>(
        `INSERT INTO orders (
           id, org_id, created_by_account_id, idempotency_key,
           sku, quantity, total_cents, status, version
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', 1)
         RETURNING id, org_id, created_by_account_id, sku, quantity, total_cents, status, version, created_at`,
        [
          orderId,
          principal.orgId,
          principal.accountId,
          input.idempotencyKey,
          input.sku,
          input.quantity,
          totalCents,
        ],
      );
      const order = this.mapRow(inserted.rows[0]);

      // 3. Emit transactional domain outbox event atomically with the order write.
      await tx.query(
        `INSERT INTO domain_events_outbox (
           id, org_id, actor_account_id, aggregate_type, aggregate_id,
           event_type, idempotency_key, payload
         )
         VALUES ($1, $2, $3, 'Order', $4, 'OrderCreated', $5, $6::jsonb)`,
        [
          randomUUID(),
          principal.orgId,
          principal.accountId,
          order.id,
          `order-created:${order.id}`,
          JSON.stringify({
            orderId: order.id,
            orgId: order.orgId,
            sku: order.sku,
            quantity: order.quantity,
            totalCents: order.totalCents,
          }),
        ],
      );

      return { order, replayed: false };
    });
  }

  async getOrder(principal: TenantPrincipal, orderId: string): Promise<OrderRecord> {
    return this.uow.runInTenantTransaction(
      principal,
      async (tx) => {
        const res = await tx.query<OrderRow>(
          `SELECT id, org_id, created_by_account_id, sku, quantity, total_cents, status, version, created_at
           FROM orders
           WHERE id = $1`,
          [orderId],
        );
        if (res.rows.length === 0) {
          throw new NotFoundException(`Order ${orderId} not found in current organization.`);
        }
        return this.mapRow(res.rows[0]);
      },
      { readOnly: true },
    );
  }

  async transitionOrderStatus(
    principal: TenantPrincipal,
    orderId: string,
    nextStatus: OrderStatus,
    expectedVersion: number,
  ): Promise<OrderRecord> {
    return this.uow.runInTenantTransaction(principal, async (tx) => {
      const updated = await tx.query<OrderRow>(
        `UPDATE orders
         SET status = $2,
             version = version + 1,
             updated_at = now()
         WHERE id = $1
           AND version = $3
         RETURNING id, org_id, created_by_account_id, sku, quantity, total_cents, status, version, created_at`,
        [orderId, nextStatus, expectedVersion],
      );

      if (updated.rows.length === 0) {
        const exists = await tx.query<{ version: number }>(
          'SELECT version FROM orders WHERE id = $1',
          [orderId],
        );
        if (exists.rows.length === 0) {
          throw new NotFoundException(`Order ${orderId} not found in current organization.`);
        }
        throw new ConflictException(
          `Optimistic concurrency conflict on order ${orderId}: expected version ${expectedVersion}, actual ${exists.rows[0].version}.`,
        );
      }

      return this.mapRow(updated.rows[0]);
    });
  }

  private mapRow(row: OrderRow): OrderRecord {
    return {
      id: row.id,
      orgId: row.org_id,
      createdByAccountId: row.created_by_account_id,
      sku: row.sku,
      quantity: row.quantity,
      totalCents: Number(row.total_cents),
      status: row.status,
      version: row.version,
      createdAt: row.created_at.toISOString(),
    };
  }
}
