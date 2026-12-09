import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Tenant } from '@prisma/client';
import { CurrentTenant, CurrentUser, RequirePermission, Roles, TenantId } from '../../common/decorators';
import { parseFormat, sendExport } from '../../common/utils/export-file';
import { SavedAddressDto } from '../../common/dto/address.dto';
import type { AuthUser } from '../../common/types';
import { AccountService } from './account.service';
import { AdminUsersService } from './admin-users.service';
import { CustomerNotesDto, CustomerQuery, DeleteAccountDto, InviteStaffDto, NotificationPrefsDto, UpdateProfileDto, UpdateStaffDto } from './users.dto';

// ─── Espace cliente ─────────────────────────────────────────────────────────

@ApiTags('Compte')
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('overview')
  overview(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.account.overview(tenantId, user.id);
  }

  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.account.profile(user.id);
  }

  @Patch('profile')
  updateProfile(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.account.updateProfile(tenantId, user.id, dto);
  }

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.account.preferences(user.id);
  }

  @Put('preferences')
  updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: NotificationPrefsDto) {
    return this.account.updatePreferences(user.id, dto);
  }

  // Adresses
  @Get('addresses')
  addresses(@TenantId() tenantId: string, @CurrentUser() user: AuthUser) {
    return this.account.addresses(tenantId, user.id);
  }

  @Post('addresses')
  createAddress(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: SavedAddressDto) {
    return this.account.createAddress(tenantId, user.id, dto);
  }

  @Put('addresses/:id')
  updateAddress(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SavedAddressDto) {
    return this.account.updateAddress(tenantId, user.id, id, dto);
  }

  @Post('addresses/:id/default/:kind')
  @HttpCode(200)
  setDefault(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Param('kind') kind: string) {
    return this.account.setDefaultAddress(tenantId, user.id, id, kind === 'billing' ? 'billing' : 'shipping');
  }

  @Delete('addresses/:id')
  removeAddress(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.account.removeAddress(tenantId, user.id, id);
  }

  // RGPD
  @Get('export')
  async export(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const data = await this.account.exportData(tenantId, user.id);
    res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="mes-donnees.json"', 'Cache-Control': 'private, no-store' });
    res.send(JSON.stringify(data, null, 2));
  }

  @Post('delete')
  @HttpCode(200)
  delete(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: DeleteAccountDto) {
    return this.account.deleteAccount(tenantId, user.id, dto.password);
  }
}

// ─── Admin : clientes ───────────────────────────────────────────────────────

@ApiTags('Admin · Clientes')
@Roles('ADMIN', 'STAFF')
@RequirePermission('customers')
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query() q: CustomerQuery) {
    return this.users.listCustomers(tenantId, q);
  }

  /** Export des clientes : CSV (défaut) ou PDF (`?format=pdf`) */
  @Get('export')
  async export(@CurrentTenant() tenant: Tenant, @Query() q: CustomerQuery, @Query('format') format: string | undefined, @Res({ passthrough: true }) res: Response) {
    return sendExport(res, await this.users.exportCustomers(tenant.id, q), parseFormat(format), 'clientes', { shop: tenant.name });
  }

  @Get(':id')
  get(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.users.getCustomer(tenantId, id);
  }

  @Patch(':id/notes')
  notes(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: CustomerNotesDto) {
    return this.users.setNotes(tenantId, id, dto.adminNotes);
  }
}

// ─── Admin : équipe ─────────────────────────────────────────────────────────

@ApiTags('Admin · Équipe')
@Roles('ADMIN')
@Controller('admin/team')
export class AdminTeamController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.users.listTeam(tenantId);
  }

  @Get('permissions')
  permissions() {
    return this.users.permissions();
  }

  @Post('invite')
  invite(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Body() dto: InviteStaffDto) {
    return this.users.invite(tenantId, dto, user.id);
  }

  @Patch(':id')
  update(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateStaffDto) {
    return this.users.updateStaff(tenantId, user.id, id, dto);
  }

  @Post(':id/resend-invitation')
  @HttpCode(200)
  resend(@TenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.resendInvitation(tenantId, id, user.id);
  }
}
