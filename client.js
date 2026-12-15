/**
 * dsh-connect-deveco — client half.
 *
 * Proxy management in Hub/Settings and model-specific information in the composer.
 *
 * Every visible string goes through the Client locale service (zh / en) with
 * an inline fallback. Colors come only from --dsw-* theme tokens, so both
 * surfaces follow light and dark themes.
 */
(function () {
  'use strict';

  var NS = 'dsh-connect-deveco';
  var BASE = '/plugins/dsh-connect-deveco';
  var POLL_MS = 10000;
  var POST_TIMEOUT_MS = 60000;

  var DICTS = {
    zh: {
      label: 'DevEco 代理',
      stateRunning: '运行中',
      stateStopped: '已停止',
      stateLoggedOut: '未登录',
      stateExpired: '授权已过期',
      stateUnknown: '状态未知',
      start: '启动',
      stop: '停止',
      restart: '重启',
      login: '登录',
      reLogin: '重新登录',
      logout: '登出',
      logoutTip: '清除本机保存的华为凭据并退出登录（代理保持运行）',
      starting: '启动中…',
      stopping: '停止中…',
      restarting: '重启中…',
      openingLogin: '正在打开登录页…',
      loggingOut: '正在登出…',
      startTip: '启动本地 DevEco 代理',
      stopTip: '停止本地 DevEco 代理',
      restartTip: '停止并重新启动本地 DevEco 代理（解决大部分 503/连接拒绝错误）',
      loginTip: '在浏览器中打开华为账号登录页',
      startDone: '代理已启动',
      stopDone: '代理已停止',
      restartDone: '代理已重启',
      loginOpened: '已打开登录页，完成授权后会自动变为已登录',
      alreadyLoggedIn: '当前账号已登录',
      logoutDone: '已登出，本地凭据已清除',
      logoutFailed: '登出失败，请重试',
      startFailed: '代理启动失败',
      stopFailed: '代理停止失败',
      restartFailed: '代理重启后仍未运行',
      loginFailed: '打开登录页失败',
      actionFailed: '操作失败，请重试',
      minUnit: '分钟',
      settingsTitle: 'DevEco Code 代理',
      tabOverview: '概览',
      tabModels: '模型',
      tabUsage: '用量',
      settingsDesc: '管理支撑 deveco GLM 提供方的本地 opencode-deveco 代理。',
      openSettingsHint: '点击前往设置页登录',
      openSettingsTip: '账号未登录或已过期，点击这里前往设置页完成华为账号登录',
      accountTitle: '华为账号',
      accountHint: '使用你自己的华为账号登录；插件不共享凭据、不绕过计费，每次调用都消耗你自己的额度。',
      accountRunning: '已登录',
      accountExpired: '授权已过期 — 请点击「重新登录」再次授权',
      expiryIn: '授权有效期至',
      accountLoggedOut: '未登录 — 点击下方按钮在浏览器中完成授权',
      expired: '已过期',
      accountStopped: '代理未运行 — 请先启动代理',
      startBeforeLogin: '请先启动代理，再进行登录',
      controlsTitle: '代理控制',
      lifecycleHint: '仅手动启动；无后台巡检或自动拉起。DSH 服务正常退出或插件停用时关闭代理。关闭浏览器页面不会停止 DSH 服务。',
      riskTitle: '风险提示',
      riskText:
        '本项目通过非官方接口访问 DevEco 免费模型，上游一旦收紧限制可能失效。请自行评估账号风险；使用华为官方客户端始终是最安全的选择。',
      modelInfoTitle: '当前模型信息',
      proxyStatus: '代理状态',
      managementHint: '登录和代理启停请前往 Connect Hub → DevEco，或设置中的 DevEco Code 代理。',
      modelName: '模型',
      modelId: '模型 ID',
      modelProvider: '提供方',
      modelProtocol: '接口协议',
      modelContext: '标称上下文',
      modelOutput: '标称最大输出',
      modelSpecNote: '规格为渠道标称值，实际能力和额度以你的账号及服务返回为准。',
      close: '关闭',
      modelsTitle: 'DevEco 模型',
      modelsHelp: '从已启动且已登录的 DevEco 代理刷新完整目录；取消勾选的模型会从 DSH 模型选择器隐藏。',
      modelsRefresh: '刷新列表',
      modelsRefreshing: '正在刷新…',
      modelsSave: '保存',
      modelsSaving: '保存中…',
      modelsSaved: '模型列表已更新',
      modelsUnsaved: '有未保存的更改',
      modelsEmpty: '暂时没有模型目录。启动代理并登录后刷新。',
      modelsLoading: '正在读取模型目录…',
      modelsLoadFailed: '无法读取模型目录',
      modelsCached: '显示上次成功读取的目录；代理当前不可用或未登录。',
      modelsZeroEnabled: '至少保留一个已启用模型。',
      modelsContext: '上下文',
      modelsOutput: '最大输出',
      modelsColModel: '模型',
      modelsColCapability: '能力',
      tagImage: '可看图',
      tagReasoning: '可推理',
      usageTitle: '用量统计',
      usageHelp: '本插件实际发出的调用与 token 数（来自模型返回的用量）。账号额度见上方「账号额度」。',
      usageLoading: '正在读取用量…',
      usageEmpty: '今天还没有调用记录。',
      usageLoadFailed: '无法读取用量',
      quotaTitle: '账号额度',
      quotaRefresh: '刷新',
      quotaLoading: '读取中…',
      quotaReset: '重置时间',
      quotaRemaining: '剩余',
      quotaUsed: '已用',
      quotaUnavailable: '额度暂时不可用',
      quotaDisabled: '当前账号没有启用额度窗口。',
      quotaLoadFailed: '无法读取额度',
      quotaHelp: '这是华为账号的共享额度池（与官方 CLI 显示一致），不是本插件单独统计的用量。',
      usageCalls: '调用',
      usageInput: '输入',
      usageOutput: '输出',
      usageToday: '今日',
      usageRefresh: '刷新',
      daysLeft: ' 天',
      hoursLeft: ' 小时',
      lessThanHour: '不足 1 小时',
    },
    en: {
      label: 'DevEco proxy',
      stateRunning: 'running',
      stateStopped: 'stopped',
      stateLoggedOut: 'logged out',
      stateExpired: 'authorization expired',
      stateUnknown: 'unknown',
      start: 'Start',
      stop: 'Stop',
      restart: 'Restart',
      login: 'Log in',
      reLogin: 'Re-login',
      logout: 'Log out',
      logoutTip: 'Clear the stored Huawei credentials and sign out (proxy stays running)',
      starting: 'starting…',
      stopping: 'stopping…',
      restarting: 'restarting…',
      openingLogin: 'opening login…',
      loggingOut: 'logging out…',
      startTip: 'Start the local DevEco proxy',
      stopTip: 'Stop the local DevEco proxy',
      restartTip: 'Stop and relaunch the local DevEco proxy (fixes most 503 / connect-refused errors)',
      loginTip: 'Open the Huawei account login page in the browser',
      startDone: 'Proxy started',
      stopDone: 'Proxy stopped',
      restartDone: 'Proxy restarted',
      loginOpened: 'Login page opened; account status updates here after authorization',
      alreadyLoggedIn: 'An account is already signed in',
      logoutDone: 'Signed out; stored credentials cleared',
      logoutFailed: 'Failed to sign out, please retry',
      startFailed: 'Proxy failed to start',
      stopFailed: 'Proxy failed to stop',
      restartFailed: 'Proxy is still not running after restart',
      loginFailed: 'Failed to open the login page',
      actionFailed: 'Action failed, please retry',
      minUnit: 'min',
      settingsTitle: 'DevEco Code proxy',
      tabOverview: 'Overview',
      tabModels: 'Models',
      tabUsage: 'Usage',
      settingsDesc: 'Manage the local opencode-deveco proxy behind the deveco GLM provider.',
      openSettingsHint: 'Click to sign in',
      openSettingsTip: 'The account is logged out or expired — click here to open Settings and sign in with your Huawei account',
      accountTitle: 'Huawei account',
      accountHint:
        'Sign in with your own Huawei account; the plugin shares no credentials and bypasses no billing — every call consumes your own quota.',
      accountRunning: 'Signed in',
      accountExpired: 'Authorization expired — click "Re-login" to authorize again',
      expiryIn: 'Valid until',
      accountLoggedOut: 'Not signed in — use the button below to authorize in your browser',
      expired: 'expired',
      accountStopped: 'Proxy is stopped — start it first',
      startBeforeLogin: 'Start the proxy before signing in',
      controlsTitle: 'Proxy controls',
      lifecycleHint:
        'Manual start only; no background checks or automatic relaunch. The proxy stops when the DSH service exits normally or this plugin is disabled. Closing a browser page does not stop DSH.',
      riskTitle: 'Risk notice',
      riskText:
        'This project reaches the DevEco free model through a non-official interface; upstream may tighten limits at any time. Assess your own account risk; the official Huawei client is always the safest choice.',
      modelInfoTitle: 'Current model information',
      proxyStatus: 'Proxy status',
      managementHint: 'Manage login and proxy controls in Connect Hub → DevEco, or DevEco Code proxy in Settings.',
      modelName: 'Model',
      modelId: 'Model ID',
      modelProvider: 'Provider',
      modelProtocol: 'Protocol',
      modelContext: 'Advertised context',
      modelOutput: 'Advertised max output',
      modelSpecNote: 'Figures are channel-advertised; actual capabilities and quotas depend on your account and service response.',
      close: 'Close',
      modelsTitle: 'DevEco models',
      modelsHelp: 'Refresh the full catalog from a running, signed-in proxy. Unchecked models are hidden from the DSH model selector.',
      modelsRefresh: 'Refresh list',
      modelsRefreshing: 'Refreshing…',
      modelsSave: 'Save',
      modelsSaving: 'Saving…',
      modelsSaved: 'Model list updated',
      modelsUnsaved: 'Unsaved changes',
      modelsEmpty: 'No model catalog yet. Start the proxy, sign in, then refresh.',
      modelsLoading: 'Loading model catalog…',
      modelsLoadFailed: 'Could not read the model catalog',
      modelsCached: 'Showing the last successful catalog; the proxy is unavailable or signed out.',
      modelsZeroEnabled: 'Keep at least one model enabled.',
      modelsContext: 'Context',
      modelsOutput: 'Max output',
      modelsColModel: 'Model',
      modelsColCapability: 'Capability',
      tagImage: 'vision',
      tagReasoning: 'reasoning',
      usageTitle: 'Usage',
      usageHelp: 'Calls and tokens this plugin actually made (from the models’ own usage). The account quota is shown above.',
      usageLoading: 'Loading usage…',
      usageEmpty: 'No calls recorded today yet.',
      usageLoadFailed: 'Could not read usage',
      quotaTitle: 'Account quota',
      quotaRefresh: 'Refresh',
      quotaLoading: 'Loading…',
      quotaReset: 'Resets',
      quotaRemaining: 'remaining',
      quotaUsed: 'Used',
      quotaUnavailable: 'Quota is unavailable',
      quotaDisabled: 'No quota window is enabled for this account.',
      quotaLoadFailed: 'Could not read quota',
      quotaHelp: 'This is the HUAWEI account’s shared pool (same figure the official CLI shows), not this plugin’s own usage count.',
      usageCalls: 'calls',
      usageInput: 'in',
      usageOutput: 'out',
      usageToday: 'Today',
      usageRefresh: 'Refresh',
      daysLeft: 'd',
      hoursLeft: 'h',
      lessThanHour: '<1h',
    },
  };

  window.__ModuleLoader__.load({
    id: 'dsh-connect-deveco',
    factory: function (require) {
      var React = require('react');
      var h = React.createElement;
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useCallback = React.useCallback;
      var useRef = React.useRef;
      var useSyncExternalStore = React.useSyncExternalStore;
      var useId = React.useId;

      var fallback = (function () {
        try {
          var lang = (typeof navigator !== 'undefined' && navigator.language) || 'zh';
          return String(lang).toLowerCase().indexOf('zh') === 0 ? DICTS.zh : DICTS.en;
        } catch (e) {
          return DICTS.zh;
        }
      })();
      var translate = function (key) {
        return fallback[key] || String(key);
      };

      /**
       * The stylesheet, injected once as a `<style>` element.
       *
       * Class names carry the plugin-specific `devec-` prefix so they cannot
       * collide with the host UI or another plugin. Every colour is a
       * `--dsw-alias-*` token with an HTML default, so light/dark and future
       * token renames degrade rather than break. The layout mirrors the
       * QwenWork connector's card: gap-14 sections, a 120px-minimum stat grid,
       * and 26px pill buttons.
       */
      var STYLE_ID = 'dsh-connect-deveco-styles';
      var RULES = [
        '.devec-card{display:flex;flex-direction:column;gap:14px;padding:16px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e5e5);color:var(--dsw-alias-label-primary,#1f1f1f);font-size:13px;line-height:1.5}',
        '.devec-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
        '.devec-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary,#1f1f1f)}',
        '.devec-sub{font-size:12px;color:var(--dsw-alias-label-tertiary,#8c8c8c);margin-top:2px}',
        '.devec-state{font-size:12px;padding:2px 8px;border-radius:999px;white-space:nowrap}',
        '.devec-state-ok{color:var(--dsw-alias-state-success-primary,#128a4a);background:var(--dsw-alias-state-success-tertiary,#e8f7ee)}',
        '.devec-state-bad{color:var(--dsw-alias-state-warn-label,#a85b00);background:var(--dsw-alias-bg-layer-3,#f0f0f0)}',
        '.devec-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}',
        '.devec-cell{padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f5f5f5)}',
        '.devec-cell-label{font-size:12px;color:var(--dsw-alias-label-tertiary,#8c8c8c)}',
        '.devec-cell-value{font-size:13px;font-weight:600;margin-top:2px;color:var(--dsw-alias-label-primary,#1f1f1f);word-break:break-all}',
        '.devec-section{display:flex;flex-direction:column;gap:8px}',
        '.devec-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--dsw-alias-label-primary,#1f1f1f)}',
        '.devec-section-head-left{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px}',
        '.devec-section-head-left>span:first-child{font-weight:600}',
        '.devec-count{font-size:12px;color:var(--dsw-alias-label-tertiary,#8c8c8c)}',
        // Model table: name takes the free space, the two capacity columns are
        // right-aligned fixed tracks, and capability gets room for its tags to
        // sit on one line instead of stacking one per row.
        '.devec-table-head,.devec-table-row{display:grid;grid-template-columns:minmax(180px,1fr) 76px 86px minmax(150px,240px);align-items:center;gap:12px;padding:7px 10px}',
        '.devec-usage-table .devec-table-head,.devec-usage-table .devec-table-row{grid-template-columns:minmax(160px,1fr) 90px 110px 110px}',
        '.devec-table-head{font-size:11px;color:var(--dsw-alias-label-tertiary,#8c8c8c);border-bottom:1px solid var(--dsw-alias-border-l2,#e5e5e5)}',
        '.devec-table-row{padding:6px 10px;border-radius:6px;font-size:12px;min-height:34px}',
        '.devec-table-row:hover{background:var(--dsw-alias-interactive-bg-hover,#f5f5f5)}',
        '.devec-table-row-off{opacity:.45}',
        '.devec-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.devec-col-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
        '.devec-col-cap{display:flex;flex-wrap:wrap;gap:4px;min-width:0}',
        '.devec-tag{padding:1px 6px;border-radius:4px;font-size:10px;line-height:1.6;white-space:nowrap;color:var(--dsw-alias-label-secondary,#5c5c5c);background:var(--dsw-alias-bg-layer-3,#f0f0f0)}',
        '.devec-tools{display:flex;flex-wrap:wrap;gap:8px}',
        '.devec-button{height:26px;padding:0 12px;border-radius:6px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f1f1f);font-size:12px}',
        '.devec-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f0f0f0)}',
        '.devec-button:disabled{opacity:.5;cursor:not-allowed}',
        // `brand-primary` is near-white in the dark palette, so the primary
        // button's ink must be its inverse rather than a fixed white.
        '.devec-button-primary{border-color:var(--dsw-alias-brand-primary,#1677ff);background:var(--dsw-alias-brand-primary,#1677ff);color:var(--dsw-alias-label-primary-inverted,#fff)}',
        '.devec-button-primary:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary,#1677ff);background:var(--dsw-alias-brand-primary,#1677ff);opacity:.9}',
        '.devec-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#8c8c8c)}',
        '.devec-error{font-size:12px;color:var(--dsw-alias-state-error-primary,#c4314b)}',
        '.devec-warn{font-size:12px;color:var(--dsw-alias-state-warn-label,#a85b00)}',
        '.devec-check{display:flex;align-items:center;gap:8px;min-width:0}',
        '.devec-check input{cursor:pointer}',
        '.devec-check input:disabled{cursor:not-allowed}',
        '.devec-model-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#1f1f1f)}',
        '.devec-quota-bar{height:8px;border-radius:999px;background:var(--dsw-alias-bg-layer-3,#f0f0f0);overflow:hidden;margin:4px 0 6px}',
        '.devec-quota-fill{height:100%;border-radius:999px;background:var(--dsw-alias-state-success-primary,#128a4a);transition:width .3s ease}',
        '.devec-tabs{display:flex;gap:4px;padding:10px 0 2px;border-top:1px solid var(--dsw-alias-border-l2,#e5e5e5);margin-top:2px}',
        '.devec-tab{appearance:none;font:inherit;cursor:pointer;background:transparent;border:0;color:var(--dsw-alias-label-tertiary,#8c8c8c);font-size:13px;font-weight:500;line-height:1.5;padding:6px 12px;border-radius:8px}',
        '.devec-tab:hover{background:var(--dsw-alias-bg-layer-3,#f0f0f0);color:var(--dsw-alias-label-secondary,#5c5c5c)}',
        '.devec-tab-active{background:var(--dsw-alias-bg-layer-3,#f0f0f0);color:var(--dsw-alias-label-primary,#1f1f1f)}',
        '.devec-tab-panel{display:flex;flex-direction:column;gap:14px}',
      ].join('\n');
      var stylesInjected = false;
      /**
       * Inject the stylesheet, or refresh an existing one.
       *
       * A reloaded client module starts with `stylesInjected = false` while the
       * old `<style>` is still in the document. Returning early on that id would
       * keep serving the previous rules until a full page refresh, so an
       * existing element is updated in place instead. (The element is left on
       * unload on purpose: another plugin instance may be mounting right then.)
       */
      function ensureStyles() {
        if (typeof document === 'undefined') return;
        if (stylesInjected) return;
        var existing = document.getElementById(STYLE_ID);
        if (existing !== null) {
          if (existing.textContent !== RULES) existing.textContent = RULES;
          stylesInjected = true;
          return;
        }
        var element = document.createElement('style');
        element.id = STYLE_ID;
        element.textContent = RULES;
        document.head.appendChild(element);
        stylesInjected = true;
      }

      /** Shared status + action state used by both UI surfaces. */
      function useProxy() {
        var statusState = useState(null);
        var status = statusState[0];
        var setStatus = statusState[1];

        var busyState = useState(null); // null | start | stop | restart | login
        var busy = busyState[0];
        var setBusy = busyState[1];

        var noteState = useState('');
        var note = noteState[0];
        var setNote = noteState[1];
        var noteKindRef = useRef(null);

        var aliveRef = useRef(true);
        var fetchingRef = useRef(false);

        var refresh = useCallback(function () {
          if (fetchingRef.current) return Promise.resolve();
          fetchingRef.current = true;
          return fetch(BASE + '/status', {
            credentials: 'same-origin',
            signal: AbortSignal.timeout(8000),
          })
            .then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.json();
            })
            .then(function (data) {
              if (!aliveRef.current) return;
              setStatus(data);
              // Clear a stale "login page opened" note once login actually lands.
              if (data && data.logged_in && noteKindRef.current === 'loginOpened') {
                setNote('');
                noteKindRef.current = null;
              }
            })
            .catch(function () {
              // A failed probe is NOT proof the proxy is stopped — render unknown.
              if (aliveRef.current) setStatus({ running: false, unreachable: true });
            })
            .finally(function () {
              fetchingRef.current = false;
            });
        }, []);

        useEffect(function () {
          aliveRef.current = true;
          refresh();
          var timer = setInterval(refresh, POLL_MS);
          return function () {
            aliveRef.current = false;
            clearInterval(timer);
          };
        }, [refresh]);

        var act = useCallback(
          function (kind) {
            if (busy) return;
            setBusy(kind);
            setNote('');
            noteKindRef.current = null;
            var controller = new AbortController();
            var timer = setTimeout(function () {
              controller.abort();
            }, POST_TIMEOUT_MS);
            fetch(BASE + '/' + kind, {
              method: 'POST',
              credentials: 'same-origin',
              signal: controller.signal,
            })
              .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
              })
              .then(function (data) {
                if (!aliveRef.current) return;
                var ok = !!(data && data.ok);
                var key = null;
                if (kind === 'login') {
                  if (data && data.already_logged_in) {
                    key = 'alreadyLoggedIn';
                  } else {
                    key = ok ? 'loginOpened' : 'loginFailed';
                    if (ok) noteKindRef.current = 'loginOpened';
                  }
                } else if (kind === 'start') {
                  key = ok ? 'startDone' : 'startFailed';
                } else if (kind === 'stop') {
                  key = ok ? 'stopDone' : 'stopFailed';
                } else if (kind === 'restart') {
                  key = ok ? 'restartDone' : 'restartFailed';
                } else if (kind === 'logout') {
                  key = ok ? 'logoutDone' : 'logoutFailed';
                }
                if (key) setNote(translate(key));
                return refresh();
              })
              .catch(function () {
                if (aliveRef.current) setNote(translate('actionFailed'));
              })
              .finally(function () {
                clearTimeout(timer);
                if (aliveRef.current) setBusy(null);
              });
          },
          [busy, refresh],
        );

        return { status: status, busy: busy, note: note, act: act };
      }

      /** Derive dot color / state text / tooltip from a status object. */
      function statusView(status) {
        if (!status) {
          return {
            color: 'var(--dsw-alias-label-dimmed, #8e8e93)',
            text: translate('stateUnknown'),
          };
        }
        if (status.unreachable) {
          return {
            color: 'var(--dsw-alias-label-dimmed, #8e8e93)',
            text: translate('stateUnknown'),
          };
        }
        if (!status.running) {
          return {
            color: 'var(--dsw-alias-state-error-primary, #ff453a)',
            text: translate('stateStopped'),
          };
        }
        // Prefer the backend's truthful auth_state (valid|expired|logged_out|
        // unknown), falling back to the legacy logged_in boolean if absent.
        var auth = status.auth_state;
        if (!auth) auth = status.logged_in === false ? 'logged_out' : status.logged_in ? 'valid' : null;
        if (auth === 'expired') {
          return {
            color: 'var(--dsw-alias-state-error-primary, #ff453a)',
            text: translate('stateExpired'),
          };
        }
        if (auth === 'logged_out') {
          return {
            color: 'var(--dsw-alias-label-dimmed, #8e8e93)',
            text: translate('stateLoggedOut'),
          };
        }
        if (auth === 'valid') {
          return {
            color: 'var(--dsw-alias-state-success-primary, #34c759)',
            text: translate('stateRunning'),
            ok: true,
          };
        }
        return {
          color: 'var(--dsw-alias-label-dimmed, #8e8e93)',
          text: translate('stateUnknown'),
        };
      }

      /** Format an epoch-ms expiry as a short local date string. */
      function formatExpiry(ms) {
        if (typeof ms !== 'number' || !(ms > 0)) return '';
        try {
          return new Date(ms).toLocaleString();
        } catch {
          return new Date(ms).toString();
        }
      }

      /**
       * Roughly how long an expires-at timestamp is still good for.
       *
       * The value is only meant to answer "do I need to act now", so it stays
       * coarse: days past a day, hours past an hour, and nothing once expired.
       */
      function formatRemaining(ms) {
        if (typeof ms !== 'number' || !(ms > 0)) return '';
        var left = ms - Date.now();
        if (left <= 0) return translate('expired');
        var days = Math.floor(left / 86400000);
        if (days >= 1) return days + translate('daysLeft');
        var hours = Math.floor(left / 3600000);
        return hours >= 1 ? hours + translate('hoursLeft') : translate('lessThanHour');
      }

      function DevEcoModelCatalog() {
        var statePair = useState({ models: [], loading: true, busy: false, error: '', source: 'configured', stale: false });
        var state = statePair[0];
        var setState = statePair[1];
        var draftPair = useState(null);
        var draft = draftPair[0];
        var setDraft = draftPair[1];
        var savedPair = useState(false);
        var saved = savedPair[0];
        var setSaved = savedPair[1];
        var alive = useRef(true);
        var enabledIds = state.models.filter(function (model) { return model.enabled; }).map(function (model) { return model.id; });
        var dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(enabledIds);

        var load = useCallback(function (refresh) {
          setState(function (prev) { return Object.assign({}, prev, { loading: !prev.models.length, busy: !!refresh, error: '' }); });
          return fetch(BASE + '/models' + (refresh ? '?refresh=1' : ''), {
            credentials: 'same-origin',
            signal: AbortSignal.timeout(30000),
          }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          }).then(function (data) {
            if (!alive.current) return;
            var models = Array.isArray(data.models) ? data.models : [];
            setState({ models: models, loading: false, busy: false, error: '', source: data.source || 'configured', stale: !!data.stale });
            setDraft(null);
          }).catch(function (error) {
            if (!alive.current) return;
            setState(function (prev) { return Object.assign({}, prev, { loading: false, busy: false, error: String(error && error.message || error) }); });
          });
        }, []);

        useEffect(function () {
          alive.current = true;
          load(false);
          return function () { alive.current = false; };
        }, [load]);

        useEffect(function () {
          if (draft !== null && JSON.stringify(draft) === JSON.stringify(enabledIds)) setDraft(null);
        }, [draft, JSON.stringify(enabledIds)]);

        var toggle = function (id) {
          var current = draft === null ? enabledIds : draft;
          setSaved(false);
          setDraft(current.includes(id) ? current.filter(function (entry) { return entry !== id; }) : current.concat([id]));
        };

        var save = function () {
          if (!dirty) return;
          if (!draft.length) {
            setState(function (prev) { return Object.assign({}, prev, { error: translate('modelsZeroEnabled') }); });
            return;
          }
          setState(function (prev) { return Object.assign({}, prev, { busy: true, error: '' }); });
          fetch(BASE + '/models', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabledModelIds: draft }),
            signal: AbortSignal.timeout(15000),
          }).then(function (res) {
            return res.json().then(function (data) {
              if (!res.ok) throw new Error(data && data.error || 'HTTP ' + res.status);
              return data;
            });
          }).then(function (data) {
            if (!alive.current) return;
            var models = Array.isArray(data.models) ? data.models : [];
            setState({ models: models, loading: false, busy: false, error: '', source: data.source || state.source, stale: !!data.stale });
            setDraft(null);
            setSaved(true);
          }).catch(function (error) {
            if (alive.current) setState(function (prev) { return Object.assign({}, prev, { busy: false, error: String(error && error.message || error) }); });
          });
        };

        var enabledCount = state.models.filter(function (model) {
          return draft !== null ? draft.indexOf(model.id) !== -1 : !!model.enabled;
        }).length;
        return h('section', { className: 'devec-section', 'aria-busy': state.busy || state.loading },
          h('div', { className: 'devec-section-head' },
            h('div', { className: 'devec-section-head-left' },
              h('span', null, translate('modelsTitle')),
              h('span', { className: 'devec-count' }, enabledCount + ' / ' + state.models.length)),
            h('button', {
              type: 'button',
              className: 'devec-button',
              disabled: state.busy || state.loading,
              onClick: function () { load(true); },
            }, state.busy ? translate('modelsRefreshing') : translate('modelsRefresh'))),
          h('p', { className: 'devec-hint' }, translate('modelsHelp')),
          state.stale ? h('p', { className: 'devec-hint', role: 'status' }, translate('modelsCached')) : null,
          state.error ? h('p', { className: 'devec-error', role: 'alert' }, translate('modelsLoadFailed') + ': ' + state.error) : null,
          state.loading ? h('p', { className: 'devec-hint', role: 'status' }, translate('modelsLoading')) : null,
          !state.loading && !state.models.length ? h('p', { className: 'devec-hint' }, translate('modelsEmpty')) : null,
          state.models.length ? h('div', { role: 'table', 'aria-label': translate('modelsTitle') },
            h('div', { className: 'devec-table-head', role: 'row' },
              h('span', { role: 'columnheader' }, translate('modelsColModel')),
              h('span', { role: 'columnheader', className: 'devec-col-num' }, translate('modelsContext')),
              h('span', { role: 'columnheader', className: 'devec-col-num' }, translate('modelsOutput')),
              h('span', { role: 'columnheader' }, translate('modelsColCapability'))),
            state.models.map(function (model) {
              var enabled = draft !== null ? draft.indexOf(model.id) !== -1 : !!model.enabled;
              // Capability tags: image input and reasoning tiers decide whether a
              // model can take a given task, so they belong next to the name.
              var tags = [];
              if (Array.isArray(model.inputModalities) && model.inputModalities.indexOf('image') !== -1) tags.push(translate('tagImage'));
              if (model.reasoning) tags.push(translate('tagReasoning'));
              if (Array.isArray(model.reasoningEfforts) && model.reasoningEfforts.length) tags.push(model.reasoningEfforts.join('/'));
              return h('div', { key: model.id, role: 'row', className: 'devec-table-row' + (enabled ? '' : ' devec-table-row-off') },
                h('label', { className: 'devec-check' },
                  h('input', {
                    type: 'checkbox',
                    checked: enabled,
                    disabled: state.busy,
                    'aria-label': model.name || model.id,
                    onChange: function () { toggle(model.id); },
                  }),
                  h('span', { className: 'devec-model-name', title: model.id }, model.name || model.id)),
                h('span', { className: 'devec-count devec-col-num', role: 'cell' }, Number.isFinite(model.contextWindow) ? Math.round(model.contextWindow / 1000) + 'K' : '—'),
                h('span', { className: 'devec-count devec-col-num', role: 'cell' }, Number.isFinite(model.maxTokens) ? Math.round(model.maxTokens / 1000) + 'K' : '—'),
                h('span', { className: 'devec-col-cap', role: 'cell' }, tags.length
                  ? tags.map(function (tag) { return h('span', { key: tag, className: 'devec-tag' }, tag); })
                  : h('span', { className: 'devec-count' }, '—')));
            })) : null,
          dirty || saved ? h('div', { className: 'devec-tools' },
            h('button', {
              type: 'button',
              className: 'devec-button devec-button-primary',
              disabled: state.busy || !dirty,
              onClick: save,
            }, state.busy ? translate('modelsSaving') : translate('modelsSave')),
            h('span', { className: saved ? 'devec-hint' : 'devec-warn', role: saved ? 'status' : undefined },
              saved ? translate('modelsSaved') : dirty ? translate('modelsUnsaved') : '')) : null);
      }

      /**
       * Token usage this plugin actually observed, per day and model.
       *
       * There is no quota here on purpose: the proxy exposes no usage endpoint
       * and Huawei publishes no quota API, so a "remaining balance" would be
       * fabricated. What this shows is measurable — calls, input and output
       * tokens — plus an explicit note about the limit of what is known.
       */
      /**
       * The HUAWEI account's shared quota pool, as the official CLI shows it.
       *
       * Distinct from {@link DevEcoUsage}: that counts what this plugin sent,
       * this is the account-level allowance the gateway reports. Values are
       * shown only when the gateway returned them; an unavailable pool says so
       * rather than displaying a guessed number.
       */
      function DevEcoQuota() {
        var statePair = useState({ loading: true, data: null, error: '' });
        var state = statePair[0];
        var setState = statePair[1];
        var alive = useRef(true);
        var load = useCallback(function () {
          setState(function (prev) { return Object.assign({}, prev, { loading: true, error: '' }); });
          return fetch(BASE + '/quota', { credentials: 'same-origin', signal: AbortSignal.timeout(25000) })
            .then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.json();
            })
            .then(function (data) {
              if (!alive.current) return;
              setState({ loading: false, data: data || null, error: '' });
            })
            .catch(function (error) {
              if (alive.current) setState(function (prev) { return Object.assign({}, prev, { loading: false, error: String((error && error.message) || error) }); });
            });
        }, []);
        useEffect(function () {
          alive.current = true;
          load();
          return function () { alive.current = false; };
        }, [load]);
        var data = state.data || {};
        var format = function (value) {
          var n = Number(value);
          if (!Number.isFinite(n)) return '—';
          if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
          if (n >= 1000) return Math.round(n / 1000) + 'K';
          return String(n);
        };
        var total = Number(data.total);
        var remaining = Number(data.remaining);
        var percent = Number.isFinite(total) && total > 0 && Number.isFinite(remaining)
          ? Math.max(0, Math.min(100, (remaining / total) * 100))
          : null;
        return h('section', { className: 'devec-section', 'aria-busy': state.loading },
          h('div', { className: 'devec-section-head' },
            h('div', { className: 'devec-section-head-left' },
              h('span', null, translate('quotaTitle')),
              data.nextResetTime ? h('span', { className: 'devec-count' }, translate('quotaReset') + ': ' + data.nextResetTime) : null),
            h('button', { type: 'button', className: 'devec-button', disabled: state.loading, onClick: load },
              state.loading ? translate('quotaLoading') : translate('quotaRefresh'))),
          state.error ? h('p', { className: 'devec-error', role: 'alert' }, translate('quotaLoadFailed') + ': ' + state.error) : null,
          !state.loading && data.available === false
            ? h('p', { className: 'devec-hint' }, translate('quotaUnavailable') + (data.reason ? ' (' + data.reason + ')' : ''))
            : null,
          data.available !== false && !state.loading && data.enabled === false
            ? h('p', { className: 'devec-hint' }, translate('quotaDisabled'))
            : null,
          data.available !== false && percent !== null
            ? h('div', null,
                h('div', { className: 'devec-quota-bar', role: 'progressbar', 'aria-valuenow': Math.round(percent), 'aria-valuemin': 0, 'aria-valuemax': 100 },
                  h('div', { className: 'devec-quota-fill', style: { width: percent + '%' } })),
                h('p', { className: 'devec-hint' },
                  // Two decimals: rounding 99.99% to one decimal reads as a
                  // full pool, which hides that anything was used at all.
                  percent.toFixed(2) + '% ' + translate('quotaRemaining') + ' (' + format(remaining) + ' / ' + format(total) + ')'),
                data.used !== undefined && data.used !== null
                  ? h('p', { className: 'devec-hint' }, translate('quotaUsed') + ': ' + format(data.used))
                  : null)
            : null,
          h('p', { className: 'devec-hint' }, translate('quotaHelp')));
      }

      function DevEcoUsage() {
        var statePair = useState({ loading: true, day: '', models: [], totals: { calls: 0, input: 0, output: 0 }, error: '' });
        var state = statePair[0];
        var setState = statePair[1];
        var alive = useRef(true);
        var load = useCallback(function () {
          setState(function (prev) { return Object.assign({}, prev, { loading: true, error: '' }); });
          return fetch(BASE + '/usage', { credentials: 'same-origin', signal: AbortSignal.timeout(10000) })
            .then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.json();
            })
            .then(function (data) {
              if (!alive.current) return;
              setState({
                loading: false,
                day: data && data.day ? String(data.day) : '',
                models: Array.isArray(data && data.models) ? data.models : [],
                totals: (data && data.totals) || { calls: 0, input: 0, output: 0 },
                error: '',
              });
            })
            .catch(function (error) {
              if (alive.current) setState(function (prev) { return Object.assign({}, prev, { loading: false, error: String((error && error.message) || error) }); });
            });
        }, []);
        useEffect(function () {
          alive.current = true;
          load();
          return function () { alive.current = false; };
        }, [load]);
        var number = function (value) {
          var count = Number(value) || 0;
          return count >= 1000000 ? (count / 1000000).toFixed(1) + 'M' : count >= 1000 ? Math.round(count / 1000) + 'K' : String(count);
        };
        // The panel must render before its first fetch resolves, so read every
        // count through `number()` on a possibly-absent field.
        var totals = state.totals || {};
        return h('section', { className: 'devec-section', 'aria-busy': state.loading },
          h('div', { className: 'devec-section-head' },
            h('div', { className: 'devec-section-head-left' },
              h('span', null, translate('usageTitle')),
              state.day ? h('span', { className: 'devec-count' }, state.day) : null),
            h('button', { type: 'button', className: 'devec-button', disabled: state.loading, onClick: load },
              state.loading ? translate('usageLoading') : translate('usageRefresh'))),
          h('div', { className: 'devec-grid' },
            h('div', { className: 'devec-cell' },
              h('div', { className: 'devec-cell-label' }, translate('usageCalls')),
              h('div', { className: 'devec-cell-value' }, number(totals.calls))),
            h('div', { className: 'devec-cell' },
              h('div', { className: 'devec-cell-label' }, translate('usageInput')),
              h('div', { className: 'devec-cell-value' }, number(totals.input))),
            h('div', { className: 'devec-cell' },
              h('div', { className: 'devec-cell-label' }, translate('usageOutput')),
              h('div', { className: 'devec-cell-value' }, number(totals.output)))),
          state.error ? h('p', { className: 'devec-error', role: 'alert' }, translate('usageLoadFailed') + ': ' + state.error) : null,
          !state.loading && !state.models.length ? h('p', { className: 'devec-hint' }, translate('usageEmpty')) : null,
          state.models.length ? h('div', { role: 'table', 'aria-label': translate('usageTitle'), className: 'devec-usage-table' },
            h('div', { className: 'devec-table-head', role: 'row' },
              h('span', { role: 'columnheader' }, translate('modelsColModel')),
              h('span', { role: 'columnheader', className: 'devec-col-num' }, translate('usageCalls')),
              h('span', { role: 'columnheader', className: 'devec-col-num' }, translate('usageInput')),
              h('span', { role: 'columnheader', className: 'devec-col-num' }, translate('usageOutput'))),
            state.models.map(function (model) {
              return h('div', { key: model.id, role: 'row', className: 'devec-table-row' },
                h('span', { className: 'devec-model-name', title: model.id, role: 'cell' }, model.id),
                h('span', { className: 'devec-count devec-col-num', role: 'cell' }, number(model.calls)),
                h('span', { className: 'devec-count devec-col-num', role: 'cell' }, number(model.input)),
                h('span', { className: 'devec-count devec-col-num', role: 'cell' }, number(model.output)));
            })) : null,
          h('p', { className: 'devec-hint' }, translate('usageHelp')));
      }

      var dotBaseStyle = {
        flex: 'none',
        width: '8px',
        height: '8px',
        borderRadius: '999px',
      };
      var labelStyle = {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        color: 'var(--dsw-alias-label-primary, inherit)',
      };
      var mutedStyle = {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        color: 'var(--dsw-alias-label-tertiary, inherit)',
      };
      var buttonStyle = {
        flex: 'none',
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35))',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary, inherit)',
        font: 'inherit',
        lineHeight: '1.2',
        padding: '2px 10px',
        minHeight: '24px',
        borderRadius: '999px',
        cursor: 'pointer',
      };
      /** Settings-section card: Huawei login panel + controls + risk notice. */
      function DevEcoSettingsCard() {
        ensureStyles();
        var tabPair = useState('overview');
        var tab = tabPair[0];
        var setTab = tabPair[1];
        var proxy = useProxy();
        var status = proxy.status;
        var busy = proxy.busy;
        var note = proxy.note;
        var act = proxy.act;
        var view = statusView(status);

        var running = !!(status && status.running && !status.unreachable);
        var auth = status && status.auth_state ? status.auth_state : null;
        if (!auth && status && status.logged_in !== null && status.logged_in !== undefined) {
          auth = status.logged_in === false ? 'logged_out' : 'valid';
        }
        var cardStyle = {
          // Unused once the card uses classes; kept out of the tree below.
          display: 'none',
        };
        var h3Style = {
          margin: '0 0 4px',
          fontSize: '14px',
          fontWeight: 600,
          color: 'var(--dsw-alias-label-primary, inherit)',
        };
        var pStyle = {
          margin: 0,
          fontSize: '12px',
          lineHeight: '1.6',
          color: 'var(--dsw-alias-label-secondary, inherit)',
        };
        var panelStyle = {
          border: '1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.3))',
          borderRadius: '10px',
          padding: '12px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          background:
            'var(--dsw-alias-fill-l1, var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.05)))',
        };
        var iconStyle = {
          flex: 'none',
          width: '36px',
          height: '36px',
          borderRadius: '10px',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--dsw-alias-state-business-primary, #2b6cff)',
          background:
            'var(--dsw-alias-fill-l2, var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.1)))',
        };
        var bigButtonStyle = Object.assign({}, buttonStyle, {
          padding: '6px 16px',
          minHeight: '28px',
        });
        var accountLine =
          !status || status.unreachable
            ? translate('stateUnknown')
            : !running
              ? translate('accountStopped')
              : auth === 'expired'
                ? translate('accountExpired')
                : auth === 'logged_out'
                  ? translate('accountLoggedOut')
                  : auth === 'valid'
                    ? (status.user ? String(status.user) + ' · ' : '') + translate('accountRunning')
                    : status.logged_in === false
                      ? translate('accountLoggedOut')
                      : (status.user ? String(status.user) + ' · ' : '') +
                        translate('accountRunning');

        return h(
          'div',
          { className: 'devec-card dsh-devproxy-settings' },
          h(
            'div',
            { className: 'devec-head' },
            h('div', null,
              h('div', { className: 'devec-title' }, translate('settingsTitle')),
              h('div', { className: 'devec-sub' }, translate('settingsDesc'))),
            h('span', { className: 'devec-state ' + (view.ok ? 'devec-state-ok' : 'devec-state-bad'), role: 'status' }, view.text),
          ),
          // Tabs split one long card into three readable pages. The official
          // settings shell ships no public tab primitive, so these are plain
          // buttons styled with the same tokens the rest of the card uses.
          h(
            'div',
            { className: 'devec-tabs', role: 'tablist', 'aria-label': translate('settingsTitle') },
            [
              ['overview', 'tabOverview'],
              ['models', 'tabModels'],
              ['usage', 'tabUsage'],
            ].map(function (entry) {
              var active = tab === entry[0];
              return h(
                'button',
                {
                  key: entry[0],
                  type: 'button',
                  role: 'tab',
                  'aria-selected': active,
                  className: 'devec-tab' + (active ? ' devec-tab-active' : ''),
                  onClick: function () { setTab(entry[0]); },
                },
                translate(entry[1]),
              );
            }),
          ),
          tab === 'overview' ? h(
            'div',
            { className: 'devec-tab-panel', role: 'tabpanel' },
          h(
            'div',
            { className: 'devec-section' },
            h('div', { className: 'devec-section-head' },
              h('div', { className: 'devec-section-head-left' }, h('span', null, translate('accountTitle')))),
            h(
              'div',
              { className: 'devec-cell', style: { display: 'flex', alignItems: 'center', gap: '12px' } },
              h(
                'span',
                { style: iconStyle, 'aria-hidden': 'true' },
                h(
                  'svg',
                  { viewBox: '0 0 16 16', width: 18, height: 18 },
                  h('path', { d: 'M9 1 3 9h4l-1 6 6-8H8z', fill: 'currentColor' }),
                ),
              ),
              h(
                'span',
                { style: { flex: 1, minWidth: 0 } },
                h('div', { className: 'devec-cell-value' }, accountLine),
                h(
                  'div',
                  { className: 'devec-hint', style: { whiteSpace: 'normal', fontWeight: 400 } },
                  translate('accountHint'),
                ),
                auth === 'valid' && status && formatExpiry(status.auth_expiry_at)
                  ? h(
                      'div',
                      { className: 'devec-hint', style: { whiteSpace: 'normal' } },
                      translate('expiryIn') + ': ' + formatExpiry(status.auth_expiry_at) +
                        (formatRemaining(status.auth_expiry_at) ? ' (' + formatRemaining(status.auth_expiry_at) + ')' : ''),
                    )
                  : null,
              ),
              h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: '6px', flex: 'none' } },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'devec-button',
                    disabled: !!busy || (!!status && !status.unreachable && !running),
                    title: !!status && !status.unreachable && !running ? translate('startBeforeLogin') : undefined,
                    onClick: function () {
                      act('login');
                    },
                  },
                  busy === 'login'
                    ? translate('openingLogin')
                    : auth === 'expired' || auth === 'valid'
                      ? translate('reLogin')
                      : translate('login'),
                ),
                (auth === 'valid' || auth === 'expired') && running
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'devec-button',
                        disabled: !!busy,
                        title: translate('logoutTip'),
                        onClick: function () {
                          act('logout');
                        },
                      },
                      busy === 'logout' ? translate('loggingOut') : translate('logout'),
                    )
                  : null,
              ),
            ),
          ),
          h(
            'div',
            { className: 'devec-section' },
            h('div', { className: 'devec-section-head' },
              h('div', { className: 'devec-section-head-left' },
                h('span', null, translate('controlsTitle')),
                h('span', { className: 'devec-state ' + (view.ok ? 'devec-state-ok' : 'devec-state-bad'), role: 'status' }, view.text))),
            h(
              'div',
              { className: 'devec-tools' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'devec-button',
                  disabled: !!busy || running,
                  onClick: function () {
                    act('start');
                  },
                },
                busy === 'start' ? translate('starting') : translate('start'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'devec-button',
                  disabled: !!busy || !running,
                  onClick: function () {
                    act('stop');
                  },
                },
                busy === 'stop' ? translate('stopping') : translate('stop'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'devec-button',
                  disabled: !!busy,
                  onClick: function () {
                    act('restart');
                  },
                },
                busy === 'restart' ? translate('restarting') : translate('restart'),
              ),
            ),
            h('p', { className: 'devec-hint' }, translate('lifecycleHint')),
          ),
          note
            ? h(
                'p',
                {
                  className: 'devec-hint',
                  style: { color: 'var(--dsw-alias-brand-primary, #1677ff)' },
                  role: 'status',
                  'aria-live': 'polite',
                },
                note,
              )
            : null,
          ) : null,
          tab === 'models' ? h(
            'div',
            { className: 'devec-tab-panel', role: 'tabpanel' },
            h(DevEcoModelCatalog),
          ) : null,
          tab === 'usage' ? h(
            'div',
            { className: 'devec-tab-panel', role: 'tabpanel' },
            h(DevEcoQuota),
            h(DevEcoUsage),
          ) : null,
          h(
            'div',
            { className: 'devec-section' },
            h('div', { className: 'devec-section-head' },
              h('div', { className: 'devec-section-head-left' }, h('span', null, translate('riskTitle')))),
            h('p', { className: 'devec-warn' }, translate('riskText')),
          ),
        );
      }

      function PluginIcon(props) {
        var size = typeof props && typeof props.size === 'number' ? props.size : 16;
        return h(
          'span',
          {
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: size,
              height: size,
              color: 'var(--dsw-alias-state-business-primary, #2b6cff)',
            },
          },
          h(
            'svg',
            { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': 'true' },
            h('path', { d: 'M9 1 3 9h4l-1 6 6-8H8z', fill: 'currentColor' }),
          ),
        );
      }

      function DevEcoProxySummary() {
        var proxy = useProxy();
        var status = proxy.status;
        var view = statusView(status);
        return h('div', { style: { marginTop: 10, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 8 }, 'aria-live': 'polite' },
          h('div', null, translate('proxyStatus') + ': ' + view.text),
          status && status.user ? h('div', null, translate('accountTitle') + ': ' + String(status.user)) : null,
          status && formatExpiry(status.auth_expiry_at) ? h('div', null, translate('expiryIn') + ': ' + formatExpiry(status.auth_expiry_at)) : null,
          h('p', { style: { margin: '8px 0 0', color: 'var(--dsw-alias-label-secondary)' } }, translate('managementHint')),
        );
      }

      function DevEcoModelInfo({ directory, sessionId }) {
        var current = useSyncExternalStore(
          useCallback(function (listener) {
            return directory && typeof directory.subscribe === 'function'
              ? directory.subscribe(listener)
              : function () {};
          }, [directory]),
          useCallback(function () {
            if (!directory || typeof directory.getSnapshot !== 'function') return null;
            var snapshot = directory.getSnapshot();
            return snapshot && snapshot.current || null;
          }, [directory]),
        );
        var visible = !!(current && current.provider === 'deveco');
        var openState = useState(false);
        var open = openState[0];
        var setOpen = openState[1];
        var button = useRef(null);
        var panel = useRef(null);
        var id = useId();
        var close = useCallback(function () {
          setOpen(false);
          if (button.current) button.current.focus();
        }, []);

        useEffect(function () {
          var box = panel.current;
          var target = button.current;
          if (!open || !visible || !box || !target) return;
          var doc = box.ownerDocument;
          var browser = doc.defaultView;
          var topLayer = typeof box.showPopover === 'function';
          var position = function () {
            if (!topLayer || !browser) return;
            var rect = target.getBoundingClientRect();
            var width = Math.min(320, browser.innerWidth - 16);
            var above = rect.top > browser.innerHeight - rect.bottom || rect.top >= 250;
            var room = above ? rect.top : browser.innerHeight - rect.bottom;
            Object.assign(box.style, {
              position: 'fixed',
              width: width + 'px',
              maxHeight: Math.max(80, room - 12) + 'px',
              left: Math.max(8, Math.min(rect.right - width, browser.innerWidth - width - 8)) + 'px',
              right: 'auto',
              top: above ? 'auto' : rect.bottom + 6 + 'px',
              bottom: above ? browser.innerHeight - rect.top + 6 + 'px' : 'auto',
            });
          };
          position();
          if (topLayer) {
            try { box.showPopover(); } catch (e) { /* use inline fallback */ }
          }
          box.focus({ preventScroll: true });
          var outside = function (event) {
            if (!event.target || !box.contains(event.target) && !target.contains(event.target)) setOpen(false);
          };
          var escape = function (event) {
            if (event.key !== 'Escape' || !box.contains(doc.activeElement) && doc.activeElement !== target) return;
            event.preventDefault();
            event.stopPropagation();
            close();
          };
          doc.addEventListener('pointerdown', outside, true);
          doc.addEventListener('keydown', escape, true);
          doc.addEventListener('scroll', position, true);
          if (browser) browser.addEventListener('resize', position);
          return function () {
            doc.removeEventListener('pointerdown', outside, true);
            doc.removeEventListener('keydown', escape, true);
            doc.removeEventListener('scroll', position, true);
            if (browser) browser.removeEventListener('resize', position);
            if (topLayer && box.isConnected && box.matches(':popover-open')) box.hidePopover();
          };
        }, [open, visible, close]);

        useEffect(function () { setOpen(false); }, [visible, sessionId, current && current.model]);
        if (!visible) return null;

        var modelId = String(current.model || '');
        var modelName = modelId === 'GLM-5.3-DevEco' ? 'GLM-5.3' : modelId === 'GLM-5.1-DevEco' ? 'GLM-5.1' : modelId;
        var popupStyle = {
          margin: 0,
          padding: '12px',
          boxSizing: 'border-box',
          overflow: 'auto',
          border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.24))',
          borderRadius: '10px',
          background: 'var(--dsw-alias-bg-layer-1, #fff)',
          color: 'var(--dsw-alias-label-primary, inherit)',
          boxShadow: '0 8px 28px rgba(0,0,0,.18)',
          fontSize: '12px',
          lineHeight: 1.5,
        };
        var rowStyle = { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '5px 0', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.16))' };
        return h('span', { style: { display: 'inline-flex', alignItems: 'center' } },
          h('button', {
            ref: button,
            type: 'button',
            title: translate('modelInfoTitle'),
            'aria-label': translate('modelInfoTitle'),
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? id : undefined,
            onClick: function () { setOpen(!open); },
            style: { display: 'inline-flex', width: 28, height: 28, alignItems: 'center', justifyContent: 'center', padding: 0, border: 0, borderRadius: 6, background: 'transparent', color: 'var(--dsw-alias-label-secondary, inherit)', cursor: 'pointer' },
          }, h(PluginIcon, { size: 18 })),
          open ? h('div', { ref: panel, id: id, role: 'dialog', 'aria-label': translate('modelInfoTitle'), tabIndex: -1, popover: 'manual', style: popupStyle },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 } },
              h('strong', null, translate('modelInfoTitle')),
              h('button', { type: 'button', onClick: close, 'aria-label': translate('close'), style: { border: 0, background: 'transparent', color: 'inherit', fontSize: 18, cursor: 'pointer' } }, '×')),
            h('div', { style: rowStyle }, h('span', null, translate('modelName')), h('strong', null, modelName || modelId)),
            h('div', { style: rowStyle }, h('span', null, translate('modelId')), h('span', { style: { fontFamily: 'monospace' } }, modelId)),
            h('div', { style: rowStyle }, h('span', null, translate('modelProvider')), h('span', null, 'DevEco Code / GLM')),
            h('div', { style: rowStyle }, h('span', null, translate('modelProtocol')), h('span', null, 'OpenAI Chat Completions')),
            h('div', { style: rowStyle }, h('span', null, translate('modelContext')), h('span', null, '~170K tokens')),
            h('div', { style: Object.assign({}, rowStyle, { borderBottom: 0 }) }, h('span', null, translate('modelOutput')), h('span', null, '~32K tokens')),
            h('p', { style: { margin: '8px 0 0', color: 'var(--dsw-alias-label-tertiary, inherit)' } }, translate('modelSpecNote')),
            h(DevEcoProxySummary)
          ) : null
        );
      }

      function DevEcoPluginPage() {
        return h(DevEcoSettingsCard);
      }

      return {
        DevEcoPluginPage: DevEcoPluginPage,
        DevEcoIcon: PluginIcon,
        DEVECO_ICON_DATA_URI: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath fill="%232b6cff" d="M13.5 1 5 13h5l-.8 10L19 10h-5z"/%3E%3C/svg%3E',
        inject: ['slots'],
        apply: function (ctx) {
          // Prefer the Client locale service when it is available.
          try {
            var locale = ctx.get('locale');
            if (locale) {
              if (typeof locale.register === 'function') {
                try {
                  var disposeDicts = locale.register(NS, DICTS);
                  if (typeof disposeDicts === 'function' && typeof ctx.effect === 'function') {
                    ctx.effect(function () {
                      return disposeDicts;
                    });
                  }
                } catch (e) {
                  /* keep fallback dictionary */
                }
              }
              if (typeof locale.bind === 'function') {
                var bound = locale.bind(NS);
                if (typeof bound === 'function') {
                  translate = function (key) {
                    try {
                      var value = bound(key);
                      if (value) return value;
                    } catch (e) {
                      /* fall through to fallback */
                    }
                    return fallback[key] || String(key);
                  };
                }
              }
            }
          } catch (e) {
            /* locale service unavailable; fallback translation stays */
          }

          if (typeof ctx.effect !== 'function' || !ctx.slots) return;

          // Settings section (list slot keyed by the same id as its icon).
          ctx.effect(function () {
            var disposers = [];
            disposers.push(
              ctx.slots.inject('settings.section', function () {
                var dispose = ctx.slots.register(
                  {
                    name: 'settings.section',
                    id: 'dsh-connect-deveco',
                    order: 35,
                    label: function () {
                      return translate('settingsTitle');
                    },
                    locale: NS,
                  },
                  function () {
                    return h(DevEcoSettingsCard);
                  },
                );
                disposers.push(dispose);
                return dispose;
              }),
            );
            disposers.push(
              ctx.slots.inject('settings.section.icon', function () {
                var dispose = ctx.slots.register(
                  {
                    name: 'settings.section.icon',
                    id: 'dsh-connect-deveco',
                    locale: NS,
                  },
                  function (iconProps) {
                    return h(PluginIcon, { size: iconProps && iconProps.size });
                  },
                );
                disposers.push(dispose);
                return dispose;
              }),
            );
            return function () {
              for (var i = 0; i < disposers.length; i += 1) {
                try {
                  if (typeof disposers[i] === 'function') disposers[i]();
                } catch (e) {
                  /* ignore */
                }
              }
            };
          });

          ctx.inject(['slots', 'modelDirectories'], function (modelCtx) {
            modelCtx.effect(function () {
              return modelCtx.slots.inject('conversation.input.right', function () {
                var dispose = modelCtx.slots.register({
                  name: 'conversation.input.right',
                  id: 'dsh-connect-deveco:model-info',
                  order: 115,
                  locale: NS,
                  inject: function (sessionId) {
                    var directory = modelCtx.modelDirectories.directoryFor(sessionId).store;
                    return { directory: directory, sessionId: sessionId };
                  },
                }, DevEcoModelInfo);
                return dispose;
              });
            });
          });
        },
      };
    },
  });
})();
