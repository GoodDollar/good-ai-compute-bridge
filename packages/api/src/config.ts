import dotenv from 'dotenv';

dotenv.config();

export type AntSeedMode = 'mock' | 'proxy';

export interface ApiConfig {
  port: number;
  corsOrigin: string;
  rateGPerUsd: string;
  antseedMode: AntSeedMode;
  antseedBaseUrl: string;
  ledgerFile?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const mode = env.ANTSEED_MODE === 'proxy' ? 'proxy' : 'mock';
  return {
    port: Number(env.PORT ?? 3001),
    corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:5173',
    rateGPerUsd: env.RATE_G_PER_USD ?? '100',
    antseedMode: mode,
    antseedBaseUrl: env.ANTSEED_BASE_URL ?? 'http://127.0.0.1:8377',
    ledgerFile: env.LEDGER_FILE || undefined,
  };
}
