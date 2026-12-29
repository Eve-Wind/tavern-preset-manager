# GitHub 发布（酒馆助手脚本）

本工作区产物是酒馆助手脚本，发布形态是 `dist/<项目>/index.js`（或 `index.html`），经 GitHub + jsdelivr 分发自动更新链接；不打包成酒馆插件 zip、不写 `manifest.json`。`$SKILL` = 本工作区 `scripts/`。

## 1. 授权红线

每一次写入 GitHub 都需要用户对**当次版本**明确同意：建仓、改名、push、推 tag、REST/API 写入、网页上传都算。本地 `git add` / `git commit` / 不推送的 `git tag` 不需要批准。

同意前，一条消息给出：目标仓库与分支、commit 标题、`git show --stat` 摘要、版本号变化、不可逆操作（强推、删初始提交、改名）。沉默、「继续」、上一版的批准都不算。

## 1.5 一行链接 + jsdelivr 自动更新

依据：[青空莉《实时编写前端界面或脚本 · 进阶技巧》](https://stagedog.github.io/%E9%9D%92%E7%A9%BA%E8%8E%89/%E5%B7%A5%E5%85%B7%E7%BB%8F%E9%AA%8C/%E5%AE%9E%E6%97%B6%E7%BC%96%E5%86%99%E5%89%8D%E7%AB%AF%E7%95%8C%E9%9D%A2%E6%88%96%E8%84%9A%E6%9C%AC/%E8%BF%9B%E9%98%B6%E6%8A%80%E5%B7%A7/) 与酒馆助手内置脚本（如 `[工具]预设防止误触`）。

- **脚本内容永远只有一行**（这条规矩在本页只定义一次，`AGENTS.md` 与 `docs/engineering.md` 只引用本页）：
  ```js
  import 'https://testingcf.jsdelivr.net/gh/Eve-Wind/<repo>/dist/<项目>/index.js';
  ```
  必须用 `testingcf.jsdelivr.net` 国内镜像、裸路径（不带 `@latest`/`@v0`），与酒馆助手内置库写法一致。**严禁把 `dist/` 产物全文内联进酒馆助手脚本内容框或 `settings.json`**。
- **自动更新机制**：整个工作区即仓库内容，push 后 `.github/workflows/bundle.yaml` 自动 `pnpm build` 打包 `src/` 到 `dist/` 并由 `autotag-action` 打版本 tag；jsdelivr 基于版本号在 12h 内刷新缓存，玩家无需重装。需要立即刷新时用 `https://www.jsdelivr.com/tools/purge`（把 `testingcf` 换成 `cdn`），或临时换 `fastly.jsdelivr.net` / `gcore.jsdelivr.net` 镜像。
- **本机安装**：`node tools/install-to-tavern.mjs`（开发态 5500 一行链接）；`node tools/install-to-tavern.mjs --cdn`（发布态 CDN 一行链接）。发布态不再需要 5500 / 6621 / 实时监听。
- **仓库形态不可裁剪（用户明确需求，对齐官方模板）**：整个工作区即仓库，必须保留 `src/`、`dist/`、构建配置与 `.github/workflows/bundle.yaml`（push 后自动 `pnpm build`、提交 `dist/`、打 tag 刷新 CDN），这样酒馆助手那一行 CDN 才能自动更新。**严禁**把仓库删成只留单个脚本文件、严禁删掉自动打包工作流、严禁改成手动构建后推产物；也严禁把 `dist/` 产物内联进酒馆助手脚本框或 `settings.json`。只排除 §2 列出的开发协作与临时文件。

## 2. 仓库策略

- 默认建空仓库，不自动初始化 README / `.gitignore` / LICENSE。公开或私有按用户要求；私有仓库必须用户明确说「私人仓库」。
- 仓库名不能和已有仓库撞名。创建前查 `user:<owner> <name>`，确认 fork 占用的名字不被复用。
- 已有初始提交时，先 `git fetch <remote> main` + `git merge --allow-unrelated-histories FETCH_HEAD`，保留初始提交；只有用户明确允许强推，才能覆盖它。
- 发布包里不要带开发协作文档：`AGENTS.md` / `DESIGN.md` / `todo.md` / `qa/` / `_archive/` / `shots/` / `temp/` 都应被 `.gitignore` 排除，线上这些文件应为 404。

## 3. 凭据

本工作区所有脚本统一发布到 `Eve-Wind` 账号下的仓库。凭据放在发布目录之外（约定 `.secrets/`，已加入 `.gitignore`），**不提交、不打印**。

### SSH deploy key：推送首选

一个 deploy key 只服务一个仓库。GitHub 不允许同一把 key 重复注册，报 `422 key is already in use` 时要新建 key，不要复用。命名建议 `deploy_key_<repo>`。

`core.sshCommand` 的路径必须用正斜杠。Windows 反斜杠会让 ssh 报 `Identity file not accessible`，随后 `Permission denied (publickey)`。

```bash
git config core.sshCommand 'ssh -i "E:/酒馆助手脚本/.secrets/deploy_key_<repo>" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new'
ssh -T -o IdentitiesOnly=yes -i "E:/酒馆助手脚本/.secrets/deploy_key_<repo>" git@github.com
```

`ssh -T` 返回 `successfully authenticated, but GitHub does not provide shell access` 是正常的，说明 key 可用。

### REST token：建仓与 API 兜底

经典 PAT 需要 `repo` 作用域；Windows 的 Git Credential Manager 通常也缓存了可写令牌。两者都可用于 `https://api.github.com` 建仓与写入。用 `git credential fill` 读取时不要把 token 打到终端或日志里；展示 curl 错误前先脱敏。

GitHub connector 的 MCP 凭据在本机实测有读权限但没有建仓权限，创建仓库会返回 `403 Resource not accessible by integration`；不要把它当成建仓通道，也不要重试。

### 本机 Git Credential Manager

若 `git config --get credential.helper` 为 `manager`，本机可能已缓存 GitHub 写权限令牌。`git credential fill`、HTTPS `git push`、带 `Authorization` 的 REST 调用都可能直接成功。这只是技术通道，不改变第 1 节的授权规则。

## 4. 推送前检查

- 跑完静态闸门与完整回归（见 `testing/testing.md` §0），确认产物零外部 ESM `import`。
- `git status --short` 只有预期改动；`temp/`、截图、`.secrets/` 未被加入。
- 按 §1 向用户报备目标仓库、commit 摘要与不可逆操作并取得当次同意。

## 5. 推送路径

```bash
git remote add origin "git@github.com:Eve-Wind/<repo>.git"
git push -u origin main
```

`core.sshCommand` 用正斜杠绝对路径；HTTPS 可用时也能用 Git Credential Manager 推送。若出现 `CONNECT tunnel failed, response 502` 之类的代理错误，改走 SSH，不要在网页端逐文件拖拽。

网络阻断 Git 传输但 `api.github.com` 可用时，用 REST 批量 tree 提交兜底：空仓库先用 `PUT /repos/<owner>/<repo>/contents/BOOTSTRAP.md` 建立初始 commit（直接创建 blob 会 `409 Git Repository is empty`），再一次 `POST .../git/trees` + `POST .../git/commits` + `PATCH .../git/refs/heads/main` 完成推送，不要逐文件发 blob 请求。Windows curl 的 `CRYPT_E_REVOCATION_OFFLINE` 加 `--ssl-no-revoke`；token 只经环境变量传入并脱敏输出。bootstrap 后本地 push 因无关历史被拒，先 `git fetch origin main` + `git merge --no-commit --allow-unrelated-histories FETCH_HEAD` 再推。

## 6. 推送后校验

```bash
git ls-remote origin main
git ls-remote origin "refs/tags/v*"
```

线上检查：

1. `https://testingcf.jsdelivr.net/gh/Eve-Wind/<repo>/dist/<项目>/index.js` 返回 200，且内容与本地 `dist/<项目>/index.js` 一致（jsdelivr 缓存未刷新时用 §1.5 的 purge 或临时换镜像）。
2. `AGENTS.md` / `DESIGN.md` / `BOOTSTRAP.md` / `todo.md` 均为 404。
3. 在酒馆助手里把脚本换成 §1.5 的一行 CDN 链接，加载后控制台无报错、界面行为与开发态一致。
4. 向用户报告仓库地址、commit、tag、安装地址与校验结果。

## 7. 本机故障速查

| 症状 | 处理 |
|---|---|
| MCP 建仓 `403 Resource not accessible by integration` | 用 REST token 建仓，不走 connector |
| HTTPS push `CONNECT tunnel failed, response 502` | 改 SSH deploy key |
| `key is already in use` | 新建 key，一仓一 key |
| `Identity file not accessible` / `Permission denied (publickey)` | `core.sshCommand` 用正斜杠绝对路径 |
| curl `CRYPT_E_REVOCATION_OFFLINE` | curl 加 `--ssl-no-revoke` |
| blob API `Git Repository is empty` | 先 bootstrap 初始 commit |
| 逐文件推送极慢 | 改用批量 tree 提交 |
| CDN 返回旧产物 | 按 §1.5 purge 或临时换镜像 |
