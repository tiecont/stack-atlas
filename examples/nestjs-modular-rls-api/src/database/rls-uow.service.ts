import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface TenantPrincipal {
  readonly orgId: string;
  readonly accountId: string;
  readonly roles: readonly string[];
}

export interface TransactionalExecutor {
  query<Row extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<Row>>;
}

export interface RlsTransactionOptions {
  readonly lockTimeoutMs?: number;
  readonly statementTimeoutMs?: number;
  readonly readOnly?: boolean;
}

/**
 * Dual-Principal PostgreSQL Row-Level Security Unit-of-Work.
 *
 * Every database interaction runs inside an explicit transaction with transaction-local
 * `app.current_org_id` and `app.current_account_id` session variables (`set_config(..., true)`).
 * When the transaction commits or rolls back, PostgreSQL automatically resets both variables
 * before the physical connection returns to the pool.
 */
@Injectable()
export class RlsUnitOfWorkService {
  constructor(private readonly pool: Pool) {}

  async runInTenantTransaction<T>(
    principal: TenantPrincipal,
    work: (tx: TransactionalExecutor) => Promise<T>,
    options: RlsTransactionOptions = {},
  ): Promise<T> {
    this.assertValidPrincipal(principal);

    const lockTimeoutMs = this.clampTimeout(options.lockTimeoutMs, 5_000, 15_000);
    const statementTimeoutMs = this.clampTimeout(options.statementTimeoutMs, 15_000, 60_000);

    const client: PoolClient = await this.pool.connect();
    try {
      await client.query(options.readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
      await client.query("SELECT set_config('lock_timeout', $1, true)", [`${lockTimeoutMs}ms`]);
      await client.query("SELECT set_config('statement_timeout', $1, true)", [
        `${statementTimeoutMs}ms`,
      ]);
      await client.query("SELECT set_config('app.current_org_id', $1, true)", [principal.orgId]);
      await client.query("SELECT set_config('app.current_account_id', $1, true)", [
        principal.accountId,
      ]);

      const executor: TransactionalExecutor = {
        query: <Row extends QueryResultRow = QueryResultRow>(
          sql: string,
          params?: readonly unknown[],
        ) => client.query<Row>(sql, params ? [...params] : undefined),
      };

      const result = await work(executor);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve original failure if connection broke before rollback.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private assertValidPrincipal(principal: TenantPrincipal): void {
    if (!principal || !UUID_PATTERN.test(principal.orgId) || !UUID_PATTERN.test(principal.accountId)) {
      throw new UnauthorizedException(
        'Missing or malformed Dual-Principal RLS context (orgId and accountId must be valid UUIDs).',
      );
    }
  }

  private clampTimeout(value: number | undefined, fallback: number, max: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      return fallback;
    }
    return Math.min(Math.trunc(value), max);
  }
}
