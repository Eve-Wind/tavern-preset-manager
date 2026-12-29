import {
  canMoveDown,
  canMoveUp,
  deletePrompt,
  duplicatePrompt,
  getMovablePresetNames,
  moveDown,
  moveToPosition,
  moveToPreset,
  moveUp,
} from './actions';
import { findPrompt, isNativePrompt, MENU_ID } from './config';

type MenuItem = {
  label: string;
  icon: string;
  title?: string;
  danger?: boolean;
  disabled?: boolean;
  action?: () => void | Promise<void>;
};

let $menu: JQuery<HTMLElement> | null = null;
let closeHandler: ((event: MouseEvent) => void) | null = null;
let keyHandler: ((event: KeyboardEvent) => void) | null = null;

function destroyMenu(): void {
  $menu?.remove();
  $menu = null;
  $('[data-pm-tools-anchor]').removeAttr('data-pm-tools-anchor');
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
          { label: '移动', icon: 'fa-right-left', title: '移动条目位置或到其他预设', action: () => showMoveMenu(promptId) },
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

function showMoveMenu(promptId: string): void {
  destroyMenu();
  const items: MenuItem[] = [
    {
      label: '移动到指定位置…',
      icon: 'fa-arrows-up-down',
      action: async () => {
        const prompts = getPreset('in_use').prompts;
        const current = prompts.findIndex(prompt => prompt.id === promptId) + 1;
        const raw = await SillyTavern.callGenericPopup(
          `输入目标序号（1 ~ ${prompts.length}）：`,
          SillyTavern.POPUP_TYPE.INPUT,
          String(current),
        );
        const parsed = Number(raw);
        if (!raw || !Number.isInteger(parsed) || parsed < 1 || parsed > prompts.length) return;
        await moveToPosition(promptId, parsed);
      },
    },
  ];
  const presetNames = getMovablePresetNames();
  if (presetNames.length > 0) {
    items.push({
      label: '移动到其他预设…',
      icon: 'fa-folder-arrow-right',
      action: () => showPresetPicker(promptId),
    });
  }
  createMenu(items, '移动条目', promptId);
}

function showPresetPicker(promptId: string): void {
  destroyMenu();
  const items: MenuItem[] = getMovablePresetNames().map(name => ({
    label: name,
    icon: 'fa-arrow-right',
    title: `移动到「${name}」`,
    action: () => moveToPreset(promptId, name),
  }));
  createMenu(items, '选择目标预设', promptId);
}

function createMenu(items: MenuItem[], header: string, promptId: string): void {
  $menu = $('<div></div>')
    .attr('id', MENU_ID)
    .attr('role', 'menu')
    .addClass('pm-tools-menu')
    .append(renderItems(items, header))
    .appendTo($('body'));

  closeHandler = event => {
    if ($menu && !$menu[0].contains(event.target as Node)) {
      destroyMenu();
    }
  };
  keyHandler = event => {
    if (event.key === 'Escape') destroyMenu();
  };
  window.parent.document.addEventListener('mousedown', closeHandler, true);
  window.parent.document.addEventListener('keydown', keyHandler, true);

  const anchor = $(`[data-pm-tools-anchor="${promptId}"]`)[0] as HTMLElement | undefined;
  if (anchor) positionMenu(anchor);
}

export function openMoreMenu(anchor: HTMLElement, promptId: string): void {
  destroyMenu();
  $menu = $('<div></div>')
    .attr('id', MENU_ID)
    .attr('role', 'menu')
    .addClass('pm-tools-menu')
    .append(renderItems(baseItems(promptId)))
    .appendTo($('body'));

  // 标记触发按钮，供二级菜单定位
  $(anchor).attr('data-pm-tools-anchor', promptId);

  closeHandler = event => {
    if ($menu && !$menu[0].contains(event.target as Node)) {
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

export function closeMoreMenu(): void {
  destroyMenu();
}
