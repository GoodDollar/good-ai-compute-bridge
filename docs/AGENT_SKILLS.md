# Agent Skills & AntSeed/AntSkill Status

_Last checked: 2026-05-16 UTC_

## GoodClaw skill inventory

OpenClaw reports **251 installed skills**, with **209 ready/visible/available** and **42 disabled**. No skills are blocked by allowlist and no ready skills are missing requirements.

Most relevant skills for this project:

- `agent-wallet` — GoodWallet / wallet agent workflows
- `agents-sdk` — agent runtime and SDK integration patterns
- `api-design-principles` / `api-designer` — clean API design for quote, lock, settle, refund, and compute call flows
- `architecture-design`, `architecture-designer`, `architecture-patterns`, `architecture-decision-records` — system design and ADRs
- `analyzing-ethereum-smart-contract-vulnerabilities` — Solidity/security review support
- `analytics-tracking` / `app-analytics` — user and funnel measurement
- `accessibility-compliance` / `accessibility-toolkit` — UI accessibility checks
- `app-launch`, `app-marketing-context` — launch readiness and messaging

## AntSeed CLI status

Installed locally:

```bash
antseed --version
# 0.1.120
```

Global npm package:

```bash
@antseed/cli@0.1.120
```

Buyer proxy status:

- Connection state: `connected`
- Proxy port: `8377`
- Wallet address: `0x7797895B6274Ae6729F4dE549aB8FD73326f39f5`
- Active channels: `0`
- Deposits available/reserved: `unavailable` from the current status command

Top visible AntSeed providers include:

- `Open Forge` — OpenAI-compatible services such as Qwen, DeepSeek, GLM, Kimi, MiniMax
- `The Seeder` — Anthropic Messages-compatible Claude coding services
- `Dark Signal` — OpenAI Responses / OpenAI-compatible services
- `Open Ant` — OpenAI-compatible services including Claude, GPT, Qwen, DeepSeek, MiniMax, Grok, Gemma

## AntSkill status

No separate `antskill` or `ant-skill` binary is currently installed on this machine:

```bash
antskill: not found
ant-skill: not found
```

Current integration should therefore target the installed `antseed` CLI and/or its local buyer proxy API, not an `antskill` executable, until a canonical AntSkill package or binary is provided.

## Product direction

The MVP supports the first version of the target flow:

1. User wants AI compute or token access.
2. API quotes a G$ price.
3. User locks G$ credits in `AntSeedCreditVault`.
4. Backend calls AntSeed compute.
5. Backend settles provider payment or refunds the user.

Next product step: generalize the same lock/settle/refund pattern so GoodDollar users can spend `$GD`/G$ credits to buy and use other tokenized services, not only AntSeed AI compute.
