import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { DB_UNAVAILABLE_MESSAGE, isTransientDbCode } from './db-availability';

type PrismaFailure =
  | Prisma.PrismaClientKnownRequestError
  | Prisma.PrismaClientInitializationError
  | Prisma.PrismaClientUnknownRequestError
  | Prisma.PrismaClientRustPanicError;

/** Traduit les erreurs Prisma en réponses HTTP lisibles par le front. */
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientInitializationError, Prisma.PrismaClientUnknownRequestError, Prisma.PrismaClientRustPanicError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Prisma');

  catch(exception: PrismaFailure, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': {
          const target = (exception.meta?.target as string[] | undefined)?.join(', ');
          return res.status(HttpStatus.CONFLICT).json({
            statusCode: 409,
            error: 'Conflict',
            message: `Cette valeur existe déjà${target ? ` (${target})` : ''}`,
            fields: exception.meta?.target,
          });
        }
        case 'P2025':
          return res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, error: 'Not Found', message: 'Élément introuvable' });
        case 'P2003':
          return res.status(HttpStatus.CONFLICT).json({
            statusCode: 409,
            error: 'Conflict',
            message: 'Élément lié à d’autres données : suppression impossible',
          });
        default:
          if (!isTransientDbCode(exception.code)) {
            this.logger.error(`${exception.code} ${exception.message}`, exception.stack);
            return res.status(500).json({ statusCode: 500, error: 'Internal Server Error', message: 'Erreur de base de données' });
          }
      }
    }
    // Base injoignable, en veille, saturée ou quota de l'hébergeur atteint : erreur passagère, le site réessaie
    this.logger.error(`Base de données indisponible : ${exception.message.split('\n').pop()}`);
    return res.status(HttpStatus.SERVICE_UNAVAILABLE).setHeader('Retry-After', '30').json({ statusCode: 503, error: 'Service Unavailable', message: DB_UNAVAILABLE_MESSAGE });
  }
}
