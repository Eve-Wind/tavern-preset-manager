import {
  canMoveDown,
  canMoveUp,
  deletePrompt,
  duplicatePrompt,
  getFooterSelectedPromptId,
  getMoveTargetPresetNames,
  getPresetPromptEntries,
  moveDown,
  moveToPreset,
  moveUp,
  resetPromptOrder,
  unlinkPresetFromConnection,
} from './actions';
import { findPrompt, isNativePrompt, MENU_ID, TOP_MENU_ID } from './config';

type MenuItem = {
  label: string;
  icon: string;
  title?: string;
  danger?: boolean;
  disabled?: boolean;
  action?: () => void | Promise<void>;
};

let $menu: JQuery<HTMLElement> | null = null;
let activeAnchorKey: string | null = null;
let activeAnchor: HTMLElement | null = null;
/** 当前操作链的锚点，菜单项切换子菜单时沿用（不随 destroyMenu 清空） */
let menuAnchor: HTMLElement | null = null;
let closeHandler: ((event: MouseEvent) => void) | null = null;
let keyHandler: ((event: KeyboardEvent) => void) | null = null;

function destroyMenu(): void {
  activeAnchorKey = null;
  activeAnchor = null;
  $menu?.remove();
  $menu = null;
  if (closeHandler) {
    window.parent.document.removeEventListener('mousedown', closeHandler, true);
    closeHandler = null;
  }
  if (keyHandler) {
    window.parent.document.removeEventListener('keydown', keyHandler, true);
    keyHandler = null;
  }
}

function baseItems(promptId: string): MenuItem[] {
  const native = (() => {
    const prompt = findPrompt(promptId);
    return !prompt || isNativePrompt(prompt);
  })();
  return [
    { label: '上移', icon: 'fa-arrow-up', title: '上移一位', disabled: !canMoveUp(promptId), action: () => moveUp(promptId) },
    { label: '下移', icon: 'fa-arrow-down', title: '下移一位', disabled: !canMoveDown(promptId), action: () => moveDown(promptId) },
    ...(native
      ? []
      : [
          { label: '复制', icon: 'fa-copy', title: '复制此条目', action: () => duplicatePrompt(promptId) },
          { label: '移动', icon: 'fa-right-left', title: '移动到其他预设或指定位置', action: () => showPresetPicker(promptId) },
          { label: '删除', icon: 'fa-trash', title: '删除此条目', danger: true, action: () => deletePrompt(promptId) },
        ]),
  ];
}

function renderItems(items: MenuItem[], header?: string): JQuery<HTMLElement> {
  const $wrap = $('<div class="pm-tools-menu-body"></div>');
  if (header) {
    $wrap.append($('<div class="pm-tools-menu-header"></div>').text(header));
  }
  for (const item of items) {
    const $item = $('<button type="button" class="pm-tools-menu-item"></button>')
      .attr('title', item.title ?? '')
      .toggleClass('pm-tools-danger', Boolean(item.danger))
      .prop('disabled', Boolean(item.disabled))
      .append($('<span class="pm-tools-menu-icon fa-solid"></span>').addClass(item.icon))
      .append($('<span class="pm-tools-menu-label"></span>').text(item.label))
      .on('click', async event => {
        event.stopPropagation();
        if (item.disabled) return;
        destroyMenu();
        await item.action?.();
      });
    $wrap.append($item);
  }
  return $wrap;
}

function positionMenu(anchor: HTMLElement): void {
  if (!$menu) return;
  const rect = anchor.getBoundingClientRect();
  const viewW = window.parent.innerWidth;
  const viewH = window.parent.innerHeight;
  const gap = 6;
  const margin = 8;
  const menuRect = $menu[0].getBoundingClientRect();
  const menuW = menuRect.width;
  const desiredH = menuRect.height;
  const spaceBelow = viewH - rect.bottom - gap - margin;
  const spaceAbove = rect.top - gap - margin;
  const dropUp = spaceBelow < desiredH && spaceAbove > spaceBelow;

  const maxHeight = Math.max(80, dropUp ? spaceAbove : spaceBelow);
  $menu.css('max-height', `${maxHeight}px`);
  const actualH = Math.min(desiredH, maxHeight);

  const top = dropUp ? rect.top - gap - actualH : rect.bottom + gap;
  const left = Math.min(Math.max(margin, rect.right - menuW), Math.max(margin, viewW - menuW - margin));
  $menu
    .toggleClass('pm-tools-drop-up', dropUp)
    .css({ top: `${Math.max(margin, top)}px`, left: `${left}px` });
}

/** 第一步：选择可滚动的目标预设列表（含当前预设） */
function showPresetPicker(promptId: string): void {
  const current = getLoadedPresetName();
  const items: MenuItem[] = getMoveTargetPresetNames().map(name => ({
    label: name === current ? `${name}（当前）` : name,
    icon: name === current ? 'fa-location-dot' : 'fa-folder-arrow-right',
    title: `移动到「${name}」`,
    action: () => showMoveStepMenu(promptId, name),
  }));
  createMenu(items, '选择目标预设', 'pm-tools-picker');
}

/** 第二步：直接移动，或选择目标预设中的指定条目位置 */
function showMoveStepMenu(promptId: string, targetName: string): void {
  const items: MenuItem[] = [];
  if (targetName !== getLoadedPresetName()) {
    items.push({
      label: '直接移动到此预设',
      icon: 'fa-arrow-right',
      title: `追加到「${targetName}」末尾`,
      action: () => moveToPreset(promptId, targetName),
    });
  }
  items.push({
    label: '移动到指定条目位置…',
    icon: 'fa-list-ol',
    title: '选择目标条目的上方或下方',
    action: () => showEntryPicker(promptId, targetName),
  });
  createMenu(items, `目标：${targetName}`, 'pm-tools-picker');
}

/** 第三步：目标预设中的条目列表 */
function showEntryPicker(promptId: string, targetName: string): void {
  const entries = getPresetPromptEntries(targetName);
  const items: MenuItem[] = entries.map((entry, index) => ({
    label: `${index + 1}. ${entry.name}`,
    icon: 'fa-grip-lines',
    title: `选择「${entry.name}」`,
    action: () => showPlacementMenu(promptId, targetName, entry),
  }));
  createMenu(items, `「${targetName}」的条目`, 'pm-tools-picker');
}

/** 第四步：选择插入到目标条目的上方 / 下方 */
function showPlacementMenu(promptId: string, targetName: string, anchor: { id: string; name: string }): void {
  const items: MenuItem[] = [
    {
      label: `移动到「${anchor.name}」上方`,
      icon: 'fa-arrow-up',
      action: () => moveToPreset(promptId, targetName, { anchorId: anchor.id, place: 'before' }),
    },
    {
      label: `移动到「${anchor.name}」下方`,
      icon: 'fa-arrow-down',
      action: () => moveToPreset(promptId, targetName, { anchorId: anchor.id, place: 'after' }),
    },
  ];
  createMenu(items, `插入位置 · ${targetName}`, 'pm-tools-picker');
}

function openMenu(
  anchor: HTMLElement,
  items: MenuItem[],
  header: string | undefined,
  menuId: string,
  anchorKey: string,
  extraClass = '',
): void {
  destroyMenu();
  $menu = $('<div></div>')
    .attr('id', menuId)
    .attr('role', 'menu')
    .addClass(`pm-tools-menu ${extraClass}`.trim())
    .append(renderItems(items, header))
    .appendTo($('body'));

  activeAnchorKey = anchorKey;
  activeAnchor = anchor;
  menuAnchor = anchor;
  $('[data-pm-tools-anchor]').removeAttr('data-pm-tools-anchor');
  $(anchor).attr('data-pm-tools-anchor', anchorKey);

  // 菜单虽由 iframe 脚本创建，但挂载在父文档 body 上；若点击冒泡到父文档 html，
  // 会命中酒馆「点击非抽屉区域自动收起未固定抽屉」的逻辑，导致 AI 响应配置面板被收起。
  $menu.on('mousedown touchstart click', event => event.stopPropagation());

  closeHandler = event => {
    const target = event.target as Node;
    // 点击当前锚点（省略号）时留给 click 的 toggle 逻辑，避免 mousedown 先销毁导致重复展开
    if (activeAnchor && activeAnchor.contains(target)) return;
    if ($menu && !$menu[0].contains(target)) {
      destroyMenu();
    }
  };
  keyHandler = event => {
    if (event.key === 'Escape') destroyMenu();
  };
  window.parent.document.addEventListener('mousedown', closeHandler, true);
  window.parent.document.addEventListener('keydown', keyHandler, true);
  positionMenu(anchor);
}

function createMenu(items: MenuItem[], header: string, extraClass = ''): void {
  const anchor = menuAnchor?.isConnected
    ? menuAnchor
    : ($('[data-pm-tools-anchor]')[0] as HTMLElement | undefined);
  if (anchor) openMenu(anchor, items, header, MENU_ID, anchor.getAttribute('data-pm-tools-anchor') ?? '', extraClass);
}

export function openMoreMenu(anchor: HTMLElement, promptId: string): void {
  if (activeAnchorKey === promptId) {
    destroyMenu();
    return;
  }
  openMenu(anchor, baseItems(promptId), undefined, MENU_ID, promptId);
}

export function openTopbarMenu(anchor: HTMLElement): void {
  if (activeAnchorKey === '__topbar__') {
    destroyMenu();
    return;
  }
  const items: MenuItem[] = [
    {
      label: '取消链接',
      icon: 'fa-link-slash',
      title: '取消预设与 API 连接的链接',
      action: () => unlinkPresetFromConnection(),
    },
    {
      label: '删除条目',
      icon: 'fa-trash',
      title: '删除当前选中的提示词条目',
      danger: true,
      action: async () => {
        const id = getFooterSelectedPromptId();
        if (id) await deletePrompt(id);
      },
    },
    {
      label: '重置预设',
      icon: 'fa-undo',
      title: '重置当前角色的提示词顺序',
      action: () => resetPromptOrder(),
    },
  ];
  openMenu(anchor, items, undefined, TOP_MENU_ID, '__topbar__');
}

export function closeMoreMenu(): void {
  destroyMenu();
}
