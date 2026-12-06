import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/** Traduit les erreurs Prisma en réponses HTTP lisibles par le front. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Prisma');

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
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
        this.logger.error(exception.message, exception.stack);
        return res.status(500).json({ statusCode: 500, error: 'Internal Server Error', message: 'Erreur de base de données' });
    }
  }
}
