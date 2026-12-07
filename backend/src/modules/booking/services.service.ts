import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { slugify, t } from '../../common/utils';
import { presentMedia } from '../media/media.presenter';
import type { ServiceDto } from './booking.dto';

const INCLUDE = {
  options: { orderBy: [{ group: 'asc' }, { position: 'asc' }] },
  images: { orderBy: { position: 'asc' }, include: { media: true } },
} satisfies Prisma.ServiceInclude;

type ServiceFull = Prisma.ServiceGetPayload<{ include: typeof INCLUDE }>;

/** Mode de paiement déduit du prix et de l'acompte : réservation gratuite, acompte, ou paiement intégral */
export function paymentModeOf(priceCents: number, depositCents: number): 'FREE' | 'DEPOSIT' | 'FULL' {
  if (depositCents <= 0) return 'FREE';
  return depositCents >= priceCents ? 'FULL' : 'DEPOSIT';
}

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Public ────────────────────────────────────────────────────────────────

  async listPublic(tenantId: string) {
    const rows = await this.prisma.service.findMany({ where: { tenantId, isActive: true }, include: INCLUDE, orderBy: { position: 'asc' } });
    return rows.map((s) => this.present(s));
  }

  async getPublic(tenantId: string, slugOrId: string) {
    const service = await this.prisma.service.findFirst({ where: { tenantId, isActive: true, OR: [{ slug: slugOrId }, { id: slugOrId }] }, include: INCLUDE });
    if (!service) throw new NotFoundException('Prestation introuvable');
    return this.present(service);
  }

  // ─── Admin ─────────────────────────────────────────────────────────────────

  async listAdmin(tenantId: string) {
    const rows = await this.prisma.service.findMany({ where: { tenantId }, include: { ...INCLUDE, _count: { select: { appointments: true } } }, orderBy: { position: 'asc' } });
    return rows.map((s) => ({ ...this.present(s, true), appointmentsCount: s._count.appointments }));
  }

  async getAdmin(tenantId: string, id: string) {
    const service = await this.prisma.service.findFirst({ where: { id, tenantId }, include: INCLUDE });
    if (!service) throw new NotFoundException('Prestation introuvable');
    return this.present(service, true);
  }

  async create(tenantId: string, dto: ServiceDto) {
    const slug = await this.uniqueSlug(tenantId, dto.slug || t(dto.name, 'fr'));
    this.validateDeposit(dto);
    const created = await this.prisma.$transaction(async (tx) => {
      const service = await tx.service.create({ data: { tenantId, slug, ...this.scalars(dto), name: dto.name as Prisma.InputJsonValue, durationMinutes: dto.durationMinutes, priceCents: dto.priceCents } });
      await this.syncChildren(tx, tenantId, service.id, dto);
      return service;
    });
    return this.getAdmin(tenantId, created.id);
  }

  async update(tenantId: string, id: string, dto: Partial<ServiceDto>) {
    const existing = await this.prisma.service.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Prestation introuvable');
    this.validateDeposit({ ...existing, ...dto } as ServiceDto);
    const slug = dto.slug && dto.slug !== existing.slug ? await this.uniqueSlug(tenantId, dto.slug, id) : undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.service.update({ where: { id }, data: { ...this.scalars(dto), ...(slug ? { slug } : {}) } });
      await this.syncChildren(tx, tenantId, id, dto);
    });
    return this.getAdmin(tenantId, id);
  }

  async remove(tenantId: string, id: string) {
    const service = await this.prisma.service.findFirst({ where: { id, tenantId } });
    if (!service) throw new NotFoundException('Prestation introuvable');
    const used = await this.prisma.appointment.count({ where: { serviceId: id } });
    if (used) {
      await this.prisma.service.update({ where: { id }, data: { isActive: false } });
      return { deactivated: true, message: 'Des rendez-vous existent pour cette prestation : elle a été désactivée plutôt que supprimée.' };
    }
    await this.prisma.service.delete({ where: { id } });
    return { deleted: true };
  }

  async reorder(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.service.updateMany({ where: { id, tenantId }, data: { position } })));
    return { ok: true };
  }

  // ─── Calculs partagés avec la réservation ──────────────────────────────────

  /** Durée, prix et acompte d'une prestation avec ses options */
  async quote(tenantId: string, serviceId: string, optionIds: string[] = []) {
    const service = await this.prisma.service.findFirst({ where: { id: serviceId, tenantId, isActive: true }, include: { options: { where: { isActive: true } } } });
    if (!service) throw new NotFoundException('Prestation introuvable');
    const unique = [...new Set(optionIds)];
    const options = unique.map((oid) => {
      const o = service.options.find((x) => x.id === oid);
      if (!o) throw new BadRequestException('Option inconnue pour cette prestation');
      return o;
    });
    const durationMinutes = service.durationMinutes + options.reduce((s, o) => s + o.extraMinutes, 0);
    const priceCents = service.priceCents + options.reduce((s, o) => s + o.priceCents, 0);
    const depositCents = this.deposit(service, priceCents);
    const mode = paymentModeOf(priceCents, depositCents);
    return {
      paymentMode: mode,
      service,
      options,
      durationMinutes,
      bufferMinutes: service.bufferMinutes,
      priceCents,
      depositCents,
      balanceCents: priceCents - depositCents,
      optionsSnapshot: options.map((o) => ({ id: o.id, group: o.group, name: o.name, priceCents: o.priceCents, extraMinutes: o.extraMinutes })),
    };
  }

  deposit(service: { depositType: string; depositValue: number }, priceCents: number) {
    if (service.depositType === 'PERCENT') return Math.min(priceCents, Math.round((priceCents * service.depositValue) / 100));
    if (service.depositType === 'AMOUNT') return Math.min(priceCents, service.depositValue);
    return 0;
  }

  // ─── Interne ───────────────────────────────────────────────────────────────

  private present(s: ServiceFull, admin = false) {
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      description: s.description,
      instructions: s.instructions,
      durationMinutes: s.durationMinutes,
      bufferMinutes: admin ? s.bufferMinutes : undefined,
      priceCents: s.priceCents,
      priceFrom: s.priceFrom,
      depositType: s.depositType,
      depositValue: s.depositValue,
      depositCents: this.deposit(s, s.priceCents),
      paymentMode: paymentModeOf(s.priceCents, this.deposit(s, s.priceCents)),
      isActive: s.isActive,
      position: s.position,
      options: s.options
        .filter((o) => admin || o.isActive)
        .map((o) => ({ id: o.id, group: o.group, name: o.name, priceCents: o.priceCents, extraMinutes: o.extraMinutes, isActive: o.isActive })),
      images: s.images.map((i) => ({ ...presentMedia(i.media), frame: i.frame, mediaId: i.mediaId })),
    };
  }

  private scalars(dto: Partial<ServiceDto>) {
    const json = (v: unknown) => (v === undefined ? undefined : (v as Prisma.InputJsonValue));
    return {
      name: json(dto.name),
      description: json(dto.description),
      instructions: json(dto.instructions),
      durationMinutes: dto.durationMinutes,
      bufferMinutes: dto.bufferMinutes,
      priceCents: dto.priceCents,
      priceFrom: dto.priceFrom,
      depositType: dto.depositType,
      depositValue: dto.depositValue,
      isActive: dto.isActive,
      position: dto.position,
    };
  }

  private validateDeposit(dto: Pick<ServiceDto, 'depositType' | 'depositValue'>) {
    if (dto.depositType === 'PERCENT' && (dto.depositValue ?? 0) > 100) throw new BadRequestException('Un acompte en pourcentage ne peut dépasser 100 %');
  }

  private async syncChildren(tx: Prisma.TransactionClient, tenantId: string, serviceId: string, dto: Partial<ServiceDto>) {
    if (dto.options) {
      const existing = await tx.serviceOption.findMany({ where: { serviceId }, select: { id: true } });
      const keep = new Set(dto.options.filter((o) => o.id).map((o) => o.id!));
      const remove = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
      if (remove.length) await tx.serviceOption.deleteMany({ where: { id: { in: remove } } });
      for (const [position, o] of dto.options.entries()) {
        const data = { group: o.group ?? 'extra', name: o.name as Prisma.InputJsonValue, priceCents: o.priceCents ?? 0, extraMinutes: o.extraMinutes ?? 0, isActive: o.isActive ?? true, position };
        if (o.id && existing.some((e) => e.id === o.id)) await tx.serviceOption.update({ where: { id: o.id }, data });
        else await tx.serviceOption.create({ data: { ...data, serviceId } });
      }
    }
    if (dto.images) {
      const owned = await tx.media.count({ where: { tenantId, id: { in: dto.images.map((i) => i.mediaId) } } });
      if (owned !== new Set(dto.images.map((i) => i.mediaId)).size) throw new BadRequestException('Image inconnue');
      await tx.serviceImage.deleteMany({ where: { serviceId } });
      if (dto.images.length) await tx.serviceImage.createMany({ data: dto.images.map((img, position) => ({ serviceId, mediaId: img.mediaId, frame: img.frame ?? 'ARCH', position })) });
    }
  }

  private async uniqueSlug(tenantId: string, input: string, excludeId?: string) {
    const base = slugify(input) || 'prestation';
    let slug = base;
    for (let i = 2; ; i++) {
      const clash = await this.prisma.service.findFirst({ where: { tenantId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) }, select: { id: true } });
      if (!clash) return slug;
      slug = `${base}-${i}`;
    }
  }
}
