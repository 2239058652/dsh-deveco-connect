/**
 * dsh-connect-deveco — host half.
 *
 * Manages the local opencode-deveco proxy (127.0.0.1:17128) that backs the
 * `deveco` LLM provider inside DSH:
 *
 *   Loopback-gated HTTP routes under /plugins/dsh-connect-deveco/*:
 *     GET  /status  → proxy status (running / logged_in / user / expiry,
 *                     plus auth_state valid|expired|logged_out|unknown and
 *                     auth_expiry_at from the local jwt exp claim)
 *     POST /start   → launch the proxy
 *     POST /stop    → stop the proxy
 *     POST /restart → stop + relaunch, wait until it listens
 *     POST /login   → open the Huawei OAuth page in the default browser
 *     POST /logout  → clear stored credentials via the proxy's /v2/logout
 *
 *   One agent tool `deveco_proxy`
 *   (action: status|start|stop|restart|login|logout) calling the same services.
 *
 *   The proxy starts only on an explicit start/restart request and stops when
 *   the plugin is unloaded or DSH exits.
 *
 * The proxy root is configurable via the DEVECO_PROXY_ROOT environment variable
 * or the plugin's `proxyRoot` config; it otherwise falls back to the copy of
 * opencode-deveco vendored in ./vendor/opencode-deveco next to this file.
 *
 * The provider itself is NOT registered here — it lives in the profile's
 * llm-pi-ai config (config.providers.deveco) and already works end to end.
 * This plugin is only the management layer on top of it.
 */

import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEVECO_PROVIDER, createDevecoAdapter } from './provider.js';

// Absolute location of this plugin's own files (the WMI fallback stop script
// lives beside index.js, not in the third-party proxy repo).
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const LIFECYCLE_TOKEN_FILE = path.join(
  os.tmpdir(),
  `dsh-deveco-lifecycle-${createHash('sha256').update(path.resolve(PLUGIN_DIR).toLowerCase()).digest('hex').slice(0, 20)}.token`,
);

const DEFAULT_PROXY_ROOT = path.join(PLUGIN_DIR, 'vendor', 'opencode-deveco');
var proxyRoot = process.env.DEVECO_PROXY_ROOT || DEFAULT_PROXY_ROOT;

const PROXY_PORT = 17128;
const STATUS_URL = `http://127.0.0.1:${PROXY_PORT}/v2/status`;
const LOGIN_URL = `http://127.0.0.1:${PROXY_PORT}/v2/login`;
const LOGOUT_URL = `http://127.0.0.1:${PROXY_PORT}/v2/logout`;
const MODELS_URL = `http://127.0.0.1:${PROXY_PORT}/v2/models`;
const USAGE_QUOTA_URL = `http://127.0.0.1:${PROXY_PORT}/v2/usage`;
const ROUTE_BASE = '/plugins/dsh-connect-deveco';
var restartInFlight = null;
var shuttingDown = false;
/**
 * Re-announce the catalog after a change, installed once the `llm` route is
 * registered. `null` before that and after disposal, so a catalog edit landing
 * outside the registration's lifetime is simply not broadcast.
 */
var announce = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function scriptPath(name) {
  return path.join(proxyRoot, 'scripts', name);
}

/**
 * Read the local opencode-deveco jwt file and decode ONLY its `exp` claim.
 * The raw token is never returned, logged, or forwarded. Failure to read or
 * decode is treated as "no verifiable expiry" — never as a reason to claim a
 * healthy login. Mirrors token-store.ts defaultTokenFilePath/legacy paths.
 *
 * @returns {{ expMs: number|null, found: boolean }}
 */
function readJwtExpiry() {
  var base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  var dir = process.env.OPENCODE_CONFIG_DIR || path.join(base, 'opencode');
  var candidates = [path.join(dir, 'opencode-deveco', 'jwt.json'), path.join(base, 'opencode-deveco', 'jwt.json')];
  var picked = null;
  var savedAt = -1;
  for (var file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      var parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      var stamp = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
      if (stamp >= savedAt && typeof parsed.jwt === 'string' && parsed.jwt.split('.').length === 3) {
        picked = parsed.jwt;
        savedAt = stamp;
      }
    } catch {
      /* skip unreadable / malformed files */
    }
  }
  if (!picked) return { expMs: null, found: false };
  try {
    var payload = JSON.parse(Buffer.from(picked.split('.')[1], 'base64url').toString('utf8'));
    return { expMs: typeof payload.exp === 'number' ? payload.exp * 1000 : null, found: true };
  } catch {
    return { expMs: null, found: true };
  }
}

/**
 * Derive the account auth state: valid | expired | logged_out | unknown.
 * The proxy's /status cannot distinguish an expired jwt from a valid one, so
 * the local jwt `exp` claim is the only truthful expiry signal.
 */
function authStateOf(proxyLoggedIn) {
  var jwt = readJwtExpiry();
  if (!jwt.found && !proxyLoggedIn) return 'logged_out';
  if (!jwt.found) return 'unknown';
  if (jwt.expMs && jwt.expMs <= Date.now()) return 'expired';
  if (proxyLoggedIn || jwt.expMs) return 'valid';
  return 'unknown';
}

function runPowerShellFile(scriptFile, args, timeoutMs, cwd) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptFile, ...args],
      {
        timeout: timeoutMs,
        windowsHide: true,
        cwd,
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          code: error ? error.code ?? null : 0,
          stdout: String(stdout ?? '').trim(),
          stderr: String(stderr ?? '').trim(),
          error: error ? String(error.message || error) : null,
        });
      },
    );
  });
}

function runPowerShell(scriptName, timeoutMs) {
  return runPowerShellFile(scriptPath(scriptName), [], timeoutMs, proxyRoot);
}

/** Probe the proxy; never throws. Down proxy → { running: false }. */
async function fetchStatus(timeoutMs = 4000) {
  let base;
  try {
    const res = await fetch(STATUS_URL, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      base = { running: true, logged_in: null, error: `HTTP ${res.status}` };
    } else {
      const data = await res.json();
      base = {
        running: true,
        logged_in: Boolean(data.logged_in),
        user: data.user ?? null,
        expires_in_ms: data.expires_in_ms ?? null,
      };
    }
  } catch (err) {
    var msg = String((err && err.message) || err);
    var timedOut = !!(err && (err.name === 'TimeoutError' || err.name === 'AbortError')) || /timeout|abort/i.test(msg);
    // Timeout while inference is busy is NOT proof the proxy stopped: mark it
    // unreachable so the chip shows 状态未知 instead of a false 已停止.
    base = { running: false, unreachable: timedOut, logged_in: null, error: msg };
  }
  // Enrich with the truthful account state from the local jwt exp claim.
  var jwt = readJwtExpiry();
  base.auth_state = authStateOf(base.logged_in);
  base.auth_expiry_at = jwt.expMs; // epoch ms or null; never the token itself
  return { ...base, auto_restarts: 0, watchdog_paused: true };
}

/**
 * Stop the proxy. The repo's stop-windows.ps1 uses Stop-Process/taskkill, which
 * get "Access is denied" when the proxy runs elevated (High integrity) while
 * DSH's shell is Medium integrity. So always finish with the WMI fallback:
 * Win32_Process.Terminate() runs via the SYSTEM WMI service and crosses the
 * integrity boundary. It is a no-op if the port is already free.
 */
async function stopProxy(generationToken = null) {
  if (generationToken) {
    return runPowerShellFile(
      path.join(PLUGIN_DIR, 'stop-proxy-wmi.ps1'),
      [
        '-Port', String(PROXY_PORT),
        '-ProjectRoot', proxyRoot,
        '-GenerationFile', LIFECYCLE_TOKEN_FILE,
        '-GenerationToken', generationToken,
      ],
      30000,
      PLUGIN_DIR,
    );
  }
  const normal = await runPowerShell('stop-windows.ps1', 30000);
  let status = await fetchStatus(1500);
  if (status.running) {
    const wmi = await runPowerShellFile(
      path.join(PLUGIN_DIR, 'stop-proxy-wmi.ps1'),
      ['-Port', String(PROXY_PORT), '-ProjectRoot', proxyRoot],
      30000,
      PLUGIN_DIR,
    );
    for (let i = 0; i < 10; i += 1) {
      status = await fetchStatus(1500);
      if (!status.running) break;
      await sleep(400);
    }
    return {
      ok: !status.running && !status.unreachable,
      stdout: [normal.stdout, wmi.stdout].filter(Boolean).join('\n'),
      stderr: [normal.stderr, wmi.stderr].filter(Boolean).join('\n'),
      error: wmi.error || normal.error,
    };
  }
  return normal;
}

/** Start shutdown cleanup outside DSH's process lifetime. */
function launchDetachedShutdownStop(generationToken) {
  try {
    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(PLUGIN_DIR, 'stop-proxy-wmi.ps1'),
        '-Port',
        String(PROXY_PORT),
        '-ProjectRoot',
        proxyRoot,
        '-WaitForProxySeconds',
        '35',
        '-GenerationFile',
        LIFECYCLE_TOKEN_FILE,
        '-GenerationToken',
        generationToken,
      ],
      { detached: true, stdio: 'ignore', windowsHide: true, cwd: PLUGIN_DIR },
    );
    child.on('error', () => {});
    child.unref();
  } catch {
    // The awaited in-process cleanup below remains the fallback.
  }
}

/** Launch the proxy directly, without the vendor daemon supervisor. */
async function startProxy() {
  return runPowerShellFile(scriptPath('start-windows.ps1'), ['-NoWatchdog'], 30000, proxyRoot);
}

/** Wait until the status endpoint answers, up to waitMs. */
async function waitForRunning(waitMs = 30000) {
  const deadline = Date.now() + waitMs;
  let status = await fetchStatus(3000);
  while (!status.running && Date.now() < deadline) {
    await sleep(800);
    status = await fetchStatus(3000);
  }
  return status;
}

async function doStart() {
  const start = await startProxy();
  const status = await waitForRunning();
  return {
    ok: status.running,
    ...status,
    start_output: start.stdout || start.stderr || null,
  };
}

async function doStop() {
  const stop = await stopProxy();
  const status = await fetchStatus();
  return {
    ok: !status.running && !status.unreachable,
    ...status,
    stop_output: stop.stdout || stop.stderr || null,
  };
}

async function doRestart() {
  const stop = await stopProxy();
  const start = await startProxy();
  const status = await waitForRunning();
  return {
    ok: status.running,
    ...status,
    stop_output: stop.stdout || stop.stderr || null,
    start_output: start.stdout || start.stderr || null,
  };
}

/** Single-flight restart: concurrent callers share one in-flight run. */
function restartProxy() {
  if (shuttingDown) return Promise.resolve({ ok: false, error: 'plugin is shutting down' });
  if (!restartInFlight) {
    restartInFlight = doRestart().finally(() => {
      restartInFlight = null;
    });
  }
  return restartInFlight;
}

/** Single-flight start so concurrent callers share one in-flight run. */
let startInFlight = null;
function startProxySafe() {
  if (shuttingDown) return Promise.resolve({ ok: false, error: 'plugin is shutting down' });
  if (!startInFlight) {
    startInFlight = doStart().finally(() => {
      startInFlight = null;
    });
  }
  return startInFlight;
}

/** Single-flight stop so concurrent callers share one in-flight run. */
let stopInFlight = null;
function stopProxySafe() {
  if (!stopInFlight) {
    stopInFlight = doStop().finally(() => {
      stopInFlight = null;
    });
  }
  return stopInFlight;
}

// Locate an actual browser executable. We deliberately avoid both
// `cmd /c start <url>` (cmd.exe treats `&` in the OAuth URL as a command
// separator, truncating appid/code and wrongly launching `code` = VS Code)
// and `explorer.exe <url>` (spawn reports success but the page often never
// opens). Launching the browser exe directly with the URL as one argument
// passes through every query parameter and reliably brings up the page.
function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch (e) {
      /* ignore */
    }
  }
  return null;
}

function openDefaultBrowser(url) {
  return new Promise((resolve, reject) => {
    const browser = findBrowserExecutable();
    // Fallback to explorer.exe only if no known browser exe was found.
    const exe = browser || 'explorer.exe';
    const child = spawn(exe, [url], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    let settled = false;
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on('spawn', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
  });
}

/**
 * Require the proxy to be up, then open the Huawei OAuth page in the user's
 * default browser. When `force` is set (a UI login / re-login click) the
 * browser is opened even if a valid jwt is already present — that is how
 * "switch account / re-authorize" works. Without force, an already-signed-in
 * account short-circuits (used by the agent tool to avoid surprise popups).
 */
async function loginFlow(force) {
  const status = await fetchStatus();
  if (!status.running) {
    return { ok: false, error: 'proxy is not running; start it first', status };
  }
  if (status.logged_in && !force) {
    return { ok: true, already_logged_in: true, user: status.user };
  }

  let loginUrl = null;
  try {
    const res = await fetch(LOGIN_URL, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    loginUrl = res.headers.get('location');
  } catch (err) {
    return { ok: false, error: `login endpoint unreachable: ${String((err && err.message) || err)}` };
  }
  if (!loginUrl) {
    return { ok: false, error: 'no login redirect returned by proxy' };
  }

  try {
    await openDefaultBrowser(loginUrl);
  } catch (err) {
    return { ok: false, error: `failed to open browser: ${String((err && err.message) || err)}`, loginUrl };
  }
  return { ok: true, loginUrl };
}

/**
 * Sign out: clear the stored Huawei credentials via the proxy's /v2/logout
 * (which deletes the jwt file, drops the session and resets the model cache),
 * then report the resulting account state. The proxy keeps running, so the
 * account panel immediately flips to "logged out" and the login button shows.
 */
async function logoutFlow() {
  let status = await fetchStatus();
  if (!status.running) {
    return { ok: false, error: 'proxy is not running; start it first', status };
  }
  try {
    const res = await fetch(LOGOUT_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, error: `logout endpoint HTTP ${res.status}` };
    }
  } catch (err) {
    return { ok: false, error: `logout endpoint unreachable: ${String((err && err.message) || err)}` };
  }
  status = await fetchStatus();
  return { ok: status.auth_state === 'logged_out', status };
}

const ACTIONS = ['status', 'start', 'stop', 'restart', 'login', 'logout'];

async function perform(action) {
  switch (action) {
    case 'status':
      return fetchStatus();
    case 'start':
      return startProxySafe();
    case 'stop':
      return stopProxySafe();
    case 'restart':
      return restartProxy();
    case 'login':
      return loginFlow();
    case 'logout':
      return logoutFlow();
    default:
      throw new Error(`invalid action: ${action}`);
  }
}

/**
 * Agent tool — registered as a plain registry-ready definition (the exact
 * object shape @deepseek-ai/dsh-tools' defineTool produces), so the plugin
 * carries zero non-builtin imports on the host side.
 */
const devecoProxyTool = {
  name: 'deveco_proxy',
  description:
    'Manage the local DevEco Code proxy (opencode-deveco on 127.0.0.1:17128) that backs the deveco GLM provider. ' +
    'action=status: report whether the proxy is running and logged in. ' +
    'action=start: launch the proxy. action=stop: stop the proxy (keeps it off until restarted). ' +
    'action=restart: stop and relaunch — fixes most 503 / connect-refused errors. ' +
    'action=login: open the Huawei OAuth login page in the browser. ' +
    'action=logout: sign out, clearing the stored Huawei credentials (proxy stays running). ' +
    'status also reports auth_state (valid|expired|logged_out|unknown) and auth_expiry_at.',
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ACTIONS,
        description: 'Operation to perform on the DevEco proxy.',
      },
    },
    required: ['action'],
  },
  output: {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: value }],
  },
  timeoutMs: 150000,
  async execute(args) {
    const action = args && args.action;
    if (!ACTIONS.includes(action)) {
      throw new Error(`invalid arguments: action must be one of ${ACTIONS.join('|')}`);
    }
    return JSON.stringify(await perform(action), null, 2);
  },
  presentCall: (args) => ({
    card: 'generic',
    title: `DevEco proxy · ${args.action}`,
    kind: args.action === 'status' ? 'read' : 'other',
    rawInput: args,
  }),
};

function isLoopbackHost(hostname) {
  return (
    hostname === '127.0.0.1' ||
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

/** DNS-rebinding guard: only same-machine, loopback-named requests pass. */
function loopbackGate(req) {
  const remote = req.socket?.remoteAddress ?? '';
  if (remote !== '127.0.0.1' && remote !== '::1' && remote !== '::ffff:127.0.0.1') {
    return false;
  }
  const hostHeader = String(req.headers?.host ?? '');
  const hostname = hostHeader.replace(/:\d+$/, '').toLowerCase();
  if (!isLoopbackHost(hostname)) return false;
  const origin = req.headers?.origin;
  if (origin) {
    try {
      const originHostname = new URL(String(origin)).hostname.toLowerCase();
      if (!isLoopbackHost(originHostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const MODEL_LIMIT = 512;
const MODEL_JSON_LIMIT = 1024 * 1024;
const validModelId = (id) => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/.test(id) && !['constructor', 'prototype'].includes(id);
const modelError = (message, status = 400) => Object.assign(new Error(message), { status });

/** Input modalities pi-ai's model schema accepts. */
const KNOWN_MODALITIES = new Set(['text', 'image']);

/**
 * Capability metadata the proxy does NOT expose over HTTP.
 *
 * `GET /v2/models` reports only id, context and output. The image modalities,
 * the reasoning flag and the effort tiers are in the catalog the proxy persists
 * next to its credential file, so that file is the only place to read them.
 * Everything here is best effort: missing or unreadable metadata just means the
 * UI shows fewer tags, never a failed refresh.
 *
 * @returns {Map<string, {inputModalities?: string[], reasoning?: boolean, reasoningEfforts?: string[]}>}
 */
function readProxyCapabilities() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  const dir = process.env.OPENCODE_CONFIG_DIR || path.join(base, 'opencode');
  const file = path.join(dir, 'opencode-deveco', 'models.json');
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return new Map();
  }
  const models = parsed?.config?.models;
  if (!models || typeof models !== 'object') return new Map();
  const out = new Map();
  for (const [upstreamId, info] of Object.entries(models)) {
    if (!info || typeof info !== 'object') continue;
    const modalities = Array.isArray(info.modalities?.input)
      ? info.modalities.input.filter((item) => KNOWN_MODALITIES.has(item))
      : [];
    const efforts = info.variants && typeof info.variants === 'object'
      ? Object.keys(info.variants).filter((key) => typeof key === 'string' && key !== '')
      : [];
    out.set(upstreamId, {
      ...(modalities.length > 0 ? { inputModalities: modalities } : {}),
      ...(info.reasoning === true ? { reasoning: true } : {}),
      ...(efforts.length > 0 ? { reasoningEfforts: efforts } : {}),
    });
  }
  return out;
}

function normalizeModels(rows) {
  if (!Array.isArray(rows) || rows.length > MODEL_LIMIT) throw modelError('invalid model catalog');
  const seen = new Set();
  const integer = (value, fallback) => Number.isSafeInteger(value) && value > 0 && value <= 100000000 ? value : fallback;
  return rows.map((row) => {
    if (!row || !validModelId(row.id) || seen.has(row.id)) throw modelError('invalid or duplicate model id');
    seen.add(row.id);
    // Capabilities the proxy reports: a model that accepts images must keep that
    // flag here, because the provider is built from this record alone.
    const declared = Array.isArray(row.inputModalities)
      ? row.inputModalities.filter((item) => KNOWN_MODALITIES.has(item))
      : Array.isArray(row.input)
        ? row.input.filter((item) => KNOWN_MODALITIES.has(item))
        : [];
    const efforts = Array.isArray(row.reasoningEfforts)
      ? row.reasoningEfforts.filter((item) => typeof item === 'string' && item !== '').slice(0, 16)
      : [];
    return {
      id: row.id,
      name: typeof row.name === 'string' && row.name.trim() && row.name.length <= 300 ? row.name.trim() : row.id,
      contextWindow: integer(row.contextWindow ?? row.context_length, 32768),
      maxTokens: integer(row.maxTokens ?? row.max_output_tokens, 8192),
      inputModalities: declared.length > 0 ? declared : ['text'],
      ...(row.reasoning === true ? { reasoning: true } : {}),
      ...(efforts.length > 0 ? { reasoningEfforts: [...new Set(efforts)] } : {}),
    };
  });
}

async function readModelJson(stream, limit) {
  let length = 0;
  const chunks = [];
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > limit) throw modelError('model JSON exceeds size limit', 413);
    chunks.push(bytes);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw modelError('invalid model JSON'); }
}

/**
 * Count what this plugin actually sent and received.
 *
 * Deliberately NOT a quota: the proxy exposes no usage endpoint and Huawei
 * publishes no quota API, so a "remaining balance" would be invented. This
 * records the provider's own per-call counts and keeps only the current and
 * previous local day, so the file cannot grow without bound.
 *
 * @param options - injectable path and clock for isolated tests.
 * @returns the meter.
 */
export function createUsageMeter({
  home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh'),
  files = fs.promises,
  syncFiles = fs,
  now = () => Date.now(),
} = {}) {
  const file = path.join(home, 'deveco', 'usage.json');
  /** `YYYY-MM-DD` in local time: the day boundary a user expects. */
  const dayOf = (ms) => {
    const date = new Date(ms);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  /** `{ days: { [day]: { model: { calls, input, output } } } }`, last two days. */
  let state = { version: 1, days: {} };
  let loaded = false;
  let queue = Promise.resolve();
  const serial = (operation) => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => {});
    return result;
  };
  /**
   * Merge whatever another writer has committed into this instance's totals.
   *
   * Two DSH processes (or an old and a new activation during a reload) can both
   * hold a meter. A write that serializes only this instance's memory would
   * silently drop the other's calls, so the on-disk copy is folded in first:
   * each bucket keeps the larger count per field, which is right for counts that
   * only ever grow. This is a merge, not a lock — two writers committing at the
   * same instant can still lose one increment, which is acceptable for a
   * best-effort statistic and far better than losing an entire session.
   */
  const refreshFromDisk = () => {
    let raw;
    try {
      raw = JSON.parse(syncFiles.readFileSync(file, 'utf8'));
    } catch {
      return;
    }
    if (!raw || typeof raw !== 'object' || !raw.days || typeof raw.days !== 'object') return;
    for (const [day, bucket] of Object.entries(raw.days)) {
      if (!bucket || typeof bucket !== 'object') continue;
      const mine = (state.days[day] ??= {});
      for (const [id, theirs] of Object.entries(bucket)) {
        if (!theirs || typeof theirs !== 'object') continue;
        const current = Object.hasOwn(mine, id) ? mine[id] : undefined;
        if (!current) {
          mine[id] = {
            calls: Number(theirs.calls) || 0,
            input: Number(theirs.input) || 0,
            output: Number(theirs.output) || 0,
          };
        } else {
          current.calls = Math.max(current.calls, Number(theirs.calls) || 0);
          current.input = Math.max(current.input, Number(theirs.input) || 0);
          current.output = Math.max(current.output, Number(theirs.output) || 0);
        }
      }
    }
  };
  const load = () => {
    if (loaded) return;
    loaded = true;
    refreshFromDisk();
  };
  const prune = (day) => {
    const today = dayOf(now());
    const yesterday = dayOf(now() - 86400000);
    for (const key of Object.keys(state.days)) {
      if (key !== today && key !== yesterday && key !== day) delete state.days[key];
    }
  };
  return {
    /**
     * Wait for pending writes to settle.
     *
     * `record()` must not block a model call on disk I/O, so it queues its
     * write. A reader that wants the durable value — a test, or any caller that
     * intends to compare across processes — awaits this first.
     */
    flush() {
      return serial(async () => {});
    },
    /**
     * Add one finished call's counts.
     * @param modelId - the model the call used.
     * @param usage - the provider-reported token counts.
     */
    record(modelId, usage) {
      load();
      // Counts must be finite and non-negative: a negative or NaN value would
      // corrupt the running total, and Infinity serializes to null in JSON.
      const count = (value) => {
        const n = Number(value);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      };
      const input = count(usage?.inputTokens);
      const output = count(usage?.outputTokens);
      if (!modelId || (input <= 0 && output <= 0)) return;
      const day = dayOf(now());
      // Fold in anything another writer committed before adding this call, so
      // the upcoming write carries both sides' totals.
      refreshFromDisk();
      prune(day);
      const bucket = (state.days[day] ??= {});
      // A plain-object bucket inherits Object.prototype names, so a model id
      // like `toString` would resolve to a function and lose its counts.
      const key = typeof modelId === 'string' && Object.hasOwn(bucket, modelId) ? modelId : String(modelId);
      if (!Object.hasOwn(bucket, key)) bucket[key] = { calls: 0, input: 0, output: 0 };
      const entry = bucket[key];
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) bucket[key] = { calls: 0, input: 0, output: 0 };
      const target = bucket[key];
      target.calls += 1;
      target.input += input;
      target.output += output;
      void serial(async () => {
        try {
          await files.mkdir(path.dirname(file), { recursive: true });
          const temporary = `${file}.${randomUUID()}.tmp`;
          await files.writeFile(temporary, JSON.stringify(state, null, 2), 'utf8');
          await files.rename(temporary, file);
        } catch {
          /* losing a count is acceptable; failing the call is not */
        }
      });
    },
    /**
     * Today's counts, per model.
     * @returns `{ day, models: [{ id, calls, input, output }], totals }`.
     */
    async read() {
      load();
      const day = dayOf(now());
      const bucket = state.days[day] || {};
      const models = Object.entries(bucket).map(([id, entry]) => ({
        id,
        calls: Number(entry?.calls) || 0,
        input: Number(entry?.input) || 0,
        output: Number(entry?.output) || 0,
      })).sort((a, b) => (b.input + b.output) - (a.input + a.output));
      return {
        day,
        models,
        totals: models.reduce((acc, entry) => ({
          calls: acc.calls + entry.calls,
          input: acc.input + entry.input,
          output: acc.output + entry.output,
        }), { calls: 0, input: 0, output: 0 }),
      };
    },
  };
}

/**
 * Merge the proxy's HTTP catalog with the capability metadata it keeps on disk.
 *
 * The HTTP route reports ids and sizes; image support and reasoning tiers live
 * only in the proxy's persisted catalog. Both are keyed by the same upstream id,
 * which this side sees exposed (`GLM-5.3` arrives as `GLM-5.3-DevEco`), so the
 * lookup tries the id and its un-suffixed form.
 *
 * @param doc - the parsed `/v2/models` reply.
 * @returns normalized models carrying whatever capabilities were found.
 */
function readCatalogWithCapabilities(doc) {
  const rows = Array.isArray(doc?.data) ? doc.data : [];
  const capabilities = readProxyCapabilities();
  const merged = rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const upstream = String(row.id ?? '').replace(/-DevEco$/, '');
    const extra = capabilities.get(row.id) ?? capabilities.get(upstream);
    return extra ? { ...row, ...extra } : row;
  });
  return normalizeModels(merged);
}

/**
 * The catalog and preferences live in this plugin's own file under `$DSH_HOME`.
 *
 * They deliberately do NOT go through the `settings` service: a settings write
 * is persisted into the user's profile patch file, so every catalog refresh
 * would rewrite their configuration. The provider reads `current()` on each
 * query instead (see ./provider.js), which keeps the list entirely plugin-owned.
 *
 * @param options - injectable dependencies for isolated tests.
 * @returns the catalog manager.
 */
export function createModelManager({
  home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh'),
  files = fs.promises,
  syncFiles = fs,
  readStatus = fetchStatus,
  request = globalThis.fetch,
} = {}) {
  const cacheFile = path.join(home, 'deveco', 'models.json');
  let queue = Promise.resolve();
  const serial = (operation) => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => {});
    return result;
  };
  /** Last catalog known to this process, used before the file exists. */
  let memory = null;
  /**
   * The catalog this process knows about.
   *
   * Deliberately NOT a fallback to the profile configuration: the plugin owns
   * the list, and reading `llm-pi-ai` here would reintroduce a second source
   * that disagrees with the file the provider actually serves.
   */
  const configured = () => memory?.models ?? [];
  async function load() {
    try {
      if ((await files.stat(cacheFile)).size > MODEL_JSON_LIMIT) throw modelError('model cache exceeds size limit', 500);
      const raw = JSON.parse(await files.readFile(cacheFile, 'utf8'));
      const models = normalizeModels(raw.models);
      if (!models.length || !Array.isArray(raw.disabledModelIds) || raw.disabledModelIds.length > MODEL_LIMIT || raw.disabledModelIds.some((id) => !validModelId(id))) throw modelError('invalid model cache', 500);
      return { state: { models, disabledModelIds: [...new Set(raw.disabledModelIds)], updatedAt: Number(raw.updatedAt) || 0 }, error: null };
    } catch (error) {
      if (error.code === 'ENOENT') return { state: null, error: null };
      return { state: null, error: `model cache is invalid; configured models are shown until it is refreshed or repaired (${error.message})` };
    }
  }
  const snapshot = (state, source, status, stale) => ({
    models: state.models.map((model) => ({ ...model, enabled: !state.disabledModelIds.includes(model.id) })),
    source,
    stale,
    logged_in: status.running === true && status.logged_in === true,
  });
  /**
   * Commit a catalog to the plugin's own file.
   *
   * The file is the single authority: it is written through a temporary sibling
   * and renamed, so a crash leaves either the old file or the new one. A corrupt
   * previous file is preserved under a `.corrupt-<stamp>` name rather than
   * deleted, because it is the only record of the user's hidden-model choices.
   */
  async function persistAndApply(state, { quarantineCache = false } = {}) {
    if (!state.models.length) throw modelError('at least one model must remain enabled');
    await files.mkdir(path.dirname(cacheFile), { recursive: true });
    const temporary = `${cacheFile}.${randomUUID()}.tmp`;
    let cacheBackup = null;
    try {
      await files.writeFile(temporary, JSON.stringify({ version: 1, ...state }, null, 2), 'utf8');
      try {
        await files.stat(cacheFile);
        cacheBackup = quarantineCache
          ? `${cacheFile}.corrupt-${Date.now()}-${randomUUID()}`
          : `${cacheFile}.${randomUUID()}.bak`;
        await files.rename(cacheFile, cacheBackup);
      } catch (error) {
        if (error.code === 'ENOENT') {
          cacheBackup = null;
        } else {
          // The old file was never moved, so it is still the live catalog.
          throw modelError(`cache commit failed and the previous cache was kept: ${error.message}`, 500);
        }
      }
      try {
        await files.rename(temporary, cacheFile);
      } catch (error) {
        if (cacheBackup) await files.rename(cacheBackup, cacheFile).catch(() => {});
        throw modelError(`cache commit failed and the previous cache was kept: ${error.message}`, 500);
      }
      if (cacheBackup && !quarantineCache) await files.rm(cacheBackup, { force: true });
      memory = state;
    } catch (error) {
      throw modelError(`cannot save model selection: ${error.message}`, 500);
    } finally {
      await files.rm(temporary, { force: true }).catch(() => {});
    }
  }
  /** Catalog the provider serves: hidden models are filtered out. */
  const served = () => {
    const state = memory;
    if (!state) return [];
    return state.models.filter((model) => !state.disabledModelIds.includes(model.id));
  };
  /**
   * Read the catalog file synchronously, for registration time.
   *
   * The provider is asked for its model list synchronously and may be asked
   * before the first async read finishes, so the catalog has to be in memory
   * by the time it registers. Idempotent: later calls return the same snapshot.
   */
  function loadSync() {
    if (memory) return memory;
    let raw;
    try {
      raw = JSON.parse(syncFiles.readFileSync(cacheFile, 'utf8'));
    } catch {
      return null;
    }
    try {
      const models = normalizeModels(raw.models);
      if (!models.length || !Array.isArray(raw.disabledModelIds)) return null;
      if (raw.disabledModelIds.length > MODEL_LIMIT || raw.disabledModelIds.some((id) => !validModelId(id))) return null;
      memory = { models, disabledModelIds: [...new Set(raw.disabledModelIds)], updatedAt: Number(raw.updatedAt) || 0 };
      return memory;
    } catch {
      return null;
    }
  }
  return {
    /** The models the provider currently serves, for registration. */
    current: served,
    /** Load the catalog file synchronously; call once before registering. */
    loadSync,
    get(refresh = false) {
      return serial(async () => {
        const status = await readStatus();
        const loaded = await load();
        const cached = loaded.state;
        // A successful read is the authority and refreshes the in-memory copy the
        // provider serves; a failed read keeps whatever loadSync already had.
        if (cached) memory = cached;
        const state = cached || memory || { models: configured(), disabledModelIds: [], updatedAt: 0 };
        if (!cached && configured().length > 0 && memory === null) memory = state;
        if (!refresh || !status.running || !status.logged_in) {
          return {
            ...snapshot(state, cached ? 'cache' : 'configured', status, Boolean(loaded.error || (cached && (!status.running || !status.logged_in)))),
            ...(loaded.error ? { error: loaded.error } : {}),
          };
        }
        let models;
        try {
          const response = await request(MODELS_URL, { signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          models = readCatalogWithCapabilities(await readModelJson(response.body, MODEL_JSON_LIMIT));
          if (!models.length) throw new Error('empty model catalog');
        } catch (error) {
          const message = loaded.error ? `${loaded.error}; model refresh failed: ${error.message}` : `model refresh failed: ${error.message}`;
          return { ...snapshot(state, cached ? 'cache' : 'configured', status, true), error: message };
        }
        const modelIds = new Set(models.map((model) => model.id));
        const currentlyEnabled = new Set(configured().map((model) => model.id));
        const disabledModelIds = cached
          ? state.disabledModelIds.filter((id) => modelIds.has(id))
          : loaded.error
            ? models.filter((model) => !currentlyEnabled.has(model.id)).map((model) => model.id)
            : [];
        const next = { models, disabledModelIds, updatedAt: Date.now() };
        await persistAndApply(next, { quarantineCache: !!loaded.error });
        announce?.();
        return snapshot(next, 'live', status, false);
      });
    },
    set(body) {
      return serial(async () => {
        if (!body || Object.keys(body).some((key) => key !== 'enabledModelIds') || !Array.isArray(body.enabledModelIds) || !body.enabledModelIds.length || body.enabledModelIds.length > MODEL_LIMIT || body.enabledModelIds.some((id) => !validModelId(id))) throw modelError('enabledModelIds must contain at least one valid model id');
        const loaded = await load();
        if (loaded.error) throw modelError(`${loaded.error}; refresh the catalog to repair it`, 409);
        const cached = loaded.state;
        if (cached) memory = cached;
        const models = cached?.models || memory?.models || configured();
        if (models.length === 0) throw modelError('no model catalog yet; refresh the list first', 409);
        const enabled = new Set(body.enabledModelIds);
        if (enabled.size !== body.enabledModelIds.length || [...enabled].some((id) => !models.some((model) => model.id === id))) throw modelError('unknown or duplicate enabled model id');
        const previous = cached?.disabledModelIds || memory?.disabledModelIds || [];
        const disabledModelIds = [...new Set([...previous.filter((id) => !enabled.has(id)), ...models.filter((model) => !enabled.has(model.id)).map((model) => model.id)])];
        const next = { models, disabledModelIds, updatedAt: cached?.updatedAt || memory?.updatedAt || 0 };
        await persistAndApply(next);
        announce?.();
        return snapshot(next, 'cache', await readStatus(), false);
      });
    },
  };
}

export function apply(ctx, config) {
  // A later plugin activation starts a fresh lifecycle and may be manually
  // started again after the previous activation's async disposer completed.
  shuttingDown = false;
  // One meter per activation: it holds the loaded totals that `record()` keeps
  // adding to, and a fresh activation must not read a previous one's memory.
  const usageMeter = createUsageMeter();
  const lifecycleToken = randomUUID();
  fs.writeFileSync(LIFECYCLE_TOKEN_FILE, lifecycleToken, 'utf8');
  // Optional configuration: env var is applied at module load; plugin config
  // (when present) wins. This keeps the default zero-config while allowing a
  // portable/open-source install to point at a different checkout.
  if (config && typeof config.proxyRoot === 'string' && config.proxyRoot.trim()) {
    proxyRoot = config.proxyRoot.trim();
  }

  // Cordis awaits async effect disposers during plugin/DSH shutdown. Prevent
  // new starts first, let an active start/restart settle, then stop our proxy.
  ctx.effect(() => async () => {
    shuttingDown = true;
    if (startInFlight || restartInFlight) launchDetachedShutdownStop(lifecycleToken);
    await Promise.allSettled([startInFlight, restartInFlight, stopInFlight].filter(Boolean));
    await stopProxy(lifecycleToken);
  });

  // NOTE: cordis `ctx.inject(deps, callback)` exposes the requested services on
  // the context passed INTO the callback (webCtx / toolsCtx), never on the
  // outer `ctx`. Registering on the outer ctx leaves `ctx.webServer` /
  // `ctx.tools` undefined, throws inside the callback, and the error is
  // swallowed — the fiber still reports "active" but nothing registers.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const disposers = [];

      const route = (suffix, method, handler) =>
        webCtx.webServer.register({
          kind: 'exact',
          path: `${ROUTE_BASE}${suffix}`,
          // DSH 0.3 authenticates browser routes through the route policy;
          // connection.requestRejection() is not part of the current API.
          auth: 'required',
          handler: async (req, res) => {
            if (req.method !== method) {
              res.writeHead(405, { Allow: method, 'Cache-Control': 'no-store' });
              res.end();
              return;
            }
            if (!loopbackGate(req)) return sendJson(res, 403, { error: 'loopback only' });
            try {
              sendJson(res, 200, await handler());
            } catch (err) {
              sendJson(res, 500, { error: String((err && err.message) || err) });
            }
          },
        });

      disposers.push(route('/status', 'GET', () => fetchStatus()));
      disposers.push(route('/start', 'POST', () => startProxySafe()));
      disposers.push(route('/stop', 'POST', () => stopProxySafe()));
      disposers.push(route('/restart', 'POST', () => restartProxy()));
      // The UI login button is an explicit re-authorize intent — always open
      // the browser, even when a valid jwt is already present. The agent tool
      // (perform('login')) intentionally stays non-forcing.
      disposers.push(route('/login', 'POST', () => loginFlow(true)));
      disposers.push(route('/logout', 'POST', () => logoutFlow()));

      return () => {
        for (const dispose of disposers) {
          try {
            dispose?.();
          } catch {
            /* ignore disposal errors */
          }
        }
      };
    });
  });

  ctx.inject(['tools'], (toolsCtx) => {
    toolsCtx.effect(() => {
      const registered = toolsCtx.tools.register(devecoProxyTool);
      return typeof registered === 'function' ? registered : () => {};
    });
  });

  /**
   * The catalog lives in this plugin's own file and is served through its own
   * LLM route — nothing here reads or writes the user's profile configuration.
   */
  const manager = createModelManager();
  ctx.inject(['webServer'], (modelsCtx) => {
    modelsCtx.effect(() => modelsCtx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/models`,
      auth: 'required',
      handler: async (req, res) => {
        if (!['GET', 'POST'].includes(req.method)) {
          res.writeHead(405, { Allow: 'GET, POST', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (!loopbackGate(req)) return sendJson(res, 403, { error: 'loopback only' });
        try {
          if (req.method === 'GET') {
            const refresh = new URL(req.url, 'http://localhost').searchParams.get('refresh') === '1';
            return sendJson(res, 200, await manager.get(refresh));
          }
          if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers?.['content-type'] || ''))) throw modelError('Content-Type must be application/json', 415);
          const body = await readModelJson(req, 65536);
          return sendJson(res, 200, await manager.set(body));
        } catch (error) {
          return sendJson(res, error.status || 500, { error: error.message });
        }
      },
    }));
  });

  /**
   * Register the `deveco` route with the harness LLM service.
   *
   * `loadSync()` runs first so the provider's very first `getModels()` call —
   * which may happen before any async read finishes — already has the catalog.
   * A catalog change re-announces the route so the model picker re-reads it.
   */
  ctx.inject(['llm'], (llmCtx) => {
    llmCtx.effect(() => {
      manager.loadSync();
      const { adapter } = createDevecoAdapter(
        { current: () => manager.current() },
        {
          onUsage: (modelId, usage) => usageMeter.record(modelId, usage),
          // Resolved per call so a late-mounted attachment service is still
          // found; absent means image input reports unavailable, not broken.
          attachments: () => llmCtx.get('attachments'),
        },
      );
      const release = llmCtx.llm.registerAdapter([DEVECO_PROVIDER], adapter);
      // The provider reads the catalog lazily, so only the client picker needs
      // telling that the list it may already hold is out of date.
      announce = () => llmCtx.events.emit('llm/models-updated', DEVECO_PROVIDER);
      return () => {
        announce = null;
        release();
      };
    });
  });

  ctx.inject(['webServer'], (usageCtx) => {
    usageCtx.effect(() => usageCtx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/usage`,
      auth: 'required',
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          res.writeHead(405, { Allow: 'GET', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (!loopbackGate(req)) return sendJson(res, 403, { error: 'loopback only' });
        try {
          sendJson(res, 200, await usageMeter.read());
        } catch (err) {
          sendJson(res, 500, { error: String((err && err.message) || err) });
        }
      },
    }));
  });

  /**
   * Account quota, read through the local proxy.
   *
   * This is the Huawei account's shared pool (the same number the official CLI
   * shows), distinct from `/usage`, which counts what this plugin itself sent.
   * The proxy owns the access token, so the query has to run there; this route
   * only forwards the normalised answer and reports "unavailable" when the
   * proxy is down or the query fails, never a fabricated balance.
   */
  ctx.inject(['webServer'], (quotaCtx) => {
    quotaCtx.effect(() => quotaCtx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/quota`,
      auth: 'required',
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          res.writeHead(405, { Allow: 'GET', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (!loopbackGate(req)) return sendJson(res, 403, { error: 'loopback only' });
        try {
          const status = await fetchStatus();
          if (!status.running || !status.logged_in) {
            return sendJson(res, 200, { available: false, reason: 'proxy not running or signed out' });
          }
          const response = await fetch(USAGE_QUOTA_URL, { signal: AbortSignal.timeout(20000) });
          if (response.status === 401) return sendJson(res, 200, { available: false, reason: 'not signed in' });
          if (!response.ok) return sendJson(res, 200, { available: false, reason: `HTTP ${response.status}` });
          const data = await response.json();
          return sendJson(res, 200, { available: true, ...data });
        } catch (err) {
          return sendJson(res, 200, { available: false, reason: String((err && err.message) || err) });
        }
      },
    }));
  });
}
