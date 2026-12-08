import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody : nécessaire pour vérifier la signature des webhooks Stripe
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const logger = new Logger('Bootstrap');
  const isProd = process.env.NODE_ENV === 'production';

  // Nombre de relais devant l'API (vraie IP du visiteur pour les limites de débit et le journal de connexions).
  // Site Vercel → API Render : 2 relais (Vercel puis le répartiteur Render). Accès direct à l'API : 1.
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 1);
  app.set('trust proxy', Number.isInteger(hops) && hops >= 0 ? hops : 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })); // les photos sont affichées depuis le site
  app.use(cookieParser());

  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  // https://exemple.fr et https://www.exemple.fr sont toujours acceptés ensemble
  for (const o of [...origins]) {
    try {
      const u = new URL(o);
      if (u.hostname === 'localhost' || /^[\d.]+$/.test(u.hostname)) continue;
      const alt = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
      if (u.hostname.split('.').length <= 2 || u.hostname.startsWith('www.')) origins.push(`${u.protocol}//${alt}${u.port ? `:${u.port}` : ''}`);
    } catch {
      /* origine invalide ignorée */
    }
  }
  app.enableCors({
    origin: (origin, cb) => cb(null, !origin || origins.includes('*') || origins.includes(origin)),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant', 'X-Cart-Token', 'X-Client', 'X-Locale', 'Accept-Language'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: false } }));

  // Photos hébergées localement (en production : stockage S3 / R2)
  if ((process.env.STORAGE_DRIVER ?? 'local') === 'local') {
    app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads', maxAge: '30d', immutable: true });
  }

  if (!isProd || process.env.ENABLE_DOCS === 'true') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Les Soins Dasma — API')
        .setDescription('Boutique, rendez-vous, administration et plateforme multi-boutiques. En-tête X-Tenant (slug) sur chaque requête.')
        .setVersion('1.0')
        .addBearerAuth()
        
        .addGlobalParameters({ name: 'X-Tenant', in: 'header', required: false })
        .build(),
    );
    SwaggerModule.setup('docs', app, doc);
  }

  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  logger.log(`API prête sur le port ${port}${isProd ? '' : ` — documentation : http://localhost:${port}/docs`}`);
}

void bootstrap();
