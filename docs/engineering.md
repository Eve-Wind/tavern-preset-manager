# 工程规范（酒馆助手脚本）

`AGENTS.md` 只保留红线与路径；具体做法在这里。

## 测试与临时文件

每个脚本项目自带这套文件，位于**脚本项目根目录**，不在工作区根目录另建：

| 位置 | 放什么 | 收尾 |
|---|---|---|
| `<脚本项目>/todo.md` | 当前待办，格式与流转见工作区 `AGENTS.md` 硬规则 3 | 本轮结束后直接清空完成项、保留空文件 |
| `<脚本项目>/temp/` | 一次性探针、验证脚本、中间数据 | 任务完成即删；不提交、不写入用户文档目录 |
| `<脚本项目>/shots/current/` | 验证截图唯一目录；`shots/` 已 gitignore | 每轮交付验证截图前先清空目录内旧图，再截本轮图；截图不写入 `temp/`、用户文档目录或发布包 |
| 调试浏览器 profile | 端口 `9224`，路径见 `AGENTS.md`「本机环境」（本机真源，此处不重复） | 固定路径长期资产，跨任务复用、不删不重建；确认损坏才另建并记日志 |

调试浏览器按需启停见 `testing/testing.md` §1；一次性检测脚本按 `scripts/SKILL.md` 写在 `<脚本项目>/temp/`。

## 构建与热重载

源码与产物分离，唯一真源是 `src/<项目>/`：

- 入口约定：文件夹内同时有 `index.ts` 与 `index.html` → 前端界面项目（产物 `dist/<项目>/index.html`）；只有 `index.ts` → 脚本项目（产物 `dist/<项目>/index.js`）。
- `pnpm watch`：webpack development 模式（配置在 `config/webpack.config.ts`）监听 `{examples,src}/**/index.{ts,tsx,js,jsx}`，编译到 `dist/`，同时启动 socket.io `6621` 广播 `script_iframe_updated` / `message_iframe_updated`；`pnpm build` 为 production 模式并触发 `tools/tavern_sync.mjs` 打包角色卡/世界书/预设。
- 热重载链路（四端口分工）：`8000` = SillyTavern 本体；`5500` = 静态文件服务（`tools/dev-static-server.mjs`，CORS + no-store），把 `dist/` 暴露给酒馆助手 iframe 的 ES module `import`；`6621` = `pnpm watch` 的 socket.io 广播；`9224` = Chrome CDP 远程调试口（只用于自动化实测，不是文件服务器）。脚本内容**只填一行** `import 'http://127.0.0.1:5500/dist/<项目>/index.js';`（`node tools/install-to-tavern.mjs`，严禁内联产物）→ 酒馆助手 `extension_settings.tavern_helper.listener.enabled = true`（「实时监听-允许监听」，**注意是小写 `tavern_helper`，不是 `TavernHelper`**）→ 收到 6621 的 `script_iframe_updated` 即自动重载 iframe（实测 1.5s，无需刷新酒馆网页）。
- 一键运维：`node tools/start-dev.mjs`（或双击 `tools/start-dev.cmd`）幂等拉起 5500 + `pnpm watch`；`node tools/doctor.mjs` 逐项体检并给出修复命令。发布后改填 `node tools/install-to-tavern.mjs --cdn` 的一行链接即可自动更新，届时 5500 / 6621 / 实时监听都不再需要（链接规则见 `github-publish.md` §1.5）。
- 产物零外部 ESM 依赖：`@util/common` 顶部 import 了 compare-versions / json5 / jsonrepair / zod，webpack 会把它们转成 jsdelivr 外部 `import`；任一 CDN 429 或超时会让整个 script iframe 静默加载失败（实机反复「没更新」的隐藏根因）。脚本项目应在自身目录内实现所需小工具，保证 `dist/` 无外部 ESM `import`（由 `doctor.mjs` 自动检查）。
- 交付前验证按 `testing/testing.md` §0 的分层规则执行：静态闸门与 `doctor.mjs` 每次必跑；浏览器实测按影响范围跑，且实测的必须是用户实际加载的 URL、控制台无本脚本新增报错；完整回归留给发布前或链路改动。任一条不满足就修到通过再汇报。
- 类型检查：`pnpm exec tsc --noEmit`，`types` 已在 `tsconfig.json` 的 `include` 中；升级酒馆助手后同步更新 `types/tavern-helper/`（模板的 `bump_deps.yaml` 工作流或直接从酒馆助手安装目录复制）。

## Git 存档

工作区已初始化 git（main 分支，本地身份 `Eve-Wind`）；`.git/hooks/pre-commit` 装了 30KB 文件大小门禁（`tools/check-file-size.mjs`，新克隆用 `node tools/install-hooks.mjs` 重装），钩子拦下时按职责拆文件而非压缩字数。

用 `git commit` 作为存档点，纪律如下：

- **工作告一段落即存档**：每个可独立验证的改动完成后提交一次，提交信息写清改了什么、为什么。
- **进行大改前必须先存档**：涉及目录重构、构建链调整、批量样式/脚本改动、数据迁移等大改，动手前先提交当前可用状态，确保出问题能 `git reset` / `git revert` 回退。大改过程分阶段提交，不要攒成一个巨型提交。
- 不在脏工作区上开始大改；存档前确认没有把 `temp/`、`shots/` 的临时产物或密钥文件误加入。

## 发布

发布形态是 `dist/<项目>/index.js`（或 `index.html`），经 GitHub + jsdelivr 分发自动更新链接，具体 URL 与自动更新机制见 `github-publish.md` §1.5；不打包成酒馆插件 zip、不写 `manifest.json`。发布前清掉 `temp/`、截图与临时探针；仓库 `dist/` 由 CI 自动重新打包。授权红线与推送流程见 `github-publish.md`。

## 文档更新触发条件

按信息类型判断，不按任务次数判断。一次交付里多项改动命中同一文件时合并成一段写，不按 r 号逐条追加。

| 文件 | 什么时候写 | 什么时候不写 |
|---|---|---|
| `CHANGELOG.md` | 用户能看到的新功能、行为变化、修复；按里程碑 / 发版合并成一个主题摘要段 | 每个 r / 每个 todo 条目；内部实现、测试基建、零碎数值、文件路径、截图名 |
| `README.md` | 安装、使用方式、设置项、限制发生变化 | 内部重构、视觉微调、修 bug 但用法没变 |
| `ARCHITECTURE.md` | 模块职责、边界、不变量变化 | 函数内部流程、临时设计、易变数值；细节拆到 `docs/architecture/` |
| `DESIGN.md` | 用户的设计偏好、术语、字号取值 | 通用规范（在工作区 `docs/design/`）或一次性视觉反馈 |
| `AGENTS.md` | 新增长期不变量、新增可长期保留的验证脚本，或调用约定变化 | 一次性探针、临时验证脚本、过程踩坑 |

**交付前自检**：用户能看到吗（否 → 不进 CHANGELOG）？别处写过吗（是 → 改路径引用）？是长期不变量吗（否 → 不往 `AGENTS.md` 加行）？

过程记录仍按上文「测试与临时文件」执行：`todo.md` 本轮结束后清空完成项、保留空文件。它不充当随包文档的备份，也不与随包 md 互相抄。

## 文档膨胀与拆分

`ARCHITECTURE.md` 超过 150 行、或骨架之外的细节成为主体时，把机制细节、样式令牌、落点速查拆到脚本项目 `docs/architecture/` 下，根目录文件只留骨架 + 指向这些文件的路径引用。

- 随包 md 不写本机路径、调试端口、profile 路径、私有仓库地址。
- 发版随包清单须包含拆出的文档；不打算随包的开发文档放工作区 `docs/`，不放脚本项目内。
