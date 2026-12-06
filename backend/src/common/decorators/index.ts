import { createParamDecorator, ExecutionContext, SetMetadata, BadRequestException } from '@nestjs/common';
import type { Role } from '@prisma/client';
import type { AppRequest, AuthUser, StaffPermission } from '../types';

export const IS_PUBLIC_KEY = 'isPublic';
/** Route accessible sans connexion (l'utilisateur est tout de même chargé si un jeton valide est fourni) */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const PERMISSION_KEY = 'permission';
/** Permission requise pour une collaboratrice (STAFF). ADMIN et SUPER_ADMIN passent toujours. */
export const RequirePermission = (permission: StaffPermission) => SetMetadata(PERMISSION_KEY, permission);

export const NO_TENANT_KEY = 'noTenant';
/** Route de plateforme qui ne dépend d'aucune boutique */
export const NoTenant = () => SetMetadata(NO_TENANT_KEY, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => {
  return ctx.switchToHttp().getRequest<AppRequest>().user;
});

export const TenantId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.tenant) throw new BadRequestException('Boutique introuvable (en-tête X-Tenant manquant ?)');
  return req.tenant.id;
});

export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.tenant) throw new BadRequestException('Boutique introuvable');
  return req.tenant;
});

/** Langue demandée : ?lang=en, en-tête X-Locale, Accept-Language, puis langue de la boutique */
export const Locale = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  const supported = req.tenant?.locales ?? ['fr', 'en'];
  const candidates = [
    req.query?.lang as string | undefined,
    req.headers['x-locale'] as string | undefined,
    (req.headers['accept-language'] as string | undefined)?.slice(0, 2),
  ];
  for (const c of candidates) if (c && supported.includes(c)) return c;
  return req.tenant?.defaultLocale ?? 'fr';
});

export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  const fwd = req.headers['x-forwarded-for'];
  return (Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0])?.trim() || req.ip;
});
