# 工作区执行纪律（酒馆助手脚本）

agent 的红线 + 路标。具体做法见指向文档；一处定义，其余引用。
`$SKILL` = 本工作区 `scripts/`（共享调试脚本库根）。

本工作区产物是**酒馆助手脚本 / 前端界面**，不是 SillyTavern 原生插件：
- 代码放 `src/<项目>/`（或 `examples/`），由 `pnpm watch` 经 webpack 编译到 `dist/<项目>/`；
- 通过酒馆助手的 iframe 与「实时监听」热重载运行，**不写 `manifest.json`，不往 `third-party` 同步任何文件**；
- 接口一律优先用 `types/tavern-helper/` 里的酒馆助手高阶 API，不需要官方 SillyTavern `src` 源码树。

## 硬规则

1. **用户纯询问**：用户本轮仅提问，或话里含「先回答我 / 你觉得呢」时，本轮只回答问题，不改代码。
2. **上传 GitHub 须本轮同意**：push、建仓、改名、tag、API 写入、网页上传均算。本地 `git add` / `git commit` 无需批准。流程见 `docs/github-publish.md`。
3. **原文保真 + 执行提示分离**：开工前把用户需求按原文顺序、一行一条地写入 `<脚本项目>/todo.md`，不合并、不改写、不删减（照抄错别字与口语）；每条下方缩进附 `- 执行：<凝练后的可执行动作>`。原文与执行提示冲突时以原文为准。表述不全面时不要脑补，在该条下列 `- 待确认：<问题>` 并向用户提问，得到答复后再写执行提示。纯询问轮次（见规则 1）不落盘。统一用 Markdown 复选框：
   - 状态：未完成项写 `- [ ] 原文需求`；完成项把行首 `[ ]` 改为 `[x]`，不要另加 `✓`。
   - 流转：`todo.md` 只留未完成项；完成项可短暂标 `[x]` 供本轮核对；`- 待确认：` 未得到答复的条目不算完成，留在 `todo.md`。
   - 保护：讨论、中断或方案被否决时都不可清空未完成项，任务结束后直接清空完成项；永不删除 `todo.md`，清空后保留空文件，下轮直接写入。
4. **任务与验证文件位置**：固定在脚本项目根目录：`<脚本项目>/todo.md`、`<脚本项目>/temp/`、`<脚本项目>/shots/current/`；交付检验前清空 `shots/current/` 旧截图，不落到工作区根、用户文档目录或酒馆安装目录。用途与收尾见 `docs/engineering.md`「测试与临时文件」。
5. **构建产物禁止手改**：`dist/` 由 `pnpm watch` / `pnpm build` 生成，源码唯一真源是 `src/`（含 `.ts` / `.vue` / `.scss` / `.html`）。样式写在项目内并随 webpack 打包，不维护根 `style.css`，不使用 `styles/ORDER.json` + `build-css.mjs` 那套插件合并流程。
6. **改完验证按影响分层，不做「每改一处全量重验」**：分层规则与消歧义见 `docs/testing/testing.md` §0。**每次代码改动必跑** `pnpm lint`、`pnpm exec tsc --noEmit`、`pnpm build:dev`、`node tools/doctor.mjs`（体检 8000 / 5500 / 6621 / 一行 import / `tavern_helper.listener.enabled` / 产物零外部 ESM；异常按输出修复，服务没起就 `node tools/start-dev.mjs`）——这一层无需起 9224、无需刷新酒馆页面。**浏览器实测只跑本次改动触及的路径**；完整回归只在发布前或加载链路改动时跑；纯文档改动不跑编译与浏览器链。「实际加载」指用户实际加载的 URL 生效：实时监听已开时改 `src` 保存即自动重载 iframe（实测 1.5s），只有改 `settings.json` 或监听开关本身才需刷新一次；冷启动约 7 秒，不要刷新后立刻判失败。**产物必须零外部 ESM `import`**（`@util/common` 会拉入 4 个 jsdelivr 包，CDN 抖动会让整条 import 链静默中断；由 `doctor.mjs` 自动拦截）。本工作区不往酒馆 `public/scripts/extensions/third-party` 或 `data/default-user/extensions` 同步任何文件。
7. **验证时不钻牛角尖**：
   - 单个 bug 从定位到交付，确认类调用控制在 3 次内；目标是一次拿全判定信息，3 次是提醒不是硬上限。
   - 同一方法验证 3 次都无有效结论就换思路，继续验证到能交付；不以「次数用完」为由把验证丢回给用户。
8. **脚本文档按触发条件更新**：不是每次完成 `todo.md` 都要改随包 md；`CHANGELOG.md` 只写用户可见变化，集成过程留在工作区日志，不复制进随包 md。触发条件见 `docs/engineering.md`「文档更新触发条件」。
9. 不要滥用 grep 导致浪费时间和上下文，降低工作效率。
10. **酒馆助手脚本内容只能是一行 `import` 链接**：开发态 5500、发布态 CDN，具体 URL 与严禁内联 `dist/` 产物的红线见 `docs/github-publish.md` §1.5。
11. **提交大小门禁**：`.git/hooks/pre-commit` 调 `tools/check-file-size.mjs`，暂存文件超 10000 token（≈30000 字节）即拒绝提交（跳过 lockfile、构建产物、上游自动生成代码、二进制资产）；被拒时照报错按职责拆成多个文件再提交，不要压缩字数绕过闸门。新克隆用 `node tools/install-hooks.mjs` 重装钩子。
12. **先搜现成实现**：写新函数、新规则前，先搜 `util/`、`examples/`、`templates/` 和项目里有没有现成的；同一条规矩只放一处。
13. **接口优先级**：酒馆助手 `types/tavern-helper/function`、`types/tavern-helper/iframe` 高阶 API 优先 → `util/` 工具函数 → `types/tavern-helper/iframe/exported.sillytavern.d.ts` 原生低阶接口 → STScript 命令。脚本/界面运行在浏览器环境，禁止引入 Node 库。

## 调试与看图硬规则

- **9224 按需启停、测完即关**：9224 是独立 Chrome profile 的 CDP 调试口，不是文件服务器，也不常驻——与用户日常窗口并行会重复加载全部脚本 iframe、共享 `settings.json` 并有设置写回风险。起用时先探 `http://127.0.0.1:9224/json/version`，未开启就按 `docs/testing/testing.md` §1 启动；**验收结束立刻关闭该调试浏览器进程**，不影响 8000 与用户窗口。下次需要实测再起。
- **脚本入口**：连 9224 端口只经 `$SKILL/safe-cdp.mjs` 的 `connectSafe()`（唯一连接口，自带设置写回拦截）；一次性探针从 `$SKILL/probe-template.mjs` 的 `createProbe()` 起手（内部已 connectSafe），收尾 `checker().finish()`；通用脚本调 `close()`。禁止裸写 `chromium.connectOverCDP`。
- **禁止裸 reload**：不在 9224 实例里裸 `page.reload()`；要看新同步的 JS/CSS，用模板自带的禁缓存 + 软刷新。优先靠酒馆助手热重载，不整页刷新。
- **写入边界**：只碰本脚本/界面自己的 DOM，不用 `page.evaluate` 改 `extension_settings`，不点触发酒馆 `saveSettings` 的按钮。
- **看图**：用户发来的图直接看原图，不乱用工具裁剪放大；元素对齐 / 尺寸用 DOM 几何。
- **截图取证时机**：软刷新 / 打开面板后等节点就绪再截图，别用固定 sleep；宿主 `#preloader` 灰化未退时临时隐藏再取证。判定见 `docs/testing/testing.md` §3。

## 自动闸门与人工兜底

机器能拦的交给机器；新增检查在这里记一行。

| 规则 | 由什么拦住 |
|---|---|
| 交互 / 视觉 / a11y、UI 求值与截图 | Playwright 官方 API、`$SKILL/pw-interaction-audit.mjs`；判定见 `docs/testing/testing.md` §0、§2、§3 |
| TypeScript 类型 | `pnpm exec tsc --noEmit`（`types` 已在 `tsconfig.json` include 中） |
| 代码规范 | `pnpm lint`（ESLint；`scripts/**/*.mjs` 为 Node 调试脚本，允许 Node 内置模块） |
| 编译产物与零外部 ESM | `pnpm build` / `pnpm watch`（webpack，入口 `{examples,src}/**/index.{ts,tsx,js,jsx}`，配置在 `config/webpack.config.ts`）；`node tools/doctor.mjs` 查产物外部 `import` 与加载链路 |

无自动闸门、必须人工守住：`5500` 静态服务与酒馆助手脚本 URL 是否匹配、截图旧图未清、`tavern_helper.listener.enabled` 是否打开、9224 验收后是否关闭。

## 交付检查

- 随包文档须凝练无歧义，`CHANGELOG.md` 只写用户可见变化；交付前 grep 脚本文档 `*.md`，命中绝对路径即未清干净（工作区内部 `AGENTS.md` / `docs/` 不受此限）。
- UI 改动按 `docs/testing/testing.md` §3 取证：一次求值拿全判定字段；截图仅在能直接看出本次改动时附，否则如实写「无有效截图，依据为 DOM 判定」。
- 交付前按硬规则 6 校验编译产物与热重载一致；截图只放 `<脚本项目>/shots/current/`，交付检验前清空旧图，收尾按硬规则 4。
- 不在脏工作区做大改；大改前先 git 存档。

## 本机环境

| 项 | 值 |
|---|---|
| Node / pnpm | Node `v26.15.1` LTS（`%LOCALAPPDATA%\Programs\node-v26.15.1`，用户 PATH 置顶；`D:\node.exe` 保留 v24.19.0 回退），pnpm `11.22.0` |
| 酒馆 | `D:\Games\SillyTavern\SillyTavern`（1.16.0），`http://127.0.0.1:8000` |
| 酒馆助手（指路） | `D:\Games\SillyTavern\SillyTavern\data\default-user\extensions\JS-Slash-Runner`——4.13.2（实测版本），官方 `JS-Slash-Runner` 仓库的 git 检出（remote 指向 `https://gitlab.com/novi028/JS-Slash-Runner`）。里面 `@types/`、`dist/@types.zip` 是类型定义来源，`src/` 是酒馆助手自身实现；**用户已装的脚本清单/全文在同目录上一级的 `data\default-user\settings.json`**（`extensions.JS-Slash-Runner` 下的脚本数组），要找「某个已装脚本」先从这里导出原文，再到 `dist/` 或网络查上游。 |
| 调试 Chrome | 端口 `9224`，**是 Chrome 的 CDP 远程调试口，不是给酒馆提供文件的服务器**；按需启停、验收后立刻关闭；冷启动命令见 `docs/testing/testing.md` §1。它与用户日常酒馆窗口是两套独立 Chrome profile，内存设置快照互不共享 |
| 调试 profile | `D:\Games\SillyTavern\chrome-debug-profile`；固定路径的长期资产，跨任务复用、不删不重建，确认损坏才另建并记日志 |
| 本地静态服务 | `5500`，把本工作区 `dist/` 暴露给酒馆助手 iframe 的 ES module `import`（带 CORS + no-store），由 `node tools/dev-static-server.mjs` 或 VSCode Live Server 提供；脚本 URL 形如 `http://127.0.0.1:5500/dist/<项目名>/index.js`。**不是临时 `node -e` 进程** |
| 热重载广播 | `pnpm watch` 启动 socket.io `6621`，编译完发 `script_iframe_updated`；酒馆助手作为客户端连 `http://localhost:6621` 后自动重载 iframe，**无需刷新酒馆网页**。开关在 `extension_settings.tavern_helper.listener.enabled`（小写下划线键；`TavernHelper` 是旧键不生效） |
| 类型定义 | `types/tavern-helper/`（模板自带，与酒馆助手 4.12.3 对齐）；自动生成的声明在 `types/` |
| `$SKILL` | 本工作区 `scripts/`；文档命令里的脚本路径都相对它 |
| 只读参考树 | `E:\Plugin Development`（工作区纪律、设计/测试文档的来源；其 `reference/SillyTavern-1.16.0` 仅在需要核对酒馆原生 DOM/模块导出时按需只读查表，脚本开发不依赖） |

## 按任务读

| 任务 | 读这份 |
|---|---|
| 酒馆助手接口、项目结构、变量、MVU、最佳实践 | `docs/tavern-helper-guide.md`（模板原 AGENTS.md，完整保真） |
| 工程细则、临时文件、文档更新触发条件 | `docs/engineering.md` |
| 根目录收敛后的目录约定、与上游模板的路径映射 | `docs/structure.md` |
| 分层验证、9224 启停、连接与截图、手机模拟 | `docs/testing/testing.md` §0、§1、§2、§3、§4、§5 |
| 交互 / 视觉 / a11y 检测 | `scripts/SKILL.md` |
| 界面设计、响应式、交互反馈、配色 | `docs/design/` |
| 发 GitHub、凭据、推后校验 | `docs/github-publish.md` |
| 插件路线（仅当以后要写 manifest 扩展时） | `E:\Plugin Development\AGENTS.md`、`E:\Plugin Development\docs\extension-api.md` |
