import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { callAntSeed, estimateMockCostMicros, type AntSeedCallBody } from './antseed';
import type { ApiConfig } from './config';
import { CreditLedger, LedgerError } from './ledger';
import { formatUsd, parseUsdMicros, quoteGToUsdMicros } from './money';

interface AppDeps {
  config: ApiConfig;
  ledger?: CreditLedger;
}

function asyncHandler(fn: (req: Request, res: Response) => Promise<void> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new LedgerError(`${field} is required`);
  }
  return value.trim();
}

function metadataFrom(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new LedgerError('metadata must be an object');
  }
  return value as Record<string, unknown>;
}

export function createApp({ config, ledger = new CreditLedger(config.ledgerFile) }: AppDeps) {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'good-ai-compute-bridge-api', antseedMode: config.antseedMode });
  });

  app.get('/quote', (req, res, next) => {
    try {
      const gAmount = requireString(req.query.gAmount, 'gAmount');
      const usdMicros = quoteGToUsdMicros(gAmount, config.rateGPerUsd);
      res.json({
        gAmount,
        rateGPerUsd: config.rateGPerUsd,
        usdMicros: usdMicros.toString(),
        usd: formatUsd(usdMicros),
        note: 'Quote mirrors AntSeedCreditVault: credits = G$ amount / (G$ per USD), in USD micro-units.',
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/credits/:userId', (req, res) => {
    res.json({ userId: req.params.userId, credits: ledger.getUser(req.params.userId) });
  });

  app.post('/credits/mock-deposit', (req, res, next) => {
    try {
      const userId = requireString(req.body.userId, 'userId');
      const usdMicros = parseUsdMicros(req.body.usdMicros);
      const credits = ledger.credit(userId, usdMicros);
      res.status(201).json({ userId, credits });
    } catch (error) {
      next(error);
    }
  });

  app.post('/usage-sessions', (req, res, next) => {
    try {
      const userId = requireString(req.body.userId, 'userId');
      const estimatedUsdMicros = parseUsdMicros(req.body.estimatedUsdMicros);
      const session = ledger.createSession(userId, estimatedUsdMicros, metadataFrom(req.body.metadata));
      res.status(201).json({ session, credits: ledger.getUser(userId) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/usage-sessions/:id', (req, res, next) => {
    try {
      const session = ledger.getSession(req.params.id);
      if (!session) throw new LedgerError('Usage session not found', 404);
      res.json({ session });
    } catch (error) {
      next(error);
    }
  });

  app.post('/usage-sessions/:id/settle', (req, res, next) => {
    try {
      const actualUsdMicros = parseUsdMicros(req.body.actualUsdMicros);
      const session = ledger.settleSession(req.params.id, actualUsdMicros);
      res.json({ session, credits: ledger.getUser(session.userId) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/usage-sessions/:id/refund', (req, res, next) => {
    try {
      const session = ledger.refundSession(req.params.id);
      res.json({ session, credits: ledger.getUser(session.userId) });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    '/antseed/mock',
    asyncHandler(async (req, res) => {
      const body = req.body as AntSeedCallBody & { userId?: string };
      const result = await callAntSeed(body, { ...config, antseedMode: 'mock' });
      res.json(result);
    }),
  );

  app.post(
    '/antseed/call',
    asyncHandler(async (req, res) => {
      const body = req.body as AntSeedCallBody & { userId?: string };
      const userId = typeof body.userId === 'string' ? body.userId : undefined;
      const estimatedUsdMicros = estimateMockCostMicros(body);
      const session = userId
        ? ledger.createSession(userId, estimatedUsdMicros, { kind: 'antseed-call', model: body.model })
        : undefined;

      try {
        const result = await callAntSeed(body, config);
        const settled = session ? ledger.settleSession(session.id, BigInt(result.estimatedUsdMicros)) : undefined;
        res.json({ result, session: settled, credits: userId ? ledger.getUser(userId) : undefined });
      } catch (error) {
        if (session) ledger.refundSession(session.id);
        throw error;
      }
    }),
  );

  app.get('/debug/ledger', (_req, res) => {
    res.json(ledger.snapshot());
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err instanceof LedgerError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(statusCode).json({ error: message });
  });

  return app;
}
