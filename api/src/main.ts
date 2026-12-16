import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  const configService = app.get(ConfigService);
  const nodeEnv = String(configService.get('NODE_ENV') || 'development').toLowerCase();
  const isProduction = nodeEnv === 'production';

  const express = app.getHttpAdapter().getInstance();
  express.disable('x-powered-by');

  // Required so req.secure / req.ip are correct behind a reverse proxy
  // (Vercel, Render, Railway, nginx, an ALB, ...).
  const trustProxy = configService.get('TRUST_PROXY');
  express.set(
    'trust proxy',
    trustProxy === undefined || trustProxy === ''
      ? 1
      : trustProxy === 'true'
        ? true
        : Number.isNaN(Number(trustProxy))
          ? String(trustProxy)
          : Number(trustProxy),
  );

  const allowedOrigins = String(configService.get('CORS_ORIGINS') || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const frontendUrl = String(configService.get('FRONTEND_URL') || '').trim();
  if (frontendUrl) allowedOrigins.push(frontendUrl);

  app.enableCors({
    origin: isProduction
      ? Array.from(new Set(allowedOrigins))
      : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Razorpay-Signature',
      'X-Razorpay-Event-Id',
    ],
    exposedHeaders: ['Content-Disposition'],
  });

  // Security headers + HTTPS enforcement. Microphone dictation requires a
  // secure context in Chrome/Edge, so plaintext production traffic is rejected.
  app.use((req: any, res: any, next: () => void) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const secure = Boolean(req.secure) || forwardedProto === 'https';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    if (isProduction && !secure) {
      if (req.method === 'GET' || req.method === 'HEAD') {
        const host = String(req.headers.host || '').split(',')[0].trim();
        return res.redirect(308, `https://${host}${req.originalUrl || req.url || '/'}`);
      }
      return res.status(403).json({
        statusCode: 403,
        message: 'HTTPS is required in production.',
      });
    }
    if (secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    return next();
  });

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  const port = configService.get<number>('PORT', 3001);
  await app.listen(port, '0.0.0.0');
  console.log(
    `\n🏛️  Advocate Desk API is RUNNING on: http://localhost:${port}/api/v1 (${nodeEnv})\n`,
  );
}
bootstrap();