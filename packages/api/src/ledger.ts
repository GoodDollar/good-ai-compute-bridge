import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type SessionStatus = 'locked' | 'settled' | 'refunded';

export interface UserCreditRecord {
  balanceMicros: string;
  lockedMicros: string;
}

export interface UsageSession {
  id: string;
  userId: string;
  estimatedUsdMicros: string;
  lockedUsdMicros: string;
  actualUsdMicros: string;
  status: SessionStatus;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerData {
  users: Record<string, UserCreditRecord>;
  sessions: Record<string, UsageSession>;
}

export class LedgerError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

const emptyLedger = (): LedgerData => ({ users: {}, sessions: {} });

export class CreditLedger {
  private data: LedgerData;

  constructor(private readonly filePath?: string) {
    this.data = filePath ? this.loadFromFile(filePath) : emptyLedger();
  }

  getUser(userId: string): UserCreditRecord {
    this.assertUserId(userId);
    const existing = this.data.users[userId];
    if (existing) return existing;
    const created: UserCreditRecord = { balanceMicros: '0', lockedMicros: '0' };
    this.data.users[userId] = created;
    this.persist();
    return created;
  }

  credit(userId: string, amountMicros: bigint): UserCreditRecord {
    this.assertPositive(amountMicros, 'Credit amount');
    const user = this.getUser(userId);
    user.balanceMicros = (BigInt(user.balanceMicros) + amountMicros).toString();
    this.persist();
    return { ...user };
  }

  createSession(userId: string, estimatedUsdMicros: bigint, metadata?: Record<string, unknown>): UsageSession {
    this.assertPositive(estimatedUsdMicros, 'Estimated usage');
    const user = this.getUser(userId);
    const balance = BigInt(user.balanceMicros);
    const locked = BigInt(user.lockedMicros);
    if (balance - locked < estimatedUsdMicros) {
      throw new LedgerError('Insufficient unlocked credits', 402);
    }

    const now = new Date().toISOString();
    const session: UsageSession = {
      id: randomUUID(),
      userId,
      estimatedUsdMicros: estimatedUsdMicros.toString(),
      lockedUsdMicros: estimatedUsdMicros.toString(),
      actualUsdMicros: '0',
      status: 'locked',
      metadata,
      createdAt: now,
      updatedAt: now,
    };

    user.lockedMicros = (locked + estimatedUsdMicros).toString();
    this.data.sessions[session.id] = session;
    this.persist();
    return { ...session };
  }

  settleSession(sessionId: string, actualUsdMicros: bigint): UsageSession {
    const session = this.requireLockedSession(sessionId);
    if (actualUsdMicros < 0n) throw new LedgerError('Actual usage must be non-negative');
    const locked = BigInt(session.lockedUsdMicros);
    if (actualUsdMicros > locked) throw new LedgerError('Actual usage exceeds locked amount');

    const user = this.getUser(session.userId);
    user.lockedMicros = (BigInt(user.lockedMicros) - locked).toString();
    user.balanceMicros = (BigInt(user.balanceMicros) - actualUsdMicros).toString();

    session.actualUsdMicros = actualUsdMicros.toString();
    session.lockedUsdMicros = '0';
    session.status = 'settled';
    session.updatedAt = new Date().toISOString();
    this.persist();
    return { ...session };
  }

  refundSession(sessionId: string): UsageSession {
    const session = this.requireLockedSession(sessionId);
    const locked = BigInt(session.lockedUsdMicros);
    const user = this.getUser(session.userId);
    user.lockedMicros = (BigInt(user.lockedMicros) - locked).toString();

    session.lockedUsdMicros = '0';
    session.status = 'refunded';
    session.updatedAt = new Date().toISOString();
    this.persist();
    return { ...session };
  }

  getSession(sessionId: string): UsageSession | undefined {
    const session = this.data.sessions[sessionId];
    return session ? { ...session } : undefined;
  }

  snapshot(): LedgerData {
    return JSON.parse(JSON.stringify(this.data)) as LedgerData;
  }

  private requireLockedSession(sessionId: string): UsageSession {
    const session = this.data.sessions[sessionId];
    if (!session) throw new LedgerError('Usage session not found', 404);
    if (session.status !== 'locked') throw new LedgerError(`Usage session is already ${session.status}`);
    return session;
  }

  private assertUserId(userId: string): void {
    if (!userId || userId.length > 128) throw new LedgerError('Invalid userId');
  }

  private assertPositive(value: bigint, label: string): void {
    if (value <= 0n) throw new LedgerError(`${label} must be greater than zero`);
  }

  private loadFromFile(filePath: string): LedgerData {
    if (!fs.existsSync(filePath)) return emptyLedger();
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as LedgerData;
  }

  private persist(): void {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(this.data, null, 2)}\n`);
  }
}
