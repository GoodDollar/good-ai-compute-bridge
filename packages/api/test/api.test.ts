import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { type ApiConfig } from '../src/config';
import { CreditLedger } from '../src/ledger';

const config: ApiConfig = {
  port: 0,
  corsOrigin: '*',
  rateGPerUsd: '100',
  antseedMode: 'mock',
  antseedBaseUrl: 'http://127.0.0.1:8377',
};

function makeApp() {
  return createApp({ config, ledger: new CreditLedger() });
}

describe('Good AI Compute Bridge API', () => {
  it('returns health and quotes G$ deposits into USD micro credits', async () => {
    const app = makeApp();

    await request(app).get('/health').expect(200).expect(({ body }) => {
      expect(body.ok).toBe(true);
      expect(body.antseedMode).toBe('mock');
    });

    await request(app).get('/quote?gAmount=250').expect(200).expect(({ body }) => {
      expect(body.rateGPerUsd).toBe('100');
      expect(body.usdMicros).toBe('2500000');
      expect(body.usd).toBe('2.5');
    });
  });

  it('locks, settles and refunds usage sessions without allowing overspend', async () => {
    const app = makeApp();

    await request(app).post('/credits/mock-deposit').send({ userId: 'alice', usdMicros: '5000000' }).expect(201);

    const created = await request(app)
      .post('/usage-sessions')
      .send({ userId: 'alice', estimatedUsdMicros: '2000000', metadata: { model: 'qwen' } })
      .expect(201);

    expect(created.body.credits.lockedMicros).toBe('2000000');
    expect(created.body.credits.balanceMicros).toBe('5000000');

    const sessionId = created.body.session.id;
    await request(app)
      .post(`/usage-sessions/${sessionId}/settle`)
      .send({ actualUsdMicros: '1250000' })
      .expect(200)
      .expect(({ body }) => {
        expect(body.session.status).toBe('settled');
        expect(body.credits.balanceMicros).toBe('3750000');
        expect(body.credits.lockedMicros).toBe('0');
      });

    await request(app)
      .post('/usage-sessions')
      .send({ userId: 'alice', estimatedUsdMicros: '4000000' })
      .expect(402);

    const refundable = await request(app)
      .post('/usage-sessions')
      .send({ userId: 'alice', estimatedUsdMicros: '1000000' })
      .expect(201);

    await request(app)
      .post(`/usage-sessions/${refundable.body.session.id}/refund`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.session.status).toBe('refunded');
        expect(body.credits.balanceMicros).toBe('3750000');
        expect(body.credits.lockedMicros).toBe('0');
      });
  });

  it('can meter a mock AntSeed call against credits', async () => {
    const app = makeApp();
    await request(app).post('/credits/mock-deposit').send({ userId: 'alice', usdMicros: '100000' }).expect(201);

    await request(app)
      .post('/antseed/call')
      .send({ userId: 'alice', prompt: 'hello G$ compute', model: 'qwen3-235b-instruct' })
      .expect(200)
      .expect(({ body }) => {
        expect(body.result.mode).toBe('mock');
        expect(body.session.status).toBe('settled');
        expect(BigInt(body.credits.balanceMicros)).toBeLessThan(100000n);
      });
  });
});
