# 脚本开发任务

- [x] 去酒馆助手找到“[改版]预设更多按钮”，然后下载到本地进行开发。
  - 从本机 `data/default-user/settings.json` 导出脚本全文到 `src/preset-manager/original.js`，同时留存上游 `StageDog/tavern_resource` 的 `预设条目更多按钮` 源码作对照。
- [ ] 开发完上传到我的GitHub链接`https://github.com/Eve-Wind`中
  - 按 `docs/github-publish.md` §1.5 的一行链接 + jsdelivr 范式发布整个工作区到 `Eve-Wind/tavern-preset-manager`；待提供 Eve-Wind 写凭据后建仓推送，再执行 `node tools/install-to-tavern.mjs --cdn` 切换为自动更新链接。
- [x] 能够自动更新，改名为“预设管理工具”
  - 脚本名改为「预设管理工具」，安装链接为一行 `import 'https://testingcf.jsdelivr.net/gh/Eve-Wind/tavern-preset-manager/dist/preset-manager/index.js';`，由模板 `bundle.yaml` 自动打包与打 tag 实现自动更新。
- [x] 酒馆每个预设条目右侧ui图标，在开关ui左侧增加“编辑、更多”两个ui图标，铅笔ui打开就编辑界面，而更多菜单ui包含“上移、下移、复制、移动、删除”。
  - 每行控件区统一为 `[编辑][更多][原生开关]`；铅笔沿用原生编辑事件，更多菜单含上移、下移、复制、移动（指定序号 / 其他预设）、删除，基于 `updatePresetWith` 即时渲染。
- [x] 默认的原生条目比如“角色定义之前、聊天历史“这些条目不可增加删除功能，不显示删除功能。
  - 通过 `isPresetSystemPrompt` / `isPresetPlaceholderPrompt` 识别原生条目，菜单仅显示上移/下移，隐藏复制、移动、删除；不可编辑条目显示一致的禁用图标占位。
- [x] 还有兼容性，比如靠屏幕底部的菜单弹出列表时，要往上弹出避免裁切。
  - 按触发按钮与视口底部剩余空间动态决定向上/向下弹出并限制最大高度，实测底部条目 `dropUp: true` 且菜单完整落在视口内。
- [x] 统一图标间距
  - 全部由 `:root` CSS token（ `--pm-icon-size`、`--pm-icon-gap` 等）与 flex 布局管理，原生/自定义条目图标几何实测完全一致（18×18、gap 6px、零基线补偿）。
