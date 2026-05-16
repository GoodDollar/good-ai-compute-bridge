# Architecture

## Flow

```text
User wallet
  │ deposit G$
  ▼
AntSeedCreditVault (Base / GoodDollar L2)
  │ emits Deposited(account, beneficiary, gAmount, creditsMicro, rate)
  ▼
Indexer / backend credit bridge (MVP uses mock-deposit endpoint)
  │ creates non-withdrawable credits
  ▼
API usage ledger
  │ lock → AntSeed call → settle/refund
  ▼
Local AntSeed buyer proxy
  │ spends USDC treasury
  ▼
AntSeed compute seller
```

## Credit units

- On-chain token amounts are assumed to be 18-decimal G$.
- Oracle rate is `G$ per USD` with `1e18` precision.
- Credits are USD micro-units: `1 USD = 1_000_000` credits.
- Formula: `creditsMicro = gAmountWei * 1_000_000 / oracleRateGPerUsd`.

Example: at `100 G$ / USD`, a `250 G$` deposit mints `$2.50 = 2_500_000` micro credits.

## MVP trust boundaries

### Smart contract

The vault is the source of deposit truth and credit accounting. It holds G$ and exposes only credit mint/spend/refund accounting. It does not pay AntSeed directly and has no G$ withdrawal path.

### API

The API is an operator service. In production it should consume vault events and mirror credits into a durable database. This MVP includes `POST /credits/mock-deposit` so the demo UI can run without a chain indexer.

### AntSeed buyer proxy

The API defaults to mock mode. In proxy mode, it forwards OpenAI-compatible chat completions to `ANTSEED_BASE_URL`, defaulting to `http://127.0.0.1:8377`. No external credentials are stored by this repo.

## Production checklist

- Deploy vault with audited owner/multisig and sane caps.
- Replace configurable manual oracle with governed oracle adapter.
- Consume `Deposited`, `CreditsSpent`, and `CreditsRefunded` events into a durable DB.
- Require signed user intents for API usage sessions.
- Add API auth, per-user rate limits, and anti-abuse controls.
- Reconcile API ledger against on-chain operator debits.
- Add treasury policy: max spend per user/session/day and alerting.
