import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(4000),
  API_URL: Joi.string().uri().default('http://localhost:4000'),
  WEB_URL: Joi.string().uri().default('http://localhost:3000'),
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
  TRUST_PROXY_HOPS: Joi.number().integer().min(0).max(5).default(1),
  DEFAULT_TENANT_SLUG: Joi.string().default('dasma'),

  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  REFRESH_TTL_DAYS: Joi.number().default(30),
  COOKIE_DOMAIN: Joi.string().allow('').default(''),
  // Absent : cookie « Secure » (HTTPS) en production, non sécurisé en développement local
  COOKIE_SECURE: Joi.boolean(),
  GOOGLE_CLIENT_ID: Joi.string().allow('').default(''),
  // « Se connecter avec Apple » : Services ID créé sur developer.apple.com (ex. fr.lessoinsdasma.web). Vide : bouton masqué.
  APPLE_CLIENT_ID: Joi.string().allow('').default(''),

  STRIPE_SECRET_KEY: Joi.string().allow('').default(''),
  STRIPE_PUBLISHABLE_KEY: Joi.string().allow('').default(''),
  STRIPE_WEBHOOK_SECRET: Joi.string().allow('').default(''),

  MAIL_PROVIDER: Joi.string().valid('smtp', 'resend', 'log').default('log'),
  MAIL_FROM: Joi.string().default('Les Soins Dasma <no-reply@example.com>'),
  SMTP_HOST: Joi.string().allow('').default('localhost'),
  SMTP_PORT: Joi.number().default(1025),
  SMTP_USER: Joi.string().allow('').default(''),
  SMTP_PASS: Joi.string().allow('').default(''),
  SMTP_SECURE: Joi.boolean().default(false),
  RESEND_API_KEY: Joi.string().allow('').default(''),

  VAPID_PUBLIC_KEY: Joi.string().allow('').default(''),
  VAPID_PRIVATE_KEY: Joi.string().allow('').default(''),
  VAPID_SUBJECT: Joi.string().default('mailto:contact@example.com'),

  PAYMENT_SIMULATION: Joi.boolean().truthy('true').falsy('false').default(false),
  STORAGE_DRIVER: Joi.string().valid('local', 's3').default('local'),
  S3_ENDPOINT: Joi.string().allow('').default(''),
  S3_REGION: Joi.string().default('auto'),
  S3_BUCKET: Joi.string().allow('').default(''),
  S3_ACCESS_KEY_ID: Joi.string().allow('').default(''),
  S3_SECRET_ACCESS_KEY: Joi.string().allow('').default(''),
  S3_PUBLIC_URL: Joi.string().allow('').default(''),

  REMOVE_BG_API_KEY: Joi.string().allow('').default(''),
}).unknown(true);
