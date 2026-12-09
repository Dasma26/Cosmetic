import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, Query, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags, PartialType } from '@nestjs/swagger';
import type { Tenant } from '@prisma/client';
import type { Response } from 'express';
import { CurrentTenant, CurrentUser, Public, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { ReorderDto } from '../../common/dto/common.dto';
import { parseFormat, sendExport } from '../../common/utils/export-file';
import type { AuthUser } from '../../common/types';
import { MediaService } from '../media/media.service';
import { AvailabilityService } from './availability.service';
import { BookingService } from './booking.service';
import {
  AdminRefundAppointmentDto,
  AdminCancelAppointmentDto,
  AdminCreateAppointmentDto,
  AdminDeclineDto,
  AdminMoveDto,
  AdminStatusDto,
  AgendaQuery,
  AppointmentHistoryQuery,
  AppointmentNotesDto,
  OnSitePaymentDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  DayQuery,
  ExceptionDto,
  MonthQuery,
  QuoteQuery,
  ReplaceRulesDto,
  RescheduleDto,
  ServiceDto,
  WaitlistDto,
} from './booking.dto';
import { ServicesService } from './services.service';

class UpdateServiceDto extends PartialType(ServiceDto) {}

// ─── Public : prestations, disponibilités, réservation ──────────────────────

@ApiTags('Rendez-vous')
@Controller('booking')
export class BookingController {
  constructor(
    private readonly booking: BookingService,
    private readonly services: ServicesService,
    private readonly availability: AvailabilityService,
    private readonly media: MediaService,
  ) {}

  @Public()
  @Get('services')
  listServices(@TenantId() tenantId: string) {
    return this.services.listPublic(tenantId);
  }

  @Public()
  @Get('services/:slug')
  getService(@TenantId() tenantId: string, @Param('slug') slug: string) {
    return this.services.getPublic(tenantId, slug);
  }

  /** Durée, prix et acompte selon les options cochées (affichage en direct dans le tunnel) */
  @Public()
  @Get('quote')
  async quote(@TenantId() tenantId: string, @Query() q: QuoteQuery) {
    const r = await this.services.quote(tenantId, q.serviceId, q.optionIds);
    return {
      durationMinutes: r.durationMinutes,
      priceCents: r.priceCents,
      paymentMode: r.paymentMode,
      /** Acompte proposé (pré-rempli, modifiable par la cliente) */
      depositCents: r.depositCents,
      minDepositCents: r.minDepositCents,
      /** Réservation possible sans rien payer en ligne */
      payOnSite: r.payOnSite,
      balanceCents: r.balanceCents,
      options: r.optionsSnapshot,
    };
  }

  /** Calendrier du mois : jours disponibles / complets */
  @Public()
  @Get('availability')
  async month(@CurrentTenant() tenant: Tenant, @Query() q: MonthQuery) {
    const r = await this.services.quote(tenant.id, q.serviceId, q.optionIds);
    return this.availability.monthAvailability(tenant, q.month, { durationMinutes: r.durationMinutes, bufferMinutes: r.bufferMinutes });
  }

  /** Créneaux libres d'un jour */
  @Public()
  @Get('slots')
  async slots(@CurrentTenant() tenant: Tenant, @Query() q: DayQuery) {
    const r = await this.services.quote(tenant.id, q.serviceId, q.optionIds);
    const slots = await this.availability.daySlots(tenant, q.date, { durationMinutes: r.durationMinutes, bufferMinutes: r.bufferMinutes });
    return slots.filter((s) => s.available).map((s) => ({ startAt: s.startAt, endAt: s.endAt }));
  }

  /** Jour complet : « Me prévenir si une place se libère » */
  @Public()
  @Post('waitlist')
  @HttpCode(200)
  waitlist(@CurrentTenant() tenant: Tenant, @CurrentUser() user: AuthUser | undefined, @Body() dto: WaitlistDto) {
    return this.booking.joinWaitlist(tenant, dto, user?.id);
  }

  /** Photos d'inspiration (coiffure souhaitée) — 4 maximum, traitées immédiatement */
  @ApiConsumes('multipart/form-data')
  @Post('inspiration')
  @UseInterceptors(FilesInterceptor('files', 4, { limits: { fileSize: 8 * 1024 * 1024 } }))
  async inspiration(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('Aucune photo reçue');
    const items = await this.media.upload(tenantId, files, { folder: 'inspiration', userId: user.id, sync: true, maxBytes: 8 * 1024 * 1024, frame: 'NONE' });
    return items.map((m) => ({ id: m.id, url: m.url }));
  }

  @Post('appointments')
  create(@CurrentTenant() tenant: Tenant, @CurrentUser() user: AuthUser, @Body() dto: CreateAppointmentDto) {
    return this.booking.create(tenant, user, dto);
  }

  /** Environnement de développement sans Stripe */
  @Post('appointments/:id/simulate-deposit')
  @HttpCode(200)
  simulate(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.booking.simulateDeposit(tenantId, id, user);
  }

  /** Fichier calendrier : lien signé des e-mails (sans connexion) ou accès connecté */
  @Public()
  @Get('ics/:id')
  @Header('Cache-Control', 'private, no-store')
  async ics(@Param('id') id: string, @Query('t') token: string | undefined, @CurrentUser() user: AuthUser | undefined, @Res() res: Response) {
    const file = await this.booking.ics(id, token, user?.id);
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${file.filename}"` });
    res.send(file.content);
  }
}

// ─── Espace cliente ─────────────────────────────────────────────────────────

@ApiTags('Compte · Rendez-vous')
@Controller('account/appointments')
export class AccountAppointmentsController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  list(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Query('scope') scope: 'upcoming' | 'past' | 'all' = 'all', @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    const s = ['upcoming', 'past', 'all'].includes(scope) ? scope : 'all';
    return this.booking.listForUser(tenantId, user.id, s, page ? Number(page) : undefined, pageSize ? Number(pageSize) : undefined);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.booking.getForUser(tenantId, user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CancelAppointmentDto) {
    return this.booking.cancelByCustomer(tenantId, user.id, id, dto.reason);
  }

  @Post(':id/reschedule')
  @HttpCode(200)
  reschedule(@CurrentTenant() tenant: Tenant, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RescheduleDto) {
    return this.booking.rescheduleByCustomer(tenant, user.id, id, dto.startAt);
  }
}

// ─── Admin : agenda & rendez-vous ───────────────────────────────────────────

@ApiTags('Admin · Agenda')
@Roles('ADMIN', 'STAFF')
@RequirePermission('agenda')
@Controller('admin/agenda')
export class AdminAgendaController {
  constructor(
    private readonly booking: BookingService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get()
  agenda(@TenantId() tenantId: string, @Query() q: AgendaQuery) {
    return this.booking.agenda(tenantId, q);
  }

  @Get('summary')
  summary(@TenantId() tenantId: string) {
    return this.booking.todaySummary(tenantId);
  }

  /** Historique de tous les rendez-vous (liste, filtres, totaux encaissés) */
  @Get('history')
  history(@TenantId() tenantId: string, @Query() q: AppointmentHistoryQuery) {
    return this.booking.history(tenantId, q);
  }

  /** Export de l'historique : CSV (défaut) ou PDF (`?format=pdf`) */
  @Get('history/export.csv')
  async exportHistory(@CurrentTenant() tenant: Tenant, @Query() q: AppointmentHistoryQuery, @Query('format') format: string | undefined, @Res({ passthrough: true }) res: Response) {
    return sendExport(res, await this.booking.exportHistoryCsv(tenant.id, q), parseFormat(format), 'rendez-vous', { shop: tenant.name });
  }

  @Get('appointments/:id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.booking.adminGet(tenantId, id);
  }

  @Post('appointments')
  create(@CurrentTenant() tenant: Tenant, @Body() dto: AdminCreateAppointmentDto) {
    return this.booking.adminCreate(tenant, dto);
  }

  /** Glisser-déposer d'un rendez-vous */
  @Patch('appointments/:id/move')
  move(@CurrentTenant() tenant: Tenant, @Param('id') id: string, @Body() dto: AdminMoveDto) {
    return this.booking.adminMove(tenant, id, dto);
  }

  @Post('appointments/:id/confirm')
  @HttpCode(200)
  confirm(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.booking.confirm(tenantId, id);
  }

  @Post('appointments/:id/decline')
  @HttpCode(200)
  decline(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AdminDeclineDto) {
    return this.booking.decline(tenantId, id, dto.reason);
  }

  @Post('appointments/:id/cancel')
  @HttpCode(200)
  cancel(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AdminCancelAppointmentDto) {
    return this.booking.adminCancel(tenantId, id, dto);
  }
  /** Remboursement manuel (geste commercial, échec du remboursement automatique…) */
  @Post('appointments/:id/refund')
  @HttpCode(200)
  refund(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AdminRefundAppointmentDto) {
    return this.booking.adminRefund(tenantId, id, dto.amountCents);
  }

  @Patch('appointments/:id/status')
  status(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AdminStatusDto) {
    return this.booking.setStatus(tenantId, id, dto.status, { collectedCents: dto.collectedCents, method: dto.method });
  }

  /** Correction du montant encaissé au salon (prestation déjà réalisée) */
  @Patch('appointments/:id/on-site-payment')
  onSitePayment(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: OnSitePaymentDto) {
    return this.booking.setOnSitePayment(tenantId, id, dto.collectedCents, dto.method);
  }

  @Patch('appointments/:id/notes')
  notes(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AppointmentNotesDto) {
    return this.booking.setNotes(tenantId, id, dto.adminNotes);
  }

  // Horaires hebdomadaires
  @Get('rules')
  rules(@TenantId() tenantId: string) {
    return this.availability.rules(tenantId);
  }

  @Put('rules')
  replaceRules(@TenantId() tenantId: string, @Body() dto: ReplaceRulesDto) {
    return this.availability.replaceRules(tenantId, dto.rules);
  }

  // Congés, plages bloquées, ouvertures exceptionnelles
  @Get('exceptions')
  exceptions(@TenantId() tenantId: string) {
    return this.availability.exceptions(tenantId);
  }

  @Post('exceptions')
  async createException(@TenantId() tenantId: string, @Body() dto: ExceptionDto) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    const created = await this.availability.createException(tenantId, { ...dto, startAt, endAt });
    const conflicts = dto.type === 'OPEN' ? [] : await this.availability.conflicts(tenantId, startAt, endAt);
    return { exception: created, conflicts };
  }

  /** Aperçu avant de poser un congé : rendez-vous déjà pris sur la période */
  @Get('conflicts')
  conflicts(@TenantId() tenantId: string, @Query('from') from: string, @Query('to') to: string) {
    return this.availability.conflicts(tenantId, new Date(from), new Date(to));
  }

  @Delete('exceptions/:id')
  removeException(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.availability.removeException(tenantId, id);
  }
}

// ─── Admin : prestations ────────────────────────────────────────────────────

@ApiTags('Admin · Prestations')
@Roles('ADMIN', 'STAFF')
@RequirePermission('agenda')
@Controller('admin/services')
export class AdminServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.services.listAdmin(tenantId);
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.services.getAdmin(tenantId, id);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: ServiceDto) {
    return this.services.create(tenantId, dto);
  }

  @Put('reorder')
  reorder(@TenantId() tenantId: string, @Body() dto: ReorderDto) {
    return this.services.reorder(tenantId, dto.ids);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateServiceDto) {
    return this.services.update(tenantId, id, dto);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.services.remove(tenantId, id);
  }
}
