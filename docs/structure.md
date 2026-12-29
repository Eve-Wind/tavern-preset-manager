# 目录结构与上游模板映射

本工作区基于 `StageDog/tavern_helper_template` 初始化，为减少根目录散乱文件，按主流前端工程规范将根目录文件按职责归类。**所有模板文件均完整保留，仅移动位置并同步更新引用；`dist/` 产物路径与酒馆助手热重载链路不变。**

## 根目录约定

根目录只保留包管理、工具默认配置、入口文档与顶层职责目录：

```
.
├── package.json / pnpm-lock.yaml / pnpm-workspace.yaml   # 依赖与脚本入口
├── tsconfig.json / eslint.config.mjs / postcss.config.js # 工具默认位置
├── .prettierrc / .prettierignore / .editorconfig / .gitattributes / .gitignore / .mcp.json
├── README.md / LICENSE / AGENTS.md                       # 入口文档
├── .vscode/ / .github/ / .agents/                        # 编辑器、工作流、模板技能
├── src/                                                 # 自己写的脚本 / 前端界面
├── dist/                                                # webpack 产物，禁止手改
├── types/                                               # 全部类型声明（酒馆助手 + 自动生成）
├── examples/                                            # 模板示例
├── templates/                                           # 脚手架初始模板
├── tools/                                               # schema dump 与 tavern_sync 工具链
├── config/                                              # webpack 构建配置
├── styles/                                              # Tailwind 语法高亮入口
├── docs/                                                # 工程文档与参考资料
├── scripts/                                             # CDP 调试脚本库（$SKILL）
├── skills/                                              # 从参考目录移植的工程技能
└── util/                                                # 共享工具（@util/* alias）
```

## 与上游模板的路径映射

| 上游模板路径 | 本工作区路径 | 联动更新的配置 |
|---|---|---|
| `@types/` | `types/tavern-helper/` | `tsconfig.json`、`.github/workflows/bump_deps.yaml`、`.github/.templatesyncignore` |
| `global.d.ts`、`auto-imports.d.ts`、`auto-imports.zod.d.ts`、`components.d.ts` | `types/` | `tsconfig.json`、`config/webpack.config.ts`（unplugin dts）、`.gitignore` |
| `dump_schema.ts`、`tavern_sync.mjs`、`tavern_sync.yaml` | `tools/` | `package.json`、`tools/dump_schema.ts`、`tools/tavern_sync.yaml`、`.github/workflows/bump_deps.yaml` |
| `webpack.config.ts` | `config/webpack.config.ts` | `package.json` 全部 webpack 命令加 `--config`、`eslint.config.mjs` |
| `slash_command.txt` | `docs/reference/slash_command.txt` | 无代码引用；`.github/.templatesyncignore` |
| `tailwind.css` | `styles/tailwind.css` | `eslint.config.mjs` 的 `better-tailwindcss.entryPoint` |
| `示例/` | `examples/` | `config/webpack.config.ts` 入口 glob、`tsconfig.json`、`tools/tavern_sync.yaml` |
| `初始模板/` | `templates/` | `tsconfig.json`、`.agents/skills/mvu-character-card/SKILL.md` |

**不变的约定**：`dist/<项目>/` 输出路径与上游一致（`webpack` 输出时去掉入口第一层目录名），因此酒馆助手脚本 URL 仍为 `http://127.0.0.1:5500/dist/<项目>/index.js`；`src/`、`util/`、`@util/*` 与 `@/*` 别名也保持不变。

## 上游同步的取舍

上游模板自带 `sync_template.yaml`（每日从 `StageDog/tavern_helper_template` 同步）与 `bump_deps.yaml`（每 3 天更新 `@types` 与 `tavern_sync.mjs`）。由于本工作区调整了目录结构，这两处已同步改到新路径，并在 `.github/.templatesyncignore` 中忽略被迁移的上游原路径，避免同步机器人把文件重新放回根目录造成重复。

代价是：上游对这些已迁移文件的改动不会自动合入，需人工对照 `docs/tavern-helper-guide.md`（模板原 `AGENTS.md` 的完整保真副本，其中路径仍为上游原路径）和上表手动同步。`.agents/`、`skills/`、`docs/` 等未迁移部分仍可正常自动同步。

## GitHub 发布范式

本工作区所有脚本统一发布到 `Eve-Wind` 账号，整个工作区即仓库内容，由 `.github/workflows/bundle.yaml` 在 push 时自动打包 `src/` 到 `dist/` 并打版本 tag。酒馆助手脚本内容只填一行链接，URL 格式与自动更新机制见 `docs/github-publish.md` §1.5；凭据约定放在 `.secrets/`（已加入 `.gitignore`）。

## 验证基线

在 Node `v26.15.1` + pnpm `11.22.0` 下：

- `pnpm build:dev` / `pnpm build` / `pnpm watch`：编译通过，`dist/` 8 个示例产物路径不变
- `pnpm exec tsc --noEmit`：零错误
- `pnpm lint`：零 error、零 warning（pnpm 11 的 `allowBuilds` 配置已迁至 `pnpm-workspace.yaml`）
- `pnpm dump`：正常执行
- `node --check tools/tavern_sync.mjs`：语法通过
