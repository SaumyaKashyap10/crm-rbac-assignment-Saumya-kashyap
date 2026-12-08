const FORBIDDEN_PLACEHOLDER_SECRETS = new Set([
  'dev-secret-change-in-prod',
  'secret',
  'changeme',
  'replace-with-a-strong-random-secret-at-least-32-chars',
]);

export interface ValidatedEnvConfig {
  NODE_ENV: string;
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CORS_ORIGIN: string;
}

export function validateEnv(
  config: Record<string, unknown>,
): ValidatedEnvConfig {
  const nodeEnv =
    typeof config.NODE_ENV === 'string' && config.NODE_ENV.trim()
      ? config.NODE_ENV.trim()
      : 'development';

  const databaseUrl =
    typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL.trim() : '';
  if (
    !databaseUrl ||
    (!databaseUrl.startsWith('postgresql://') &&
      !databaseUrl.startsWith('postgres://'))
  ) {
    throw new Error(
      'Configuration error: DATABASE_URL must be a valid PostgreSQL connection URL',
    );
  }

  const jwtSecret =
    typeof config.JWT_SECRET === 'string' ? config.JWT_SECRET.trim() : '';
  if (!jwtSecret) {
    throw new Error(
      'Configuration error: JWT_SECRET environment variable is required',
    );
  }
  if (FORBIDDEN_PLACEHOLDER_SECRETS.has(jwtSecret.toLowerCase())) {
    throw new Error(
      'Configuration error: JWT_SECRET cannot use an insecure placeholder value',
    );
  }
  const minSecretLength = nodeEnv === 'production' ? 32 : 16;
  if (jwtSecret.length < minSecretLength) {
    throw new Error(
      `Configuration error: JWT_SECRET must be at least ${minSecretLength} characters long`,
    );
  }

  const jwtExpiresIn =
    typeof config.JWT_EXPIRES_IN === 'string' && config.JWT_EXPIRES_IN.trim()
      ? config.JWT_EXPIRES_IN.trim()
      : '1d';

  const rawPort = config.PORT !== undefined ? Number(config.PORT) : 3001;
  if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
    throw new Error(
      'Configuration error: PORT must be a valid integer between 1 and 65535',
    );
  }

  const corsOrigin =
    typeof config.CORS_ORIGIN === 'string' && config.CORS_ORIGIN.trim()
      ? config.CORS_ORIGIN.trim()
      : 'http://localhost:5173';

  return {
    NODE_ENV: nodeEnv,
    PORT: rawPort,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: jwtExpiresIn,
    CORS_ORIGIN: corsOrigin,
  };
}
