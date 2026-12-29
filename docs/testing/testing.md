# 测试：分层验证与判定标准

本页是酒馆助手脚本**验证策略与判定标准**的唯一真源；工具清单与调用方式见 `../../scripts/SKILL.md`（`$SKILL` = 本工作区 `scripts/`），此处不重复定义工具。

## 0. 分层验证（改完验证的准确含义）

「改完验证」**不等于**「每改一处就把全量检查跑一遍」。按改动影响分层，避免为了让流程跑绿而跳过验证：

| 层次 | 什么时候跑 | 具体命令 / 动作 |
|---|---|---|
| **A. 静态闸门 + 链路体检（每次代码改动必跑）** | 任何 `src/` / `tools/` / 配置改动 | `pnpm lint`、`pnpm exec tsc --noEmit`、`pnpm build:dev`、`node tools/doctor.mjs`（检查 8000 / 5500 / 6621 / 一行 import / `tavern_helper.listener.enabled` / 产物零外部 ESM）。**无需启动 9224、无需刷新酒馆页面**，耗时以秒计 |
| **B. 浏览器实测（按影响范围跑）** | 改动触及用户可见行为或加载链路 | 起 9224 → 连 `connectSafe()` → 只验证本次改动触及的路径（见下表）。改哪验哪，未改的旧功能、未触及的交互不重跑 |
| **C. 完整回归（发布前 / 跨模块改动 / 链路改动）** | 发版、改 5500/6621/监听链路、批量样式或结构性重构 | 冷启动加载 + 热重载闭环 + 全部核心交互 + 控制台无新增报错，跑 `src/preset-manager/temp/e2e-check.mjs` 或同等验收 |
| **不跑** | 纯文档改动、只改 `todo.md` / 注释 | 不跑编译链与浏览器实测 |

**B 层影响范围速查**：

| 改动 | 实测内容 | 不必跑 |
|---|---|---|
| 样式 / 图标 / 间距 | 受影响元素的 DOM 几何与计算样式 | 菜单交互、冷启动 |
| 菜单 / 弹窗 / 交互逻辑 | 真打开、真点击本次改动项，量一次求值 | 未改控件、无关截图 |
| 加载链路 / 实时监听 / 产物依赖 | 冷启动（约 7 秒）+ 改 `src` 自动热重载闭环 | — |
| 新增或改名脚本 | 刷新后脚本只加载一次、控制台零报错 | 其他脚本功能 |

**消歧义三条**：

1. 「实际加载」指**用户实际加载的 URL**（`http://127.0.0.1:5500/dist/<项目>/index.js` 或发布后的 CDN 链接）在酒馆里生效，不是「每次改一行都必须整页刷新」。实时监听已开时改 `src` 保存即自动重载 iframe，无需刷新；只有修改 `settings.json` 或监听开关本身，才需要刷新酒馆页面一次。
2. 「实测通过」以 `page.evaluate()` 一次拿全字段的判定为准；截图只是可选证据，不是每轮必交。控制台报错只算**本次改动相关或新增**的错，与宿主其他脚本的历史报错区分开。
3. 纯静态判定（读 CSS / 构建产物 / `doctor.mjs`）能确定的结论，不起浏览器。

**判定与汇报**：真交互（Playwright locator，不合成事件）→ 目标界面真的可见后再取判定 → 一次求值返回全部字段 → 截图对准本次改动且能直接看出差异（否则写「无有效截图，依据为 DOM 判定」）→ 汇报四行：做了什么 / 测试 / 证据 / 没验证到的。

## 1. 9224 按需启停与冷启动

9224 是独立 Chrome profile（`D:\Games\SillyTavern\chrome-debug-profile`）的 CDP 调试口，**不是文件服务器，也不常驻**：与用户日常窗口并行会重复加载全部脚本 iframe、共享 `settings.json` 并有设置写回风险。

- **何时起**：只在本页 B / C 层需要浏览器实测时启动；先探 `http://127.0.0.1:9224/json/version`，通了直接复用、不重启，不通才按下面命令启动。
- **何时关**：**验收结束立刻关闭该调试浏览器进程**，不影响 8000 与用户窗口；下次需要实测再起。

```bash
"/c/Program Files/Google/Chrome/Application/chrome.exe" \
  --remote-debugging-port=9224 \
  --user-data-dir="D:\Games\SillyTavern\chrome-debug-profile" \
  --no-first-run --no-default-browser-check --start-maximized \
  "http://127.0.0.1:8000/"
```

用 `run_in_background: true` 起受管后台任务，不尾随 `&`、不套 `exec`、不用 `cmd //c start` / `Start-Process`；就绪只看 `/json/version`（再查 `/json/list` 的 `title=SillyTavern`、`url=...:8000`），不通先换 9225 再排查。不在 8000 起第二个酒馆服务；措辞统一写「9224 端口浏览器实测 / 回归」。

## 2. 连接、刷新与写入边界

- **唯一入口**：连 9224 只经 `$SKILL/safe-cdp.mjs` 的 `connectSafe()`（自带 `/api/settings/save` 写回拦截）；一次性探针从 `$SKILL/probe-template.mjs` 的 `createProbe()` 起手，收尾 `checker().finish()`；禁止裸写 `chromium.connectOverCDP`。
- **禁止裸 reload**：不在 9224 实例里裸 `page.reload()`；要看新同步的 JS/CSS，用模板自带的 `Network.setCacheDisabled` + 软刷新，优先靠酒馆助手热重载，不整页刷新。刷新后按节点 `attached` 判定就绪，不用固定 `waitForTimeout` 当就绪条件。
- **写入边界**：只碰自己脚本/界面的 DOM，不用 `page.evaluate` 改 `extension_settings`，不点触发酒馆 `saveSettings` 的按钮；`/api/settings/save` 是整包写回，9224 保存一次会用旧快照盖回磁盘，收尾 `close()` 前留 2 秒 debounce 窗口并 diff `settings.json`。
- **一次性脚本**放 `<脚本项目>/temp/`，用完删除；用绝对路径导入 `$SKILL/safe-cdp.mjs`（Node ESM 相对导入按脚本文件位置解析）。

## 3. 取证、截图与 UI 通用判定

- **一次求值拿全判定字段**，失败信息自己写出期望 / 实际；坐标一律 `page.evaluate()`，不靠看图猜。
- **截图时机**：reload / 打开面板后等节点就绪再截，不用固定 sleep；宿主 `#preloader` 灰化未退时临时隐藏再取证（只注入样式、不改设置）。截图与求值必须在同一界面状态，截已打开界面不要先 `page.goto()`。
- **截图对准改动**：改动不在面板内、或差异肉眼不可辨时，不要拍无关面板图充数，以求值几何 / 计算样式为准；不发布含私聊内容、角色名或密钥的截图。
- **看用户发来的图**：直接看原图，不要裁剪放大；元素对齐 / 尺寸用 DOM 几何。
- **UI 通用判定**：无本脚本导致的横向溢出（`innerWidth` vs `document.documentElement.scrollWidth`）；行内图标 `dY(icon,text) === 0`、同类控件间距相等；弹窗不超视口、超高时内部滚动；控制台无本脚本新增报错。

## 4. 手机端模拟

ST 判移动端读 UA，只改 `viewport` 不触发移动分支。日常回归只用一个档：`devices['iPhone 13']`，参数 **`390×664` / DPR 3 / mobile / hasTouch**（`screen` 为 `390×844`）。

- 在**现有已登录 page** 上用 `context.newCDPSession(page)` 发 `Emulation.setDeviceMetricsOverride`、`Emulation.setTouchEmulationEnabled`、`Emulation.setUserAgentOverride`；不要用 `browser.newContext()`（不继承登录态）。
- 测完恢复：`clearDeviceMetricsOverride`、`setTouchEmulationEnabled({ enabled: false })`、`setUserAgentOverride({ userAgent: '' })`。
- 真机无法复现的布局写「未验证」，不拿压缩视口截图代替。

## 5. 故障速查

| 症状 | 必查 |
|---|---|
| 改完酒馆里没变化 | `node tools/doctor.mjs` → 查 5500 是否 200、`tavern_helper.listener.enabled` 是否为 true、产物是否零外部 ESM `import`；冷启动约 7 秒，不要刷新后立刻判失败 |
| 浏览器加载的是旧产物 | 确认 9224 实测的是用户实际加载的 URL；`Network.setCacheDisabled` + 禁裸 reload；优先靠 6621 热重载 |
| 截图是空页或旧状态 | 等节点就绪再截；宿主 `#preloader` 灰化未退时临时隐藏；截已打开界面别先 `page.goto()` |
| 刷新后前置点击失效 | 旧文档还没销毁，目标可见后再点 |
| 设置被旧快照盖回 | 9224 的 `connectSafe()` 是否启用；`close()` 前留 debounce 并 diff `settings.json` |
