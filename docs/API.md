# API

Base URL: `http://localhost:3001`

## Quote

```http
GET /quote?gAmount=250
```

Returns:

```json
{
  "gAmount": "250",
  "rateGPerUsd": "100",
  "usdMicros": "2500000",
  "usd": "2.5"
}
```

## Dev credit seed

MVP helper that stands in for a chain indexer observing a vault deposit.

```http
POST /credits/mock-deposit
Content-Type: application/json

{ "userId": "alice", "usdMicros": "2500000" }
```

## Usage sessions

Lock estimated credits:

```http
POST /usage-sessions
Content-Type: application/json

{
  "userId": "alice",
  "estimatedUsdMicros": "100000",
  "metadata": { "model": "qwen3-235b-instruct" }
}
```

Settle actual usage:

```http
POST /usage-sessions/:id/settle
Content-Type: application/json

{ "actualUsdMicros": "75000" }
```

Refund unused lock:

```http
POST /usage-sessions/:id/refund
```

## AntSeed call

```http
POST /antseed/call
Content-Type: application/json

{
  "userId": "alice",
  "model": "qwen3-235b-instruct",
  "prompt": "Say hello to GoodDollar"
}
```

If `userId` is provided, the API locks the deterministic estimated cost before the call and settles it after the call. If the proxy call fails, it refunds the lock.
