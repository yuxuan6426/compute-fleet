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
- **Multi-Provider Isolation Inside One Cell**: Ships with reference adapters (`aiping` and generic `openai-compat`). Onboard any new third-party API using an `.env` file or OS env var plus its developer docs URL — isolated config, custom scripts, and platform notes stay separated under `data/providers/<id>/`, with automatic discovery for numbered or tagged multi-key suffixes (such as `MY_CLOUD_API_KEY_TEAM_A`).
- **Live Calibration & Full-Output / Frontier Context Support**: `calibrate` verifies real latency, highest accepted `max_tokens` ladder, frontier input context (`128K → 256K → 512K → 1M`), JSON mode, and optional step-up concurrency ceilings, persisting calibrated limits back into the provider profile. Batch execution defaults to `maxTokens: "auto"` with native SSE stream assembly and empty-content retry guards so long reasoning responses stay unclipped.
- **Adaptive Multi-Key Isolation, Real Egress IP Guard & Symmetric Build/Teardown**: Every key slot gets an isolated HTTP/TLS connection pool and a mutually exclusive client profile. Supports both all-distinct proxies and mixed `1 direct + distinct proxy listeners` parallel execution, with preflight real egress IP deduplication before dispatching requests (`auto` auto-downgrades collisions to serialized soft-isolation; `strict-proxy` aborts before spend). Pair `ensure-egress` and `teardown-egress` to provision and cleanly dismantle temporary local proxy ports and `*_PROXY` env vars (supporting YAML 1.2 0-indented block sequences and dual-file port deduplication), with automatic cleanup reminders once all slots are exhausted.

## System Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/architecture-en-light.svg" />
    <img alt="Compute Fleet System Architecture" src="assets/architecture-en-light.svg" width="100%" />
  </picture>
</p>

## AI-Native One-Sentence Quickstart (Reuse Directly Without Building New Tooling)

Paste the prompt below into **Codex / Claude Code / Antigravity / Cursor** (optionally adding your platform docs URL and env var name) to install, calibrate, isolate multiple keys, and run batches immediately without writing custom glue scripts:

```text
Please install and directly reuse Compute Fleet (https://github.com/yuxuan6426/compute-fleet.git) without creating duplicate scripts or custom skills.

[Reference Paths]
- Repository Guide: https://github.com/yuxuan6426/compute-fleet/blob/main/README.en.md
- Runtime Instructions: https://github.com/yuxuan6426/compute-fleet/blob/main/GUIDE.md
- Domain Workflow: https://github.com/yuxuan6426/compute-fleet/blob/main/domain/guide.md
- Isolation & Teardown Spec: https://github.com/yuxuan6426/compute-fleet/blob/main/domain/okf/multi-key-isolation.md

[Steps]
1. Verify Node.js 24+ and Git are available. Never clone into temporary folders or relative outputs/ directories; confirm a permanent root path (Windows: D:\ASC\suites\compute-fleet, macOS/Linux: ~/ASC/suites/compute-fleet), clone the repo, and run node asc.mjs pulse.
2. Reuse the built-in CLI to onboard any platform I provide (env var/.env + docs URL) via onboard --verify and calibrate (supports --probe-context from 128K to 1M) so limits are verified and persisted cleanly.
3. If I provide multiple keys on the same platform, run probe to verify distinct real egress IPs, use ensure-egress --provider <id> --persist-env when dedicated local listeners are needed, and proactively ask me whether to run teardown-egress --provider <id> once credits are exhausted or no longer needed.
```

### AI-Native One-Sentence In-Place Upgrade (No Uninstall / Reinstall)

Already installed `compute-fleet` locally? Send this single prompt to your Coding Agent to pull the latest fixes in-place while preserving `data/`, `.env`, egress leases, and host bindings:

```text
Update my locally installed Compute Fleet suite in-place without uninstalling or touching data/, .env, or .local/ files: locate the existing suite directory (e.g. ~/ASC/suites/compute-fleet or D:\ASC\suites\compute-fleet), run git pull --ff-only from https://github.com/yuxuan6426/compute-fleet.git, then run node asc.mjs pulse and node asc.mjs audit to verify host bindings and all acceptance tests.
```

## CLI Quick Reference

- **`node domain/cli.mjs providers`**
  List built-in and isolated user-onboarded providers.
- **`node domain/cli.mjs onboard --provider <id> --doc-url <url> --verify`**
  Onboard any new platform from env + docs URL and run live calibration.
- **`node domain/cli.mjs calibrate --provider <id> [--mode stress] [--probe-context]`**
  Verify latency, output token ceiling, frontier context (`128K → 1M`), JSON mode, and step-up concurrency limits.
- **`node domain/cli.mjs probe --provider <id> --models`**
  Zero-cost balance, live model catalog, slot isolation, and real egress IP deduplication audit.
- **`node domain/cli.mjs ensure-egress --provider <id> --persist-env`**
  Provision dedicated local node-pinned proxy listeners for multi-key parallel egress and persist `*_PROXY` env vars.
- **`node domain/cli.mjs teardown-egress --provider <id> [--dry-run]`**
  Cleanly dismantle temporary per-provider proxy listeners and `*_PROXY` env vars once credits are depleted.
- **`node domain/cli.mjs run --manifest task.json --out ./run --track-balance`**
  Execute multi-provider batch workloads with full-output `auto` default, preflight egress IP collision protection, and exhaustion cleanup reminders.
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
