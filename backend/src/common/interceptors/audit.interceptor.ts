import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import type { AppRequest } from '../types';

const SENSITIVE = /password|secret|token|code/i;

function scrub(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([k, v]) => [k, SENSITIVE.test(k) ? '***' : v]),
  );
}

/** Journal d'activité : enregistre chaque modification faite depuis l'admin ou la console plateforme. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isAdminRoute = /^\/(api\/)?(admin|platform)\//.test(req.originalUrl ?? '');
    if (!isMutation || !isAdminRoute || !req.user) return next.handle();

    return next.handle().pipe(
      tap({
        next: (result) => {
          const segments = (req.route?.path as string | undefined)?.split('/').filter(Boolean) ?? [];
          const entity = segments.find((s) => !s.startsWith(':') && s !== 'api' && s !== 'admin' && s !== 'platform');
          const entityId = (req.params?.id as string | undefined) ?? (result as { id?: string } | undefined)?.id;
          this.prisma.auditLog
            .create({
              data: {
                tenantId: req.tenant?.id ?? null,
                userId: req.user!.id,
                action: `${req.method} ${req.route?.path ?? req.originalUrl}`,
                entity,
                entityId,
                data: (scrub(req.body) ?? {}) as object,
                ip: req.ip,
              },
            })
            .catch(() => undefined);
        },
      }),
    );
  }
}
