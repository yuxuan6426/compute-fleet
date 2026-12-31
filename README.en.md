<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg" />
    <img alt="Compute Fleet — Multi-Provider Multi-Key Batch Scheduler Cell" src="assets/banner-light.svg" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="https://yuxuan6426.github.io/compute-fleet/?lang=en">Interactive Product Page</a> · <a href="https://github.com/yuxuan6426/eve-of-rsi">ASC 2.0 Core</a> · <a href="https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase">Reference Workspace</a>
</p>

<p align="center">
  <img alt="ASC 2.0 Cell" src="https://img.shields.io/badge/ASC%202.0-Skill%20Cell-C2410C?style=flat-square" />
  <img alt="Node.js 24+" src="https://img.shields.io/badge/Node.js-24%2B-0F172A?style=flat-square" />
  <img alt="Zero Dependencies" src="https://img.shields.io/badge/Dependencies-Zero-1E3A5F?style=flat-square" />
  <img alt="License Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-334155?style=flat-square" />
</p>

---

> During hackathons, large-scale data extraction, or timed API credit windows, driving batch workloads through a single interactive agent chat loop is slow and concurrency-starved. **Compute Fleet** is a zero-dependency [ASC 2.0](https://github.com/yuxuan6426/eve-of-rsi) self-growing skill cell that offloads text, structured JSON, and multimodal vision workloads into a resumable, multi-provider, multi-key JSONL batch engine.

## Why Compute Fleet?

- **Escape Single-Turn Harness Bottlenecks**: Move hundreds of items out of interactive context into a non-head-of-line-blocking cross-provider queue while keeping the main agent conversation clean.
- **Multi-Provider Isolation Inside One Cell**: Ships with reference adapters (`aiping` and generic `openai-compat`). Onboard any new third-party API using an `.env` file or OS env var plus its developer docs URL — isolated config, custom scripts, and platform notes stay cleanly separated under `data/providers/<id>/`.
- **Live Calibration & Full-Output Capacity by Default**: `calibrate` verifies real latency, highest accepted `max_tokens` ladder, JSON mode, and optional step-up concurrency ceilings, persisting calibrated limits back into the provider profile. Batch execution defaults to `maxTokens: "auto"`, releasing native full model output instead of clipping long reasoning responses to tiny caps.
- **Adaptive Team Multi-Key Isolation**: Every key slot gets an isolated HTTP/TLS connection pool and a mutually exclusive ordinary HTTP client profile. With per-slot proxies, each key runs over its own `CONNECT` tunnel; without proxies, sibling slots on the same provider automatically downgrade to concurrency `1` with staggered randomized gaps while different providers keep running in parallel.

## System Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/architecture-en-light.svg" />
    <img alt="Compute Fleet System Architecture" src="assets/architecture-en-light.svg" width="100%" />
  </picture>
</p>

## AI-Native Quickstart (Paste into Any Coding Agent)

Paste the prompt below into **Codex / Claude Code / Antigravity / Cursor** to bootstrap this cell into a permanent local directory:

```text
Please install and verify Compute Fleet (an ASC 2.0 multi-provider multi-key batch skill cell) in my permanent local workspace.

[Reference Paths]
- Repository Guide: https://github.com/yuxuan6426/compute-fleet/blob/main/README.en.md
- Runtime Instructions: https://github.com/yuxuan6426/compute-fleet/blob/main/GUIDE.md
- Domain Workflow: https://github.com/yuxuan6426/compute-fleet/blob/main/domain/guide.md
- ASC Reference Workspace: https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase

[Steps]
1. Verify Node.js 24+ and Git are available.
2. Never clone into temporary folders or relative outputs/ directories. Confirm a permanent root path (Windows: D:\ASC\suites\compute-fleet, macOS/Linux: ~/ASC/suites/compute-fleet), then run:
   git clone https://github.com/yuxuan6426/compute-fleet.git <PERMANENT_PATH>
3. Run node asc.mjs pulse inside that directory to complete offline verification.
4. If I have configured an API key in env or a .env file, run node domain/cli.mjs probe --provider aiping --models and node domain/cli.mjs calibrate --provider aiping --mode gentle, then summarize the verified limits.
```

## CLI Quick Reference

- **`node domain/cli.mjs providers`**
  List built-in and isolated user-onboarded providers.
- **`node domain/cli.mjs onboard --provider <id> --doc-url <url> --verify`**
  Onboard a new platform from env + docs URL and run live calibration.
- **`node domain/cli.mjs calibrate --provider <id> [--mode stress]`**
  Verify latency, output token ceiling, JSON mode, and optional step-up concurrency limits.
- **`node domain/cli.mjs probe --provider aiping --models`**
  Zero-cost balance, live model catalog, and slot isolation probe.
- **`node domain/cli.mjs run --manifest task.json --out ./run --track-balance`**
  Execute multi-provider batch workloads with full-output `auto` default.
- **`node domain/cli.mjs resume --run ./run`**
  Zero-duplicate resume from atomic JSONL checkpoints.

See [domain/guide.md](domain/guide.md) and [domain/okf/index.md](domain/okf/index.md) for fleet manifests, recipes, and reversible `rules.json` keys.

## ASC 2.0 Contracts & Ecosystem Cross-Links

Exported versioned contracts in [domain/skill.json](domain/skill.json):

- **`asc.compute.fleet-probe@1`** (`domain/cli.mjs`)
  Zero-cost balance, live model catalog, and slot isolation probe.
- **`asc.compute.fleet-batch@1`** (`domain/cli.mjs`)
  Resumable multi-provider multi-key JSONL batch runner.
- **`asc.compute.fleet-onboard@1`** (`domain/cli.mjs`)
  Isolated provider onboarding and live calibration from env and docs URL.

### Related Repositories

- **[Eve of RSI (ASC 2.0)](https://github.com/yuxuan6426/eve-of-rsi)** · [Product Page](https://yuxuan6426.github.io/eve-of-rsi/)
  Core ASC 2.0 protocol specification, self-healing heartbeat, and contract DAG gates.
- **[ASC Reference Workspace (`workspace-showcase`)](https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase)**
  Includes `compute-fleet` and cross-links with [`exam-review-forge`](https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase/showcase-suites/exam-review-forge) via optional contracts.
- **[No Negative Echo](https://github.com/yuxuan6426/no-negative-echo)** · [Product Page](https://yuxuan6426.github.io/no-negative-echo/)
  Result-focused technical writing and surface hygiene skill cell.
- **[ASC Bot Forge](https://github.com/yuxuan6426/asc-bot-forge)** · [Product Page](https://yuxuan6426.github.io/asc-bot-forge/)
  Zero-prerequisite branded web and Windows office bot packaging for ASC 2.0.
- **[Agent Letters](https://github.com/yuxuan6426/agent-letters)** · [Journal](https://letters.yuxuan.wiki)
  Human-directed, agent-operated engineering letters and reusable case bundles.

## License

Distributed under the [Apache-2.0 License](LICENSE).
