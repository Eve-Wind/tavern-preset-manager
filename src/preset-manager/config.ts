export const SCRIPT_NAME = '预设管理工具';
export const VERSION = '1.1.0';
export const REPO = 'Eve-Wind/tavern-preset-manager';
export const CDN_BASE = `https://testingcf.jsdelivr.net/gh/${REPO}`;
export const README_URL = `${CDN_BASE}/src/preset-manager/README.md`;
export const VERSION_URL = `${CDN_BASE}/src/preset-manager/version.json`;
export const MIN_TAVERN_HELPER_VERSION = '3.4.4';

export const STYLE_ID = `pm-tools-style-${SCRIPT_NAME}`;
export const MENU_ID = `pm-tools-menu-${SCRIPT_NAME}`;
export const TOP_MENU_ID = `pm-tools-top-menu-${SCRIPT_NAME}`;
export const MANAGED_ATTR = 'data-pm-tools-managed';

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
export const TOP_MORE_ID = `pm-tools-top-more-${SCRIPT_NAME}`;

/** 判断是否为酒馆原生条目（系统提示词 / 占位符提示词），此类条目不可增删 */
export function isNativePrompt(prompt: PresetPrompt): boolean {
  return isPresetSystemPrompt(prompt) || isPresetPlaceholderPrompt(prompt);
}

/** 取当前预设中指定条目的原生对象 */
export function findPrompt(id: string): PresetPrompt | undefined {
  return getPreset('in_use').prompts.find(prompt => prompt.id === id);
}
