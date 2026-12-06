import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import { IS_PUBLIC_KEY, PERMISSION_KEY, ROLES_KEY } from '../decorators';
import type { AppRequest, AuthUser } from '../types';

export interface AccessTokenPayload {
  sub: string;
  tid: string | null;
  role: Role;
  perms: string[];
  email: string;
  typ: 'access';
}

/**
 * Garde globale :
 *  1. lit le jeton d'accès (Authorization: Bearer …) ;
 *  2. vérifie qu'il appartient bien à la boutique de la requête (isolation multi-boutiques) ;
 *  3. applique @Roles() et @RequirePermission().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);

    const token = this.extractToken(req);
    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
        if (payload.typ !== 'access') throw new Error('bad type');
        const user: AuthUser = {
          id: payload.sub,
          tenantId: payload.tid,
          role: payload.role,
          permissions: payload.perms ?? [],
          email: payload.email,
        };
        const crossTenant = req.tenant && user.role !== 'SUPER_ADMIN' && user.tenantId !== req.tenant.id;
        if (!crossTenant) req.user = user;
        else if (!isPublic) throw new ForbiddenException('Ce compte appartient à une autre boutique');
      } catch (e) {
        if (e instanceof ForbiddenException) throw e;
        if (!isPublic) throw new UnauthorizedException('Session expirée');
      }
    }

    if (isPublic) return true;
    if (!req.user) throw new UnauthorizedException('Connexion requise');

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    if (roles?.length && req.user.role !== 'SUPER_ADMIN' && !roles.includes(req.user.role)) {
      throw new ForbiddenException('Accès refusé');
    }

    const permission = this.reflector.getAllAndOverride<string>(PERMISSION_KEY, targets);
    if (permission && req.user.role === 'STAFF' && !req.user.permissions.includes(permission)) {
      throw new ForbiddenException(`Droit « ${permission} » requis`);
    }
    if (permission && req.user.role === 'CUSTOMER') throw new ForbiddenException('Accès refusé');

    return true;
  }

  private extractToken(req: AppRequest): string | undefined {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    return undefined;
  }
}
