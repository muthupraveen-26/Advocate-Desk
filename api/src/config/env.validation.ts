/**
 * Production environment validation.
 *
 * This runs before Nest boots, so a misconfigured production deployment fails
 * fast instead of silently running with development defaults. Error messages
 * only name the variable that needs attention — they never include values.
 */

type RawEnv = Record<string, string | undefined>;

const DEV_JWT_SECRET = 'advocate_desk_jwt_secret_change_in_production_2024';
const DEV_REFRESH_SECRET = 'advocate_desk_refresh_secret_change_in_production_2024';

function value(env: RawEnv, name: string): string {
  return String(env[name] ?? '').trim();
}

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function isProduction(env: RawEnv): boolean {
  return value(env, 'NODE_ENV').toLowerCase() === 'production';
}

export function validateEnvironment(config: RawEnv): RawEnv {
  const errors: string[] = [];
  const warnings: string[] = [];
  const production = isProduction(config);

  const requiredInProduction = [
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'FRONTEND_URL',
    'REDIS_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM_EMAIL',
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
  ];

  if (production) {
    for (const name of requiredInProduction) {
      if (!value(config, name)) errors.push(`${name} is required when NODE_ENV=production.`);
    }

    if (value(config, 'JWT_SECRET') === DEV_JWT_SECRET) {
      errors.push('JWT_SECRET still uses the development placeholder. Generate a 64+ character random secret.');
    }
    if (value(config, 'JWT_REFRESH_SECRET') === DEV_REFRESH_SECRET) {
      errors.push(
        'JWT_REFRESH_SECRET still uses the development placeholder. Generate a separate 64+ character random secret.',
      );
    }

    const frontendUrl = value(config, 'FRONTEND_URL');
    if (frontendUrl && !isHttps(frontendUrl)) {
      errors.push('FRONTEND_URL must use https:// in production.');
    }

    const redisUrl = value(config, 'REDIS_URL');
    if (redisUrl && !/^rediss?:\/\//i.test(redisUrl)) {
      errors.push('REDIS_URL must start with redis:// or rediss:// (TLS).');
    }
    if (redisUrl && /^redis:\/\//i.test(redisUrl)) {
      warnings.push(
        'REDIS_URL does not use TLS (rediss://). Use the TLS endpoint supplied by your hosting provider where available.',
      );
    }
  }

  // Razorpay mode/key consistency is checked in development too so a live key
  // can never be used accidentally with RAZORPAY_MODE=test (or vice versa).
  const razorpayMode = (value(config, 'RAZORPAY_MODE') || 'test').toLowerCase();
  const razorpayKeyId = value(config, 'RAZORPAY_KEY_ID');
  if (razorpayMode !== 'test' && razorpayMode !== 'live') {
    errors.push('RAZORPAY_MODE must be either "test" or "live".');
  }
  if (razorpayKeyId) {
    if (razorpayMode === 'live' && !razorpayKeyId.startsWith('rzp_live_')) {
      errors.push('RAZORPAY_MODE=live requires a live RAZORPAY_KEY_ID (rzp_live_...).');
    }
    if (razorpayMode === 'test' && razorpayKeyId.startsWith('rzp_live_')) {
      errors.push(
        'RAZORPAY_MODE=test cannot be used with a live RAZORPAY_KEY_ID. Set RAZORPAY_MODE=live only after live KYC is approved.',
      );
    }
  }
  if (production && razorpayMode !== 'live') {
    errors.push('RAZORPAY_MODE must be "live" in production so real, verifiable payments are collected.');
  }
  if (production && razorpayKeyId && !razorpayKeyId.startsWith('rzp_live_')) {
    // No test keys in production, even if someone later loosens the mode check.
    errors.push('Production payments require live Razorpay keys (rzp_live_...). Test keys are blocked.');
  }

  if (production && value(config, 'ADMIN_EMAILS')) {
    warnings.push(
      'ADMIN_EMAILS is set but is ignored. Administrator access is verified from the database role/permissions; use the one-time bootstrap command and the Admin Portal.',
    );
  }

  if (production && !value(config, 'ADMIN_BOOTSTRAP_DISABLED')) {
    warnings.push(
      'ADMIN_BOOTSTRAP_DISABLED is not true. Set it to true after the first SUPER_ADMIN exists so the CLI bootstrap cannot be re-run.',
    );
  }

  const smtpPort = Number(value(config, 'SMTP_PORT') || 0);
  if (value(config, 'SMTP_PORT') && (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)) {
    errors.push('SMTP_PORT must be a valid TCP port number.');
  }

  const speechProvider = (value(config, 'SPEECH_PROVIDER') || 'browser-web-speech').toLowerCase();
  if (!['browser-web-speech', 'disabled'].includes(speechProvider)) {
    warnings.push(
      `SPEECH_PROVIDER="${speechProvider}" is not implemented. Dictation will report browser Web Speech availability only.`,
    );
  }

  for (const warning of warnings) {
    // Config validation runs before the Nest logger is available.
    // eslint-disable-next-line no-console
    console.warn(`[env] WARNING: ${warning}`);
  }

  if (errors.length) {
    throw new Error(
      `Invalid production environment configuration:\n- ${errors.join('\n- ')}\n` +
        'Fix the variables above (values are never printed). See api/.env.example and docs/deployment/production-deployment.md.',
    );
  }

  return config;
}