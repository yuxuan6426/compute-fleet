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
- **一个套件接入任意多平台，且物理隔离**：内置首发参考平台 `aiping` 与通用 `openai-compat`；新增任意第三方平台仅需 `.env` 文件或系统环境变量加开发文档链接，通过 `onboard --verify` 自动落盘至各自隔离的 `data/providers/<id>/`（独立配置、专属脚本与平台经验）。
- **入驻自动校准并默认跑满模型输出上限**：`calibrate` 实测真实延迟、最大可接受 `max_tokens` 阶梯、JSON 模式与可选并发阶梯并自动回写口径；批处理默认 `maxTokens: "auto"`，优先省略人工低上限或采用校准最大值，彻底避免长推理模型被提前截断。
- **多队员多 Key 慢并发自适应防关联**：每槽位独立 HTTP/TLS 连接池与 8 套互斥常规客户端请求头；有代理基建时按槽位绑定独立 `CONNECT` 隧道并拦截重复代理，无代理条件时同平台自动降级为单槽并发 1 + 串行随机错峰软隔离，跨平台仍全速并行。

## 系统架构蓝图

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/architecture-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/architecture-zh-light.svg" />
    <img alt="Compute Fleet 系统架构图" src="assets/architecture-zh-light.svg" width="100%" />
  </picture>
</p>

## AI-Native 一键接入（复制给任意 Coding Agent）

把下面这段 Prompt 贴给 **Codex / Claude Code / Antigravity / Cursor**，即可在固定永久工作区冷启动本技能细胞并完成首发校准：

```text
请将 Compute Fleet（ASC 2.0 多平台多 Key 批处理技能细胞）部署到我的固定永久工作区，并完成环境自检与平台校准。

【参考路径】
- 仓库说明：https://github.com/yuxuan6426/compute-fleet/blob/main/README.md
- 运行手册：https://github.com/yuxuan6426/compute-fleet/blob/main/GUIDE.md
- 领域用法：https://github.com/yuxuan6426/compute-fleet/blob/main/domain/guide.md
- ASC 最佳实践工作区：https://github.com/yuxuan6426/eve-of-rsi/tree/workspace-showcase

【执行步骤】
1. 确认本机已安装 Node.js 24+ 与 Git。
2. 严禁克隆到临时目录或相对目录！请确认固定永久目录（Windows 推荐 D:\ASC\suites\compute-fleet，macOS/Linux 推荐 ~/ASC/suites/compute-fleet），执行：
   git clone https://github.com/yuxuan6426/compute-fleet.git <固定永久路径>
3. 进入目录执行 node asc.mjs pulse 完成零依赖初始化与离线自检。
4. 若我已提供平台环境变量或 .env 文件，先执行 node domain/cli.mjs probe --provider aiping --models 与 node domain/cli.mjs calibrate --provider aiping --mode gentle 校验口径并向我汇报结果。
```

## 快速上手 CLI

- **`node domain/cli.mjs providers`**
  列出所有内置与用户隔离接入平台。
- **`node domain/cli.mjs onboard --provider <id> --doc-url <url> --verify`**
  按开发文档与 env 接入新平台，并自动执行实测校准回写口径。
- **`node domain/cli.mjs calibrate --provider <id> [--mode stress]`**
  默认 `gentle` 核验延迟/最大输出阶梯/JSON，可选 `stress` 阶梯探顶安全并发。
- **`node domain/cli.mjs probe --provider aiping --models`**
  零消耗探针：核对余额、在线模型清单与槽位隔离状态。
- **`node domain/cli.mjs run --manifest task.json --out ./run --track-balance`**
  执行多平台多 Key 批处理（默认 `maxTokens: "auto"` 全量释放模型输出）。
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
