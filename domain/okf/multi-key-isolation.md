---
{"type":"method","title":"多 Key 槽位隔离与慢并发调度","description":"多队员多平台 Key 在单机编队运行时的自适应代理隧道与无代理增强软隔离策略"}
---

# 多 Key 槽位隔离与慢并发调度

当一名队长在同一台设备上协同调度多名队员的第三方平台 Key 时，吞吐应靠**跨平台、跨槽位横向叠加**，而不是把单个 Key 拉到突发高并发。

## 隔离策略矩阵

| 场景 | 生效模式 (`egressMode`) | 单 Key 并发 | 跨槽位行为 |
| --- | --- | --- | --- |
| 同平台仅 1 个槽位 | `single-slot-direct` / `single-slot-proxy` | `perKeyConcurrency`（默认 2） | 随机错峰 + 独立连接池 |
| 同平台 ≥2 槽位且各自绑定不同 `proxyUrl` | `distinct-proxies` | `perKeyConcurrency`（默认 2） | 各自独立代理隧道并行 + 互斥客户端请求头轮廓 + 启动前真实出口 IP 校验 |
| 同平台 ≥2 槽位且为「1 直连 + 其余代理端口互异」 | `mixed-direct-and-proxies` | `perKeyConcurrency`（默认 2） | 直连槽位与各独立代理隧道并行 + 互斥请求头轮廓 + 启动前真实出口 IP 校验 |
| 同平台 ≥2 槽位缺少独立出口，或启动前实测撞 IP（`isolationMode=auto`） | `shared-soft-isolated` | 自动压至 `1` | 同平台串行错峰（900–2400ms 随机间隔）+ 短连接不复用 + 互斥请求头轮廓；跨平台仍并行 |
| 同平台 ≥2 槽位缺少独立出口或实测撞 IP 且 `isolationMode=strict-proxy` | 直接拦截 (`DISTINCT_PROXY_REQUIRED` / `DUPLICATE_REAL_EGRESS_IP`) | 0 | 发包前直接中止，拒绝同源多 Key 齐发 |
| 同平台 ≥2 槽位误绑相同 `proxyUrl` | 直接拦截 (`DUPLICATE_SLOT_PROXY`) | 0 | 防止配置疏漏导致共享出口 |

## 防隐蔽撞 IP 铁律（规则模式与独立监听端口）

1. **避免直接复用 Clash Verge 默认 `7897` 规则端口**：当代理客户端处于 `rule` + `TUN` 模式时，访问国内域名（含国内 API 网关或 `myip.ipip.net`）会命中 `GEOIP,CN,DIRECT`，导致「直连」与「走 `7897`」实际共享同一个本机宽带出口 IP。
2. **使用独立固定节点监听端口绕过规则分流**：通过 `node <suite>/domain/cli.mjs ensure-egress --provider <id> --persist-env` 自动探测本机 Clash Verge（Mihomo）健康节点，在 `profiles/Merge.yaml` 中为额外 Key 槽位分配 `7898`、`7899`… 本地 `mixed` 端口并强制绑定互异的海外节点（`proxy: "<NODE>"`），无损热重载（保留原有 `TUN` 与 `7897`）并持久化 `<KEY_VAR>_PROXY` 环境变量。
   - **0 缩进 YAML 块序列与双文件端口合并铁律**：Clash Verge 生成的运行时 `clash-verge.yaml` 会将 `listeners:` 下的列表项序列化为合法的 YAML 1.2 **0 缩进块序列**（`- name:` 位于第 0 列，紧随其后才是 `proxies:`）。解析、增补与拆除 `listeners:` 时必须把行首 `-(?:\s|$)` 识别为序列延续而非区块结束，并且联合读取 `Merge.yaml`、`clash-verge.yaml` 与现有槽位 `proxyUrl` 中的全部已占端口与节点，避免出现混合缩进导致 Mihomo `HTTP 400 (yaml: did not find expected key)` 或误覆写既有 `7898` 端口。
3. **运行时兜底自防**：无论是否先跑 `probe`，`runFleetBatch` 在多槽位并行启动前都会自动并行探测各槽位真实出口 IP；一旦检出撞 IP，`auto` 模式立即自动降级为 `shared-soft-isolated`（并发压至 1 + 串行错峰 + 短连接），`strict-proxy` 模式在发包前直接硬拦截。
4. **代理订阅更新与节点出口 IP 漂移全自动自愈（零手动干预）**：
   - **启动前自动自愈**：`runFleetBatch` 发包前核验真实出口 IP 时，若检测到任意代理槽位掉线或同平台多槽位因订阅更新撞 IP，在降级/拦截前会**自动触发 `ensureClashEgress`** 原地重绑既有端口并热重载 Mihomo，随后复测真实出口 IP；自愈成功即保持全速并发零降级（记录 `egressAudit.autoHealed: true`）；
   - **运行中瞬断自动自愈 + 故障转移**：运行期间遇到订阅刷新重置套接字/TLS 或节点掉线（`before secure TLS`、`ECONNRESET`、`ECONNREFUSED`、`Proxy CONNECT failed`、`Proxy unreachable`），`engine.mjs` 先按指数退避（默认 `3s → 6s → 12s`）撑过重载窗口；若代理槽位仍不通，**自动触发带 60s 防抖锁的 `ensureClashEgress` 原地重绑同一端口**（并自动轮换最多 3 轮候选节点消除同 IP 碰撞），自愈后自动把该条目重新入队零丢单；若运行环境非 Clash 无法自动重绑，则自动故障转移到健康兄弟槽位。

## 临时出口生命周期：「能建能拆」与主动提醒规范

限时算力券或单批次活动额度往往用完即止、长期不再复用，为避免本机长期堆积僵尸代理端口与过期环境变量，所有临时出口配置必须遵循**对称拆建**与**主动提醒**原则：

1. **按平台物理隔离记录租约**：`ensure-egress --provider <id> --persist-env` 建端口时会在 `data/providers/<id>/egress-leases.json` 登记本平台占用的监听端口名与 `*_PROXY` 变量名（零密钥）。
2. **一键精准拆除**：执行 `node <suite>/domain/cli.mjs teardown-egress --provider <id>`（支持 `--dry-run` 预演）仅拆除该平台的 `Merge.yaml` / `clash-verge.yaml` 独立监听端口、热重载 Mihomo（绝不影响默认 `7897`、`TUN` 或其他平台端口）并移除 Windows 用户环境变量中的对应 `*_PROXY` 变量。
3. **耗尽/无新增 Key 时必须主动询问用户**：当 `runFleetBatch` 或 `probe` 输出 `cleanupSuggestions`（如当前平台全部 Key 槽位 `exhausted`、余额归零、或无可用 Key 但仍残留 `*_PROXY`/监听端口），或用户明确表示当前平台算力已消耗完毕且短期无新增 Key 时，Agent **必须主动询问用户是否需要拆除该平台的临时调试端口与 `*_PROXY` 环境变量**，获批后再执行 `teardown-egress`（既不未经确认静默删配置，也不放任废弃端口长期滞留）。

## 实操建议

1. 具备代理基建时，在 `.env` 或 Windows 用户环境变量中按 `<KEY_VAR>_PROXY=http://127.0.0.1:7898` 为额外槽位配对独立固定节点端口（首槽位可直接留作直连），也可一键执行 `ensure-egress --provider <id> --persist-env` 自动配置。
2. 仅做常规批处理时，默认省略跑前/跑后定时余额探针，仅在需要核算消耗时显式传入 `--track-balance`。
3. 本机用户主目录路径默认在发包前脱敏为 `<LOCAL_HOME>`，避免 Prompt 泄露个人主机目录特征。
