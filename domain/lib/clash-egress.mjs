import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { listWindowsUserEnvNames, readWindowsUserEnv } from './env.mjs';
import { loadProvider, resolveDefaultDataDir, resolveProviderSlots } from './providers.mjs';
import { probeSlotEgressIp } from './probe.mjs';
import { createSlotTransport } from './proxy.mjs';

const NON_NODE_TYPES = new Set([
  'Direct', 'Reject', 'RejectDrop', 'Compatible', 'Pass',
  'Selector', 'URLTest', 'Fallback', 'LoadBalance', 'Relay'
]);
const INFO_NODE_RE = /(剩余流量|套餐到期|到期时间|官网|网址|流量重置|Traffic|Expire|Reset|Direct|Reject)/i;

export function findClashConfigDir(explicitDir = null) {
  if (explicitDir) return resolve(explicitDir);
  const appData = process.env.APPDATA || '';
  const candidates = [
    appData ? join(appData, 'io.github.clash-verge-rev.clash-verge-rev') : null,
    appData ? join(appData, 'clash-verge') : null
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return null;
}

export function parseClashControllerConfig(clashDir) {
  const candidates = [
    join(clashDir, 'clash-verge.yaml'),
    join(clashDir, 'verge.yaml')
  ];
  let controller = null;
  let secret = '';
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    if (!controller) {
      const m = text.match(/^\s*external-controller:\s*['"]?([^\s'"#]+)['"]?/m);
      if (m) controller = m[1].trim();
    }
    if (!secret) {
      const m = text.match(/^\s*secret:\s*['"]?([^'"\r\n#]+)['"]?/m);
      if (m) secret = m[1].trim();
    }
  }
  if (!controller) {
    throw new Error(`Could not find external-controller in ${clashDir}`);
  }
  const baseUrl = /^https?:\/\//i.test(controller) ? controller : `http://${controller}`;
  return { baseUrl: baseUrl.replace(/\/$/, ''), secret };
}

function findListenersBlockBounds(lines) {
  const startIdx = lines.findIndex(l => /^listeners:\s*(#.*)?$/.test(l));
  if (startIdx < 0) return { startIdx: -1, endIdx: -1 };
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    // YAML 1.2 allows 0-indented block sequence items ("- name: ...") directly under a mapping key
    if (!/^\s/.test(line) && !/^-(?:\s|$)/.test(line)) {
      endIdx = i;
      break;
    }
  }
  return { startIdx, endIdx };
}

export function parseListenersFromYaml(yamlText) {
  const lines = String(yamlText || '').split(/\r?\n/);
  const { startIdx, endIdx } = findListenersBlockBounds(lines);
  if (startIdx < 0) return [];
  const entries = [];
  let current = null;
  for (let i = startIdx + 1; i < endIdx; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    const itemStart = line.match(/^\s*-\s+([A-Za-z0-9_-]+):\s*(.*)$/);
    if (itemStart) {
      if (current) entries.push(current);
      current = {};
      current[itemStart[1]] = stripYamlScalar(itemStart[2]);
      continue;
    }
    const kv = line.match(/^\s+([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv && current) {
      current[kv[1]] = stripYamlScalar(kv[2]);
    }
  }
  if (current) entries.push(current);
  return entries.map(e => ({
    name: e.name || '',
    type: e.type || 'mixed',
    port: e.port ? Number(e.port) : null,
    listen: e.listen || '127.0.0.1',
    proxy: e.proxy || ''
  }));
}

function stripYamlScalar(raw) {
  let v = String(raw || '').trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  return v;
}

function formatListenersBlock(listeners) {
  const lines = ['listeners:'];
  for (const item of listeners) {
    const escapedProxy = String(item.proxy || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    lines.push(`  - name: ${item.name}`);
    lines.push(`    type: ${item.type || 'mixed'}`);
    lines.push(`    port: ${Number(item.port)}`);
    lines.push(`    listen: ${item.listen || '127.0.0.1'}`);
    lines.push(`    proxy: "${escapedProxy}"`);
  }
  return lines.join('\n');
}

export function upsertListenersInYaml(yamlText, newListeners) {
  const existing = parseListenersFromYaml(yamlText);
  const merged = [...existing];
  for (const next of newListeners) {
    const idx = merged.findIndex(e => (next.name && e.name === next.name) || (next.port && e.port === Number(next.port)));
    const normalized = {
      name: next.name,
      type: next.type || 'mixed',
      port: Number(next.port),
      listen: next.listen || '127.0.0.1',
      proxy: next.proxy
    };
    if (idx >= 0) merged[idx] = normalized;
    else merged.push(normalized);
  }

  const block = formatListenersBlock(merged);
  const lines = String(yamlText || '').split(/\r?\n/);
  const { startIdx, endIdx } = findListenersBlockBounds(lines);
  if (startIdx < 0) {
    const base = String(yamlText || '').replace(/\s*$/, '');
    return `${base}${base ? '\n\n' : ''}${block}\n`;
  }
  const before = lines.slice(0, startIdx);
  const after = lines.slice(endIdx);
  const joined = [...before, ...block.split('\n'), ...after].join('\n').replace(/\s*$/, '');
  return `${joined}\n`;
}

export function writeWindowsUserEnv(name, value) {
  if (process.platform !== 'win32') {
    throw new Error('Windows User Environment persistence is only supported on win32');
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid environment variable name: ${name}`);
  }
  const escapedVal = String(value).replace(/'/g, "''");
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `[Environment]::SetEnvironmentVariable('${name}', '${escapedVal}', 'User')`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return { name, value };
}

export function deleteWindowsUserEnv(name) {
  if (process.platform !== 'win32') {
    throw new Error('Windows User Environment removal is only supported on win32');
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid environment variable name: ${name}`);
  }
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `[Environment]::SetEnvironmentVariable('${name}', $null, 'User')`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return { name, removed: true };
}

export function removeListenersFromYaml(yamlText, { names = [], ports = [], providerPrefix = null } = {}) {
  const existing = parseListenersFromYaml(yamlText);
  const nameSet = new Set(names.filter(Boolean));
  const portSet = new Set(ports.map(Number).filter(Number.isFinite));
  const prefix = providerPrefix ? `${String(providerPrefix).toLowerCase()}-` : null;

  const removed = [];
  const kept = [];
  for (const entry of existing) {
    const matches = nameSet.has(entry.name)
      || (entry.port && portSet.has(Number(entry.port)))
      || (prefix && entry.name.toLowerCase().startsWith(prefix));
    if (matches) removed.push(entry);
    else kept.push(entry);
  }

  if (removed.length === 0) {
    return { text: String(yamlText || ''), removed: [], kept };
  }

  const lines = String(yamlText || '').split(/\r?\n/);
  const { startIdx, endIdx } = findListenersBlockBounds(lines);
  if (startIdx < 0) {
    return { text: String(yamlText || ''), removed: [], kept };
  }
  const before = lines.slice(0, startIdx);
  const after = lines.slice(endIdx);
  const middle = kept.length > 0 ? formatListenersBlock(kept).split('\n') : [];
  const joined = [...before, ...middle, ...after].join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '');
  return { text: joined ? `${joined}\n` : '', removed, kept };
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseLoopbackPort(proxyUrl) {
  if (!proxyUrl) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(proxyUrl) ? proxyUrl : `http://${proxyUrl}`);
    if (['127.0.0.1', 'localhost', '::1'].includes(u.hostname) && u.port) {
      return Number(u.port);
    }
  } catch {
    return null;
  }
  return null;
}

export function getEgressLeasePath(providerId, { dataDir } = {}) {
  return join(resolveDefaultDataDir(dataDir), providerId, 'egress-leases.json');
}

export function discoverProviderManagedEgress({
  providerId,
  providerManifest = null,
  dataDir,
  clashDir = null,
  env = process.env,
  allowWindowsRegistry = true,
  listWinEnvNames = listWindowsUserEnvNames,
  readWinEnv = readWindowsUserEnv
} = {}) {
  const leasePath = getEgressLeasePath(providerId, { dataDir });
  let lease = null;
  if (existsSync(leasePath)) {
    try { lease = JSON.parse(readFileSync(leasePath, 'utf8')); } catch { lease = null; }
  }

  const baseVar = providerManifest?.defaultEnvVar || lease?.defaultEnvVar || null;
  const proxyVarRx = baseVar ? new RegExp(`^${escapeRegExp(baseVar)}(?:_[A-Za-z0-9_]+)?_PROXY$`) : null;

  const envVarMap = new Map();
  if (Array.isArray(lease?.envVars)) {
    for (const item of lease.envVars) {
      if (item?.name) envVarMap.set(item.name, { name: item.name, value: item.value || null, source: 'lease' });
    }
  }
  if (proxyVarRx) {
    for (const [k, v] of Object.entries(env || {})) {
      if (proxyVarRx.test(k) && String(v || '').trim()) {
        envVarMap.set(k, { name: k, value: String(v).trim(), source: 'process-env' });
      }
    }
    if (allowWindowsRegistry) {
      for (const name of listWinEnvNames()) {
        if (!proxyVarRx.test(name)) continue;
        const val = String(readWinEnv(name) || '').trim();
        if (val) envVarMap.set(name, { name, value: val, source: 'windows-user-env' });
      }
    }
  }

  const matchedPorts = new Set();
  const matchedNames = new Set();
  if (Array.isArray(lease?.listeners)) {
    for (const l of lease.listeners) {
      if (l?.name) matchedNames.add(l.name);
      if (l?.port) matchedPorts.add(Number(l.port));
    }
  }
  for (const ev of envVarMap.values()) {
    const p = parseLoopbackPort(ev.value);
    if (p) matchedPorts.add(p);
  }

  const resolvedClashDir = findClashConfigDir(clashDir);
  const listeners = [];
  if (resolvedClashDir) {
    const mergePath = join(resolvedClashDir, 'profiles', 'Merge.yaml');
    const runtimePath = join(resolvedClashDir, 'clash-verge.yaml');
    const mergedList = [
      ...(existsSync(mergePath) ? parseListenersFromYaml(readFileSync(mergePath, 'utf8')) : []),
      ...(existsSync(runtimePath) ? parseListenersFromYaml(readFileSync(runtimePath, 'utf8')) : [])
    ];
    const seenKey = new Set();
    const prefix = `${String(providerId).toLowerCase()}-`;
    for (const l of mergedList) {
      const isMatch = matchedNames.has(l.name)
        || (l.port && matchedPorts.has(Number(l.port)))
        || l.name.toLowerCase().startsWith(prefix);
      const dedupKey = `${l.name}:${l.port}`;
      if (isMatch && !seenKey.has(dedupKey)) {
        seenKey.add(dedupKey);
        listeners.push(l);
      }
    }
  }

  const envVars = [...envVarMap.values()];
  return {
    providerId,
    leasePath,
    hasLeaseFile: Boolean(lease),
    clashDir: resolvedClashDir,
    listeners,
    envVars,
    hasArtifacts: listeners.length > 0 || envVars.length > 0 || Boolean(lease)
  };
}

export function buildEgressCleanupSuggestion({
  providerId,
  providerManifest = null,
  reason,
  slots = [],
  dataDir,
  clashDir = null,
  env = process.env,
  allowWindowsRegistry = true,
  listWinEnvNames = listWindowsUserEnvNames,
  readWinEnv = readWindowsUserEnv
} = {}) {
  try {
    const managed = discoverProviderManagedEgress({
      providerId,
      providerManifest,
      dataDir,
      clashDir,
      env,
      allowWindowsRegistry,
      listWinEnvNames,
      readWinEnv
    });
    const slotLocalPorts = slots
      .map(s => parseLoopbackPort(s.proxyUrl || s.proxyRedacted))
      .filter(Boolean);
    const ports = [...new Set([
      ...managed.listeners.map(l => l.port).filter(Boolean),
      ...slotLocalPorts
    ])].sort((a, b) => a - b);
    const listenerNames = [...new Set(managed.listeners.map(l => l.name).filter(Boolean))];
    const envVarNames = [...new Set(managed.envVars.map(v => v.name).filter(Boolean))];

    if (ports.length === 0 && listenerNames.length === 0 && envVarNames.length === 0 && !managed.hasLeaseFile) {
      return null;
    }

    const parts = [];
    if (ports.length > 0) parts.push(`local proxy port(s) [${ports.join(', ')}]`);
    if (envVarNames.length > 0) parts.push(`env var(s) [${envVarNames.join(', ')}]`);
    return {
      providerId,
      reason,
      managedPorts: ports,
      managedListeners: listenerNames,
      managedEnvVars: envVarNames,
      teardownCommand: `node domain/cli.mjs teardown-egress --provider ${providerId}`,
      promptUser: `Provider "${providerId}" triggered ${reason} while temporary ${parts.join(' and ')} remain configured. Ask the user whether to run "teardown-egress --provider ${providerId}" to dismantle them.`
    };
  } catch {
    return null;
  }
}

async function clashApiFetch(controller, path, { method = 'GET', body = null, timeoutMs = 8000 } = {}) {
  const headers = { Accept: 'application/json' };
  if (controller.secret) headers.Authorization = `Bearer ${controller.secret}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`${controller.baseUrl}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: ac.signal
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* plain text */ }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverHealthyClashNodes(controller, { timeoutMs = 4000 } = {}) {
  const proxiesRes = await clashApiFetch(controller, '/proxies', { timeoutMs: 8000 });
  if (!proxiesRes.ok || !proxiesRes.json?.proxies) {
    throw new Error(`Clash GET /proxies failed with HTTP ${proxiesRes.status}`);
  }
  const realNodes = Object.values(proxiesRes.json.proxies)
    .filter(p => p && !NON_NODE_TYPES.has(p.type) && !INFO_NODE_RE.test(p.name));

  const tested = await Promise.all(realNodes.map(async node => {
    const q = new URLSearchParams({ url: 'http://www.gstatic.com/generate_204', timeout: String(timeoutMs) });
    const delayRes = await clashApiFetch(
      controller,
      `/proxies/${encodeURIComponent(node.name)}/delay?${q.toString()}`,
      { timeoutMs: timeoutMs + 2000 }
    );
    const delay = Number(delayRes.json?.delay);
    if (!delayRes.ok || !Number.isFinite(delay) || delay <= 0) return null;
    return { name: node.name, type: node.type, delay };
  }));

  return tested.filter(Boolean).sort((a, b) => a.delay - b.delay);
}

export async function ensureClashEgress({
  providerId,
  dataDir,
  basePort = 7898,
  clashDir = null,
  envFile,
  envVars,
  proxyUrls,
  persistEnv = false,
  dryRun = false,
  allProxy = false,
  timeoutMs = 4000,
  env = process.env,
  allowWindowsRegistry = true
} = {}) {
  const bundle = await loadProvider(providerId, { dataDir });
  const { slots, missing } = resolveProviderSlots(bundle.manifest, {
    envFile,
    envVars,
    proxyUrls,
    env,
    allowWindowsRegistry
  });

  if (slots.length === 0) {
    return { ok: false, providerId, message: 'No active API keys discovered', missingSlots: missing };
  }

  // Probe current egress IPs across all slots in parallel
  const initialProbes = await Promise.all(slots.map(async slot => {
    const transport = createSlotTransport({ proxyUrl: slot.proxyUrl, keepAlive: false, maxSockets: 1 });
    try {
      const res = await probeSlotEgressIp(slot, { fetchImpl: transport.fetchImpl });
      return { slot, ip: res.ip, detail: res.detail || null };
    } finally {
      transport.close();
    }
  }));

  const usedIps = new Set();
  const keptPorts = new Set();
  const slotsNeedingEgress = [];
  let directReserved = false;

  for (const item of initialProbes) {
    const { slot, ip } = item;
    if (!slot.proxyUrl) {
      if (!allProxy && !directReserved && ip && !usedIps.has(ip)) {
        directReserved = true;
        usedIps.add(ip);
      } else {
        slotsNeedingEgress.push(item);
      }
      continue;
    }
    if (ip && !usedIps.has(ip)) {
      usedIps.add(ip);
      const p = parseLoopbackPort(slot.proxyUrl);
      if (p) keptPorts.add(p);
    } else {
      slotsNeedingEgress.push(item);
    }
  }

  if (slotsNeedingEgress.length === 0) {
    return {
      ok: true,
      providerId,
      alreadyIsolated: true,
      changed: false,
      slots: initialProbes.map(({ slot, ip, detail }) => ({
        slotId: slot.slotId,
        label: slot.label,
        proxyUrl: slot.proxyUrl,
        egressIp: ip,
        egressDetail: detail
      }))
    };
  }

  const resolvedClashDir = findClashConfigDir(clashDir);
  if (!resolvedClashDir) {
    throw new Error('Clash Verge configuration directory not found; pass --clash-dir explicitly');
  }
  const controller = parseClashControllerConfig(resolvedClashDir);
  const mergePath = join(resolvedClashDir, 'profiles', 'Merge.yaml');
  const runtimePath = join(resolvedClashDir, 'clash-verge.yaml');
  const mergeText = existsSync(mergePath) ? readFileSync(mergePath, 'utf8') : '';
  const runtimeText = existsSync(runtimePath) ? readFileSync(runtimePath, 'utf8') : '';
  const existingListeners = [
    ...parseListenersFromYaml(mergeText),
    ...parseListenersFromYaml(runtimeText)
  ];
  const existingByPort = new Map();
  for (const l of existingListeners) {
    if (l.port && !existingByPort.has(l.port)) existingByPort.set(l.port, l);
  }
  const usedPorts = new Set(existingListeners.map(l => l.port).filter(Boolean));
  for (const s of slots) {
    const p = parseLoopbackPort(s.proxyUrl);
    if (p) usedPorts.add(p);
  }
  const usedNodes = new Set(existingListeners.map(l => l.proxy).filter(Boolean));

  const healthyNodes = await discoverHealthyClashNodes(controller, { timeoutMs });
  const candidateNodes = healthyNodes.filter(n => !usedNodes.has(n.name));
  if (candidateNodes.length < slotsNeedingEgress.length) {
    throw new Error(
      `Need ${slotsNeedingEgress.length} unused healthy Clash nodes, found only ${candidateNodes.length}`
    );
  }

  let nextPort = Number(basePort) || 7898;
  let candidateCursor = 0;
  const allocatedPortsThisRun = new Set();
  const plannedAdditions = [];
  for (let i = 0; i < slotsNeedingEgress.length; i += 1) {
    const { slot, ip } = slotsNeedingEgress[i];
    const node = candidateNodes[candidateCursor++];
    const ownPort = parseLoopbackPort(slot.proxyUrl);
    const reuseOwnPort = Boolean(ownPort && !keptPorts.has(ownPort) && !allocatedPortsThisRun.has(ownPort));
    let assignedPort;
    if (reuseOwnPort) {
      assignedPort = ownPort;
    } else {
      while (usedPorts.has(nextPort) || allocatedPortsThisRun.has(nextPort)) nextPort += 1;
      assignedPort = nextPort;
      usedPorts.add(assignedPort);
    }
    allocatedPortsThisRun.add(assignedPort);
    const existingListener = reuseOwnPort ? existingByPort.get(assignedPort) : null;
    const suffix = String(slot.sourceTag || slot.slotId).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    plannedAdditions.push({
      slotId: slot.slotId,
      label: slot.label,
      proxyEnvVar: `${slot.label}_PROXY`,
      proxyUrl: `http://127.0.0.1:${assignedPort}`,
      reusedExistingPort: reuseOwnPort,
      reason: reuseOwnPort ? (ip ? 'ip-collision-repin' : 'dead-node-repin') : 'new-port-allocation',
      listener: {
        name: existingListener?.name || `${providerId}-${suffix}`,
        type: 'mixed',
        port: assignedPort,
        listen: '127.0.0.1',
        proxy: node.name
      },
      nodeDelayMs: node.delay
    });
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      providerId,
      clashDir: resolvedClashDir,
      plannedAdditions
    };
  }

  // Backup before modifying
  if (existsSync(mergePath) && !existsSync(`${mergePath}.bak`)) {
    copyFileSync(mergePath, `${mergePath}.bak`);
  }
  if (existsSync(runtimePath) && !existsSync(`${runtimePath}.bak`)) {
    copyFileSync(runtimePath, `${runtimePath}.bak`);
  }

  async function applyAndProbe() {
    const listenerDefs = plannedAdditions.map(p => p.listener);
    const updatedMerge = upsertListenersInYaml(mergeText, listenerDefs);
    const updatedRuntime = upsertListenersInYaml(runtimeText, listenerDefs);
    writeFileSync(mergePath, updatedMerge, 'utf8');
    writeFileSync(runtimePath, updatedRuntime, 'utf8');

    const reloadRes = await clashApiFetch(controller, '/configs?force=true', {
      method: 'PUT',
      body: { payload: updatedRuntime },
      timeoutMs: 10000
    });
    if (!reloadRes.ok) {
      throw new Error(`Mihomo hot-reload failed with HTTP ${reloadRes.status}: ${reloadRes.text.slice(0, 200)}`);
    }

    const overrideProxyMap = new Map(plannedAdditions.map(p => [p.slotId, p.proxyUrl]));
    const probes = await Promise.all(slots.map(async slot => {
      const effectiveProxy = overrideProxyMap.get(slot.slotId) ?? slot.proxyUrl;
      const transport = createSlotTransport({ proxyUrl: effectiveProxy, keepAlive: false, maxSockets: 1 });
      try {
        const res = await probeSlotEgressIp(slot, { fetchImpl: transport.fetchImpl });
        return {
          slotId: slot.slotId,
          label: slot.label,
          proxyUrl: effectiveProxy,
          egressIp: res.ip,
          egressDetail: res.detail || null
        };
      } finally {
        transport.close();
      }
    }));
    return { listenerDefs, probes };
  }

  let { listenerDefs, probes: finalProbes } = await applyAndProbe();
  // Auto-rotate planned slots if subscription update caused different node names to share an exit IP
  for (let round = 0; round < 3 && candidateCursor < candidateNodes.length; round += 1) {
    const seen = new Set();
    const collidingIds = new Set();
    // Keep non-planned healthy slots' IPs fixed first
    const plannedSet = new Set(plannedAdditions.map(p => p.slotId));
    for (const pr of finalProbes) {
      if (!plannedSet.has(pr.slotId) && pr.egressIp) seen.add(pr.egressIp);
    }
    for (const pr of finalProbes) {
      if (!plannedSet.has(pr.slotId)) continue;
      if (!pr.egressIp || seen.has(pr.egressIp)) collidingIds.add(pr.slotId);
      else seen.add(pr.egressIp);
    }
    if (collidingIds.size === 0) break;
    let rotated = false;
    for (const item of plannedAdditions) {
      if (!collidingIds.has(item.slotId) || candidateCursor >= candidateNodes.length) continue;
      const nextNode = candidateNodes[candidateCursor++];
      item.listener.proxy = nextNode.name;
      item.nodeDelayMs = nextNode.delay;
      rotated = true;
    }
    if (!rotated) break;
    ({ listenerDefs, probes: finalProbes } = await applyAndProbe());
  }

  const persistedVars = [];
  if (persistEnv) {
    for (const item of plannedAdditions) {
      writeWindowsUserEnv(item.proxyEnvVar, item.proxyUrl);
      persistedVars.push({ name: item.proxyEnvVar, value: item.proxyUrl });
    }
  }

  // Record non-secret egress lease so teardown-egress can cleanly dismantle all managed listeners & proxy env vars
  const leasePath = getEgressLeasePath(providerId, { dataDir });
  mkdirSync(resolve(leasePath, '..'), { recursive: true });
  const priorLease = existsSync(leasePath)
    ? (() => { try { return JSON.parse(readFileSync(leasePath, 'utf8')); } catch { return {}; } })()
    : {};
  const mergedLeaseListeners = [
    ...(Array.isArray(priorLease.listeners) ? priorLease.listeners : []).filter(
      old => !listenerDefs.some(n => n.name === old.name || Number(n.port) === Number(old.port))
    ),
    ...listenerDefs
  ];
  const mergedLeaseEnvVars = [
    ...(Array.isArray(priorLease.envVars) ? priorLease.envVars : []).filter(
      old => !persistedVars.some(n => n.name === old.name)
    ),
    ...persistedVars
  ];
  writeFileSync(leasePath, JSON.stringify({
    providerId,
    defaultEnvVar: bundle.manifest.defaultEnvVar || null,
    updatedAt: new Date().toISOString(),
    listeners: mergedLeaseListeners,
    envVars: mergedLeaseEnvVars
  }, null, 2) + '\n', 'utf8');

  const finalIps = finalProbes.map(p => p.egressIp).filter(Boolean);
  const distinctVerified = finalIps.length === finalProbes.length && new Set(finalIps).size === finalIps.length;

  return {
    ok: distinctVerified,
    providerId,
    alreadyIsolated: false,
    changed: true,
    distinctVerified,
    plannedAdditions,
    persistedVars,
    leasePath,
    slots: finalProbes
  };
}

export async function teardownClashEgress({
  providerId,
  dataDir,
  clashDir = null,
  dryRun = false,
  keepEnv = false,
  keepListeners = false,
  env = process.env,
  allowWindowsRegistry = true,
  listWinEnvNames = listWindowsUserEnvNames,
  readWinEnv = readWindowsUserEnv,
  deleteWinEnv = deleteWindowsUserEnv
} = {}) {
  const bundle = await loadProvider(providerId, { dataDir });
  const managed = discoverProviderManagedEgress({
    providerId,
    providerManifest: bundle.manifest,
    dataDir,
    clashDir,
    env,
    allowWindowsRegistry,
    listWinEnvNames,
    readWinEnv
  });

  if (!managed.hasArtifacts) {
    return {
      ok: true,
      providerId,
      alreadyClean: true,
      changed: false,
      removedListeners: [],
      removedEnvVars: []
    };
  }

  const targetListeners = keepListeners ? [] : managed.listeners;
  const targetEnvVars = keepEnv ? [] : managed.envVars.filter(v => v.source === 'windows-user-env' || v.source === 'lease');

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      providerId,
      clashDir: managed.clashDir,
      leasePath: managed.leasePath,
      plannedRemoveListeners: targetListeners,
      plannedRemoveEnvVars: targetEnvVars.map(v => v.name)
    };
  }

  const removedListeners = [];
  let reloaded = false;
  if (targetListeners.length > 0 && managed.clashDir) {
    const mergePath = join(managed.clashDir, 'profiles', 'Merge.yaml');
    const runtimePath = join(managed.clashDir, 'clash-verge.yaml');
    const matchOpts = {
      names: targetListeners.map(l => l.name),
      ports: targetListeners.map(l => l.port),
      providerPrefix: providerId
    };

    if (existsSync(mergePath)) {
      const mRes = removeListenersFromYaml(readFileSync(mergePath, 'utf8'), matchOpts);
      if (mRes.removed.length > 0) {
        writeFileSync(mergePath, mRes.text, 'utf8');
      }
    }
    if (existsSync(runtimePath)) {
      const rRes = removeListenersFromYaml(readFileSync(runtimePath, 'utf8'), matchOpts);
      if (rRes.removed.length > 0) {
        writeFileSync(runtimePath, rRes.text, 'utf8');
        removedListeners.push(...rRes.removed);
        const controller = parseClashControllerConfig(managed.clashDir);
        const reloadRes = await clashApiFetch(controller, '/configs?force=true', {
          method: 'PUT',
          body: { payload: rRes.text },
          timeoutMs: 10000
        });
        if (!reloadRes.ok) {
          throw new Error(`Mihomo hot-reload after teardown failed with HTTP ${reloadRes.status}: ${reloadRes.text.slice(0, 200)}`);
        }
        reloaded = true;
      }
    }
    if (removedListeners.length === 0) {
      removedListeners.push(...targetListeners);
    }
  }

  const removedEnvVars = [];
  if (targetEnvVars.length > 0 && allowWindowsRegistry) {
    for (const v of targetEnvVars) {
      deleteWinEnv(v.name);
      removedEnvVars.push(v.name);
    }
  }

  if (existsSync(managed.leasePath) && !keepEnv && !keepListeners) {
    rmSync(managed.leasePath, { force: true });
  }

  return {
    ok: true,
    providerId,
    alreadyClean: false,
    changed: removedListeners.length > 0 || removedEnvVars.length > 0 || managed.hasLeaseFile,
    reloaded,
    removedListeners,
    removedEnvVars
  };
}
