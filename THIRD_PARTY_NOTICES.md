# Third-party notices

This distribution bundles a copy of the `opencode-deveco` proxy (under `vendor/opencode-deveco/`) together with its runtime dependency `undici`. The applicable third-party notices are reproduced below.

## opencode-deveco

- Upstream: https://github.com/wenyinos/opencode-deveco
- Bundled version: 1.5.4 (upstream tag `v1.5.4`; local modifications are listed below)
- License: Apache-2.0 (upstream changed from MIT to Apache-2.0 between 1.5.0 and 1.5.4)
- Copyright (c) 2026 Wenyin Root

The full Apache-2.0 license text is included at `vendor/opencode-deveco/LICENSE`.

Local modifications to the vendored copy (kept across the 1.5.4 sync):

- On inference requests (`buildDevEcoHeaders` in `dist/proxy.js` and the auth
  loader in `dist/plugin.js`), the outbound `User-Agent` is a desktop-browser
  string and `accept-language: zh-CN` is sent, instead of the upstream
  `deveco/<version>` client id. The queue-release (`exitQueue`) and quota
  (`fetchQuota`) requests keep the local pre-1.5.4 behaviour and send no
  explicit `User-Agent`.
- An extra `GET /v2/usage` route queries Huawei's `queryUsageQuota` endpoint so
  the DSH settings card can show the account's shared quota pool.
- `retrySessionLimit`: up to 7 escalating-backoff retries on upstream
  `403 UserSessionLimitExceeded` (the account-level new-session rate limit).
- `tryRestoreSession` trusts the refresh response's `isRealName` over the JWT's
  frozen claim.
- `scripts/stop-windows.ps1` matches processes by command line (WMI) instead of
  killing whatever owns the port.

## undici

- Upstream: https://github.com/nodejs/undici
- Version bundled: 6.29.1
- License: MIT
- Copyright (c) Matteo Collina and Undici contributors

The full MIT license text is included at `vendor/opencode-deveco/node_modules/undici/LICENSE`.

## Huawei DevEco Studio

This plugin is an independent, community-made helper. It is not affiliated with,
endorsed by, or officially supported by Huawei. No Huawei binaries, brand assets,
or proprietary source code are redistributed here. Use is at your own risk and
may be subject to the Huawei Developer agreement; see the risk notice in README.md.
