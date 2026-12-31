import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { TenantPrincipal } from '../../database/rls-uow.service';
import {
  type CreateOrderInput,
  type OrderRecord,
  type OrderStatus,
  OrdersService,
} from './orders.service';

interface AuthenticatedRequest {
  readonly principal?: TenantPrincipal;
}

interface CreateOrderBody {
  readonly sku?: string;
  readonly quantity?: number;
  readonly unitPriceCents?: number;
}

interface TransitionOrderBody {
  readonly status?: OrderStatus;
  readonly expectedVersion?: number;
}

const VALID_STATUSES: ReadonlySet<OrderStatus> = new Set(['PENDING', 'CONFIRMED', 'CANCELLED']);

@Controller('v1/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateOrderBody,
  ): Promise<{ order: OrderRecord; replayed: boolean }> {
    const principal = this.requirePrincipal(request);
    const key = idempotencyKey?.trim();
    if (!key || key.length < 8 || key.length > 128) {
      throw new BadRequestException('Header Idempotency-Key (8-128 chars) is required.');
    }

    const sku = body.sku?.trim() ?? '';
    if (!sku || sku.length > 64) {
      throw new BadRequestException('sku must be a non-empty string (<= 64 chars).');
    }
    if (!Number.isInteger(body.quantity) || (body.quantity ?? 0) <= 0 || (body.quantity ?? 0) > 10_000) {
      throw new BadRequestException('quantity must be an integer between 1 and 10000.');
    }
    if (!Number.isInteger(body.unitPriceCents) || (body.unitPriceCents ?? 0) <= 0) {
      throw new BadRequestException('unitPriceCents must be a positive integer.');
    }

    const input: CreateOrderInput = {
      idempotencyKey: key,
      sku,
      quantity: body.quantity!,
      unitPriceCents: body.unitPriceCents!,
    };
    return this.ordersService.createOrder(principal, input);
  }

  @Get(':orderId')
  async getById(
    @Req() request: AuthenticatedRequest,
    @Param('orderId') orderId: string,
  ): Promise<OrderRecord> {
    const principal = this.requirePrincipal(request);
    return this.ordersService.getOrder(principal, orderId);
  }

  @Patch(':orderId/status')
  async transitionStatus(
    @Req() request: AuthenticatedRequest,
    @Param('orderId') orderId: string,
    @Body() body: TransitionOrderBody,
  ): Promise<OrderRecord> {
    const principal = this.requirePrincipal(request);
    if (!body.status || !VALID_STATUSES.has(body.status)) {
      throw new BadRequestException('status must be one of PENDING, CONFIRMED, CANCELLED.');
    }
    if (!Number.isInteger(body.expectedVersion) || (body.expectedVersion ?? 0) < 1) {
      throw new BadRequestException('expectedVersion must be a positive integer.');
    }

    return this.ordersService.transitionOrderStatus(
      principal,
      orderId,
      body.status,
      body.expectedVersion!,
    );
  }

  private requirePrincipal(request: AuthenticatedRequest): TenantPrincipal {
    if (!request.principal) {
      throw new UnauthorizedException('Authenticated tenant principal is required.');
    }
    return request.principal;
  }
}
