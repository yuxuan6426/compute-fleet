<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg" />
    <img alt="Compute Fleet — 多平台多 Key 慢并发第三方算力批处理细胞" src="assets/banner-light.svg" width="100%" />
  </picture>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="https://yuxuan6426.github.io/compute-fleet/">在线互动产品页</a> · <a href="https://github.com/yuxuan6426/eve-of-rsi">ASC 2.0 核心母版</a> · <a href="https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase">最佳实践工作区</a>
</p>

<p align="center">
  <img alt="ASC 2.0 Cell" src="https://img.shields.io/badge/ASC%202.0-Skill%20Cell-C2410C?style=flat-square" />
  <img alt="Node.js 24+" src="https://img.shields.io/badge/Node.js-24%2B-0F172A?style=flat-square" />
  <img alt="Zero Dependencies" src="https://img.shields.io/badge/Dependencies-Zero-1E3A5F?style=flat-square" />
  <img alt="License Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-334155?style=flat-square" />
</p>

---

> 在黑客松、科研批量提取或限时算力配额窗口期，通过单线程 Agent 对话逐条调用模型既慢又受并发限制。**Compute Fleet** 是一个零外部依赖的 [ASC 2.0](https://github.com/yuxuan6426/eve-of-rsi) 自生长技能细胞，将大规模文本处理、结构化 JSON 提取、多模态识图与团队多 Key 限时算力消费解耦为可断点续跑的 JSONL 并发批处理引擎。

## 为什么需要 Compute Fleet？

- **告别单对话低并发瓶颈**：把成百上千条批处理任务从主 Agent 上下文剥离，直接进入非队头阻塞的跨平台并发管线，主对话零污染。
- **一个套件接入任意多平台，且物理隔离**：内置首发参考平台 `aiping` 与通用 `openai-compat`；新增任意第三方平台仅需 `.env` 文件或系统环境变量加开发文档链接，通过 `onboard --verify` 自动落盘至各自隔离的 `data/providers/<id>/`（独立配置、专属脚本与平台经验），并自动发现带数字或来源特征后缀的同批次多 Key（如 `MY_CLOUD_API_KEY_TEAM_A`）。
- **入驻自动校准并默认跑满模型输出与上下文能力**：`calibrate` 实测真实延迟、最大可接受 `max_tokens` 阶梯、前沿上下文窗口（`128K → 256K → 512K → 1M`）、JSON 模式与可选并发阶梯并自动回写口径；批处理默认 `maxTokens: "auto"` 并支持原生 SSE 流式聚合与空正文重试护栏，彻底避免长推理模型被提前截断或空闲断连。
- **多队员多 Key 真并发隔离、运行时防撞 IP 与「能建能拆」生命周期**：每槽位独立 HTTP/TLS 连接池与 8 套互斥客户端轮廓；支持「全代理互异」与「1 直连 + 独立固定节点代理」并行，并在启动前自动并发核验各槽位真实出口 IP（防规则模式隐蔽撞 IP，`auto` 自动降级串行软隔离、`strict-proxy` 发包前硬拦截）。提供对称命令 `ensure-egress` / `teardown-egress` 一键无损分配与拆除本地独立代理端口及 `*_PROXY` 环境变量（原生兼容 Clash Verge 0 缩进 YAML 块序列并联合去重双配置文件端口），并在全部 Key 耗尽或无活跃 Key 时自动输出拆卸提醒。

## 系统架构蓝图

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/architecture-zh-light.svg" />
    <img alt="Compute Fleet 系统架构图" src="assets/architecture-zh-light.svg" width="100%" />
  </picture>
</p>

## AI-Native 一句话接入（复制给任意 Coding Agent，零新建能力直接复用）

把下面这段 Prompt 贴给 **Codex / Claude Code / Antigravity / Cursor**（可附带你的第三方平台文档链接或 `.env` 变量名），无需新建脚本或技能，即可直接完成部署、平台入驻校准、多 Key 独立出口分配与断点续跑批处理：

```text
请部署并直接复用 Compute Fleet（https://github.com/yuxuan6426/compute-fleet.git），无需新建重复脚本或能力。

【参考入口】
- 仓库说明：https://github.com/yuxuan6426/compute-fleet/blob/main/README.md
- 运行手册：https://github.com/yuxuan6426/compute-fleet/blob/main/GUIDE.md
- 领域用法：https://github.com/yuxuan6426/compute-fleet/blob/main/domain/guide.md
- 隔离与拆建规范：https://github.com/yuxuan6426/compute-fleet/blob/main/domain/okf/multi-key-isolation.md

【执行步骤】
1. 确认本机已安装 Node.js 24+ 与 Git；严禁克隆到临时目录或相对目录，请确认固定永久目录（Windows 推荐 D:\ASC\suites\compute-fleet，macOS/Linux 推荐 ~/ASC/suites/compute-fleet）后执行 git clone 并运行 node asc.mjs pulse 完成离线自检。
2. 直接复用内置 CLI 接入我提供的任意平台（env 变量/.env + 文档链接）：运行 onboard --verify 与 calibrate（支持 --probe-context 从 128K 测至 1M）核验并发、上下文与输出上限并隔离落盘。
3. 若我有同平台多把 Key，先运行 probe 检查真实出口 IP；如需并行多出口，用 ensure-egress --provider <id> --persist-env 分配独立固定节点端口；后续该批次算力全部耗尽或不再复用时，主动询问我是否运行 teardown-egress --provider <id> 拆除临时端口与 *_PROXY 变量。
```

### AI-Native 一句话原地更新套件（已安装用户免卸载重装）

如果本机已经安装过 `compute-fleet`，直接把下面这句话发给你的 Coding Agent，即可原地拉取最新修复与规则，完整保留 `data/` 平台档案、`.env`、租约文件与宿主轻链接，无需卸载重装：

```text
请帮我原地更新本机已安装的 Compute Fleet 套件（严禁卸载重装，保留 data/、.env 与 .local/ 本地配置）：先定位已有套件目录（如 D:\ASC\suites\compute-fleet 或 ~/ASC/suites/compute-fleet），执行 git pull --ff-only 拉取 https://github.com/yuxuan6426/compute-fleet.git 最新提交，再依次运行 node asc.mjs pulse 与 node asc.mjs audit 复核宿主绑定与全部验收测试。
```

## 快速上手 CLI

- **`node domain/cli.mjs providers`**
  列出所有内置与用户隔离接入平台。
- **`node domain/cli.mjs onboard --provider <id> --doc-url <url> --verify`**
  按开发文档与 env 接入任意新平台，并自动执行实测校准回写口径。
- **`node domain/cli.mjs calibrate --provider <id> [--mode stress] [--probe-context]`**
  默认 `gentle` 核验延迟/最大输出阶梯/JSON，可选 `stress` 阶梯探顶安全并发、`--probe-context` 从 `128K → 1M` 实测输入上限。
- **`node domain/cli.mjs probe --provider <id> --models`**
  零消耗探针：核对余额、在线模型清单、槽位隔离状态与多槽位真实出口 IP 去重。
- **`node domain/cli.mjs ensure-egress --provider <id> --persist-env`**
  为同平台多 Key 自动分配本地独立固定节点代理端口（绕过规则分流）并持久化 `*_PROXY` 环境变量。
- **`node domain/cli.mjs teardown-egress --provider <id> [--dry-run]`**
  算力耗尽或长期不再复用时，一键精准拆除该平台的临时代理端口与 `*_PROXY` 环境变量。
- **`node domain/cli.mjs run --manifest task.json --out ./run --track-balance`**
  执行多平台多 Key 批处理（默认 `maxTokens: "auto"` 全量释放输出、发包前自动校验真实出口 IP、耗尽自动输出拆卸提醒）。
- **`node domain/cli.mjs resume --run ./run`**
  中断或换 Key 后零重复消耗断点续跑。

更多参数、多队员 `fleet.json` 写法与 `rules.json` 可逆规则键详见 [领域用法手册](domain/guide.md) 与 [OKF 经验索引](domain/okf/index.md)。

## ASC 2.0 公开契约与生态互链

本细胞在 [domain/skill.json](domain/skill.json) 导出三项稳定 CLI 契约，可被工作区内高阶实践细胞按白名单可选消费：

- **`asc.compute.fleet-probe@1`**（`domain/cli.mjs`）
  零消耗多平台余额、在线模型清单与槽位隔离状态探针。
- **`asc.compute.fleet-batch@1`**（`domain/cli.mjs`）
  可断点续跑的多平台多 Key 慢并发 JSONL 批处理执行器。
- **`asc.compute.fleet-onboard@1`**（`domain/cli.mjs`）
  基于环境变量/文档链接的平台隔离入驻与实测校准入口。

### 关联开源仓库与互链

- **[生生 · Eve of RSI (ASC 2.0)](https://github.com/yuxuan6426/eve-of-rsi)** · [在线产品页](https://yuxuan6426.github.io/eve-of-rsi/)
  本细胞遵循的 ASC 2.0 协议核心母版、自修复心跳与契约拓扑门禁规范。
- **[ASC 最佳实践参考工作区 (`workspace-showcase`)](https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase)**
  已收录 `compute-fleet` 示范细胞，并与 [`exam-review-forge`](https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase/showcase-suites/exam-review-forge) 建立双向可选契约互链。
- **[No Negative Echo](https://github.com/yuxuan6426/no-negative-echo)** · [在线产品页](https://yuxuan6426.github.io/no-negative-echo/)
  面向交付结果的工程写作与表面净化技能细胞。
- **[ASC Bot Forge](https://github.com/yuxuan6426/asc-bot-forge)** · [在线产品页](https://yuxuan6426.github.io/asc-bot-forge/)
  零前置环境 ASC 2.0 品牌化 Web 与 Windows 办公 Bot 封装实践。
- **[Agent Letters](https://github.com/yuxuan6426/agent-letters)** · [在线期刊](https://letters.yuxuan.wiki)
  人机协同工程手记与可复用案例库。

## 开源协议

基于 [Apache-2.0 License](LICENSE) 开源分发。
