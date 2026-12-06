import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { RequirePermission, Roles, TenantId } from '../../common/decorators';
import { DashboardRange, DashboardService } from './dashboard.service';

class DashboardQuery {
  @IsOptional() @IsIn(['7d', '30d', '90d', '12m']) range?: DashboardRange;
}

@ApiTags('Admin · Tableau de bord')
@Roles('ADMIN', 'STAFF')
@RequirePermission('reports')
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  overview(@TenantId() tenantId: string, @Query() q: DashboardQuery) {
    return this.dashboard.overview(tenantId, q.range ?? '30d');
  }

  /** À traiter (commandes, rendez-vous, avis, messages, stock) : compteurs légers pour les pastilles de menu */
  @Get('to-process')
  @RequirePermission('orders')
  toProcess(@TenantId() tenantId: string) {
    return this.dashboard.toProcess(tenantId);
  }

  @Get('activity')
  activity(@TenantId() tenantId: string) {
    return this.dashboard.activity(tenantId);
  }
}
