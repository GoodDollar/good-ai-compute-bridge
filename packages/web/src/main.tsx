import React, { FormEvent, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const apiBase = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

interface QuoteResponse {
  gAmount: string;
  rateGPerUsd: string;
  usdMicros: string;
  usd: string;
  note: string;
}

interface CreditsResponse {
  userId: string;
  credits: {
    balanceMicros: string;
    lockedMicros: string;
  };
}

function usdFromMicros(micros: string): string {
  const value = BigInt(micros || '0');
  const whole = value / 1_000_000n;
  const fraction = String(value % 1_000_000n).padStart(6, '0').replace(/0+$/, '');
  return fraction ? `$${whole}.${fraction}` : `$${whole}`;
}

function App() {
  const [userId, setUserId] = useState('demo-user');
  const [gAmount, setGAmount] = useState('250');
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [credits, setCredits] = useState<CreditsResponse['credits'] | null>(null);
  const [prompt, setPrompt] = useState('Explain universal basic income in one sentence.');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const availableCredits = useMemo(() => {
    if (!credits) return '$0';
    return usdFromMicros((BigInt(credits.balanceMicros) - BigInt(credits.lockedMicros)).toString());
  }, [credits]);

  async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${apiBase}${path}`, {
      headers: { 'content-type': 'application/json' },
      ...init,
    });
    const data = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(data.error ?? `Request failed: ${response.status}`);
    return data;
  }

  async function onQuote(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      setQuote(await fetchJson<QuoteResponse>(`/quote?gAmount=${encodeURIComponent(gAmount)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quote failed');
    } finally {
      setLoading(false);
    }
  }

  async function onMockDeposit() {
    if (!quote) return;
    setError('');
    setLoading(true);
    try {
      const result = await fetchJson<CreditsResponse>('/credits/mock-deposit', {
        method: 'POST',
        body: JSON.stringify({ userId, usdMicros: quote.usdMicros }),
      });
      setCredits(result.credits);
      setOutput(`Credited ${usdFromMicros(quote.usdMicros)} of non-withdrawable compute credits to ${userId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deposit simulation failed');
    } finally {
      setLoading(false);
    }
  }

  async function onCallAntSeed() {
    setError('');
    setLoading(true);
    try {
      const result = await fetchJson<{
        result: { completion: { choices?: Array<{ message?: { content?: string } }> }; estimatedUsdMicros: string };
        credits?: CreditsResponse['credits'];
      }>('/antseed/call', {
        method: 'POST',
        body: JSON.stringify({ userId, prompt, model: 'qwen3-235b-instruct' }),
      });
      if (result.credits) setCredits(result.credits);
      const message = result.result.completion.choices?.[0]?.message?.content ?? JSON.stringify(result.result.completion);
      setOutput(`${message}\n\nCharged ${usdFromMicros(result.result.estimatedUsdMicros)} compute credits.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AntSeed call failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">GoodDollar × AntSeed</p>
          <h1>Turn bridged G$ into AI compute credits</h1>
          <p>
            Users deposit G$ into <strong>AntSeedCreditVault</strong> on Base/GoodDollar L2 and receive
            non-withdrawable USD-micro credits. The backend meters usage and pays AntSeed from a USDC
            treasury via the local buyer proxy.
          </p>
        </div>
        <div className="card stats">
          <span>Available</span>
          <strong>{availableCredits}</strong>
          <small>for {userId}</small>
        </div>
      </section>

      <section className="grid">
        <form className="card" onSubmit={onQuote}>
          <h2>1. Quote a G$ deposit</h2>
          <label>
            User ID
            <input value={userId} onChange={(event) => setUserId(event.target.value)} />
          </label>
          <label>
            G$ amount
            <input value={gAmount} onChange={(event) => setGAmount(event.target.value)} inputMode="decimal" />
          </label>
          <button disabled={loading}>Get quote</button>
          {quote && (
            <div className="result">
              <strong>{quote.gAmount} G$ → {usdFromMicros(quote.usdMicros)}</strong>
              <small>Rate: {quote.rateGPerUsd} G$ / USD</small>
              <button type="button" onClick={onMockDeposit} disabled={loading}>
                Simulate backend credit
              </button>
            </div>
          )}
        </form>

        <div className="card">
          <h2>2. Spend credits on AI</h2>
          <label>
            Prompt
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={5} />
          </label>
          <button onClick={onCallAntSeed} disabled={loading}>
            Call mock/proxy AntSeed
          </button>
          <p className="hint">Default is safe mock mode. Set <code>ANTSEED_MODE=proxy</code> in the API to use the local buyer proxy.</p>
        </div>
      </section>

      {error && <pre className="error">{error}</pre>}
      {output && <pre className="output">{output}</pre>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
