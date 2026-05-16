import type { ApiConfig } from './config';

export interface AntSeedCallBody {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  prompt?: string;
  max_tokens?: number;
}

export interface AntSeedResult {
  mode: 'mock' | 'proxy';
  model: string;
  completion: unknown;
  estimatedUsdMicros: string;
}

export function estimateMockCostMicros(body: AntSeedCallBody): bigint {
  const text = body.prompt ?? body.messages?.map((message) => message.content).join('\n') ?? '';
  // MVP deterministic cost model: $0.001 minimum + $0.00001 per character.
  return 1_000n + BigInt(text.length) * 10n;
}

export async function callAntSeed(body: AntSeedCallBody, config: ApiConfig): Promise<AntSeedResult> {
  const model = body.model ?? 'qwen3-235b-instruct';
  const estimatedUsdMicros = estimateMockCostMicros(body);

  if (config.antseedMode === 'mock') {
    const text = body.prompt ?? body.messages?.at(-1)?.content ?? '';
    return {
      mode: 'mock',
      model,
      estimatedUsdMicros: estimatedUsdMicros.toString(),
      completion: {
        id: `mock-${Date.now()}`,
        choices: [
          {
            message: {
              role: 'assistant',
              content: `Mock AntSeed response for: ${text.slice(0, 120)}`,
            },
          },
        ],
      },
    };
  }

  const response = await fetch(`${config.antseedBaseUrl.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: body.messages ?? [{ role: 'user', content: body.prompt ?? '' }],
      max_tokens: body.max_tokens ?? 256,
    }),
  });

  const completion = await response.json().catch(() => ({ error: 'Non-JSON AntSeed response' }));
  if (!response.ok) {
    throw new Error(`AntSeed proxy failed with ${response.status}: ${JSON.stringify(completion)}`);
  }

  return {
    mode: 'proxy',
    model,
    estimatedUsdMicros: estimatedUsdMicros.toString(),
    completion,
  };
}
