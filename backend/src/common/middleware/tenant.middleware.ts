import { Injectable, NestMiddleware, NotFoundException, ForbiddenException } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { TenantsService } from '../../modules/tenants/tenants.service';
import type { AppRequest } from '../types';

/**
 * Résout la boutique de chaque requête, dans l'ordre :
 *  1. en-tête X-Tenant (slug) — utilisé par le front Next.js et l'app mobile ;
 *  2. domaine (Host / X-Forwarded-Host) déclaré dans TenantDomain ;
 *  3. boutique par défaut (DEFAULT_TENANT_SLUG).
 * Les routes /platform, /health et /webhooks n'en ont pas besoin.
 */
@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly tenants: TenantsService) {}

  async use(req: AppRequest, _res: Response, next: NextFunction) {
    const path = req.originalUrl ?? req.url;
    if (/^\/(api\/)?(health|webhooks|docs|uploads)/.test(path)) return next();

    const slug = (req.headers['x-tenant'] as string | undefined)?.trim().toLowerCase();
    const host = ((req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host ?? '')
      .split(',')[0]
      .split(':')[0]
      .trim()
      .toLowerCase();

    const tenant = await this.tenants.resolve({ slug, host });
    if (!tenant) {
      if (/^\/(api\/)?platform/.test(path)) return next();
      throw new NotFoundException('Boutique introuvable');
    }
    if (tenant.status === 'SUSPENDED' && !/^\/(api\/)?platform/.test(path)) {
      throw new ForbiddenException('Cette boutique est momentanément indisponible');
    }
    req.tenant = tenant;
    next();
  }
}
