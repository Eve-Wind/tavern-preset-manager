---
name: tavern-helper-scripts
description: 酒馆助手脚本调试脚本库的使用说明。要连接 9224 调试浏览器、跑交互/视觉/a11y 检测、判定功能是否真能用时读这份；浏览器交互 / 视觉检测走 Playwright。
whenToUse: 用 scripts/ 下任一脚本前，先查这里的用途、调用方式与验证标准。
---

# 脚本库使用说明

`scripts/` 是通用调试脚本的**唯一真源**，根目录工具表（下节）是完整清单；验证分层与判定标准见 `../docs/testing/testing.md` §0，此处不重复定义。新增/删除工具只改这里。**脚本项目不维护共享脚本副本**：直接按本页命令从工作区 `scripts/` 带路径调用，不往 `<脚本项目>/temp/` 以外拷贝。

本库移植自 `E:\Plugin Development\sillytavern-extension-dev\scripts\`，已去掉插件专属的 `sync.mjs`、`link-extension.ps1`、`setup-reference.ps1`、`publish-github.ps1` 与 `code-audit/`、`audit/`。酒馆助手脚本不走装机同步，改完靠 `pnpm watch` + socket.io 6621 + 酒馆助手实时监听热重载。

## 强制优先：交互 / 视觉 / a11y 检测一律用 Playwright

**这是硬规则，不是建议。** 已在工作区根安装 Playwright（`devDependencies`），统一经 `scripts/safe-cdp.mjs` 的 `connectSafe()` 复用已登录的酒馆页面（它内部才调 `connectOverCDP` 并拦截设置写回），不另起浏览器、不重新登录。

- **凡是涉及 hover / focus / active / disabled / 点击 / 输入 / 拖拽 / 键盘 / 截图 / 视口 / 真机模拟 / 视觉回归 / 控制台错误 / a11y 的检测，第一选择就是 Playwright 官方 API。** 求值用 `page.evaluate()`、截图用 `page.screenshot()`、交互用 `locator.click()/hover()/fill()/press()`、手机模拟用现有 page + `devices['iPhone 13']` 的 CDP 覆盖（见 `pw-interaction-audit.mjs` 的 `TOUCH=1`）、断言用 `expect(locator)`。不要写 `CSS.forcePseudoState`、`Input.dispatchMouseEvent`、合成 `MouseEvent` 之类手搓 CDP 脚本——那是重复造轮子，且已被证明不稳定。
- 首选入口：`scripts/pw-interaction-audit.mjs`（hover 前后背景/边框/文字消失检测，支持 `STRICT` 闸门、`TOUCH` 触屏、`DEMO` 单例取证）。**先用它，不够再按 Playwright 官方 API 扩展。**
- 一次性检测脚本放当前脚本项目根 `temp/`，用完删除，不提交、不写入用户文档目录。验证分层与判定标准见 `../docs/testing/testing.md` §0。
- 扩展检测的正确姿势：`import { connectSafe } from '../scripts/safe-cdp.mjs'` → `connectSafe()` → locator / `hover()` / `screenshot()` / `expect`；需要 a11y 用官方 `@axe-core/playwright`。禁止自己 `import { chromium }` 裸连。
- 依赖位置：只在工作区根装一份，脚本从 `scripts/` 向上解析 `node_modules`；**不要在每个脚本项目里各装一份**。更新用 `pnpm add -D playwright@latest`（保留 `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`，因为连的是本机 9224 的 Chrome）。

## 根目录工具（常用）

| 脚本 | 用途 | 最短调用 |
|---|---|---|
| `safe-cdp.mjs` | 9224 唯一连接口：`connectSafe()` 自带设置写回拦截 | `import { connectSafe } from '../scripts/safe-cdp.mjs'` |
| `probe-template.mjs` | 一次性探针起手：`createProbe()` 内部已 connectSafe，收尾 `checker().finish()` | 复制模板到 `<脚本项目>/temp/` 后改写 |
| **`pw-interaction-audit.mjs`** | **Playwright 交互状态检测（首选）**：hover 前后背景/边框/文字消失，`STRICT=1` 退出码闸门，`TOUCH=1` 触屏，`DEMO=1` 单例取证 | `cd "<工作区根>" && STRICT=1 node scripts/pw-interaction-audit.mjs` |
| `hover-edge-audit.mjs` | 交互态高亮贴边审计：遍历按钮/菜单项/标签页，量「背景边缘→首个可见内容」的留白 | `node scripts/hover-edge-audit.mjs <脚本项目根>` |

`pw-*.mjs` 从工作区根目录跑（不是 `scripts/` 内相对路径），依赖在 `../node_modules`。

## 验证标准

验证分层与判定标准（真交互、截图、反证、内容非空）统一在 `../docs/testing/testing.md` §0 与 §3，本页不重复。脚本只负责提供取证手段，不定义什么叫「验证通过」。

### 功能回归脚本（针对具体 bug）

用户报过的具体 bug，修完沉淀一个 9224 端口浏览器回归脚本，用 Playwright 写，放进 `<脚本项目>/temp/` 验证；确属长期可复用的再上提到工作区 `scripts/audit/`。它要：

- 真打开界面、真点控件，在**目标界面真的呈现后**再取判定（菜单要 portal 到 body 后量，弹窗要打开后量）；
- 断言用户感受得到的行为，而不是源码里有没有某行字；
- 控制台报错算失败；
- 附截图；
- 做过反证（故意弄坏被测行为，脚本必须失败）。

## 环境与陷阱

- 端口 `9224`，不要用被日常浏览器占用的 9222；按需启停、测完即关与就绪判定见 `../docs/testing/testing.md` §1。
- **连 9224 一律用本目录 `safe-cdp.mjs` 的 `connectSafe()`**：它在连接时拦截 `/api/settings/save`，阻断 9224 把内存里的旧 `extension_settings` 整包写回磁盘；禁止裸写 `chromium.connectOverCDP`。收尾调 `close()`。
- `page.screenshot()` 不重载页面；截已打开的界面就别先 `page.goto()`，在当前 page 上直接操作。
- 手机按 `../docs/testing/testing.md` §4 的参数在现有 page 上做 CDP 覆盖，不要 `newContext`；只设 `viewport` 不改 UA 不触发 ST 移动分支。
- 调试 profile 是固定路径的长期资产，跨任务复用、不删不重建；一次性脚本与中间数据放当前脚本项目根 `temp/`，用完删除（见 `../docs/engineering.md`「测试与临时文件」）。
