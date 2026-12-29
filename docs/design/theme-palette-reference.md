# 主题配色思路与色板参考

> 用途：调画布色 / 容器色 / 容器内输入框背景色时查分层规则与业界参考。  
> 业界方案均为公开设计系统或主题的官方色板，按官方色板原样引用。

## 先统一三层名词

各方案原生叫法不同（Canvas / Subtle / Inset、编辑区 / 侧栏 / 外壳、Container / gray-2 / Layout），对照起来费劲。**统一按角色叫三层**，以后只看这三层：

| 统一叫法 | 干什么用 | 插件对应 | 各家原名对照 |
|---|---|---|---|
| **内容面** | 放正文的卡片、编辑区 | **容器色** `--bg-surface` | Primer Canvas、ayu 编辑区、AntD Container、Solarized base3、Everforest bg0、Gruvbox bg0 |
| **次级面** | 侧栏、工具栏、容器内的输入框 | **容器内输入框背景色** `--blai-control-bg`（AI 页与 AI 弹窗字段） | Primer Subtle、ayu 侧栏、AntD gray-2、Everforest bg1 |
| **背景面** | 大面积底色 | **画布色** `--bg-base` | Primer Inset、ayu 外壳、AntD Layout、Solarized base2、Everforest bg2、Gruvbox bg1 |

Solarized、Gruvbox 只有两层，就是缺「次级面」这一级。

## 分层顺序（先定顺序，再选色）

- **浅色主题**：画布最深 → 输入框居中 → 容器最浅。容器内的输入框不落在画布上，它比画布还暗时会被浅容器衬成一块「沉下去的灰渍」；同时与容器色差 <1 级又会贴平。因此输入框只需比容器略深即可，**绝不能比画布色深**，hover / pressed 也不得跌破画布。
- **深色主题**：画布 → 容器 → 输入框逐级变亮，输入框最亮。
- 大面积背景用不透明实色（Hex / RGB），避免 rgba 叠加导致层级失效。
- 其他页面字段沿用所在容器色、不另铺底色时，上述「次级面」约束专用于独立铺底的那一层。

## 色相与彩度：以画布为锚点

1. **同一套主题锁在同一条低彩相上**。大面积铺开时色相跑偏或彩度抬高会显闷、显脏，不是对比度不够。
2. **浅色输入框与纯白容器的明度差很小，任何色相/彩度差都会被眼睛放大成偏色**。正确做法：**以画布色为色相与彩度锚点，只沿明度轴提亮**；hover / pressed 沿同一色相顺延降档，不另引入色相。
3. **米黄系不能只搬画布半套**。官方米黄方案多在 C*≈10，若容器是近白（C*≈2）而画布单独换成高彩米黄，会形成彩度断层、卡片像贴在旧纸板上；要走高彩米黄路线，必须容器、控件整套一起换色。
4. **深色两套方向相反**，靠容器比画布亮、输入框比容器再亮一档分层。

## 业界色板对照

L* / C* / 色相由 sRGB 转换计算，保留一位小数。

### 白色系

| 方案 | 内容面 | 次级面 | 背景面 | 特征 |
|---|---|---|---|---|
| GitHub Primer | `#ffffff` (L*100) | `#f6f8fa` (L*97.5) | `#eaeef2` (L*93.9) | 冷蓝相 256°，C* 1.2–2.5；细边框 `#d1d9e0` |
| ayu light | `#fcfcfc` (L*99.0) | `#f8f9fa` (L*97.9) | `#ebeef0` (L*93.9) | 冷蓝相 244–256°，C* 0.6–1.5 |
| Ant Design | `#ffffff` (L*100) | `#fafafa` (L*98.3) | `#f5f5f5` (L*96.5) | 纯中性灰，C*=0，不带色相 |

### 米黄系

| 方案 | 内容面 | 次级面 | 背景面 | 特征 |
|---|---|---|---|---|
| Solarized light | `#fdf6e3` (L*97.0) | — | `#eee8d5` (L*92.0) | 色相 95–97°，C*≈10 |
| Everforest light | `#fdf6e3` (L*97.0) | `#f4f0d9` (L*94.6) | `#efebd4` (L*92.8) | 色相 95–102°，C* 10–12 |
| Gruvbox light | `#fbf1c7` (L*95.0) | — | `#ebdbb2` (L*87.7) | 色相 92–98°，C*≈22，胶片感重 |

## 示例：四套主题色板

以下色值取自该插件 `styles/tokens/02-themes.css`；hover / pressed 为控件色沿所属主题方向再调一档。

| 主题 | 画布色（背景面） | 容器色（内容面） | 容器内输入框背景色（次级面） | 分层与特征 |
|---|---|---|---|---|
| **素白** `light` | `#F2F3F7` (L*95.9) | `#FFFFFF` (L*100.0) | `#F8F9FD` (L*98.0) | 画布最暗 → 输入框 → 纯白容器，ΔL*4.1；输入框与画布同色相 h280.6°、同彩度 C*2.06；hover `#F6F7FC` / pressed `#F4F5FA` |
| **暖米** `warm` | `#EDEBE4` (L*93.0) | `#F9F7F0` (L*97.2) | `#F2EEE5` (L*94.2) | 低彩米灰画布 C*3.7 + 奶油白容器 C*3.6，ΔL*4.2；hover `#ECE7DC` / pressed `#E5DFD2` |
| **墨夜** `dark` | `#1B1D23` (L*10.8) | `#262A33` (L*17.0) | `#31353E` (L*22.1) | 中性冷灰分层，容器比画布亮 6.2，输入框比容器再亮 5.1；hover `#3C4048` / pressed `#474B53` |
| **柔灰** `dim` | `#262A30` (L*16.9) | `#31363E` (L*22.4) | `#3B4048` (L*26.9) | Nord 中性冷灰，容器比画布亮 5.5，输入框比容器再亮 4.5；hover `#454A51` / pressed `#4E535B` |

素白此前输入框取 `#F8FAFC`（h255.6°、C*1.23），与画布 `#F2F3F7`（h280.6°、C*2.07）色相差 25°，被纯白一衬就显青；改为同色相同彩度、仅沿明度轴提亮的 `#F8F9FD` 后消失——这就是「以画布为锚点」的实操例子。

## 来源（官方色板）

- GitHub Primer：<https://primer.style/design/foundations/color>，色板仓库 <https://github.com/primer/primitives>
- ayu light：<https://github.com/ayu-theme/vscode-ayu>（`ayu-light.json`）
- Ant Design：<https://ant.design/docs/spec/colors>
- Solarized：<https://ethanschoonover.com/solarized/>
- Everforest：<https://github.com/sainnhe/everforest>
- Gruvbox：<https://github.com/morhetz/gruvbox>
