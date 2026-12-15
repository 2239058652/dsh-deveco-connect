<p align="center">
  <strong>dsh-connect-deveco</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg" alt="node >= 20">
  <img src="https://img.shields.io/badge/platform-Windows-blue.svg" alt="Windows">
</p>

<p align="center">
  把 DevEco Code 的 GLM 模型接入 DeepSeek Harness（DSH）——在 Hub/设置中管理代理和登录，按需查看模型与代理状态。
</p>

> **风险提示（务必先读）**：本项目通过非官方客户端方式调用 DevEco Code 的模型服务，并非华为官方产品，也未获华为授权或背书。请仅使用**你本人合法注册**的华为账号、仅用于个人学习研究，不要转售、共享账号或绕过计费。使用第三方/非官方接入方式可能违反华为开发者协议并导致账号受限，一切后果由使用者自行承担。若只是想稳定使用模型，请优先选择官方客户端。详见文末[免责声明](#免责声明)。

---

## 目录

- [功能特性](#功能特性)
- [工作原理](#工作原理)
- [目录结构](#目录结构)
- [前置条件](#前置条件)
- [完整安装与使用流程](#完整安装与使用流程)
- [在 DSH 里怎么操作](#在-dsh-里怎么操作)
- [命令行与 AI 工具](#命令行与-ai-工具)
- [配置说明](#配置说明)
- [常见问题与排障](#常见问题与排障)
- [稳定性说明](#稳定性说明)
- [免责声明](#免责声明)
- [致谢](#致谢)
- [第三方开源依赖](#第三方开源依赖)
- [许可证](#许可证)

---

## 功能特性

- **Hub 面板**：在 DSH Connect Hub 中提供 DevEco 管理标签页，并纳入总览状态卡片。
- **模型信息图标**：仅在选用 `deveco` 提供方模型时显示；点击查看模型 ID、协议、标称规格与代理状态，关闭后停止状态轮询。
- **集中管理**：代理启动、停止、重启和账号操作统一放在 Hub/设置页。
- **账号三态**：`有效 / 已过期 / 未登录`，到期时间取自本地 JWT 的 `exp` 声明（只解析时间戳，不读取/回传令牌本身）。
- **登录与登出**：Hub/设置页一键打开华为 OAuth 授权页，或登出清除本地凭据。
- **手动启动**：DSH 启动时不启动代理，也不定时巡检或自动重启；点击「启动」或「重启」才启动代理，登录前须先启动。
- **退出清理**：DSH 服务正常退出、插件停用或重载时停止代理；关闭 Web GUI 标签页不会停止后台 DSH 服务。强制结束进程、断电等情况不保证执行清理。
- **跨权限停止**：代理若以管理员权限运行，普通权限的停止仍可通过 WMI 完成。
- **AI 工具**：向 DSH 内的智能体暴露 `deveco_proxy` 工具，动作 `status / start / stop / restart / login / logout`。
- **模型自动出现**：安装 bundle 后 `deveco` provider 自动注册，模型选择器里直接出现 GLM-5.3 / GLM-5.1，无需手动改配置、无需设环境变量（见下方「工作原理」的适用范围）。
- **开箱即用**：随包内置 `opencode-deveco` 代理与其 `undici` 运行时，提供 Windows 一键初始化脚本。

## 工作原理

```
DeepSeek Harness
   │  OpenAI 协议（/v2/chat/completions）
   ▼
本地代理 opencode-deveco  (127.0.0.1:17128)
   │  注入华为账号 OAuth 凭据 + 客户端头
   ▼
华为 DevEco Code 模型服务 (cn.devecostudio.huawei.com/.../v2)
```

插件**自己**向 DSH 的 `llm` 服务注册 `deveco` provider（见 `provider.js`），模型清单存在插件自己的 `$DSH_HOME/deveco/models.json`。因此：

- **不需要编辑你的 profile 配置**，也不需要设环境变量；你的 `cordis.patch.yml` 里其它 provider 一个都不会被动。
- 模型清单以代理 `/v2/models` 实际返回为准，在 Hub/设置里点「刷新列表」即可更新；当前实测为 `DeepSeek-V4.1-Flash-1017` 与 `GLM-5.3-DevEco`。
- **不要**再往 profile 里手写 `deveco:` 块（旧的 `config/dsh-provider.yml` 已删除）：那会让同一路由被注册两次，DSH 启动时报 `DUPLICATE_ADAPTER`。

规格以渠道标称为准（GLM-5.3 为 17 万上下文 / 3.2 万输出），实际额度与频率限制取决于你的华为账号。所谓「每天 500M 额度」的说法未在华为官方渠道核实到——DevEco Code 的 GLM 通常被描述为免费不限量，「500 万 token」更像是智谱 ZCode 的活动口径，请勿以此为准。

## 目录结构

```
dsh-connect-deveco/
├── index.js                       # 插件宿主端：状态/手动启停/退出清理/登录/登出/工具
├── provider.js                    # 插件自注册的 deveco LLM 路由（模型清单在插件自有文件）
├── client.js                      # 插件客户端：模型状态弹窗 + Hub/设置页面板
├── cordis.patch.yml               # DSH bundle 装载清单
├── icon.svg                       # 插件图标（原创）
├── stop-proxy-wmi.ps1             # 跨权限停止代理的兜底脚本
├── locale/{zh,en}.json            # 界面文案
├── scripts/setup-windows.ps1      # Windows 一键初始化（幂等）
├── vendor/opencode-deveco/        # 内置代理 1.5.4（Apache-2.0，含本地改动）+ 其 undici 运行时
├── dev/                           # 自检脚本（verify-client / verify-render）
├── README.md / README.zh.md       # 本文档（中英双份为同一内容）
├── LICENSE                        # MIT
└── THIRD_PARTY_NOTICES.md         # 第三方许可与无关声明
```

## 前置条件

1. **Node.js ≥ 20**（代理运行时依赖）：<https://nodejs.org/>
2. **DeepSeek Harness（DSH）**，且启用 Web GUI 与 bundle 插件管理。
3. **中国大陆地区注册的华为账号**（见下方说明）。项目社区反馈非大陆账号（siteId≠1）无法完成授权——此点未在华为官网核实，请以官网为准。
4. **Windows**（一键脚本与 WMI 停止兜底为 Windows 实现；macOS/Linux 可参考 `vendor/opencode-deveco` 自带的 launcher 自行适配）。

## 完整安装与使用流程

### 第 0 步：注册并准备好华为账号

以下为华为官方入口与官方帮助页，具体注册步骤与条款**请自行核对官网**：

- 华为账号注册/登录：<https://id.cloud.huawei.com>
- 华为账号官方帮助（注册流程说明）：<https://consumer.huawei.com/cn/support/content/zh-cn16015270/>
- 华为账号介绍页：<https://consumer.huawei.com/cn/mobileservices/id/>

常见流程（以官网为准）：进入注册页 → 同意协议 → 手机号或邮箱注册 → 填写验证码 → 补充出生日期等资料。官网说明当前注册地默认为中国，部分操作可能有约 72 小时的账号保护期。基础华为账号注册通常不要求实名；开发者侧是否需要实名认证**待用户自行核对官网**。

### 第 1 步：安装 DevEco Studio（可选但推荐）

模型服务来自 DevEco Code，安装官方 IDE 有助于确认账号可用：

- 产品页：<https://developer.huawei.com/consumer/cn/deveco-studio/>
- 下载页：<https://developer.huawei.com/consumer/cn/download/>
- DevEco 服务入口：<https://cn.devecostudio.huawei.com/>

OAuth 是华为开放平台的标准授权机制（<https://developer.huawei.com/consumer/cn/doc/HMSCore-Guides/open-platform-oauth-0000001053629189>）。本项目的回调地址为本地 `127.0.0.1:10101`，授权票据约 28 天过期——这两点是本项目/社区的配置值，**非华为官方承诺，待自行核对**。

### 第 2 步：一键初始化（Windows）

在本插件目录打开 PowerShell，执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
```

随包已包含代理运行依赖，通常可以跳过此步骤。脚本检查内置运行依赖；如缺失，提示手动安装。脚本不会添加开机自启、改 DSH provider 配置或触碰华为凭据。若以前运行过旧版初始化脚本，请用 `shell:startup` 打开当前用户的启动文件夹，移除旧版生成的 `DevEcoProxy.vbs` 自启项，否则它仍可能在 Windows 登录时独立启动代理。

### 第 3 步：安装并启用插件 bundle

在 DSH 中安装本目录为 bundle（插件管理器 → 从本地目录安装，选择本仓库根目录），确保 `dsh-connect-deveco` 处于启用状态。provider 与模型由 bundle 的 `cordis.patch.yml` **自动注册**，无需手动合并配置。

> **无需编辑你的 profile 配置**：`deveco` 路由由插件自己向 DSH 的 LLM 服务注册，模型目录存在插件自己的 `$DSH_HOME/deveco/models.json` 里。你的 `cordis.patch.yml` 里其它 provider 配置不会被读取或改写，也不必再加 `deveco:` 块。

### 第 4 步：重启 DSH 并刷新界面

重启 DSH 让插件注册的 provider 生效；用 dsh web 打印出的地址重新打开 Web GUI，按 **F5** 刷新（客户端代码只在页面加载时注册）。

### 第 5 步：登录华为账号

在 DSH **Connect Hub → DevEco** 或 **设置 → DevEco Code** 面板先点击「启动」，再点击「登录」或「重新登录」。插件会打开系统默认浏览器（优先 Edge / Chrome）访问华为 OAuth 页；确认是你的账号后点「允许」完成授权。回到 DSH，等待管理面板显示「已登录」（面板打开时每 10 秒刷新一次，此查询不会启动代理）。

授权票据到期后，管理面板和模型信息弹窗会显示「授权已过期」，请在 Hub/设置页重新登录；也可以点「登出」清除本地凭据后重新走登录流程。

### 第 6 步：在 DSH 里选用模型

在会话的模型选择里切换到 **DevEco Code** 下的模型即可对话。若列表为空，先在 Hub/设置里启动代理、登录，再点「刷新列表」。若提示 `503 / connect-refused`，多半是代理没起来——按下方排障处理。

## 在 DSH 里怎么操作

- **模型信息图标**：当前会话选择 `deveco` 提供方模型后，图标出现在输入框操作区；点击展开模型与代理状态，规格数值为渠道标称值。其它模型不显示 DevEco 控件，输入框下方不再显示常驻胶囊。
- **模型管理**：在 Hub → DevEco 或设置 → DevEco Code 代理卡片的「DevEco 模型」区可刷新完整目录并逐项启用/隐藏。表格列出上下文、最大输出，以及「可看图 / 可推理 / 推理档位」能力标签。刷新只在代理已运行且已登录时访问；代理不可用时显示上次缓存目录，缓存损坏可通过成功刷新修复。
- **用量统计**：卡片下方的「用量统计」显示今天本插件实际发生的调用次数与输入/输出 token（取自模型返回的用量）。**这里不显示「剩余额度」**：本地代理没有额度查询接口，华为也没有公开的额度 API，硬造一个数字会误导你。
- **DSH Connect Hub**：安装 Hub 与本插件后，可在 DevEco 标签页管理代理，且在总览查看登录状态。
- **设置 → DevEco Code**：
  - 华为账号区：账号状态、到期时间、「登录 / 重新登录 / 登出」。
  - 代理控制区：手动启动 / 停止 / 重启，以及生命周期说明。
  - 模型区：目录表格与逐项开关、能力标签。
  - 用量区：今日调用与 token 统计。
  - 风险提示区：非官方接入的免责说明。

## 命令行与 AI 工具

插件向 DSH 智能体注册了 `deveco_proxy` 工具，参数 `action` 取值：

| action | 作用 |
| --- | --- |
| `status` | 返回运行状态、账号三态、到期时间；不会启动代理 |
| `start` / `stop` / `restart` | 启停或重启本地代理 |
| `login` | 代理启动后打开浏览器完成授权（已登录时不会弹窗）；代理停止时提示先启动 |
| `logout` | 登出并清除本地凭据（代理保持运行） |

也可直接用宿主代理的 HTTP 接口（**仅允许 DSH 已认证的请求且必须来自回环地址**；其它网页无法调用；各路由仅接受表中列出的 HTTP 方法）：

- `GET  /plugins/dsh-connect-deveco/status`
- `POST /plugins/dsh-connect-deveco/start`
- `POST /plugins/dsh-connect-deveco/stop`
- `POST /plugins/dsh-connect-deveco/restart`
- `POST /plugins/dsh-connect-deveco/login`
- `POST /plugins/dsh-connect-deveco/logout`
- `GET  /plugins/dsh-connect-deveco/models`（读已缓存目录；添加 `?refresh=1` 在代理已运行且已登录时刷新）
- `POST /plugins/dsh-connect-deveco/models`（JSON：`{"enabledModelIds":["model-id"]}`）

## 配置说明

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 代理根目录 | 随包 `vendor/opencode-deveco` | 环境变量 `DEVECO_PROXY_ROOT` 或插件配置 `config.proxyRoot` 可覆盖为你自己的 checkout |
| 代理端口 | `17128` | 与 DSH provider 的 `baseURL` 保持一致 |
| 启动方式 | 手动 | 无后台巡检或自动拉起；DSH 正常退出时停止代理 |
| provider 注册 | 插件自注册 | 插件向 DSH 的 `llm` 服务注册 `deveco` 路由，**不写你的 profile 配置** |
| 模型目录 | `$DSH_HOME/deveco/models.json` | 插件自有文件；刷新与勾选只改这个文件，目录损坏会保留为 `.corrupt-<时间>` 备份 |

## 常见问题与排障

| 现象 | 原因 / 处理 |
| --- | --- |
| 代理显示「已停止」 | 在 Hub/设置中点「启动」；若启动失败看 `vendor/opencode-deveco/proxy.log.err` |
| 模型报 `503 / connect-refused` | 代理未启动或刚重启，DSH 的 acp-proxy 有约 47 秒熔断冷却，稍候或重启 DSH |
| 点「停止」后代理仍在 | 代理以管理员权限运行时普通停止会失败，插件已用 WMI 兜底；仍失败请手动结束 `node.exe` |
| 点「停止」后代理又自动重启 | 当前版本没有自动重启；检查是否还有旧版守护进程、Windows 自启项或其它外部启动脚本 |
| 代理状态偶尔显示「状态未知」 | 状态请求超时，面板暂时无法确认代理是否运行；不会因此启动或重启代理 |
| 模型列表为空 | 先启动代理并登录，再点「刷新列表」；目录只从代理已登录时的 `/v2/models` 读取 |
| 会话里看不到 DevEco 模型 | 目录为空时该路由没有可用模型；刷新出目录后模型选择器会立即更新，无需重启 |
| 点登录打开的是 VSCode / 网页 URL 被截断 | 旧版用 `cmd /c start`，URL 中的 `&` 被当成命令分隔符。请升级到本版（直接调用 msedge.exe/chrome.exe） |
| 登录页点「允许」没反应 | 多半是授权 URL 缺了 `appid`/`code` 参数（同上），确认浏览器地址栏是完整 URL |
| 设置页右侧空白 | 客户端代码需页面加载时注册，按 F5 刷新；或看浏览器控制台是否有 slot 注册错误 |
| 授权到期 | 在 Hub/设置页点击「重新登录」；到期时间来自本地 JWT 的 `exp` |

## 稳定性说明

本插件手动启动时直接运行代理，不启用 `dist/daemon.js` 守护进程，也不做 60 秒巡检。代理退出后需要再次手动启动。DSH 正常退出或插件停用时执行停止清理；这不等同于关闭浏览器标签页，也不保证覆盖任务管理器强制结束或断电。

- **过载自动重试**：上游偶发 `403 UserSessionLimitExceeded`（新建会话过快，DSH 会显示为「Built-in model service is currently overloaded」）时，vendored 代理会自动做最多 7 次递增退避重试（5/10/15/20/20/20/20 秒，最长约 90 秒），覆盖账号级频率限制的常见冷却窗口。v1.1.3 起把重试窗口从 30 秒延长到约 90 秒。

  需要说明：这是**华为账号级的「新建会话」频率限制**，不是模型容量不足。官方 CLI 之所以很少遇到，是因为它长期停留在同一个会话里；而 DSH 每开一个新对话就会建一个新会话。如果短时间内连续开很多新对话，仍可能撞上账号上限——稍等片刻或复用当前对话再问即可，这不是代理故障。

实践中仍可能遇到上游服务真正的过载或授权过期——这类情况重启代理或重新登录通常可恢复。本插件**不保证**上游服务的稳定性，也不改变华为账号的额度与频率限制。

## 免责声明

1. 本项目与华为技术有限公司及其关联公司**无任何隶属、合作、授权或背书关系**；不含任何华为的代码、二进制文件或商标资产。
2. 本项目仅供个人在合法合规前提下学习、研究使用。
3. 使用者须自行遵守《华为开发者协议》等相关条款以及所在地法律法规。
4. 本项目按「现状（AS IS）」提供，不作任何明示或暗示的保证，包括适销性、特定用途适用性与不侵权。
5. 作者不对因使用本项目产生的任何后果负责，包括但不限于账号被限制/封禁、数据或积分损失、服务变更或中断。
6. 禁止将本项目用于商业转售、账号共享、绕过计费或任何规避服务对象限制的行为。
7. 上游 `opencode-deveco` 自 1.5.4 起采用 Apache-2.0 许可证（1.5.0 及之前为 MIT），版权归 Wenyin Root 所有；再分发必须保留其许可与版权声明（见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)）。
8. 非官方客户端接入存在账号风险：相关协议条款涉及账号共享（2.6）、目的限制（2.8）、未经授权访问/冒充官方客户端（3.1 c/e）、可撤销许可（3.3）、知识产权与反向工程（4.3/4.4）。缓解因素：使用本人账号、不转售、不绕过计费；加重因素：本项目用途本身即为非官方客户端接入，可能导致账号受限与声誉风险。以上并非已认定的违约结论，华为官网也未见明确的反自动化条款；具体条款**待用户自行核对官网**（开发者协议：<https://developer.huawei.com/consumer/cn/doc/start/agreement-0000001052728169>）。

## 致谢

- [opencode-deveco](https://github.com/wenyinos/opencode-deveco)（Apache-2.0，Copyright (c) 2026 Wenyin Root；内置版本 1.5.4）——本地代理核心。
- [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy)——DSH 插件结构与 UI 组织方式的参考。
- [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Coder) 的插件与 Cordis 生态。

## 第三方开源依赖

详见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。随包内置的运行依赖：`opencode-deveco`（Apache-2.0）、`undici`（MIT）。华为相关名称与商标归华为所有。

## 许可证

MIT © 2026 dsh-connect-deveco contributors。详见 [`LICENSE`](LICENSE)。
