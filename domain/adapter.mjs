import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calibrateProvider, FRONTIER_CONTEXT_LADDER_K } from './lib/calibrate.mjs';
import {
  ensureClashEgress,
  parseListenersFromYaml,
  removeListenersFromYaml,
  teardownClashEgress,
  upsertListenersInYaml
} from './lib/clash-egress.mjs';
import { maskKey, parseDotEnv, redactSecrets, resolveSecret } from './lib/env.mjs';
import { allocateSlotHeaderProfiles, sanitizeLocalPaths } from './lib/headers.mjs';
import { planFleetIsolation } from './lib/isolation.mjs';
import { AimdSlotController, assertAllowedModel, PolicyViolationError, resolvePolicy } from './lib/policy.mjs';
import { listProviders, loadProvider, onboardProvider, resolveProviderSlots } from './lib/providers.mjs';
import { isTransientNetworkError, readJsonl, runFleetBatch } from './lib/engine.mjs';
import { probeFleet } from './lib/probe.mjs';
import { expandManifestItems, listRecipes, scaffoldProjectTask } from './lib/recipes.mjs';

function parseTaskInput(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes || '');
  const manifest = JSON.parse(text);
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Fleet task manifest must be a JSON object');
  }
  return manifest;
}

function runValidateFleet(input, { rules }) {
  const policy = resolvePolicy(rules);
  const manifest = parseTaskInput(input);
  const items = expandManifestItems(manifest, process.cwd());
  if (items.length === 0) throw new Error('Manifest must contain at least one item');

  const models = [
    ...(manifest.model ? [manifest.model] : []),
    ...(Array.isArray(manifest.models) ? manifest.models : []),
    ...(Array.isArray(manifest.fanoutModels) ? manifest.fanoutModels : []),
    ...(Array.isArray(manifest.fallbackModels) ? manifest.fallbackModels : [])
  ];
  for (const m of models) assertAllowedModel(m, policy);
  for (const item of items) {
    if (item.model) assertAllowedModel(item.model, policy);
  }

  const fleetDefs = Array.isArray(manifest.fleet) && manifest.fleet.length > 0
    ? manifest.fleet
    : [{ providerId: manifest.providerId || 'aiping', slots: manifest.slots || [{ id: 'default-slot' }] }];

  const syntheticSlots = [];
  for (const def of fleetDefs) {
    const slots = Array.isArray(def.slots) && def.slots.length > 0 ? def.slots : [{ id: `${def.providerId}-slot-1` }];
    slots.forEach((s, idx) => {
      syntheticSlots.push({
        slotId: s.id || `${def.providerId}-slot-${idx + 1}`,
        providerId: def.providerId,
        proxyUrl: s.proxyUrl || null,
        maxConcurrency: s.maxConcurrency || null
      });
    });
  }

  const isolation = planFleetIsolation(syntheticSlots, {
    isolationMode: manifest.isolationMode || policy.isolationMode,
    perKeyConcurrency: manifest.perKeyConcurrency || policy.perKeyConcurrency,
    maxTotalConcurrency: manifest.maxTotalConcurrency || policy.maxTotalConcurrency,
    minJitterMs: manifest.minJitterMs ?? policy.minJitterMs,
    maxJitterMs: manifest.maxJitterMs ?? policy.maxJitterMs,
    sharedGapMinMs: manifest.sharedGapMinMs ?? policy.sharedGapMinMs,
    sharedGapMaxMs: manifest.sharedGapMaxMs ?? policy.sharedGapMaxMs,
    headerProfileMode: manifest.headerProfileMode || policy.headerProfileMode
  });

  return JSON.stringify({
    validated: true,
    jobName: manifest.jobName || 'fleet-job',
    taskType: manifest.taskType || 'text',
    itemCount: items.length,
    models,
    isolationMode: isolation.isolationMode,
    effectiveTotalConcurrency: isolation.effectiveTotalConcurrency,
    providerPlans: isolation.providerPlans,
    warnings: isolation.warnings,
    items: items.map(it => ({ custom_id: it.custom_id, model: it.model || null }))
  }, null, 2);
}

function runCompilePlan(input, { rules }) {
  const policy = resolvePolicy(rules);
  const validated = JSON.parse(Buffer.isBuffer(input) ? input.toString('utf8') : String(input));
  return JSON.stringify({
    planVersion: '1.0',
    jobName: validated.jobName,
    taskType: validated.taskType,
    itemCount: validated.itemCount,
    isolationMode: validated.isolationMode,
    effectiveTotalConcurrency: validated.effectiveTotalConcurrency,
    providerPlans: validated.providerPlans,
    warnings: validated.warnings,
    activePolicy: {
      isolationMode: policy.isolationMode,
      perKeyConcurrency: policy.perKeyConcurrency,
      maxTotalConcurrency: policy.maxTotalConcurrency,
      sanitizeLocalPaths: policy.sanitizeLocalPaths
    },
    queue: validated.items
  }, null, 2);
}

export const steps = [
  { name: 'validate-fleet', run: runValidateFleet },
  { name: 'compile-plan', run: runCompilePlan }
];

export function verify(bytes) {
  const parsed = JSON.parse(Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes));
  assert.equal(parsed.planVersion, '1.0');
  assert.ok(parsed.itemCount > 0, 'Plan must have at least one item');
  assert.ok(Array.isArray(parsed.queue) && parsed.queue.length === parsed.itemCount);
  assert.ok(parsed.providerPlans && typeof parsed.providerPlans === 'object');
  return true;
}

function startLocalMockApi() {
  const received = [];
  let inFlightA = 0;
  let maxConcurrentA = 0;
  let rateLimitInjected = false;
  let concurrent429Threshold = 0;
  let exhaustKey2 = false;

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let jsonBody = null;
      try { jsonBody = rawBody ? JSON.parse(rawBody) : null; } catch { /* ignore */ }
      const auth = req.headers.authorization || '';
      const ua = req.headers['user-agent'] || '';

      if (req.url === '/v1/user/remain/points' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          code: 0,
          msg: 'OK',
          data: { gift_remain: 200.5, recharge_remain: 10.25, total_remain: 210.75 }
        }));
        return;
      }

      if (req.url === '/v1/models' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          object: 'list',
          data: [
            { id: 'Qwen3-32B' },
            { id: 'DeepSeek-V3.2' },
            { id: 'Qwen3-VL-30B-A3B-Instruct' }
          ]
        }));
        return;
      }

      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        inFlightA += 1;
        maxConcurrentA = Math.max(maxConcurrentA, inFlightA);
        received.push({ auth, ua, model: jsonBody?.model, body: jsonBody, at: Date.now() });

        if (exhaustKey2 && auth.includes('sk-exhausted-key')) {
          inFlightA -= 1;
          res.writeHead(402, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'insufficient_quota' } }));
          return;
        }

        if (rateLimitInjected || (concurrent429Threshold > 0 && inFlightA >= concurrent429Threshold)) {
          rateLimitInjected = false;
          inFlightA -= 1;
          res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '0' });
          res.end(JSON.stringify({ error: { message: 'rate limit temporary' } }));
          return;
        }

        setTimeout(() => {
          inFlightA -= 1;
          if (jsonBody?.stream) {
            res.writeHead(200, { 'Content-Type': 'text/event-stream' });
            res.write(`data: ${JSON.stringify({ model: jsonBody.model, choices: [{ delta: { reasoning_content: 'think ' } }] })}\n\n`);
            res.write(`data: ${JSON.stringify({ model: jsonBody.model, choices: [{ delta: { content: 'stream:' } }] })}\n\n`);
            res.write(`data: ${JSON.stringify({ model: jsonBody.model, choices: [{ delta: { content: jsonBody.model } }], usage: { prompt_tokens: 15, completion_tokens: 9, total_tokens: 24 } })}\n\n`);
            res.end('data: [DONE]\n\n');
            return;
          }
          const wantsJson = jsonBody?.response_format?.type === 'json_object';
          const content = wantsJson
            ? JSON.stringify({ ok: true, model: jsonBody.model })
            : `ok:${jsonBody?.model}`;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            id: 'chatcmpl-test',
            model: jsonBody?.model,
            choices: [{ index: 0, message: { role: 'assistant', content } }],
            usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 }
          }));
        }, 25);
        return;
      }

      if (req.url === '/v1/egress-ip' && req.method === 'GET') {
        const ip = req.headers['x-mock-egress-ip'] || '203.0.113.10';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ip }));
        return;
      }

      if (req.url === '/v1/egress-ip-same' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ip: '203.0.113.10' }));
        return;
      }

      res.writeHead(404);
      res.end('not found');
    });
  });

  return new Promise(resolvePromise => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolvePromise({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        received,
        getMaxConcurrent: () => maxConcurrentA,
        resetMetrics: () => {
          received.length = 0;
          maxConcurrentA = 0;
        },
        injectSingle429: () => { rateLimitInjected = true; },
        setConcurrent429Threshold: n => { concurrent429Threshold = n; },
        setExhaustKey2: flag => { exhaustKey2 = flag; },
        close: () => new Promise(r => server.close(r))
      });
    });
  });
}

function startLocalHttpProxy(mockEgressIp = null) {
  let proxiedCount = 0;
  const server = http.createServer((clientReq, clientRes) => {
    proxiedCount += 1;
    const target = new URL(clientReq.url);
    const headers = { ...clientReq.headers };
    if (mockEgressIp) headers['x-mock-egress-ip'] = mockEgressIp;
    const proxyReq = http.request({
      hostname: target.hostname,
      port: Number(target.port) || 80,
      path: `${target.pathname}${target.search}`,
      method: clientReq.method,
      headers
    }, proxyRes => {
      clientRes.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(clientRes);
    });
    proxyReq.on('error', err => {
      clientRes.writeHead(502);
      clientRes.end(err.message);
    });
    clientReq.pipe(proxyReq);
  });

  return new Promise(resolvePromise => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolvePromise({
        proxyUrl: `http://127.0.0.1:${port}`,
        getCount: () => proxiedCount,
        close: () => new Promise(r => server.close(r))
      });
    });
  });
}

export async function test({ rules }) {
  const checks = [];

  // 1. Policy & rules validation (empty, valid multi-rule, invalid, conflict, rollback)
  const activePolicy = resolvePolicy(rules);
  assert.ok(activePolicy.perKeyConcurrency >= 1 && activePolicy.perKeyConcurrency <= 16);
  const composed = resolvePolicy({
    r1: { isolationMode: 'strict-proxy', perKeyConcurrency: 3 },
    r2: { blockedModelPatterns: ['^deprecated-'], minJitterMs: 100, maxJitterMs: 500 }
  });
  assert.equal(composed.isolationMode, 'strict-proxy');
  assert.equal(composed.perKeyConcurrency, 3);
  assert.throws(() => assertAllowedModel('deprecated-v1', composed), err => err.code === 'MODEL_BLOCKED');
  assert.equal(assertAllowedModel('Qwen3-32B', composed), 'Qwen3-32B');
  // Rollback simulation: removing r2 restores allowance
  const rolledBack = resolvePolicy({ r1: { isolationMode: 'strict-proxy', perKeyConcurrency: 3 } });
  assert.equal(assertAllowedModel('deprecated-v1', rolledBack), 'deprecated-v1');
  assert.throws(() => resolvePolicy({ bad: { isolationMode: 'invalid' } }), PolicyViolationError);
  assert.throws(() => resolvePolicy({ bad: { minJitterMs: 1000, maxJitterMs: 200 } }), PolicyViolationError);
  checks.push('policy-rules-validation-and-rollback');

  // 2. Env file + secret masking + path sanitization
  const sandbox = mkdtempSync(join(tmpdir(), 'compute-fleet-test-'));
  const api = await startLocalMockApi();
  const proxy1 = await startLocalHttpProxy('198.51.100.20');
  const proxy2 = await startLocalHttpProxy('198.51.100.21');

  try {
    const envPath = join(sandbox, 'team.env');
    writeFileSync(envPath, [
      '# Team keys',
      'TEAM_KEY_1="sk-member-alpha-1234567890"',
      "export TEAM_KEY_2='sk-member-beta-0987654321'"
    ].join('\n'), 'utf8');
    const parsedEnv = parseDotEnv(readFileSync(envPath, 'utf8'));
    assert.equal(parsedEnv.TEAM_KEY_1, 'sk-member-alpha-1234567890');
    assert.equal(parsedEnv.TEAM_KEY_2, 'sk-member-beta-0987654321');
    const resolved = resolveSecret({ envVar: 'TEAM_KEY_1', envFile: envPath, env: {}, allowWindowsRegistry: false });
    assert.equal(resolved.value, 'sk-member-alpha-1234567890');
    assert.ok(resolved.source.startsWith('env-file:'));
    assert.equal(maskKey(resolved.value), 'sk-mem...7890');
    assert.equal(
      redactSecrets(`Bearer ${resolved.value}`, [resolved.value]),
      'Bearer sk-mem...7890'
    );
    assert.equal(
      sanitizeLocalPaths('Read C:\\Users\\alice\\docs\\a.md and /Users/bob/b.md'),
      'Read <LOCAL_HOME>\\docs\\a.md and <LOCAL_HOME>/b.md'
    );
    checks.push('env-file-masking-and-path-sanitization');

    // 3. Dual-layer isolated provider onboarding
    const isolatedDataDir = join(sandbox, 'data-providers');
    const onboarded = await onboardProvider({
      id: 'hackathon-cloud',
      name: 'Hackathon Cloud',
      docUrl: 'https://docs.hackathon-cloud.example/api',
      baseUrl: api.baseUrl,
      envVar: 'TEAM_KEY',
      envFile: envPath,
      balancePath: '/user/remain/points',
      currency: 'CNY',
      dataDir: isolatedDataDir
    });
    assert.ok(existsSync(onboarded.manifestPath));
    assert.ok(existsSync(onboarded.okfPath));
    assert.ok(existsSync(onboarded.envExamplePath));
    const allProviders = listProviders({ dataDir: isolatedDataDir });
    assert.ok(allProviders.some(p => p.id === 'aiping' && p.source === 'builtin'));
    assert.ok(allProviders.some(p => p.id === 'hackathon-cloud' && p.source === 'user'));
    const loaded = await loadProvider('hackathon-cloud', { dataDir: isolatedDataDir });
    const discovered = resolveProviderSlots(loaded.manifest, { env: {}, allowWindowsRegistry: false });
    assert.equal(discovered.slots.length, 2);
    checks.push('dual-layer-isolated-provider-onboarding');

    // 4. Isolation planner: distinct proxies, duplicate rejection, strict-proxy fail-closed, auto soft fallback
    const profiles = allocateSlotHeaderProfiles(['s1', 's2', 's3'], { mode: 'per-slot' });
    assert.equal(new Set([profiles.get('s1').id, profiles.get('s2').id, profiles.get('s3').id]).size, 3);

    assert.throws(() => planFleetIsolation([
      { slotId: 's1', providerId: 'aiping', proxyUrl: proxy1.proxyUrl },
      { slotId: 's2', providerId: 'aiping', proxyUrl: proxy1.proxyUrl }
    ], { isolationMode: 'auto' }), err => err.code === 'DUPLICATE_SLOT_PROXY');

    assert.throws(() => planFleetIsolation([
      { slotId: 's1', providerId: 'aiping', proxyUrl: null },
      { slotId: 's2', providerId: 'aiping', proxyUrl: null }
    ], { isolationMode: 'strict-proxy' }), err => err.code === 'DISTINCT_PROXY_REQUIRED');

    const softPlan = planFleetIsolation([
      { slotId: 's1', providerId: 'aiping', proxyUrl: null },
      { slotId: 's2', providerId: 'aiping', proxyUrl: null }
    ], { isolationMode: 'auto' });
    assert.equal(softPlan.providerPlans.aiping.egressMode, 'shared-soft-isolated');
    assert.equal(softPlan.providerPlans.aiping.siblingSerialize, true);
    assert.equal(softPlan.providerPlans.aiping.effectivePerKeyCap, 1);
    assert.ok(softPlan.warnings.length >= 1);

    // Mixed 1 direct + 1 distinct proxy unlocks parallel egress; 2 direct + 1 proxy still serializes
    const mixedPlan = planFleetIsolation([
      { slotId: 's1', providerId: 'aiping', proxyUrl: null },
      { slotId: 's2', providerId: 'aiping', proxyUrl: proxy1.proxyUrl }
    ], { isolationMode: 'auto', perKeyConcurrency: 3 });
    assert.equal(mixedPlan.providerPlans.aiping.egressMode, 'mixed-direct-and-proxies');
    assert.equal(mixedPlan.providerPlans.aiping.siblingSerialize, false);
    assert.equal(mixedPlan.effectiveTotalConcurrency, 6);

    const twoDirectPlan = planFleetIsolation([
      { slotId: 's1', providerId: 'aiping', proxyUrl: null },
      { slotId: 's2', providerId: 'aiping', proxyUrl: null },
      { slotId: 's3', providerId: 'aiping', proxyUrl: proxy1.proxyUrl }
    ], { isolationMode: 'auto', perKeyConcurrency: 3 });
    assert.equal(twoDirectPlan.providerPlans.aiping.egressMode, 'shared-soft-isolated');
    assert.equal(twoDirectPlan.providerPlans.aiping.siblingSerialize, true);
    checks.push('adaptive-hybrid-slot-isolation-modes');

    // 5. Real local multi-proxy HTTP tunnel + probe + batch + path redaction + structured JSON
    const probeReport = await probeFleet({
      providerId: 'hackathon-cloud',
      dataDir: isolatedDataDir,
      includeModels: true,
      slotConfigs: [
        { id: 'slot-p1', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: proxy1.proxyUrl },
        { id: 'slot-p2', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy2.proxyUrl }
      ],
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(probeReport.ok, true);
    assert.equal(probeReport.providerPlans['hackathon-cloud'].egressMode, 'distinct-proxies');
    assert.equal(probeReport.slots.length, 2);
    assert.notEqual(probeReport.slots[0].headerProfile, probeReport.slots[1].headerProfile);
    assert.equal(probeReport.slots[0].balance.totalRemain, 210.75);
    assert.equal(probeReport.models['hackathon-cloud'].totalCount, 3);
    assert.ok(proxy1.getCount() >= 1 && proxy2.getCount() >= 1);

    // 5b. Real egress IP deduplication audit (distinct mixed direct+proxy passes; silent IP collision warns)
    const distinctEgressProbe = await probeFleet({
      providerId: 'hackathon-cloud',
      dataDir: isolatedDataDir,
      checkEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip`,
      slotConfigs: [
        { id: 'slot-direct', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: null },
        { id: 'slot-proxy1', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy1.proxyUrl }
      ],
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(distinctEgressProbe.providerPlans['hackathon-cloud'].egressMode, 'mixed-direct-and-proxies');
    assert.equal(distinctEgressProbe.egressAudit?.checked, true);
    assert.equal(distinctEgressProbe.egressAudit?.verified, true);
    assert.equal(distinctEgressProbe.egressAudit?.collisions.length, 0);
    assert.equal(distinctEgressProbe.slots[0].egressIp, '203.0.113.10');
    assert.equal(distinctEgressProbe.slots[1].egressIp, '198.51.100.20');

    const collisionEgressProbe = await probeFleet({
      providerId: 'hackathon-cloud',
      dataDir: isolatedDataDir,
      checkEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip-same`,
      slotConfigs: [
        { id: 'slot-direct', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: null },
        { id: 'slot-proxy1', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy1.proxyUrl }
      ],
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(collisionEgressProbe.egressAudit?.checked, true);
    assert.equal(collisionEgressProbe.egressAudit?.verified, false);
    assert.equal(collisionEgressProbe.egressAudit?.collisions.length, 1);
    assert.ok(collisionEgressProbe.warnings.some(w => w.includes('DUPLICATE_REAL_EGRESS_IP')));

    // 5c. Runtime preflight real egress IP guard in runFleetBatch (auto-downgrade on collision, fail-closed in strict-proxy, parallel on distinct IPs)
    api.resetMetrics();
    const collisionRun = await runFleetBatch({
      manifest: {
        jobName: 'runtime-egress-collision-downgrade',
        minJitterMs: 5,
        maxJitterMs: 10,
        sharedGapMinMs: 15,
        sharedGapMaxMs: 25,
        fleet: [{
          providerId: 'hackathon-cloud',
          slots: [
            { id: 'rt-direct', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: null },
            { id: 'rt-proxy1', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy1.proxyUrl }
          ]
        }],
        model: 'Qwen3-32B',
        items: [
          { custom_id: 'c-1', inputText: 'one' },
          { custom_id: 'c-2', inputText: 'two' },
          { custom_id: 'c-3', inputText: 'three' }
        ]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-egress-collision'),
      dataDir: isolatedDataDir,
      verifyEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip-same`,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(collisionRun.status, 'completed');
    assert.equal(collisionRun.egressAudit?.checked, true);
    assert.equal(collisionRun.egressAudit?.verified, false);
    assert.equal(collisionRun.egressAudit?.downgraded, true);
    assert.equal(collisionRun.providerPlans['hackathon-cloud'].egressMode, 'shared-soft-isolated');
    assert.equal(collisionRun.providerPlans['hackathon-cloud'].siblingSerialize, true);
    assert.equal(api.getMaxConcurrent(), 1, 'Runtime egress collision must force serialized execution');
    assert.ok(collisionRun.warnings.some(w => w.includes('DUPLICATE_REAL_EGRESS_IP')));

    api.resetMetrics();
    await assert.rejects(() => runFleetBatch({
      manifest: {
        jobName: 'runtime-egress-strict-reject',
        isolationMode: 'strict-proxy',
        fleet: [{
          providerId: 'hackathon-cloud',
          slots: [
            { id: 'rt-direct', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: null },
            { id: 'rt-proxy1', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy1.proxyUrl }
          ]
        }],
        model: 'Qwen3-32B',
        items: [{ custom_id: 's-1', inputText: 'should fail before request' }]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-egress-strict-reject'),
      dataDir: isolatedDataDir,
      verifyEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip-same`,
      env: {},
      allowWindowsRegistry: false
    }), err => err.code === 'DUPLICATE_REAL_EGRESS_IP');
    assert.equal(api.received.length, 0, 'strict-proxy egress collision must abort before sending chat requests');

    api.resetMetrics();
    const distinctRun = await runFleetBatch({
      manifest: {
        jobName: 'runtime-egress-distinct-parallel',
        perKeyConcurrency: 2,
        minJitterMs: 5,
        maxJitterMs: 10,
        fleet: [{
          providerId: 'hackathon-cloud',
          slots: [
            { id: 'rt-direct', envVar: 'TEAM_KEY_1', envFile: envPath, proxyUrl: null },
            { id: 'rt-proxy1', envVar: 'TEAM_KEY_2', envFile: envPath, proxyUrl: proxy1.proxyUrl }
          ]
        }],
        model: 'Qwen3-32B',
        items: [
          { custom_id: 'd-1', inputText: 'one' },
          { custom_id: 'd-2', inputText: 'two' },
          { custom_id: 'd-3', inputText: 'three' },
          { custom_id: 'd-4', inputText: 'four' }
        ]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-egress-distinct'),
      dataDir: isolatedDataDir,
      verifyEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip`,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(distinctRun.status, 'completed');
    assert.equal(distinctRun.egressAudit?.verified, true);
    assert.equal(distinctRun.egressAudit?.downgraded, false);
    assert.equal(distinctRun.providerPlans['hackathon-cloud'].egressMode, 'mixed-direct-and-proxies');
    assert.ok(api.getMaxConcurrent() >= 2, 'Verified distinct mixed egress must execute in parallel');

    // 5d. Clash Verge Merge.yaml listeners upsert idempotency
    const sampleYaml = 'mode: rule\nmixed-port: 7897\n';
    const withOne = upsertListenersInYaml(sampleYaml, [
      { name: 'my-cloud-key2', type: 'mixed', port: 7898, listen: '127.0.0.1', proxy: 'Node-A' }
    ]);
    const withTwo = upsertListenersInYaml(withOne, [
      { name: 'my-cloud-key2', type: 'mixed', port: 7898, listen: '127.0.0.1', proxy: 'Node-A-Updated' },
      { name: 'my-cloud-key3', type: 'mixed', port: 7899, listen: '127.0.0.1', proxy: 'Node-B' }
    ]);
    const parsedListeners = parseListenersFromYaml(withTwo);
    assert.equal(parsedListeners.length, 2);
    assert.equal(parsedListeners[0].proxy, 'Node-A-Updated');
    assert.equal(parsedListeners[1].port, 7899);
    assert.ok(withTwo.includes('mixed-port: 7897'));

    // 5d-2. 0-indent YAML sequence regression (Clash Verge generated clash-verge.yaml format)
    const zeroIndentRuntime = [
      'mode: rule',
      'mixed-port: 7897',
      'listeners:',
      '- name: my-cloud-key2',
      '  type: mixed',
      '  port: 7898',
      '  listen: 127.0.0.1',
      '  proxy: "Node-A"',
      '- name: my-cloud-key3',
      '  type: mixed',
      '  port: 7899',
      '  listen: 127.0.0.1',
      '  proxy: "Node-B"',
      'proxies:',
      '- name: Node-A',
      '  type: vless',
      ''
    ].join('\n');
    const parsedZero = parseListenersFromYaml(zeroIndentRuntime);
    assert.equal(parsedZero.length, 2, 'Must parse 0-indented YAML block sequence items under listeners:');
    assert.deepEqual(parsedZero.map(x => x.port), [7898, 7899]);
    const upsertedZero = upsertListenersInYaml(zeroIndentRuntime, [
      { name: 'my-cloud-key4', type: 'mixed', port: 7900, listen: '127.0.0.1', proxy: 'Node-C' }
    ]);
    const parsedAfterZero = parseListenersFromYaml(upsertedZero);
    assert.equal(parsedAfterZero.length, 3, 'Upserting into 0-indent YAML must preserve existing listeners and add new one');
    assert.deepEqual(parsedAfterZero.map(x => x.port), [7898, 7899, 7900]);
    assert.ok(upsertedZero.includes('\nproxies:\n- name: Node-A'), 'Following top-level proxies: block must stay intact');
    const listenersSlice = upsertedZero.slice(upsertedZero.indexOf('listeners:'), upsertedZero.indexOf('\nproxies:'));
    assert.ok(!/\n- name:/.test(listenersSlice), 'Must never emit mixed-indent listeners sequence');
    const removedZero = removeListenersFromYaml(zeroIndentRuntime, { names: ['my-cloud-key2'] });
    assert.equal(removedZero.removed.length, 1);
    assert.equal(removedZero.kept.length, 1);
    assert.equal(parseListenersFromYaml(removedZero.text)[0].port, 7899);
    assert.ok(removedZero.text.includes('\nproxies:\n- name: Node-A'));

    // 5e. Symmetric teardown-egress (YAML removal + Mihomo reload + env removal) & proactive cleanupSuggestions
    const removedOne = removeListenersFromYaml(withTwo, { names: ['my-cloud-key2'] });
    assert.equal(removedOne.removed.length, 1);
    assert.equal(removedOne.kept.length, 1);
    assert.equal(parseListenersFromYaml(removedOne.text)[0].port, 7899);
    const removedAll = removeListenersFromYaml(removedOne.text, { ports: [7899] });
    assert.equal(removedAll.kept.length, 0);
    assert.ok(!removedAll.text.includes('listeners:'), 'Removing last listener must not leave empty listeners block');

    let reloadCalled = 0;
    const mockMihomo = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'PUT' && req.url.startsWith('/configs')) {
          reloadCalled += 1;
          res.writeHead(204);
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise(r => mockMihomo.listen(0, '127.0.0.1', r));
    try {
      const mPort = mockMihomo.address().port;
      const fakeClashDir = join(sandbox, 'fake-clash');
      mkdirSync(join(fakeClashDir, 'profiles'), { recursive: true });
      const baseRuntime = [
        `external-controller: 127.0.0.1:${mPort}`,
        'secret: test-secret',
        'mode: rule',
        'mixed-port: 7897',
        'listeners:',
        '  - name: hackathon-cloud-key2',
        '    type: mixed',
        '    port: 7898',
        '    listen: 127.0.0.1',
        '    proxy: "Node-A"',
        '  - name: other-provider-key2',
        '    type: mixed',
        '    port: 7899',
        '    listen: 127.0.0.1',
        '    proxy: "Node-B"',
        ''
      ].join('\n');
      writeFileSync(join(fakeClashDir, 'profiles', 'Merge.yaml'), baseRuntime, 'utf8');
      writeFileSync(join(fakeClashDir, 'clash-verge.yaml'), baseRuntime, 'utf8');

      const fakeEnvStore = { TEAM_KEY_2_PROXY: 'http://127.0.0.1:7898' };
      const deletedVars = [];
      const tdPreview = await teardownClashEgress({
        providerId: 'hackathon-cloud',
        dataDir: isolatedDataDir,
        clashDir: fakeClashDir,
        dryRun: true,
        env: {},
        allowWindowsRegistry: true,
        listWinEnvNames: () => Object.keys(fakeEnvStore),
        readWinEnv: k => fakeEnvStore[k] || ''
      });
      assert.equal(tdPreview.dryRun, true);
      assert.equal(tdPreview.plannedRemoveListeners.length, 1);
      assert.deepEqual(tdPreview.plannedRemoveEnvVars, ['TEAM_KEY_2_PROXY']);

      const tdDone = await teardownClashEgress({
        providerId: 'hackathon-cloud',
        dataDir: isolatedDataDir,
        clashDir: fakeClashDir,
        env: {},
        allowWindowsRegistry: true,
        listWinEnvNames: () => Object.keys(fakeEnvStore),
        readWinEnv: k => fakeEnvStore[k] || '',
        deleteWinEnv: k => {
          deletedVars.push(k);
          delete fakeEnvStore[k];
          return { name: k, removed: true };
        }
      });
      assert.equal(tdDone.ok, true);
      assert.equal(tdDone.reloaded, true);
      assert.equal(reloadCalled, 1);
      assert.deepEqual(deletedVars, ['TEAM_KEY_2_PROXY']);
      const keptListeners = parseListenersFromYaml(readFileSync(join(fakeClashDir, 'profiles', 'Merge.yaml'), 'utf8'));
      assert.equal(keptListeners.length, 1);
      assert.equal(keptListeners[0].name, 'other-provider-key2');
    } finally {
      await new Promise(r => mockMihomo.close(r));
    }

    // Probe with 0 active keys but leftover *_PROXY var surfaces proactive cleanupSuggestions
    const emptyProbe = await probeFleet({
      providerId: 'hackathon-cloud',
      dataDir: isolatedDataDir,
      envFile: join(sandbox, 'nonexistent.env'),
      env: { TEAM_KEY_ALPHA_PROXY: 'http://127.0.0.1:7898' },
      allowWindowsRegistry: false
    });
    assert.equal(emptyProbe.ok, false);
    assert.equal(emptyProbe.errorCode, 'NO_ACTIVE_SLOTS');
    assert.equal(emptyProbe.cleanupSuggestions?.length, 1);
    assert.equal(emptyProbe.cleanupSuggestions[0].reason, 'NO_ACTIVE_KEYS_WITH_LEFTOVER_EGRESS');
    assert.ok(emptyProbe.cleanupSuggestions[0].managedEnvVars.includes('TEAM_KEY_ALPHA_PROXY'));

    // 5f. Subscription-refresh resilience: transient dead-proxy failover & in-place port re-pinning
    assert.equal(isTransientNetworkError('Client network socket disconnected before secure TLS connection was established'), true);
    assert.equal(isTransientNetworkError('Proxy unreachable (http://127.0.0.1:7898): connect ECONNREFUSED'), true);
    assert.equal(isTransientNetworkError('HTTP 400 invalid JSON'), false);

    // Dead proxy on slot-1 must fail over transparently to healthy slot-2 with 0 item errors
    const deadProxyPort = 19991;
    const netFailoverRes = await runFleetBatch({
      manifest: {
        jobName: 'dead-proxy-failover',
        providerId: 'hackathon-cloud',
        minJitterMs: 5,
        maxJitterMs: 10,
        slots: [
          { id: 'dead-proxy-slot', apiKey: 'sk-dead-proxy-123456', proxyUrl: `http://127.0.0.1:${deadProxyPort}`, maxConcurrency: 1 },
          { id: 'healthy-proxy-slot', apiKey: 'sk-good-proxy-654321', proxyUrl: proxy2.proxyUrl, maxConcurrency: 2 }
        ],
        model: 'Qwen3-32B',
        items: [
          { custom_id: 'fo-net-1', inputText: 'net1' },
          { custom_id: 'fo-net-2', inputText: 'net2' }
        ]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-dead-proxy-failover'),
      dataDir: isolatedDataDir,
      rules: { fast: { aimdCooldownMs: 500 } },
      maxRetries: 2,
      verifyEgressIp: false,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(netFailoverRes.status, 'completed');
    assert.equal(netFailoverRes.completedItems, 2);
    assert.equal(netFailoverRes.errorCount, 0);
    assert.ok(netFailoverRes.warnings.some(w => w.includes('ensure-egress')), 'Must emit ensure-egress hint on dead proxy');

    // ensureClashEgress dry-run re-pins a dead existing port IN-PLACE instead of allocating a brand-new port
    const mockClashHealth = http.createServer((req, res) => {
      if (req.url === '/proxies') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          proxies: {
            'Node-A': { name: 'Node-A', type: 'Vless' },
            'Node-Fresh': { name: 'Node-Fresh', type: 'Vless' }
          }
        }));
        return;
      }
      if (req.url.includes('/delay')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ delay: 65 }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise(r => mockClashHealth.listen(0, '127.0.0.1', r));
    try {
      const mcPort = mockClashHealth.address().port;
      const healClashDir = join(sandbox, 'heal-clash');
      mkdirSync(join(healClashDir, 'profiles'), { recursive: true });
      const existingCfg = [
        `external-controller: 127.0.0.1:${mcPort}`,
        'secret: test-secret',
        'listeners:',
        '- name: hackathon-cloud-key2',
        '  type: mixed',
        `  port: ${deadProxyPort}`,
        '  listen: 127.0.0.1',
        '  proxy: "Node-A"',
        ''
      ].join('\n');
      writeFileSync(join(healClashDir, 'profiles', 'Merge.yaml'), existingCfg, 'utf8');
      writeFileSync(join(healClashDir, 'clash-verge.yaml'), existingCfg, 'utf8');

      const healPlan = await ensureClashEgress({
        providerId: 'hackathon-cloud',
        dataDir: isolatedDataDir,
        clashDir: healClashDir,
        dryRun: true,
        env: {
          TEAM_KEY_1: 'sk-k1-123456',
          TEAM_KEY_2: 'sk-k2-654321',
          TEAM_KEY_2_PROXY: `http://127.0.0.1:${deadProxyPort}`
        },
        allowWindowsRegistry: false
      });
      assert.equal(healPlan.ok, true);
      const repin = healPlan.plannedAdditions.find(p => p.label === 'TEAM_KEY_2');
      assert.ok(repin, 'Dead proxy slot must be planned for in-place re-pinning');
      assert.equal(repin.reusedExistingPort, true, 'Must reuse existing port in-place');
      assert.equal(repin.listener.port, deadProxyPort, 'Must preserve exact existing port');
      assert.equal(repin.listener.name, 'hackathon-cloud-key2', 'Must preserve existing listener name');
      assert.equal(repin.listener.proxy, 'Node-Fresh', 'Must switch to unused healthy node');
    } finally {
      await new Promise(r => mockClashHealth.close(r));
    }

    // 5g. Automatic self-healing inside runFleetBatch (no manual ensure-egress needed):
    //     (a) Preflight IP collision auto-heals in-flight and preserves parallel concurrency;
    //     (b) Mid-run proxy disconnect triggers debounced auto-heal + zero-drop item requeue.
    let healedCollision = false;
    let preflightHealCalls = 0;
    let healedProbeSeq = 0;
    const preflightHealRes = await runFleetBatch({
      manifest: {
        jobName: 'preflight-auto-heal',
        providerId: 'hackathon-cloud',
        minJitterMs: 5,
        maxJitterMs: 10,
        perKeyConcurrency: 2,
        slots: [
          { id: 'ah-direct', apiKey: 'sk-ah-1-123456' },
          { id: 'ah-proxy', apiKey: 'sk-ah-2-654321', proxyUrl: proxy2.proxyUrl }
        ],
        model: 'Qwen3-32B',
        items: [{ custom_id: 'ah-1', inputText: 'preflight heal check' }]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-preflight-auto-heal'),
      dataDir: isolatedDataDir,
      verifyEgressIp: true,
      egressCheckUrl: `${api.baseUrl}/egress-ip`,
      fetchImplOverride: async (url, init) => {
        if (String(url).endsWith('/egress-ip')) {
          const ip = healedCollision ? `203.0.113.${10 + (++healedProbeSeq)}` : '203.0.113.10';
          return { ok: true, status: 200, headers: { get: () => 'application/json' }, async text() { return JSON.stringify({ ip }); } };
        }
        return fetch(url, init);
      },
      autoHealFn: async () => {
        preflightHealCalls += 1;
        healedCollision = true;
        return { ok: true, changed: true, distinctVerified: true };
      },
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(preflightHealCalls, 1, 'Preflight collision must automatically invoke auto-heal once');
    assert.equal(preflightHealRes.status, 'completed');
    assert.equal(preflightHealRes.egressAudit?.autoHealed, true);
    assert.equal(preflightHealRes.egressAudit?.downgraded, false);
    assert.equal(preflightHealRes.egressAutoHeals?.length, 1);

    let midRunHealed = false;
    let midRunHealCalls = 0;
    const midRunHealRes = await runFleetBatch({
      manifest: {
        jobName: 'midrun-auto-heal',
        providerId: 'hackathon-cloud',
        minJitterMs: 5,
        maxJitterMs: 10,
        slots: [
          { id: 'mid-proxy', apiKey: 'sk-mid-123456', proxyUrl: proxy2.proxyUrl }
        ],
        model: 'Qwen3-32B',
        items: [{ custom_id: 'mid-1', inputText: 'mid-run heal check' }]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-midrun-auto-heal'),
      dataDir: isolatedDataDir,
      rules: { fast: { aimdCooldownMs: 500 } },
      maxRetries: 1,
      verifyEgressIp: false,
      fetchImplOverride: async (url, init) => {
        if (!midRunHealed) throw new Error('Proxy unreachable (http://127.0.0.1:7898): connect ECONNREFUSED');
        return fetch(url, init);
      },
      autoHealFn: async () => {
        midRunHealCalls += 1;
        midRunHealed = true;
        return { ok: true, changed: true, distinctVerified: true };
      },
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(midRunHealCalls, 1, 'Mid-run proxy disconnect must automatically invoke auto-heal');
    assert.equal(midRunHealRes.status, 'completed');
    assert.equal(midRunHealRes.completedItems, 1);
    assert.equal(midRunHealRes.errorCount, 0);
    assert.equal(midRunHealRes.egressAutoHeals?.[0]?.reason, 'runtime-proxy-disconnect');

    checks.push('distinct-proxy-tunnel-and-runtime-egress-guard');

    // 6. Soft-isolation serialized sibling execution + AIMD 429 recovery + 402 slot failover + resumable JSONL
    api.resetMetrics();
    api.injectSingle429();
    const outDir = join(sandbox, 'run-soft');
    const tinyPng = join(sandbox, 'dot.png');
    writeFileSync(tinyPng, Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    ));

    const manifest = {
      jobName: 'soft-resume-test',
      taskType: 'structured',
      isolationMode: 'auto',
      minJitterMs: 10,
      maxJitterMs: 25,
      sharedGapMinMs: 20,
      sharedGapMaxMs: 35,
      fleet: [{
        providerId: 'hackathon-cloud',
        slots: [
          { id: 'lead-1', envVar: 'TEAM_KEY_1', envFile: envPath },
          { id: 'member-2', envVar: 'TEAM_KEY_2', envFile: envPath }
        ]
      }],
      models: ['Qwen3-32B', 'DeepSeek-V3.2'],
      responseFormat: { type: 'json_object' },
      items: [
        { custom_id: 'i-1', inputText: 'Path C:\\Users\\alice\\note1.md' },
        { custom_id: 'i-2', inputText: 'Path C:\\Users\\alice\\note2.md' },
        { custom_id: 'i-3', inputText: 'Path C:\\Users\\alice\\note3.md', imagePaths: [tinyPng] },
        { custom_id: 'i-4', inputText: 'Path C:\\Users\\alice\\note4.md' }
      ]
    };

    const part1 = await runFleetBatch({
      manifest,
      baseDir: sandbox,
      outDir,
      dataDir: isolatedDataDir,
      limit: 2,
      trackBalance: true,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(part1.completedItems, 2);
    assert.equal(part1.remainingItems, 2);
    assert.equal(part1.providerPlans['hackathon-cloud'].egressMode, 'shared-soft-isolated');
    assert.equal(api.getMaxConcurrent(), 1, 'Shared-egress sibling slots must serialize on same provider');
    assert.ok(api.received.every(r => !JSON.stringify(r.body).includes('C:\\Users\\alice')));

    const requestsAfterPart1 = api.received.length;
    const part2 = await runFleetBatch({
      manifest,
      baseDir: sandbox,
      outDir,
      dataDir: isolatedDataDir,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(part2.status, 'completed');
    assert.equal(part2.completedItems, 4);
    assert.equal(part2.thisRunScheduled, 2, 'Resume must schedule only remaining 2 items');
    assert.equal(api.received.length, requestsAfterPart1 + 2, 'Zero duplicate API calls on resume');
    const allRes = readJsonl(join(outDir, 'results.jsonl'));
    assert.equal(allRes.length, 4);
    assert.ok(allRes.every(r => r.jsonValid === true));
    const visionReq = api.received.find(r => JSON.stringify(r.body).includes('data:image/png;base64,'));
    assert.ok(visionReq, 'Vision item must encode local image as base64 data URL');
    checks.push('soft-isolation-serialization-aimd-vision-and-zero-duplicate-resume');

    // 7. 402 Quota exhaustion failover from slot 2 to slot 1
    api.resetMetrics();
    api.setExhaustKey2(true);
    const failoverOut = join(sandbox, 'run-failover');
    const failoverRes = await runFleetBatch({
      manifest: {
        jobName: 'failover-test',
        minJitterMs: 5,
        maxJitterMs: 10,
        sharedGapMinMs: 5,
        sharedGapMaxMs: 10,
        fleet: [{
          providerId: 'hackathon-cloud',
          slots: [
            { id: 'healthy', apiKey: 'sk-healthy-key-123456' },
            { id: 'dying', apiKey: 'sk-exhausted-key-123456' }
          ]
        }],
        model: 'Qwen3-32B',
        items: [
          { custom_id: 'f-1', inputText: 'one' },
          { custom_id: 'f-2', inputText: 'two' },
          { custom_id: 'f-3', inputText: 'three' }
        ]
      },
      baseDir: sandbox,
      outDir: failoverOut,
      dataDir: isolatedDataDir,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(failoverRes.status, 'completed');
    assert.equal(failoverRes.completedItems, 3);
    checks.push('quota-402-slot-failover');

    // 7b. Dual-platform non-HOL-blocking parallel scheduling + per-slot maxConcurrency override
    await onboardProvider({
      id: 'fast-cloud',
      name: 'Fast Cloud',
      docUrl: 'https://docs.fast-cloud.example/api',
      baseUrl: api.baseUrl,
      envVar: 'FAST_KEY',
      dataDir: isolatedDataDir
    });
    api.resetMetrics();
    api.setExhaustKey2(false);
    const dualOut = join(sandbox, 'run-dual');
    const dualRes = await runFleetBatch({
      manifest: {
        jobName: 'dual-platform-non-hol',
        strictProviderPin: true,
        minJitterMs: 5,
        maxJitterMs: 10,
        fleet: [
          { providerId: 'hackathon-cloud', slots: [{ id: 'p-a', apiKey: 'sk-plat-a-123456', maxConcurrency: 1 }] },
          { providerId: 'fast-cloud', slots: [{ id: 'p-b', apiKey: 'sk-plat-b-654321', maxConcurrency: 3 }] }
        ],
        items: [
          { custom_id: 'a-1', providerId: 'hackathon-cloud', model: 'Qwen3-32B', inputText: 'a1' },
          { custom_id: 'a-2', providerId: 'hackathon-cloud', model: 'Qwen3-32B', inputText: 'a2' },
          { custom_id: 'b-1', providerId: 'fast-cloud', model: 'DeepSeek-V3.2', inputText: 'b1' },
          { custom_id: 'b-2', providerId: 'fast-cloud', model: 'DeepSeek-V3.2', inputText: 'b2' },
          { custom_id: 'b-3', providerId: 'fast-cloud', model: 'DeepSeek-V3.2', inputText: 'b3' }
        ]
      },
      baseDir: sandbox,
      outDir: dualOut,
      dataDir: isolatedDataDir,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(dualRes.status, 'completed');
    assert.equal(dualRes.completedItems, 5);
    assert.ok(dualRes.slots.find(s => s.slotId === 'p-b').finalAimdLimit === 3);
    assert.ok(api.getMaxConcurrent() >= 2, 'Dual platforms must run concurrently without HOL blocking');
    checks.push('dual-platform-non-hol-parallel-scheduling');

    // 7c. Regression checks: strictProviderPin partial-provider 402 (no deadlock), sanitized run-config,
    //     primary+numbered env slot uniqueness, duplicate slotId rejection, AIMD exhausted guard
    const savedCfg = readFileSync(join(dualOut, 'run-config.json'), 'utf8');
    assert.ok(!savedCfg.includes('sk-plat-a-123456') && !savedCfg.includes('sk-plat-b-654321'),
      'run-config.json must never persist inline apiKey');

    api.resetMetrics();
    api.setExhaustKey2(true);
    const partialExOut = join(sandbox, 'run-partial-exhaust');
    const partialEx = await runFleetBatch({
      manifest: {
        jobName: 'strict-pin-partial-exhaust',
        strictProviderPin: true,
        minJitterMs: 5,
        maxJitterMs: 10,
        fleet: [
          { providerId: 'hackathon-cloud', slots: [{ id: 'hc-ok', apiKey: 'sk-healthy-key-123456', maxConcurrency: 1 }] },
          { providerId: 'fast-cloud', slots: [{ id: 'fc-402', apiKey: 'sk-exhausted-key-123456', proxyUrl: proxy1.proxyUrl, maxConcurrency: 1 }] }
        ],
        items: [
          { custom_id: 'hc-1', providerId: 'hackathon-cloud', model: 'Qwen3-32B', inputText: 'ok1' },
          { custom_id: 'fc-1', providerId: 'fast-cloud', model: 'DeepSeek-V3.2', inputText: 'fail1' },
          { custom_id: 'hc-2', providerId: 'hackathon-cloud', model: 'Qwen3-32B', inputText: 'ok2' }
        ]
      },
      baseDir: sandbox,
      outDir: partialExOut,
      dataDir: isolatedDataDir,
      env: { FAST_KEY_PROXY: proxy1.proxyUrl },
      allowWindowsRegistry: false
    });
    assert.equal(partialEx.completedItems, 2);
    assert.equal(partialEx.errorCount, 1);
    assert.equal(partialEx.cleanupSuggestions?.length, 1);
    assert.equal(partialEx.cleanupSuggestions[0].providerId, 'fast-cloud');
    assert.equal(partialEx.cleanupSuggestions[0].reason, 'ALL_SLOTS_EXHAUSTED');

    const mixedSlots = resolveProviderSlots(loaded.manifest, {
      env: {
        TEAM_KEY: 'sk-primary-123456',
        TEAM_KEY_1: 'sk-second-654321',
        TEAM_KEY_ALPHA: 'sk-member-alpha-999888',
        TEAM_KEY_ALPHA_PROXY: 'http://127.0.0.1:18004'
      },
      proxyUrls: ['http://127.0.0.1:18001', 'http://127.0.0.1:18002', 'http://127.0.0.1:18003'],
      allowWindowsRegistry: false
    });
    assert.deepEqual(
      mixedSlots.slots.map(s => s.slotId),
      ['hackathon-cloud-slot-1', 'hackathon-cloud-slot-2', 'hackathon-cloud-slot-3', 'hackathon-cloud-slot-4']
    );
    assert.equal(mixedSlots.slots[1].proxyUrl, 'http://127.0.0.1:18002');
    assert.equal(mixedSlots.slots[2].proxyUrl, 'http://127.0.0.1:18003');
    assert.equal(mixedSlots.slots[3].label, 'TEAM_KEY_ALPHA');
    assert.equal(mixedSlots.slots[3].sourceTag, 'ALPHA');
    assert.equal(mixedSlots.slots[3].proxyUrl, 'http://127.0.0.1:18004');

    assert.throws(() => planFleetIsolation([
      { slotId: 'dup', providerId: 'aiping', proxyUrl: null },
      { slotId: 'dup', providerId: 'aiping', proxyUrl: null }
    ]), err => err.code === 'DUPLICATE_SLOT_ID');

    const softTotalPlan = planFleetIsolation([
      { slotId: 'sa', providerId: 'aiping', proxyUrl: null },
      { slotId: 'sb', providerId: 'aiping', proxyUrl: null }
    ], { isolationMode: 'auto' });
    assert.equal(softTotalPlan.effectiveTotalConcurrency, 1, 'Serialized sibling group must report effective concurrency 1');

    const aimdEx = new AimdSlotController({ maxConcurrency: 2, minConcurrency: 1, recoveryStreak: 1, cooldownMs: 500 });
    aimdEx.onQuotaExhausted();
    aimdEx.onSuccess();
    assert.equal(aimdEx.exhausted, true);
    assert.equal(aimdEx.currentLimit, 0);
    checks.push('backtest-audit-regression-hardening');

    // 7d. Provider calibration (gentle + stress 429 ceiling + write-back to provider.json/okf.md + full-output maxTokens="auto")
    api.resetMetrics();
    api.setExhaustKey2(false);
    const calReport = await calibrateProvider({
      providerId: 'hackathon-cloud',
      mode: 'gentle',
      model: 'Qwen3-32B',
      docMaxOutputTokens: 32768,
      docTimeoutMs: 240000,
      dataDir: isolatedDataDir,
      envFile: envPath,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(calReport.ok, true);
    assert.equal(calReport.calibratedLimits.omitMaxTokensSupported, true);
    assert.equal(calReport.calibratedLimits.maxOutputTokens, null);
    assert.equal(calReport.calibratedLimits.structuredJsonSupported, true);
    const persistedManifest = JSON.parse(readFileSync(join(isolatedDataDir, 'hackathon-cloud', 'provider.json'), 'utf8'));
    assert.ok(persistedManifest.calibratedLimits?.verifiedAt);
    const persistedOkf = readFileSync(join(isolatedDataDir, 'hackathon-cloud', 'okf.md'), 'utf8');
    assert.ok(persistedOkf.includes('实测校准口径'));

    // Verify stress mode stops immediately when 429 is encountered at concurrency >= 2
    api.setConcurrent429Threshold(2);
    const stressCal = await calibrateProvider({
      providerId: 'hackathon-cloud',
      mode: 'stress',
      model: 'Qwen3-32B',
      maxStressConcurrency: 4,
      writeBack: false,
      dataDir: isolatedDataDir,
      envFile: envPath,
      env: {},
      allowWindowsRegistry: false
    });
    api.setConcurrent429Threshold(0);
    assert.equal(stressCal.calibratedLimits.stressResult.firstRateLimitAt, 2);

    // Verify full-output default ("auto") omits artificial low max_tokens cap
    api.resetMetrics();
    await runFleetBatch({
      manifest: {
        jobName: 'full-output-auto-test',
        providerId: 'hackathon-cloud',
        minJitterMs: 5,
        maxJitterMs: 10,
        slots: [{ id: 'auto-out-1', envVar: 'TEAM_KEY_1', envFile: envPath }],
        model: 'Qwen3-32B',
        items: [{ custom_id: 'fo-1', inputText: 'full output check' }]
      },
      baseDir: sandbox,
      outDir: join(sandbox, 'run-full-out'),
      dataDir: isolatedDataDir,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal('max_tokens' in api.received[0].body, false, 'Default auto maxTokens must omit artificial low cap when supported');
    assert.deepEqual(FRONTIER_CONTEXT_LADDER_K, [128, 256, 512, 1024]);
    const ctxCal = await calibrateProvider({
      providerId: 'hackathon-cloud',
      mode: 'gentle',
      model: 'Qwen3-32B',
      probeContext: true,
      contextLadderK: [128, 256],
      writeBack: false,
      dataDir: isolatedDataDir,
      envFile: envPath,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(ctxCal.ok, true);
    assert.equal(ctxCal.calibratedLimits.contextProbeSteps[0].targetK, 128);
    assert.ok(ctxCal.calibratedLimits.verifiedMaxInputTokens >= 12);

    // Verify native SSE streaming collection (stream: true + usage assembly)
    const sseOut = join(sandbox, 'run-sse');
    const sseRes = await runFleetBatch({
      manifest: {
        jobName: 'sse-stream-test',
        providerId: 'hackathon-cloud',
        stream: true,
        minJitterMs: 5,
        maxJitterMs: 10,
        slots: [{ id: 'sse-1', envVar: 'TEAM_KEY_1', envFile: envPath }],
        model: 'Qwen3-32B',
        items: [{ custom_id: 'sse-item-1', inputText: 'stream check' }]
      },
      baseDir: sandbox,
      outDir: sseOut,
      dataDir: isolatedDataDir,
      env: {},
      allowWindowsRegistry: false
    });
    assert.equal(sseRes.completedItems, 1);
    const sseRow = readJsonl(join(sseOut, 'results.jsonl'))[0];
    assert.equal(sseRow.content, 'stream:Qwen3-32B');
    assert.equal(sseRow.usage.total_tokens, 24);
    assert.equal(sseRow.streamed, true);
    checks.push('provider-calibration-and-full-output-auto');

    // 8. AIMD unit transition + recipe scaffold + ASC offline steps
    const aimd = new AimdSlotController({ maxConcurrency: 4, minConcurrency: 1, recoveryStreak: 2, cooldownMs: 500 });
    aimd.onRateLimit(500, 1000);
    assert.equal(aimd.currentLimit, 2);
    aimd.onSuccess();
    aimd.onSuccess();
    assert.equal(aimd.currentLimit, 3);
    assert.ok(listRecipes().length >= 4);
    const scaffolded = scaffoldProjectTask({ recipeId: 'text-batch', targetDir: join(sandbox, 'task-demo') });
    assert.ok(existsSync(scaffolded.manifestPath));
    const sampleBuf = readFileSync(join(import.meta.dirname, 'fixtures', 'sample-fleet-task.json'));
    const step1 = runValidateFleet(sampleBuf, { rules });
    const step2 = runCompilePlan(Buffer.from(step1, 'utf8'), { rules });
    assert.equal(verify(Buffer.from(step2, 'utf8')), true);
    checks.push('aimd-recipes-and-asc-offline-pipeline');
  } finally {
    await Promise.all([api.close(), proxy1.close(), proxy2.close()]);
    rmSync(sandbox, { recursive: true, force: true });
  }

  return checks;
}
