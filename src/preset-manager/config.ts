export const SCRIPT_NAME = '预设管理工具';
export const VERSION = '1.2.0';
export const REPO = 'Eve-Wind/tavern-preset-manager';
export const CDN_BASE = `https://testingcf.jsdelivr.net/gh/${REPO}`;
export const README_URL = `${CDN_BASE}/src/preset-manager/README.md`;
export const VERSION_URL = `${CDN_BASE}/src/preset-manager/version.json`;
export const MIN_TAVERN_HELPER_VERSION = '3.4.4';

export const STYLE_ID = `pm-tools-style-${SCRIPT_NAME}`;
export const MENU_ID = `pm-tools-menu-${SCRIPT_NAME}`;
export const TOP_MENU_ID = `pm-tools-top-menu-${SCRIPT_NAME}`;
export const MANAGED_ATTR = 'data-pm-tools-managed';
/** 实例归属标记：每个 iframe 实例唯一，防止旧实例延迟 destroy() 误删新实例的节点 */
export const INSTANCE_ATTR = 'data-pm-tools-instance';
export const INSTANCE_ID = `${SCRIPT_NAME}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const ROW_SELECTOR = '.completion_prompt_manager_prompt';
export const CONTROLS_SELECTOR = '.prompt_manager_prompt_controls';
export const TOGGLE_SELECTOR = '.prompt-manager-toggle-action';
export const EDIT_SELECTOR = '.prompt-manager-edit-action';
export const LEGACY_ACTION_SELECTOR = 'span[title="Remove"], span[title="copy"], span[title="delete"]';

export const PANEL_SELECTOR = '#completion_prompt_manager';
export const HEADER_SELECTOR = '.completion_prompt_manager_header';
export const FOOTER_SELECTOR = '.completion_prompt_manager_footer';
export const LIST_SELECTOR = '#completion_prompt_manager_list';
export const STICKY_BAR_CLASS = 'pm-tools-sticky-bar';
export const SEARCH_TOGGLE_ID = `pm-tools-search-toggle-${SCRIPT_NAME}`;
export const FILTER_TOGGLE_ID = `pm-tools-filter-toggle-${SCRIPT_NAME}`;
export const BATCH_TOGGLE_ID = `pm-tools-batch-toggle-${SCRIPT_NAME}`;
export const LOCK_TOGGLE_ID = `pm-tools-lock-toggle-${SCRIPT_NAME}`;
export const TOP_MORE_ID = `pm-tools-top-more-${SCRIPT_NAME}`;
/** 顶栏锁定态标记：滚动容器 scrollTop 被钳在顶栏原始位置，继续由原生 sticky 吸顶 */
export const LOCKED_CLASS = 'pm-tools-bar-locked';
/** 手机端（滚动容器窄于 MOBILE_BAR_WIDTH）标记：隐藏抽屉右上角孤立的「?」帮助图标 */
export const MOBILE_CLASS = 'pm-tools-mobile';
export const BATCH_BAR_CLASS = 'pm-tools-batch-bar';
export const ROW_CHECK_CLASS = 'pm-tools-row-check';
export const FILTER_HIDDEN_CLASS = 'pm-tools-filtered-out';
export const ROW_SELECTED_CLASS = 'pm-tools-selected';
export const ACTIVE_STATE_CLASS = 'pm-tools-active';

export type StatusFilter = 'all' | 'enabled' | 'disabled';
export type KindFilter = 'all' | 'native' | 'custom';
export type FilterState = { status: StatusFilter; kind: KindFilter };

/**
 * 菜单生命周期状态：
 * - open：当前有可见菜单（含多级子菜单切换中），此时借用原生按钮引起的 DOM 变动不触发行控件重建
 * - pendingRebuild：菜单打开 / 视图同步期间发生了原生结构性重绘，待菜单关闭后补跑一次重建，避免漏重建
 */
export const menuState = { open: false, pendingRebuild: false };

/** 菜单真正关闭后的回调（由 index.ts 注入）：补跑菜单打开期间被屏蔽的重建 */
export const menuHooks: { onClose: (() => void) | null } = { onClose: null };

/** 判断是否为酒馆原生条目（系统提示词 / 占位符提示词），此类条目不可增删 */
export function isNativePrompt(prompt: PresetPrompt): boolean {
  return isPresetSystemPrompt(prompt) || isPresetPlaceholderPrompt(prompt);
}

/** 取当前预设中指定条目的原生对象 */
export function findPrompt(id: string): PresetPrompt | undefined {
  return getPreset('in_use').prompts.find(prompt => prompt.id === id);
}
