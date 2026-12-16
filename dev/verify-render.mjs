// Executes the actual component functions from client.js with a hook shim,
// across every status state the UI can see. Catches render-time exceptions
// that registration-only tests miss (blank management panel).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const code = fs.readFileSync(path.join(root, '..', 'client.js'), 'utf8');

let captured = null;
let outerEl = null;
let hookIdx = 0;
let statusValue = null; // useProxy statusState[0]
// True while rendering a component that owns its own state: every `useState`
// then returns its declared initial value instead of the status-card values.
let ownStateRender = false;
// The active tab of the settings card, so the test can render each panel.
let tabValue = 'overview';
const busyValue = null;

function resetHooks() { hookIdx = 0; }

const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  // Card hook order: tab(0); then useProxy: status(1), busy(2), note(3).
  useState: (initialValue) => {
    const i = hookIdx++;
    if (ownStateRender) return [initialValue, () => {}];
    if (i === 0) return [tabValue, () => {}];
    if (i === 1) return [statusValue, () => {}];
    if (i === 2) return [busyValue, () => {}];
    if (i === 3) return ['', () => {}];
    return [initialValue, () => {}];
  },
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (v) => ({ current: v }),
};
const require = (name) => { if (name === 'react') return React; throw new Error('unexpected require: ' + name); };
const sandbox = {
  window: { __ModuleLoader__: { load: (spec) => { captured = spec; } } },
  navigator: { language: 'zh-CN' },
  AbortSignal: { timeout: () => ({}) },
  fetch: async () => ({ ok: true, json: async () => ({}) }),
  setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
  console,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'client.js' });

const mod = captured.factory(require);
const effects = [];
const compsByName = {};
const ctx = {
  get: () => null, // inline fallback dictionary
  effect: (fn) => { effects.push(fn); return fn; },
  inject: (_dependencies, callback) => callback(ctx),
  slots: {
    inject: (key, factory) => { factory(); return () => {}; },
    register: (meta, comp) => { compsByName[meta.name] = comp; return () => {}; },
  },
};
mod.apply(ctx);
for (const fn of [...effects]) { try { fn(); } catch (e) { throw new Error('effect threw: ' + e.message); } }

// The management card is exported for Connect Hub rather than registered as a
// settings section, so the render target is the exported page component.
function render() {
  const outer = mod.DevEcoPluginPage;
  if (typeof outer !== 'function') throw new Error('DevEcoPluginPage export is missing');
  resetHooks();
  const wrapper = outer();
  const Inner = wrapper && wrapper.type;
  if (typeof Inner !== 'function') throw new Error('DevEcoPluginPage: returned no function type');
  resetHooks();
  const tree = Inner({ close: () => {} });
  const findComponent = (node, name) => {
    if (!node || typeof node !== 'object') return null;
    if (typeof node.type === 'function' && node.type.name === name) return node.type;
    for (const child of node.children || []) {
      const found = findComponent(child, name);
      if (found) return found;
    }
    return null;
  };
  // Each tab renders its own panels; render them all so a crash in one cannot
  // be hidden behind the tab that is active by default.
  const renderPanel = (tabName, componentName) => {
    tabValue = tabName;
    resetHooks();
    const tabTree = Inner({ close: () => {} });
    const Component = findComponent(tabTree, componentName);
    if (!Component) throw new Error(`Hub page: ${componentName} was not rendered on the ${tabName} tab`);
    ownStateRender = true;
    resetHooks();
    const panelTree = Component();
    ownStateRender = false;
    if (panelTree.type !== 'section') throw new Error(`${componentName} returned an unexpected root`);
  };
  renderPanel('models', 'DevEcoModelCatalog');
  renderPanel('usage', 'DevEcoQuota');
  renderPanel('usage', 'DevEcoUsage');
  tabValue = 'overview';
  resetHooks();
  return tree;
}

const states = [
  ['first-render (null)', null],
  ['valid + expiry', { running: true, logged_in: true, auth_state: 'valid', user: 'test-user', auth_expiry_at: 1797601406000, expires_in_ms: 120000, auto_restarts: 0 }],
  ['valid (no auto_restarts)', { running: true, logged_in: true, auth_state: 'valid', user: 'u' }],
  ['expired', { running: true, logged_in: true, auth_state: 'expired', user: 'u', auth_expiry_at: 1000 }],
  ['logged_out', { running: true, logged_in: false, auth_state: 'logged_out' }],
  ['legacy logged in (no auth_state)', { running: true, logged_in: true, user: 'u' }],
  ['legacy logged out (no auth_state)', { running: true, logged_in: false }],
  ['stopped', { running: false }],
  ['unreachable', { unreachable: true }],
];

let fails = 0;
for (const [label, st] of states) {
  statusValue = st;
  const row = [];
  try {
    const tree = render();
    row.push('DevEcoPluginPage=OK(root:' + (tree && tree.type) + ')');
  } catch (e) {
    fails++;
    row.push('DevEcoPluginPage=FAIL(' + (e && e.message) + ')');
  }
  console.log(label + ' -> ' + row.join(' | '));
}
console.log('\nrender failures:', fails);
if (fails) process.exitCode = 1;
else console.log('ALL RENDER STATES PASSED');
