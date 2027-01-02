import {
  batchCopyGroup,
  batchMoveGroup,
  canMoveDown,
  canMoveUp,
  deletePrompt,
  duplicatePrompt,
  getMoveTargetPresetNames,
  getPresetPromptEntries,
  moveDown,
  moveToPreset,
  moveUp,
  type MovePlacement,
} from './actions';
import { BATCH_TOGGLE_ID, FILTER_TOGGLE_ID, findPrompt, FOOTER_SELECTOR, INSTANCE_ATTR, INSTANCE_ID, isNativePrompt, MENU_ID, menuHooks, menuState, PANEL_SELECTOR, TOP_MENU_ID, TOP_MORE_ID, type FilterState, type KindFilter, type StatusFilter } from './config';

type MenuItem = {
  label: string;
  icon?: string;
  /** 复用酒馆原生按钮作为图标与动作，颜色/事件全部由酒馆原生提供 */
  iconEl?: HTMLElement;
  title?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  groupLabel?: string;
  action?: () => void | Promise<void>;
};

type BorrowedIcon = { el: HTMLElement; parent: Node; nextSibling: Node | null };
/** 菜单头部区域：浅色说明 + 返回上一步 */
type MenuPinned = { hint?: string; back?: () => void };

let $menu: JQuery<HTMLElement> | null = null;
let activeAnchorKey: string | null = null;
let activeAnchor: HTMLElement | null = null;
/** 当前操作链的锚点，菜单项切换子菜单时沿用（不随 destroyMenu 清空） */
let menuAnchor: HTMLElement | null = null;
let menuPromptId: string | null = null;
let closeHandler: ((event: MouseEvent) => void) | null = null;
let keyHandler: ((event: KeyboardEvent) => void) | null = null;
const borrowedIcons: BorrowedIcon[] = [];

function returnBorrowedIcons(): void {
  for (const { el, parent, nextSibling } of borrowedIcons) {
    if (parent.isConnected) {
      parent.insertBefore(el, nextSibling);
    } else {
      $(PANEL_SELECTOR).find('.completion_prompt_manager_footer').first().append(el);
    }
  }
  borrowedIcons.length = 0;
}

/**
 * 关闭当前菜单。
 * switching=true 表示紧接着还会开子菜单，保持 open 屏蔽中间的 DOM 变动；
 * switching=false 表示菜单真正消失，必须复位 open 并通知补跑重建，
 * 否则 observer 会永久被屏蔽，原生重绘后行控件与吸顶栏再也不回来。
 */
function destroyMenu(switching = false): void {
  menuState.open = true;
  activeAnchorKey = null;
  activeAnchor = null;
  returnBorrowedIcons();
  if ($menu && $menu.attr(INSTANCE_ATTR) === INSTANCE_ID) $menu.remove();
  $menu = null;
  if (closeHandler) {
    window.parent.document.removeEventListener('mousedown', closeHandler, true);
    closeHandler = null;
  }
  if (keyHandler) {
    window.parent.document.removeEventListener('keydown', keyHandler, true);
    keyHandler = null;
  }
  if (!switching) {
    menuState.open = false;
    menuHooks.onClose?.();
  }
}

/** 消费菜单项 / 返回上一步后收尾：若没有打开新菜单，立即解除 open 锁并补跑重建 */
async function finishMenuAction(run: () => void | Promise<void>): Promise<void> {
  destroyMenu(true);
  try {
    await run();
  } finally {
    if (!$menu) {
      menuState.open = false;
      menuHooks.onClose?.();
    }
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

function renderPinned(header?: string, pinned?: MenuPinned): JQuery<HTMLElement> | null {
  if (!header && !pinned?.hint && !pinned?.back) return null;
  const $pinned = $('<div class="pm-tools-menu-pinned"></div>');
  if (header) {
    $pinned.append($('<div class="pm-tools-menu-header"></div>').text(header));
  }
  if (pinned?.hint) {
    $pinned.append($('<div class="pm-tools-menu-hint"></div>').text(pinned.hint));
  }
  if (pinned?.back) {
    const back = pinned.back;
    $pinned.append(
      $('<button type="button" class="pm-tools-menu-item pm-tools-menu-back"></button>')
        .append($('<span class="pm-tools-menu-icon fa-solid fa-arrow-left"></span>'))
        .append($('<span class="pm-tools-menu-label"></span>').text('返回上一步'))
        .on('click', event => {
          event.stopPropagation();
          void finishMenuAction(() => back());
        }),
    );
  }
  return $pinned;
}

function renderItems(items: MenuItem[], header?: string, pinned?: MenuPinned): JQuery<HTMLElement> {
  const $wrap = $('<div class="pm-tools-menu-body"></div>');
  const $pinned = renderPinned(header, pinned);
  if ($pinned) $wrap.append($pinned);
  for (const item of items) {
    if (item.separator) {
      $wrap.append($('<div class="pm-tools-menu-divider"></div>'));
      continue;
    }
    if (item.groupLabel) {
      $wrap.append($('<div class="pm-tools-menu-group"></div>').text(item.groupLabel));
      continue;
    }
    const $icon = $('<span class="pm-tools-menu-icon"></span>');
    if (item.iconEl) {
      borrowedIcons.push({ el: item.iconEl, parent: item.iconEl.parentNode!, nextSibling: item.iconEl.nextSibling });
      $icon.addClass('pm-tools-menu-native-icon').append(item.iconEl);
    } else {
      $icon.addClass('fa-solid').addClass(item.icon ?? '');
    }
    const $item = $('<button type="button" class="pm-tools-menu-item"></button>')
      .attr('title', item.title ?? '')
      .toggleClass('pm-tools-danger', Boolean(item.danger))
      .toggleClass('pm-tools-menu-checked', Boolean(item.checked))
      .prop('disabled', Boolean(item.disabled))
      .append($icon)
      .append($('<span class="pm-tools-menu-label"></span>').text(item.label))
      .on('click', async event => {
        event.stopPropagation();
        if (item.disabled) return;
        await finishMenuAction(() => {
          if (item.iconEl) {
            item.iconEl.click();
          } else {
            return item.action?.();
          }
        });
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
  // 菜单紧贴锚点按钮下方（2px），避免省略号与弹窗之间出现明显空隙
  const gap = 2;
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
  createMenu(items, '选择目标预设', 'pm-tools-picker', { hint: '选择预设后确定插入位置' });
}

/** 第二步：直接移动，或选择目标预设中的指定条目位置 */
function showMoveStepMenu(promptId: string, targetName: string): void {
  const items: MenuItem[] = [];
  if (targetName !== getLoadedPresetName()) {
    items.push({
      label: '移动到末尾',
      icon: 'fa-arrow-right',
      title: `追加到「${targetName}」末尾`,
      action: () => moveToPreset(promptId, targetName),
    });
  }
  items.push({
    label: '按定位条目插入…',
    icon: 'fa-list-ol',
    title: '选择条目作为定位，再确定插入位置',
    action: () => showEntryPicker(promptId, targetName),
  });
  createMenu(items, `目标：${targetName}`, 'pm-tools-picker', {
    hint: '直接追加到末尾，或选定位条目后确定位置',
    back: () => showPresetPicker(promptId),
  });
}

/** 第三步：目标预设中的条目列表，仅作定位 */
function showEntryPicker(promptId: string, targetName: string): void {
  const entries = getPresetPromptEntries(targetName);
  const items: MenuItem[] = entries.map((entry, index) => ({
    label: `${index + 1}. ${entry.name}`,
    icon: 'fa-grip-lines',
    title: `以「${entry.name}」定位`,
    action: () => showPlacementMenu(promptId, targetName, entry),
  }));
  createMenu(items, `「${targetName}」· 选择定位条目`, 'pm-tools-picker', {
    hint: '条目仅用于定位，选好后再确定插入位置',
    back: () => showMoveStepMenu(promptId, targetName),
  });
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
  createMenu(items, `插入位置 · ${targetName}`, 'pm-tools-picker', {
    hint: '确定插入到定位条目的上方或下方',
    back: () => showEntryPicker(promptId, targetName),
  });
}

function openMenu(
  anchor: HTMLElement,
  items: MenuItem[],
  header: string | undefined,
  menuId: string,
  anchorKey: string,
  extraClass = '',
  pinned?: MenuPinned,
): void {
  destroyMenu(true);
  $menu = $('<div></div>')
    .attr('id', menuId)
    .attr('role', 'menu')
    .attr(INSTANCE_ATTR, INSTANCE_ID)
    .addClass(`pm-tools-menu ${extraClass}`.trim())
    .append(renderItems(items, header, pinned))
    // 挂在预设管理器内：借用的原生按钮需要 #completion_prompt_manager .caution 等原生 CSS 选择器命中
    .appendTo($(PANEL_SELECTOR));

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
    if (event.key === 'Escape' && $menu) {
      // 只关闭菜单，避免 Esc 同时收起「AI 响应配置」抽屉
      event.stopPropagation();
      destroyMenu();
    }
  };
  window.parent.document.addEventListener('mousedown', closeHandler, true);
  window.parent.document.addEventListener('keydown', keyHandler, true);
  menuState.open = true;
  positionMenu(anchor);
}

function createMenu(items: MenuItem[], header: string, extraClass = '', pinned?: MenuPinned): void {
  // 酒馆重绘列表可能替换原锚点节点，逐级回退到当前 DOM 中的有效锚点，避免操作链静默中断
  const doc = window.parent.document;
  const anchor = (menuAnchor?.isConnected ? menuAnchor : null)
    ?? doc.querySelector<HTMLElement>('[data-pm-tools-anchor]')
    ?? (menuPromptId ? doc.querySelector<HTMLElement>(`[data-pm-identifier="${menuPromptId}"] [data-pm-tools="more"]`) : null)
    ?? doc.querySelector<HTMLElement>('[data-pm-tools="more"]')
    ?? doc.getElementById(FILTER_TOGGLE_ID)
    ?? doc.getElementById(BATCH_TOGGLE_ID)
    ?? doc.getElementById(TOP_MORE_ID);
  if (anchor) openMenu(anchor, items, header, MENU_ID, anchor.getAttribute('data-pm-tools-anchor') ?? '', extraClass, pinned);
}

export function openMoreMenu(anchor: HTMLElement, promptId: string): void {
  if (activeAnchorKey === promptId) {
    destroyMenu();
    return;
  }
  menuPromptId = promptId;
  openMenu(anchor, baseItems(promptId), undefined, MENU_ID, promptId);
}

export function openTopbarMenu(anchor: HTMLElement): void {
  if (activeAnchorKey === '__topbar__') {
    destroyMenu();
    return;
  }
  // 复用原生底栏六个按钮，按「新增、导入、导出、插入、删除、重置」排列；
  // 图标、红黄配色与原生事件均由酒馆 CSS 与 PromptManager 提供，不做硬编码
  const $footer = $(PANEL_SELECTOR).find(FOOTER_SELECTOR).first();
  const nativeActions = [
    $footer.children('a.fa-plus-square').first()[0],
    $footer.children('#prompt-manager-import').first()[0],
    $footer.children('#prompt-manager-export').first()[0],
    $footer.children('a.fa-chain').first()[0],
    $footer.children('a.caution').first()[0],
    $footer.children('#prompt-manager-reset-character').first()[0],
  ].filter((el): el is HTMLElement => Boolean(el));
  const items: MenuItem[] = nativeActions.map(iconEl => {
    // 精简原生啰嗦文案，并按预设管理器语义改写重置项；图标与点击动作仍用原生按钮
    const labels: Record<string, string> = {
      'prompt-manager-import': '导入提示词',
      'prompt-manager-export': '导出提示词',
      'prompt-manager-reset-character': '重置当前预设',
    };
    const label = labels[iconEl.id] ?? (iconEl.getAttribute('title') ?? '');
    return { label, iconEl, title: label };
  });
  if (items.length === 0) return;
  openMenu(anchor, items, undefined, TOP_MENU_ID, '__topbar__');
}

/** 筛选菜单：启用状态与条目类型为两个正交维度，选中项显示对勾 */
export function openFilterMenu(
  anchor: HTMLElement,
  current: FilterState,
  onPick: (status: StatusFilter, kind: KindFilter) => void,
  refresh = false,
): void {
  if (!refresh && activeAnchorKey === '__filter__') {
    destroyMenu();
    return;
  }
  const opt = (label: string, status: StatusFilter, kind: KindFilter, checked: boolean): MenuItem => ({
    label,
    icon: checked ? 'fa-check' : '',
    checked,
    action: () => onPick(status, kind),
  });
  const items: MenuItem[] = [
    { label: '', groupLabel: '启用状态' },
    opt('全部', 'all', current.kind, current.status === 'all'),
    opt('开启', 'enabled', current.kind, current.status === 'enabled'),
    opt('关闭', 'disabled', current.kind, current.status === 'disabled'),
    { label: '', separator: true },
    { label: '', groupLabel: '条目类型' },
    opt('全部', current.status, 'all', current.kind === 'all'),
    opt('默认', current.status, 'native', current.kind === 'native'),
    opt('自定义', current.status, 'custom', current.kind === 'custom'),
    { label: '', separator: true },
    {
      label: '重置筛选',
      icon: 'fa-rotate-left',
      disabled: current.status === 'all' && current.kind === 'all',
      action: () => onPick('all', 'all'),
    },
  ];
  // 菜单本身由筛选图标触发，不再重复显示「筛选条目」标题
  openMenu(anchor, items, undefined, MENU_ID, '__filter__');
}

type TransferMode = 'copy' | 'move';
let transferDone: (() => void) | null = null;

async function finishTransfer(run: () => Promise<void>): Promise<void> {
  await run();
  const done = transferDone;
  transferDone = null;
  done?.();
}

/** 批量分组转移第一步：选择目标预设 */
function buildGroupPresetItems(ids: string[], mode: TransferMode): MenuItem[] {
  const current = getLoadedPresetName();
  return getMoveTargetPresetNames().map(name => ({
    label: name === current ? `${name}（当前）` : name,
    icon: name === current ? 'fa-location-dot' : 'fa-folder-arrow-right',
    title: `${mode === 'copy' ? '复制' : '移动'}到「${name}」`,
    action: () => showGroupStepMenu(ids, mode, name),
  }));
}

function showGroupPresetMenu(ids: string[], mode: TransferMode): void {
  createMenu(buildGroupPresetItems(ids, mode), '选择目标预设', 'pm-tools-picker', {
    hint: '选择预设后确定插入位置',
  });
}

/** 批量分组转移第二步：追加到末尾，或选择插入位置 */
function showGroupStepMenu(ids: string[], mode: TransferMode, targetName: string): void {
  const isCurrent = targetName === getLoadedPresetName();
  const verb = mode === 'copy' ? '复制' : '移动';
  const items: MenuItem[] = [
    {
      label: `${verb}到${isCurrent ? '当前预设末尾' : `「${targetName}」末尾`}`,
      icon: 'fa-arrow-right',
      title: `${ids.length} 个条目按原顺序相邻放置`,
      action: () => finishTransfer(() =>
        mode === 'copy' ? batchCopyGroup(ids, targetName) : batchMoveGroup(ids, targetName)),
    },
    {
      label: '按定位条目插入…',
      icon: 'fa-list-ol',
      title: '选择条目作为定位，再确定插入位置',
      action: () => showGroupEntryPicker(ids, mode, targetName),
    },
  ];
  createMenu(items, `目标：${targetName}`, 'pm-tools-picker', {
    hint: `${ids.length} 个条目按原顺序相邻放置`,
    back: () => showGroupPresetMenu(ids, mode),
  });
}

/** 批量分组转移第三步：目标预设中的条目列表，仅作定位；同预设移动时排除组内条目 */
function showGroupEntryPicker(ids: string[], mode: TransferMode, targetName: string): void {
  const isCurrent = targetName === getLoadedPresetName();
  const inGroup = mode === 'move' && isCurrent ? new Set(ids) : new Set<string>();
  const entries = getPresetPromptEntries(targetName);
  const items: MenuItem[] = entries.map((entry, index) => ({
    label: `${index + 1}. ${entry.name}`,
    icon: 'fa-grip-lines',
    title: inGroup.has(entry.id) ? '该条目在已选组内，请选择其他条目' : `以「${entry.name}」定位`,
    disabled: inGroup.has(entry.id),
    action: () => showGroupPlacementMenu(ids, mode, targetName, entry),
  }));
  createMenu(items, `「${targetName}」· 选择定位条目`, 'pm-tools-picker', {
    hint: '条目仅用于定位，选好后再确定插入位置',
    back: () => showGroupStepMenu(ids, mode, targetName),
  });
}

/** 批量分组转移第四步：插入到目标条目的上方 / 下方 */
function showGroupPlacementMenu(
  ids: string[],
  mode: TransferMode,
  targetName: string,
  anchor: { id: string; name: string },
): void {
  const run = (place: MovePlacement['place']): Promise<void> =>
    finishTransfer(() =>
      mode === 'copy'
        ? batchCopyGroup(ids, targetName, { anchorId: anchor.id, place })
        : batchMoveGroup(ids, targetName, { anchorId: anchor.id, place }));
  const items: MenuItem[] = [
    { label: `插入到「${anchor.name}」上方`, icon: 'fa-arrow-up', action: () => run('before') },
    { label: `插入到「${anchor.name}」下方`, icon: 'fa-arrow-down', action: () => run('after') },
  ];
  createMenu(items, `插入位置 · ${targetName}`, 'pm-tools-picker', {
    hint: '确定整组插入到定位条目的上方或下方',
    back: () => showGroupEntryPicker(ids, mode, targetName),
  });
}

/** 批量复制/移动入口：按源预设顺序把选中条目作为一组整体转移 */
export function openGroupTransferMenu(
  anchor: HTMLElement,
  ids: string[],
  mode: TransferMode,
  onDone: () => void,
): void {
  transferDone = onDone;
  openMenu(anchor, buildGroupPresetItems(ids, mode), '选择目标预设', MENU_ID, '__batch_transfer__', 'pm-tools-picker', {
    hint: '选择预设后确定插入位置',
  });
}

export function closeMoreMenu(): void {
  destroyMenu();
}
