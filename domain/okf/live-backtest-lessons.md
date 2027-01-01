---
{"type":"method","title":"双平台实测与深度代码审计回流经验","description":"双平台非队头阻塞调度、长推理 240s 超时、长空闲余额探针重试、strictProviderPin 部分耗尽防死锁与凭据落盘脱敏"}
---

# 双平台实测与深度代码审计回流经验

本篇沉淀真实双平台并发回测与核心模块深度审计中已核验并修补的 6 条工程经验：

1. **双平台非队头阻塞派发与按槽位配速**：跨平台 `strictProviderPin: true` 场景下，调度器扫描就绪队列中首个存在可用槽位的任务（而非仅检查队首 `queue[0]`），并在独立出口模式下允许各槽位显式 `maxConcurrency` 独立生效，确保低延迟国内平台不被长推理海外平台阻塞。
2. **长推理非流式默认超时 `240s`**：复杂推理/大篇幅审计模型在非流式模式下单次耗时常超过 `120s`，默认超时统一设为 `240000ms` 且开放 `manifest.timeoutMs` 与 CLI `--timeout-ms`，避免客户端提前中断引发重复计费。
3. **长空闲后余额探针自动换新连接重试**：持续数分钟以上的跨平台任务结束后，闲置槽位的 keep-alive 连接可能已被服务端断开；`probeSlotBalance` 在首次网络异常时自动创建短连接（`keepAlive: false`）重试一次，并避免首个槽位失败污染同平台的模型列表缓存。
4. **单平台配额耗尽防死锁与优雅排空**：在 `strictProviderPin: true` 下若某一平台的全部槽位均返回 402/配额耗尽，调度器立即摘除该平台滞留队列项并写入 `errors.jsonl`，其余健康平台继续完成，退出前统一等待所有在途 worker 结束后再关闭连接池。
5. **成功回执落盘与上游请求重试解耦**：`appendJsonlSync` 置于上游 HTTP 重试循环之外，确保拿到有效 HTTP 200 后的本地磁盘异常绝不会触发重复付费请求；`run-config.json` 持久化前自动剥离内联 `apiKey` 并脱敏代理凭据。
6. **多槽位唯一标识与 AIMD 耗尽锁止**：同时存在基础变量与编号变量时统一合并后再分配连续唯一 `slotId` 及对齐代理索引；`planFleetIsolation` 强校验 `slotId` 唯一且串行共享组按并发 `1` 计入总上限；`AimdSlotController.onSuccess()` 忽略已 `exhausted` 槽位并在恢复后衰减 `rateLimitHits`。
7. **长推理节点优先启用 SSE 流式聚合（`preferStream: true`）**：部分第三方网关在 `stream: false` 下存在 60–120s 无字节空闲断连，导致长推理响应挂起；在平台 `capabilities.preferStream: true` 或任务 `stream: true` 时自动改走 SSE 流式聚合（附 `stream_options.include_usage: true`），逐帧保活且完整回填正文与 `usage`。
8. **单 IP 无代理时的吞吐策略**：无独立代理池时，同平台单 Key 跑安全并发（如 `4–6`）按 Key 顺序接力，效率远高于双 Key 同 IP 软隔离串行（并发 `1`）；仅在为各 Key 槽位配对独立出口后，再并发叠加多 Key 隧道。
9. **规则代理隐蔽撞 IP 根治与运行时预检自防**：在 Clash Verge `rule` + `TUN` 模式下，国内 API 网关若走默认规则端口（`7897`）会被 `GEOIP,CN,DIRECT` 绕回本机直连 IP 形成隐蔽撞 IP。现已通过三层机制根治：（a）`isolation.mjs` 支持「至多 1 个直连 + 其余独立代理端口」放行并行（`mixed-direct-and-proxies`）；（b）`probe.mjs` 与 `engine.mjs` 在执行前自动并发核验各槽位真实出口 IP，撞 IP 时 `auto` 自动降级串行软隔离、`strict-proxy` 发包前硬拦截；（c）`cli.mjs ensure-egress` 可无界面自动探测 Clash Verge 节点、为新增 Key 在 `Merge.yaml` 中分配独立固定节点端口（`7898`/`7899`…）、热重载并持久化 `<KEY_VAR>_PROXY`。
10. **临时出口「能建能拆」与配额耗尽主动提醒**：单批次限时算力消耗完毕后常长期不再复用，配套提供对称命令 `cli.mjs teardown-egress --provider <id>`（精准拆除该平台专属监听端口、无损热重载并删除对应 `*_PROXY` 用户环境变量，不碰 `7897`/`TUN` 与其他平台）；当 `runFleetBatch` 检测到某平台全部槽位 `exhausted`，或 `probe` 检测到余额归零 / 无活跃 Key 但仍残留代理配置时，自动产出 `cleanupSuggestions`，Agent 须主动提醒并询问用户是否拆除。
