import { BadRequestException, Body, Controller, Delete, Get, Global, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma, PromoCode } from '@prisma/client';
import { IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import { paged, paginate } from '../../common/utils';

export interface PromoResult {
  promo: PromoCode;
  discountCents: number;
  freeShipping: boolean;
}

const MESSAGES = {
  unknown: 'Ce code promo n’existe pas',
  inactive: 'Ce code promo n’est plus actif',
  notStarted: 'Ce code promo n’est pas encore valable',
  expired: 'Ce code promo a expiré',
  exhausted: 'Ce code promo a atteint son nombre maximal d’utilisations',
  perUser: 'Vous avez déjà utilisé ce code promo',
  firstOrder: 'Ce code est réservé à une première commande',
  minimum: (cents: number) => `Ce code est valable dès ${(cents / 100).toFixed(2).replace('.', ',')} € d’achat`,
};

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Vérifie un code et calcule la remise. Lève une erreur lisible si le code n'est pas applicable. */
  async evaluate(tenantId: string, code: string, ctx: { subtotalCents: number; email?: string | null; userId?: string | null }): Promise<PromoResult> {
    const promo = await this.prisma.promoCode.findUnique({ where: { tenantId_code: { tenantId, code: code.trim().toUpperCase() } } });
    if (!promo) throw new BadRequestException(MESSAGES.unknown);
    const now = new Date();
    if (!promo.isActive) throw new BadRequestException(MESSAGES.inactive);
    if (promo.startsAt && promo.startsAt > now) throw new BadRequestException(MESSAGES.notStarted);
    if (promo.endsAt && promo.endsAt < now) throw new BadRequestException(MESSAGES.expired);
    if (promo.maxUses != null && promo.usedCount >= promo.maxUses) throw new BadRequestException(MESSAGES.exhausted);
    if (ctx.subtotalCents < promo.minSubtotalCents) throw new BadRequestException(MESSAGES.minimum(promo.minSubtotalCents));

    if (ctx.email || ctx.userId) {
      const identity: Prisma.PromoRedemptionWhereInput[] = [];
      if (ctx.email) identity.push({ email: ctx.email.toLowerCase() });
      if (ctx.userId) identity.push({ userId: ctx.userId });
      if (promo.maxUsesPerUser != null) {
        const used = await this.prisma.promoRedemption.count({ where: { promoId: promo.id, OR: identity } });
        if (used >= promo.maxUsesPerUser) throw new BadRequestException(MESSAGES.perUser);
      }
      if (promo.firstOrderOnly) {
        const previous = await this.prisma.order.count({
          where: {
            tenantId,
            paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED'] },
            OR: [...(ctx.email ? [{ email: ctx.email.toLowerCase() }] : []), ...(ctx.userId ? [{ userId: ctx.userId }] : [])],
          },
        });
        if (previous > 0) throw new BadRequestException(MESSAGES.firstOrder);
      }
    }

    let discountCents = 0;
    if (promo.type === 'PERCENT') discountCents = Math.round((ctx.subtotalCents * Math.min(promo.value, 100)) / 100);
    if (promo.type === 'AMOUNT') discountCents = Math.min(promo.value, ctx.subtotalCents);
    return { promo, discountCents, freeShipping: promo.type === 'FREE_SHIPPING' };
  }

  async redeem(tx: Prisma.TransactionClient, promoId: string, data: { email: string; userId?: string | null; orderId: string }) {
    // Plafond respecté même si deux commandes utilisent le dernier code au même instant
    const promo = await tx.promoCode.findUniqueOrThrow({ where: { id: promoId }, select: { maxUses: true } });
    const res = await tx.promoCode.updateMany({
      where: { id: promoId, ...(promo.maxUses ? { usedCount: { lt: promo.maxUses } } : {}) },
      data: { usedCount: { increment: 1 } },
    });
    if (!res.count) throw new BadRequestException('Ce code promo vient d’atteindre son nombre maximal d’utilisations');
    await tx.promoRedemption.create({ data: { promoId, email: data.email.toLowerCase(), userId: data.userId, orderId: data.orderId } });
  }

  async release(tx: Prisma.TransactionClient, orderId: string) {
    const redemptions = await tx.promoRedemption.findMany({ where: { orderId } });
    for (const r of redemptions) {
      await tx.promoCode.update({ where: { id: r.promoId }, data: { usedCount: { decrement: 1 } } });
      await tx.promoRedemption.delete({ where: { id: r.id } });
    }
  }
}

// ─── Admin ──────────────────────────────────────────────────────────────────

class PromoDto {
  @Matches(/^[A-Za-z0-9_-]{3,32}$/, { message: 'Code : 3 à 32 caractères (lettres, chiffres, - et _)' }) code!: string;
  @IsIn(['PERCENT', 'AMOUNT', 'FREE_SHIPPING']) type!: 'PERCENT' | 'AMOUNT' | 'FREE_SHIPPING';
  @IsOptional() @IsInt() @Min(0) value?: number;
  @IsOptional() @IsObject() description?: Record<string, string>;
  @IsOptional() @IsInt() @Min(0) minSubtotalCents?: number;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsInt() @Min(1) maxUses?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(100) maxUsesPerUser?: number | null;
  @IsOptional() @IsBoolean() firstOrderOnly?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class PromoQuery extends PaginationQuery {
  @IsOptional() @IsString() status?: 'active' | 'expired';
}

@ApiTags('Admin · Codes promo')
@Roles('ADMIN', 'STAFF')
@RequirePermission('marketing')
@Controller('admin/promo-codes')
export class AdminPromotionsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@TenantId() tenantId: string, @Query() q: PromoQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const now = new Date();
    const where: Prisma.PromoCodeWhereInput = {
      tenantId,
      ...(q.q ? { code: { contains: q.q.toUpperCase() } } : {}),
      ...(q.status === 'active' ? { isActive: true, OR: [{ endsAt: null }, { endsAt: { gte: now } }] } : {}),
      ...(q.status === 'expired' ? { endsAt: { lt: now } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.promoCode.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.promoCode.count({ where }),
    ]);
    return paged(items, total, page, pageSize);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: PromoDto) {
    return this.prisma.promoCode.create({ data: { tenantId, ...this.data(dto), code: dto.code.toUpperCase(), type: dto.type } });
  }

  @Patch(':id')
  async update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: PromoDto) {
    await this.owned(tenantId, id);
    return this.prisma.promoCode.update({ where: { id }, data: { ...this.data(dto), code: dto.code?.toUpperCase(), type: dto.type } });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    const promo = await this.owned(tenantId, id);
    if (promo.usedCount > 0) {
      await this.prisma.promoCode.update({ where: { id }, data: { isActive: false } });
      return { deactivated: true };
    }
    await this.prisma.promoCode.delete({ where: { id } });
    return { deleted: true };
  }

  private data(dto: Partial<PromoDto>) {
    return {
      value: dto.value,
      description: dto.description,
      minSubtotalCents: dto.minSubtotalCents,
      startsAt: dto.startsAt === undefined ? undefined : dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt === undefined ? undefined : dto.endsAt ? new Date(dto.endsAt) : null,
      maxUses: dto.maxUses,
      maxUsesPerUser: dto.maxUsesPerUser,
      firstOrderOnly: dto.firstOrderOnly,
      isActive: dto.isActive,
    };
  }

  private async owned(tenantId: string, id: string) {
    const promo = await this.prisma.promoCode.findFirst({ where: { id, tenantId } });
    if (!promo) throw new NotFoundException('Code introuvable');
    return promo;
  }
}

@Global()
@Module({
  controllers: [AdminPromotionsController],
  providers: [PromotionsService],
  exports: [PromotionsService],
})
export class PromotionsModule {}
