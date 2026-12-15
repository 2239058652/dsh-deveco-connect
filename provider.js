/**
 * DevEco provider registration — the plugin owns its own LLM route.
 *
 * The route is NOT declared in any DSH configuration file. This module builds a
 * pi-ai provider whose model list is read from the plugin's own catalog store on
 * every query, registers it with the harness `llm` service, and asks the client
 * to re-read the list when that catalog changes. Nothing here writes settings.
 *
 * Compare `cordis.patch.yml`, which registers the same route through the
 * `llm-pi-ai` config: that path parks the model list inside the user's profile
 * patch file, so every catalog change rewrites their configuration. This module
 * exists so the list can live in `$DSH_HOME/deveco/models.json` instead.
 *
 * @module dsh-connect-deveco/provider
 */

import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { resolveImageAttachmentAccess, resolveRetryPolicy } from '@deepseek-ai/dsh-llm';
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai';

/** The route key this plugin serves; also the `Models` collection key. */
export const DEVECO_PROVIDER = 'deveco';

/** Display name for selectors and configuration surfaces. */
const DISPLAY_NAME = 'DevEco Code';

/**
 * The local proxy's OpenAI-compatible endpoint.
 *
 * The bearer value is inert: the proxy accepts any token and authenticates with
 * its own stored Huawei credential, so this is a placeholder, not a secret.
 */
const BASE_URL = 'http://127.0.0.1:17128/v2';

/** pi-ai needs these and the catalog may omit them. */
const DEFAULT_CONTEXT_WINDOW = 32_768;
const DEFAULT_MAX_TOKENS = 8_192;

/** pi-ai charges nothing for these routes; the proxy bills the Huawei account. */
const NO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/**
 * A credential store that never reports a stored key.
 *
 * DevEco's only credential is the Huawei login the proxy holds itself, so
 * offering this route a DSH-held credential would be a second, competing source
 * of truth. The `apiKey` below always resolves, which is what pi-ai needs to
 * consider the route callable.
 */
const inertAuth = {
  credentials: {
    async read() { return undefined },
    async list() { return [] },
    async modify() { throw new Error('DevEco credentials are managed by the local proxy') },
    async delete() {},
  },
  authContext: {
    async env() { return undefined },
    async fileExists() { return false },
  },
};

/**
 * Map one catalog entry onto pi-ai's model shape.
 * @param model - an entry from the catalog store.
 * @returns the pi-ai model for that entry.
 */
function modelFields(model) {
  /**
   * Translate declared effort tiers into pi-ai's level map.
   *
   * pi-ai offers `off|minimal|low|medium|high|xhigh|max`, but hides a level when
   * its map entry is `null`, and hides `xhigh`/`max` unless they are mapped at
   * all. Without this, a reasoning model exposes minimal/medium (which the proxy
   * would silently snap to a neighbour) and omits `max` (throwing
   * UNSUPPORTED_REASONING_EFFORT when chosen). Declaring exactly the proxy's own
   * tiers keeps the picker and the upstream honest with each other.
   */
  const levelMap = (() => {
    const declared = Array.isArray(model.reasoningEfforts) ? model.reasoningEfforts : [];
    if (model.reasoning !== true || declared.length === 0) return undefined;
    const map = {};
    for (const level of ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
      map[level] = declared.includes(level) ? level : null;
    }
    return map;
  })();
  return {
    id: model.id,
    name: model.name,
    provider: DEVECO_PROVIDER,
    api: 'openai-completions',
    baseUrl: BASE_URL,
    input: Array.isArray(model.inputModalities) && model.inputModalities.length > 0
      ? [...model.inputModalities]
      : ['text'],
    reasoning: model.reasoning === true,
    ...(levelMap ? { thinkingLevelMap: levelMap } : {}),
    contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    maxTokens: model.maxTokens ?? DEFAULT_MAX_TOKENS,
    cost: { ...NO_COST },
  };
}

/**
 * Build the adapter that serves the DevEco route.
 *
 * The model list is a function, not a snapshot: `getModels` is called every time
 * a surface asks what this route offers, so a catalog edit is visible without
 * rebuilding anything.
 *
 * `profiles` returns the SAME map on every call. `PiAiAdapter` memoizes its
 * snapshot by that map's identity, so a fresh map per call would rebuild the
 * whole collection on every request — and the identity check it documents would
 * never hold. The map is stable because its single profile reads the catalog
 * lazily through `getModels`, so no invalidation hook is needed.
 *
 * @param catalog - reads the currently served models.
 * @param options - usage observer and the optional attachment service.
 * @returns the adapter to register with the harness LLM service.
 */
export function createDevecoAdapter(catalog, { onUsage, attachments } = {}) {
  const models = () => catalog.current().map(modelFields);
  const base = createProvider({
    id: DEVECO_PROVIDER,
    name: DISPLAY_NAME,
    models: models(),
    api: openAICompletionsApi(),
    auth: {
      apiKey: {
        name: 'DevEco local proxy',
        /**
         * pi-ai treats `undefined` as "provider not configured" and fails the
         * stream before the proxy is reached, so this must always resolve.
         */
        resolve() {
          return Promise.resolve({ auth: { apiKey: 'deveco-local' }, source: 'DevEco local proxy' });
        },
      },
    },
  });
  const provider = { ...base, getModels: models };
  /** Stable: `PiAiAdapter` keys its snapshot cache on this identity. */
  const profiles = new Map();
  const profile = {
    provider: DEVECO_PROVIDER,
    displayName: DISPLAY_NAME,
    streamIdleTimeoutMs: 1_200_000,
    retryPolicy: resolveRetryPolicy(undefined, 'dsh-connect-deveco retryPolicy'),
    configuredMaxTokens: new Map(),
    modelErrors: new Map(),
    maxRequestImageBytes: 20_971_520,
    maxRequestImages: 50,
    imageOffloadCountQuantum: 1,
    requestImageBudgetCount: 20,
    requestImagePixelBudget: 4_194_304,
    piProvider: provider,
  };
  profiles.set(DEVECO_PROVIDER, profile);
  const adapter = new PiAiAdapter({
    profiles: () => profiles,
    auth: inertAuth,
    resolveApiKey: async () => 'deveco-local',
    /**
     * Image input needs the durable attachment service.
     *
     * Without these two hooks a model that declares `input: ['text','image']`
     * makes the harness pass images through unchanged, and the adapter then
     * fails every such call with UNSUPPORTED_CONTENT because it has no way to
     * read the bytes. Telling the provider it accepts images while refusing to
     * resolve them would be worse than not declaring the capability at all.
     * `attachments` is resolved lazily so an absent service simply means the
     * image path reports unavailability instead of breaking registration.
     */
    resolveAttachments: () => attachments?.(),
    // The proxy runs on this host, so a stored path is already usable as-is;
    // identity translation is what a provider running in a different process
    // (a sandbox, a remote shim) would need instead.
    resolveImageAccess: (store, ref) => resolveImageAttachmentAccess(store, (hostPath) => hostPath, ref),
  });
  /**
   * Report each finished call's usage.
   *
   * This must wrap the INTERNAL stream, not `adapter.stream`: the harness calls
   * `prepareCall()`, which builds its own stream straight from the pre-resolved
   * snapshot, so overriding the public method would never be reached and every
   * call would silently go uncounted.
   */
  let instrumented = adapter;
  if (typeof onUsage === 'function') {
    const inner = adapter.streamWithSnapshot.bind(adapter);
    instrumented = Object.create(adapter);
    Object.defineProperty(instrumented, 'streamWithSnapshot', {
      value: (options, snapshot) => (async function* observed() {
        for await (const chunk of inner(options, snapshot)) {
          if (chunk && chunk.type === 'usage' && chunk.usage) {
            try { onUsage(options?.model, chunk.usage) } catch { /* counting must not break a call */ }
          }
          yield chunk;
        }
      })(),
    });
  }
  return { adapter: instrumented };
}
