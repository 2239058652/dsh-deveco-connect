import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createModelManager, createUsageMeter } from '../index.js';
import { DEVECO_PROVIDER, createDevecoAdapter } from '../provider.js';

const root = new URL('../', import.meta.url);
const read = (relative) => readFile(new URL(relative, root), 'utf8');
const host = await read('index.js');
const normalStop = await read('vendor/opencode-deveco/scripts/stop-windows.ps1');
const wmiStop = await read('stop-proxy-wmi.ps1');

const applyBody = host.slice(host.indexOf('export function apply(ctx, config) {'));
const applySetup = applyBody.slice(0, applyBody.indexOf('ctx.inject'));
assert.doesNotMatch(applySetup, /setInterval|fetchStatus\(|startProxy\(|startProxySafe\(/);
assert.match(applySetup, /ctx\.effect\(\(\) => async \(\) =>/);
assert.match(applySetup, /shuttingDown = true;[\s\S]*?Promise\.allSettled\(\[[\s\S]*?startInFlight[\s\S]*?restartInFlight[\s\S]*?\]\.filter\(Boolean\)\)[\s\S]*?await stopProxy\(lifecycleToken\)/);
assert.match(applySetup, /shuttingDown = true;\s*if \(startInFlight \|\| restartInFlight\) launchDetachedShutdownStop\(lifecycleToken\)/);
assert.match(applyBody, /shuttingDown = false;/);
assert.match(applyBody, /const lifecycleToken = randomUUID\(\);\s*fs\.writeFileSync\(LIFECYCLE_TOKEN_FILE, lifecycleToken, 'utf8'\)/);

const loginFlowStart = host.indexOf('async function loginFlow() {');
assert.ok(loginFlowStart > 0, 'loginFlow must be declared without the old force parameter');
const loginBody = host.slice(loginFlowStart, host.indexOf('async function logoutFlow() {'));
assert.match(loginBody, /proxy is not running; start it first/);
assert.doesNotMatch(loginBody, /startProxySafe\(|startProxy\(/);
assert.match(host, /function restartProxy\(\) \{\s*if \(shuttingDown\)/);
assert.match(host, /function startProxySafe\(\) \{\s*if \(shuttingDown\)/);
assert.match(host, /\['-NoWatchdog'\]/);
assert.match(host, /detached: true, stdio: 'ignore'[\s\S]*?child\.unref\(\)/);
assert.match(host, /'-WaitForProxySeconds',[\s\S]*?'35'[\s\S]*?'-GenerationFile',[\s\S]*?LIFECYCLE_TOKEN_FILE[\s\S]*?'-GenerationToken',[\s\S]*?generationToken/);
assert.match(host, /return \{ \.\.\.base, auto_restarts: 0, watchdog_paused: true \}/);
assert.match(host, /ok: !status\.running && !status\.unreachable/);
assert.doesNotMatch(host, /WATCHDOG_MS|setInterval\(|\.deveco-stopped/);
// The agent tool was removed: the same actions stay reachable through the
// plugin's own HTTP routes, which the Hub panel and Settings card call.
assert.doesNotMatch(host, /deveco_proxy|ACTIONS|perform\(/, 'host must not register the agent tool');
assert.doesNotMatch(host, /ctx\.inject\(\['tools'\]/, 'host must not request the tools service');

for (const stopScript of [normalStop, wmiStop]) {
  assert.match(stopScript, /dist\\proxy\.js/);
  assert.match(stopScript, /dist\\daemon\.js/);
  assert.match(stopScript, /CommandLine\.IndexOf\(\$EntryPath|CommandLine\.IndexOf\(\$EntryPath/);
}
assert.doesNotMatch(wmiStop, /Remove-Item[^\n]*jwt|jwt\.json/);
assert.match(wmiStop, /WaitForProxySeconds = 0/);
assert.match(wmiStop, /function Test-LifecycleGeneration/);
assert.match(wmiStop, /if \(-not \(Test-LifecycleGeneration\)\) \{ exit 0 \}/);
assert.match(wmiStop, /while \(\$proxyTargets\.Count -eq 0[\s\S]*?Get-ListenerPids \$Port/);
assert.match(wmiStop, /\$expectedEntries\[\[int\]\$pidToKill\][\s\S]*?Test-PluginEntryProcess \$p \$expectedEntry[\s\S]*?Invoke-CimMethod/);
assert.match(wmiStop, /Test-LifecycleGeneration\)\) \{ exit 0 \}[\s\S]*?Invoke-CimMethod/);

// Exercise the actual PowerShell predicate with an in-memory Get-Content stub.
// No lifecycle token, proxy, process table, or credential file is accessed.
const generationFunction = wmiStop.match(/function Test-LifecycleGeneration \{[\s\S]*?\n\}/)?.[0];
assert.ok(generationFunction);
const unit = spawnSync('powershell.exe', ['-NoProfile', '-Command', `
${generationFunction}
$GenerationFile = 'stub'
$GenerationToken = 'old'
$script:CurrentGeneration = 'old'
function Get-Content { return $script:CurrentGeneration }
if (-not (Test-LifecycleGeneration)) { throw 'matching generation rejected' }
$script:CurrentGeneration = 'new'
if (Test-LifecycleGeneration) { throw 'stale generation accepted' }
function Get-Content { throw 'unreadable' }
if (Test-LifecycleGeneration) { throw 'unreadable generation accepted' }
Write-Output 'Lifecycle generation predicate unit checks passed.'
`], { stdio: 'inherit', windowsHide: true });
assert.equal(unit.status, 0, unit.error?.message);

// ---------------------------------------------------------------------------
// Catalog ownership: the list lives in this plugin's file, never in DSH config.
// ---------------------------------------------------------------------------
assert.doesNotMatch(host, /settings\.update\(/, 'host must not write DSH settings');
assert.doesNotMatch(host, /providers: \{ deveco/, 'host must not build a provider config patch');
const providerSource = await read('provider.js');
assert.match(providerSource, /registerAdapter|createProvider/);
assert.match(host, /ctx\.inject\(\['llm'\]/);
assert.match(host, /llmCtx\.llm\.registerAdapter\(\[DEVECO_PROVIDER\]/);
assert.equal(DEVECO_PROVIDER, 'deveco');

class MemoryFiles {
  data = new Map();
  async stat(file) {
    if (!this.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return { size: Buffer.byteLength(this.data.get(file)) };
  }
  async readFile(file) {
    if (!this.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return this.data.get(file);
  }
  async mkdir() {}
  async writeFile(file, value) { this.data.set(file, String(value)); }
  async rename(from, to) {
    if (!this.data.has(from)) throw new Error('missing staged file');
    this.data.set(to, this.data.get(from));
    this.data.delete(from);
  }
  async rm(file) { this.data.delete(file); }
}

const memoryFiles = new MemoryFiles();
/** Synchronous twin of {@link MemoryFiles}, for code paths that must read sync. */
const syncFiles = {
  readFileSync(file) {
    if (!memoryFiles.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return memoryFiles.data.get(file);
  },
};
let statusStub = { running: false, logged_in: false };
let requestCalls = 0;
let requestStub = async () => {
  requestCalls += 1;
  return new Response(JSON.stringify({ data: [
    { id: 'glm-a', context_length: 131072, max_output_tokens: 16384 },
    { id: 'glm-b', context_length: 262144, max_output_tokens: 32768 },
  ] }), { status: 200 });
};
const home = path.join('C:\\catalog-home');
const manager = createModelManager({
  home,
  files: memoryFiles,
  syncFiles,
  readStatus: async () => statusStub,
  request: (...args) => requestStub(...args),
});

// With no file and no settings, the catalog is empty rather than an error.
const empty = await manager.get();
assert.equal(empty.models.length, 0);
assert.equal(requestCalls, 0);

// Refresh is gated on a running, signed-in proxy and never starts one.
statusStub = { running: true, logged_in: false };
assert.equal((await manager.get(true)).models.length, 0);
assert.equal(requestCalls, 0);

statusStub = { running: true, logged_in: true };
const live = await manager.get(true);
assert.equal(live.source, 'live');
assert.deepEqual(live.models.map(m => [m.id, m.enabled]), [['glm-a', true], ['glm-b', true]]);
assert.deepEqual(live.models.map(m => [m.contextWindow, m.maxTokens]), [[131072, 16384], [262144, 32768]]);

// The catalog is what the provider serves, filtered by the user's choice.
assert.deepEqual(manager.current().map(m => m.id), ['glm-a', 'glm-b']);
const saved = await manager.set({ enabledModelIds: ['glm-a'] });
assert.equal(saved.models.find(m => m.id === 'glm-b').enabled, false);
assert.deepEqual(manager.current().map(m => m.id), ['glm-a']);

// Offline reads keep showing the saved catalog, flagged stale.
statusStub = { running: false, logged_in: false };
const offline = await manager.get();
assert.equal(offline.source, 'cache');
assert.equal(offline.stale, true);
assert.deepEqual(offline.models.map(m => m.id), ['glm-a', 'glm-b']);

// A failed or empty refresh keeps the previous catalog instead of emptying it.
requestStub = async () => { requestCalls += 1; throw new Error('offline'); };
statusStub = { running: true, logged_in: true };
assert.deepEqual((await manager.get(true)).models.map(m => m.id), ['glm-a', 'glm-b']);
requestStub = async () => { requestCalls += 1; return new Response(JSON.stringify({ data: [] }), { status: 200 }); };
assert.deepEqual((await manager.get(true)).models.map(m => m.id), ['glm-a', 'glm-b']);

// Saving an empty or unknown selection is refused.
await assert.rejects(manager.set({ enabledModelIds: [] }), /at least one valid model id/);
await assert.rejects(manager.set({ enabledModelIds: ['nope'] }), /unknown or duplicate/);

// The adapter reads the catalog through the function it was given, so a change
// is visible without rebuilding the provider.
const adapter = createDevecoAdapter({ current: () => manager.current() });
assert.equal(typeof adapter.adapter.stream, 'function');
assert.equal(adapter.invalidate, undefined, 'no invalidation hook: getModels is already live');

const cachePath = path.join(home, 'deveco', 'models.json');

// A corrupt file is surfaced as recoverable, and a checkbox save refuses to
// overwrite it because that copy still holds the user's hidden-model choices.
memoryFiles.data.set(cachePath, '{truncated');
const corrupt = await manager.get();
assert.equal(corrupt.stale, true);
assert.match(corrupt.error, /cache is invalid/);
await assert.rejects(manager.set({ enabledModelIds: ['glm-a'] }), /refresh the catalog to repair it/);
assert.equal(memoryFiles.data.get(cachePath), '{truncated');

// A successful refresh repairs it and keeps the broken bytes for inspection.
requestStub = async () => new Response(JSON.stringify({ data: [
  { id: 'glm-a', context_length: 131072, max_output_tokens: 16384 },
  { id: 'glm-b', context_length: 262144, max_output_tokens: 32768 },
] }), { status: 200 });
const repaired = await manager.get(true);
assert.equal(repaired.source, 'live');
assert.ok([...memoryFiles.data.keys()].some(f => f.startsWith(cachePath + '.corrupt-')));
assert.equal(JSON.parse(memoryFiles.data.get(cachePath)).models.length, 2);

const failingFiles = new MemoryFiles();
failingFiles.rename = async () => { throw new Error('disk full'); };
failingFiles.data.set(cachePath, JSON.stringify({ version: 1, models: [{ id: 'kept', name: 'kept', contextWindow: 1, maxTokens: 1 }], disabledModelIds: [] }));
const failingManager = createModelManager({
  home, files: failingFiles, readStatus: async () => statusStub, request: requestStub,
});
await assert.rejects(failingManager.get(true), /previous cache was kept/);
assert.equal(JSON.parse(failingFiles.data.get(cachePath)).models[0].id, 'kept');

// ---------------------------------------------------------------------------
// Usage accounting: counts only what the provider reported, keeps two days.
// ---------------------------------------------------------------------------
const usageFiles = new MemoryFiles();
let usageNow = new Date('2026-12-15T10:00:00').getTime();
/** Synchronous reader over the same in-memory map, for sync code paths. */
const usageSync = {
  readFileSync(file) {
    if (!usageFiles.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return usageFiles.data.get(file);
  },
};
const meter = createUsageMeter({
  home: path.join('C:\\usage-home'), files: usageFiles, syncFiles: usageSync, now: () => usageNow,
});

// An unknown or zero-usage call records nothing rather than a misleading zero.
meter.record(undefined, { inputTokens: 5, outputTokens: 5 });
meter.record('glm-a', { inputTokens: 0, outputTokens: 0 });
assert.deepEqual((await meter.read()).models, []);

// Provider counts are added per model, and read() reports them sorted by size.
meter.record('glm-a', { inputTokens: 1000, outputTokens: 200 });
meter.record('glm-a', { inputTokens: 500, outputTokens: 100 });
meter.record('deveco-b', { inputTokens: 50, outputTokens: 10 });
await meter.flush();
const usage = await meter.read();
assert.deepEqual(usage.models.map(m => m.id), ['glm-a', 'deveco-b']);
assert.deepEqual(usage.models[0], { id: 'glm-a', calls: 2, input: 1500, output: 300 });
assert.deepEqual(usage.totals, { calls: 3, input: 1550, output: 310 });

// Counts survive a reload from the file, so a DSH restart keeps today's total.
const reread = createUsageMeter({
  home: path.join('C:\\usage-home'), files: usageFiles, syncFiles: usageSync, now: () => usageNow,
});
assert.equal((await reread.read()).totals.calls, 3);

// Yesterday's bucket is retained, anything older is dropped on the next write.
usageNow = new Date('2026-12-16T09:00:00').getTime();
const nextDay = createUsageMeter({
  home: path.join('C:\\usage-home'), files: usageFiles, syncFiles: usageSync, now: () => usageNow,
});
assert.equal((await nextDay.read()).totals.calls, 0, 'a new day starts empty');
nextDay.record('glm-a', { inputTokens: 10, outputTokens: 5 });
await nextDay.flush();
const stored = JSON.parse(usageFiles.data.get(path.join('C:\\usage-home', 'deveco', 'usage.json')));
assert.deepEqual(Object.keys(stored.days).sort(), ['2026-12-15', '2026-12-16']);

usageNow = new Date('2026-12-19T09:00:00').getTime();
const later = createUsageMeter({
  home: path.join('C:\\usage-home'), files: usageFiles, syncFiles: usageSync, now: () => usageNow,
});
later.record('glm-a', { inputTokens: 1, outputTokens: 1 });
await later.flush();
const pruned = JSON.parse(usageFiles.data.get(path.join('C:\\usage-home', 'deveco', 'usage.json')));
assert.deepEqual(Object.keys(pruned.days), ['2026-12-19'], 'stale days are pruned');

// Two meters over one file (two DSH processes, or an old and new activation)
// must not erase each other's counts: the write folds in what is on disk first.
usageNow = new Date('2026-12-20T09:00:00').getTime();
const sharedHome = path.join('C:\\shared-usage-home');
const sharedFiles = new MemoryFiles();
const sharedSync = {
  readFileSync(file) {
    if (!sharedFiles.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return sharedFiles.data.get(file);
  },
};
const mkMeter = () => createUsageMeter({
  home: sharedHome, files: sharedFiles, syncFiles: sharedSync, now: () => usageNow,
});
const first = mkMeter();
const second = mkMeter();
first.record('glm-a', { inputTokens: 5, outputTokens: 1 });
await first.flush();
second.record('glm-a', { inputTokens: 6, outputTokens: 2 });
await second.flush();
const merged = JSON.parse(sharedFiles.data.get(path.join(sharedHome, 'deveco', 'usage.json')));
assert.equal(merged.days['2026-12-20']['glm-a'].calls, 2, 'both writers counted');
assert.equal(merged.days['2026-12-20']['glm-a'].input, 11, 'inputs merged, not overwritten');
assert.equal(merged.days['2026-12-20']['glm-a'].output, 3);
// A third meter reading fresh sees the merged total rather than its own zero.
assert.equal((await mkMeter().read()).totals.calls, 2);

// Prototype-chain model ids and non-finite counts must not corrupt the totals.
const oddHome = path.join('C:\\odd-usage-home');
const oddFiles = new MemoryFiles();
const oddSync = {
  readFileSync(file) {
    if (!oddFiles.data.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return oddFiles.data.get(file);
  },
};
const oddMeter = () => createUsageMeter({
  home: oddHome, files: oddFiles, syncFiles: oddSync, now: () => usageNow,
});
const odd = oddMeter();
odd.record('toString', { inputTokens: 3, outputTokens: 1 });
odd.record('glm-a', { inputTokens: -5, outputTokens: Number.NaN });
odd.record('glm-a', { inputTokens: Number.POSITIVE_INFINITY, outputTokens: 0 });
await odd.flush();
const oddTotals = (await oddMeter().read()).models.find(m => m.id === 'toString');
assert.equal(oddTotals.calls, 1, 'a prototype-named id keeps its own bucket');
assert.equal(oddTotals.input, 3);
const afterOdd = (await oddMeter().read()).models.find(m => m.id === 'glm-a');
assert.equal(afterOdd, undefined, 'negative and non-finite counts are ignored');

console.log('Host lifecycle source checks passed (no services or credentials accessed).');
