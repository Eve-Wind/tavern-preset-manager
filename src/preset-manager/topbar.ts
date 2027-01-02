import { batchDelete, batchSetEnabled, getOrderedEditableIds } from './actions';
import { applyBarLock, clearBarLock, getScrollContainer, toggleBarLock } from './bar-lock';
import {
  ACTIVE_STATE_CLASS,
  BATCH_BAR_CLASS,
  BATCH_TOGGLE_ID,
  EDIT_SELECTOR,
  FILTER_HIDDEN_CLASS,
  FILTER_TOGGLE_ID,
  findPrompt,
  FOOTER_SELECTOR,
  HEADER_SELECTOR,
  INSTANCE_ATTR,
  INSTANCE_ID,
  isNativePrompt,
  LOCK_TOGGLE_ID,
  menuHooks,
  LIST_SELECTOR,
  MOBILE_CLASS,
  PANEL_SELECTOR,
  ROW_CHECK_CLASS,
  ROW_SELECTED_CLASS,
  ROW_SELECTOR,
  SEARCH_TOGGLE_ID,
  STICKY_BAR_CLASS,
  TOP_MORE_ID,
  type FilterState,
  type KindFilter,
  type StatusFilter,
} from './config';
import { openFilterMenu, openGroupTransferMenu, openTopbarMenu } from './menu';

const MAX_HITS = 40;
const SEARCH_DIALOG_CLASS = 'pm-tools-search-dialog';
let $popup: JQuery<HTMLElement> | null = null;

// ---- 筛选与批量编辑状态 ----
export const filterState: FilterState = { status: 'all', kind: 'all' };
export const batchState: { active: boolean; selected: Set<string> } = { active: false, selected: new Set() };
/** 同步视图期间屏蔽自身 DOM 变动引起的重建 */
export const viewState = { syncing: false };
let lastPresetName = getLoadedPresetName();
let presetChangeSub: { stop: () => void } | null = null;

// ---- 手机端显示适配 ----
/** 手机与手机模拟器的滚动容器可视宽度上限；超过则按桌面端显示原生「?」帮助图标 */
const MOBILE_BAR_WIDTH = 480;
let mobileResizeObserver: ResizeObserver | null = null;
let mobileResizeHandler: (() => void) | null = null;

/**
 * 手机端隐藏 AI 响应配置抽屉右上角的「?」帮助图标（.topRightInset）：
 * 窄屏下文字被收起，只剩一个紫色问号孤零零地露在吸顶区域上方。
 * 用滚动容器可视宽度判定，兼容手机模拟器的缩放与变换；不搬动任何原生顶栏节点。
 */
function syncMobileClass(): void {
  const $drawer = $(PANEL_SELECTOR).closest('.drawer').first();
  if ($drawer.length === 0) return;
  const scroller = getScrollContainer();
  const mobile = Boolean(scroller && scroller.getBoundingClientRect().width <= MOBILE_BAR_WIDTH);
  $drawer.toggleClass(MOBILE_CLASS, mobile);
}

/** 尺寸变化时同步手机端标记（上方内容展开/收起会改变容器尺寸） */
function startMobileWatch(): void {
  stopMobileWatch();
  mobileResizeHandler = syncMobileClass;
  window.parent.addEventListener('resize', mobileResizeHandler);
  const scroller = getScrollContainer();
  if (scroller) {
    const ParentRO = (window.parent as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver ?? ResizeObserver;
    mobileResizeObserver = new ParentRO(syncMobileClass);
    mobileResizeObserver.observe(scroller);
    if (scroller.firstElementChild) mobileResizeObserver.observe(scroller.firstElementChild);
  }
  syncMobileClass();
}

/** 卸载时移除手机端标记与监听，恢复原生「?」图标 */
function stopMobileWatch(): void {
  if (mobileResizeHandler) {
    window.parent.removeEventListener('resize', mobileResizeHandler);
    mobileResizeHandler = null;
  }
  mobileResizeObserver?.disconnect();
  mobileResizeObserver = null;
  $(`.${MOBILE_CLASS}`).removeClass(MOBILE_CLASS);
}

/** 监听酒馆预设切换事件：切换预设时立即退出批量模式并清空勾选 */
export function installViewListeners(): void {
  if (presetChangeSub) return;
  presetChangeSub = eventOn(tavern_events.OAI_PRESET_CHANGED_AFTER, () => {
    exitBatchMode();
    syncView();
  });
}

function matchesFilter(prompt: PresetPrompt): boolean {
  if (filterState.status === 'enabled' && !prompt.enabled) return false;
  if (filterState.status === 'disabled' && prompt.enabled) return false;
  const native = isNativePrompt(prompt);
  if (filterState.kind === 'native' && !native) return false;
  if (filterState.kind === 'custom' && native) return false;
  return true;
}

function getSelectedIds(): string[] {
  return getOrderedEditableIds(batchState.selected);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, char => {
    switch (char) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      default: return '&quot;';
    }
  });
}

function highlight(text: string, kw: string): string {
  const safe = escapeHtml(text);
  const escaped = escapeHtml(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(escaped, 'gi'), match => `<mark>${match}</mark>`);
}

function contentSnippet(content: string, kw: string): string {
  const index = content.toLowerCase().indexOf(kw.toLowerCase());
  const start = Math.max(0, index - 16);
  const end = Math.min(content.length, index + kw.length + 28);
  return `${start > 0 ? '…' : ''}${highlight(content.slice(start, end), kw)}${end < content.length ? '…' : ''}`;
}

function renderHits($list: JQuery<HTMLElement>, $meta: JQuery<HTMLElement>, kw: string): void {
  if (!kw) {
    $list.empty();
    $meta.text('输入关键词搜索条目名或内容 · Esc 关闭');
    return;
  }
  const lower = kw.toLowerCase();
  let hits = 0;
  const html: string[] = [];

  $(`${LIST_SELECTOR} ${ROW_SELECTOR}`).each((_index, row) => {
    const id = $(row).attr('data-pm-identifier') ?? '';
    const prompt = findPrompt(id);
    if (!prompt) return;
    const content = prompt.content ?? '';
    const inName = prompt.name.toLowerCase().includes(lower);
    const inContent = !inName && content.toLowerCase().includes(lower);
    if (!inName && !inContent) return;
    hits += 1;
    if (html.length >= MAX_HITS) return;

    const name = inName ? highlight(prompt.name, kw) : escapeHtml(prompt.name);
    const snippet = inContent ? `<small class="pm-tools-hit-snippet">${contentSnippet(content, kw)}</small>` : '';
    const editable = $(row).find(EDIT_SELECTOR).length > 0;
    // 与列表行一致：原生不可编辑条目在搜索命中项里也不显示铅笔
    const editButton = editable
      ? `<span class="menu_button fa-solid fa-pencil fa-fw pm-tools-hit-edit" title="编辑条目" data-pm-hit-edit="${escapeHtml(id)}"></span>`
      : '';
    html.push(`<div class="pm-tools-hit" data-pm-hit="${escapeHtml(id)}"><span class="pm-tools-hit-text"><span class="pm-tools-hit-name">${name}</span>${snippet}</span>${editButton}</div>`);
  });

  $list.html(html.join(''));
  $meta.text(hits
    ? `命中 ${hits} 条${hits > MAX_HITS ? `（显示前 ${MAX_HITS} 条）` : ''} · 点击右侧铅笔编辑`
    : '没有匹配的条目');
}

function openSearchPopup(): void {
  if ($popup) {
    closeSearch();
    return;
  }
  const $content = $(`<div class="pm-tools-popup">
    <div class="pm-tools-search-head">
      <div class="pm-tools-search-title-row">
        <h3 class="popup-header">搜索预设条目</h3>
        <span class="pm-tools-search-close-slot"></span>
      </div>
      <div class="pm-tools-search-field">
        <input class="text_pole" type="text" autofocus autocomplete="off" placeholder="搜索条目名或条目内容…">
        <span class="pm-tools-search-clear fa-solid fa-xmark" title="清空搜索" role="button" tabindex="0"></span>
      </div>
      <div class="small opacity50p pm-tools-search-meta">输入关键词搜索条目名或内容 · Esc 关闭</div>
    </div>
    <div class="pm-tools-hit-list"></div>
  </div>`);
  const $input = $content.find('input');
  const $clear = $content.find('.pm-tools-search-clear');
  const $meta = $content.find('.pm-tools-search-meta');
  const $list = $content.find('.pm-tools-hit-list');

  const updateSearch = (raw: string): void => {
    $clear.toggleClass('pm-tools-visible', raw.length > 0);
    renderHits($list, $meta, raw.trim());
  };
  $input.on('input', event => updateSearch(String((event.target as HTMLInputElement).value ?? '')));
  $clear.on('click', () => {
    $input.val('').trigger('focus');
    updateSearch('');
  });
  $list.on('click', '.pm-tools-hit-edit', event => {
    event.stopPropagation();
    const $button = $(event.currentTarget);
    if ($button.hasClass('pm-tool-disabled')) return;
    const id = $button.closest('.pm-tools-hit').attr('data-pm-hit') ?? '';
    closeSearch();
    const row = $(`${LIST_SELECTOR} ${ROW_SELECTOR}`).toArray().find(el => el.getAttribute('data-pm-identifier') === id);
    const edit = row?.querySelector(EDIT_SELECTOR);
    if (edit) $(edit).trigger('click');
  });

  $popup = $content;
  void SillyTavern.callGenericPopup($content, SillyTavern.POPUP_TYPE.DISPLAY, '', {
    leftAlign: true,
    allowVerticalScrolling: true,
    animation: 'fast',
  }).finally(() => {
    $popup = null;
  });
  const $dlg = $content.closest('.popup');
  $dlg.addClass(SEARCH_DIALOG_CLASS);
  $dlg.find('.popup-button-close').first().appendTo($content.find('.pm-tools-search-close-slot'));
}

export function closeSearch(): void {
  const $dlg = $popup?.closest('.popup');
  $popup = null;
  if ($dlg?.length) $dlg.find('.popup-button-close').first().trigger('click');
}

function ensureBatchBar(): JQuery<HTMLElement> | null {
  const $bar = $(PANEL_SELECTOR).find(`.${STICKY_BAR_CLASS}`).first();
  if ($bar.length === 0 || $bar.attr(INSTANCE_ATTR) !== INSTANCE_ID) return null;
  let $batch = $bar.children(`.${BATCH_BAR_CLASS}`).first();
  if ($batch.length > 0 && $batch.attr(INSTANCE_ATTR) !== INSTANCE_ID) $batch = $();
  if ($batch.length === 0) {
    $batch = $('<div></div>').addClass(BATCH_BAR_CLASS).attr(INSTANCE_ATTR, INSTANCE_ID);
    const buttons: [string, string][] = [
      ['copy', '复制'],
      ['move', '移动'],
      ['enable', '开启'],
      ['disable', '关闭'],
      ['delete', '删除'],
    ];
    for (const [key, label] of buttons) {
      $('<button type="button"></button>')
        .addClass('pm-tools-batch-btn')
        .attr({ 'data-pm-batch': key, 'data-pm-tools-instance': INSTANCE_ID })
        .text(label)
        .appendTo($batch);
    }
    $bar.append($batch);

    $batch.on('click', '.pm-tools-batch-btn', async event => {
      const button = event.currentTarget as HTMLButtonElement;
      const action = button.getAttribute('data-pm-batch');
      if (button.disabled) return;
      event.stopPropagation();
      const ids = getSelectedIds();
      if (ids.length === 0) return;
      switch (action) {
        case 'copy':
          openGroupTransferMenu(button, ids, 'copy', () => exitBatchMode());
          break;
        case 'move':
          openGroupTransferMenu(button, ids, 'move', () => exitBatchMode());
          break;
        case 'enable':
          await batchSetEnabled(ids, true);
          exitBatchMode();
          break;
        case 'disable':
          await batchSetEnabled(ids, false);
          exitBatchMode();
          break;
        case 'delete':
          await batchDelete(ids);
          exitBatchMode();
          break;
        default:
          break;
      }
    });
  }
  return $batch;
}

/** 同步筛选隐藏、批量复选框、选中态、批量操作条与顶栏按钮持续态 */
export function syncView(): void {
  viewState.syncing = true;
  const currentPreset = getLoadedPresetName();
  if (currentPreset !== lastPresetName) {
    lastPresetName = currentPreset;
    exitBatchMode();
  }

  $(`${ROW_SELECTOR}`).each((_index, row) => {
    const $row = $(row);
    const id = $row.attr('data-pm-identifier') ?? '';
    const prompt = findPrompt(id);
    if (!prompt) return;

    $row.toggleClass(FILTER_HIDDEN_CLASS, !matchesFilter(prompt));

    const $name = $row.children('.completion_prompt_manager_prompt_name').first();
    let $check = $name.children(`input.${ROW_CHECK_CLASS}`).first();
    if ($check.length > 0 && $check.attr(INSTANCE_ATTR) !== INSTANCE_ID) $check = $();
    const native = isNativePrompt(prompt);

    if (batchState.active) {
      if ($check.length === 0) {
        $check = $('<input type="checkbox"></input>')
          .addClass(ROW_CHECK_CLASS)
          .attr({
            'data-pm-tools-instance': INSTANCE_ID,
            'aria-label': `选择条目「${prompt.name}」`,
            title: native ? '原生条目不参与批量编辑' : '选择该条目',
          })
          .prop('disabled', native);
        $check.on('change', () => {
          if ($check.is(':checked')) batchState.selected.add(id);
          else batchState.selected.delete(id);
          syncView();
        });
        $name.prepend($check);
      }
      $check.prop('checked', batchState.selected.has(id));
      $row.toggleClass(ROW_SELECTED_CLASS, batchState.selected.has(id));
    } else {
      $check.remove();
      $row.removeClass(ROW_SELECTED_CLASS);
    }
  });

  $(`#${FILTER_TOGGLE_ID}`).toggleClass(ACTIVE_STATE_CLASS, filterState.status !== 'all' || filterState.kind !== 'all');
  $(`#${BATCH_TOGGLE_ID}`).toggleClass(ACTIVE_STATE_CLASS, batchState.active);

  const $batch = ensureBatchBar();
  if ($batch) {
    const selected = getSelectedIds().length;
    $batch.toggleClass('pm-tools-visible', batchState.active);
    $batch.find('.pm-tools-batch-btn').each((_index, el) => {
      const $btn = $(el);
      $btn.prop('disabled', selected === 0);
      $btn.toggleClass('pm-tools-batch-danger', $btn.attr('data-pm-batch') === 'delete' && selected > 0);
    });
  }

  requestAnimationFrame(() => {
    viewState.syncing = false;
    // 同步视图期间若原生恰好重绘过，补跑一次重建，避免漏掉行控件与吸顶栏
    menuHooks.onClose?.();
  });
}

/** 退出批量模式并清空勾选（切换预设、切换筛选、执行完操作后调用） */
export function exitBatchMode(): void {
  batchState.active = false;
  batchState.selected.clear();
  $(`input.${ROW_CHECK_CLASS}[data-pm-tools-instance="${INSTANCE_ID}"]`).remove();
  $(`${ROW_SELECTOR}.${ROW_SELECTED_CLASS}`).removeClass(ROW_SELECTED_CLASS);
  $(`.${BATCH_BAR_CLASS}[data-pm-tools-instance="${INSTANCE_ID}"]`).removeClass('pm-tools-visible');
  $(`#${BATCH_TOGGLE_ID}`).removeClass(ACTIVE_STATE_CLASS);
}

export function switchBatchMode(): void {
  if (batchState.active) {
    exitBatchMode();
    return;
  }
  batchState.active = true;
  batchState.selected.clear();
  syncView();
}

export function openFilterMenuFor(anchor: HTMLElement, refresh = false): void {
  openFilterMenu(anchor, { ...filterState }, (status: StatusFilter, kind: KindFilter) => {
    filterState.status = status;
    filterState.kind = kind;
    if (batchState.active) exitBatchMode();
    else batchState.selected.clear();
    syncView();
    openFilterMenuFor(anchor, true);
  }, refresh);
}

/** 停用脚本时移除全部筛选与批量注入，恢复原生行显示 */
export function destroyView(): void {
  presetChangeSub?.stop();
  presetChangeSub = null;
  exitBatchMode();
  $(`${ROW_SELECTOR}.${FILTER_HIDDEN_CLASS}`).removeClass(FILTER_HIDDEN_CLASS);
  $(`.${BATCH_BAR_CLASS}[data-pm-tools-instance="${INSTANCE_ID}"]`).remove();
  $(`#${FILTER_TOGGLE_ID}`).removeClass(ACTIVE_STATE_CLASS);
  filterState.status = 'all';
  filterState.kind = 'all';
}

/** 将原生小顶栏包进吸顶容器，并挂上搜索、筛选、批量与更多按钮 */
export function installTopbar(): void {
  const $panel = $(PANEL_SELECTOR);
  const $range = $panel.find('.range-block').first();
  if ($range.length === 0) return;

  let $bar = $range.children(`.${STICKY_BAR_CLASS}`).first();
  if ($bar.length > 0 && $bar.attr(INSTANCE_ATTR) !== INSTANCE_ID) $bar = $();
  if ($bar.length === 0) {
    // 每次都从当前 .range-block 取原生 header / footer：
    // 酒馆 PromptManager.render() 会清空 #completion_prompt_manager 重建 DOM，
    // 缓存旧节点会把已脱离文档的 header / footer 塞回页面，造成重复顶栏与失效按钮
    const $header = $range.children(HEADER_SELECTOR).first();
    const $footer = $range.children(FOOTER_SELECTOR).first();
    if ($header.length === 0 || $footer.length === 0) return;
    $bar = $('<div></div>').addClass(STICKY_BAR_CLASS).attr(INSTANCE_ATTR, INSTANCE_ID);
    $bar.append($header, $footer);
    $range.prepend($bar);
  }

  const $footer = $bar.children(FOOTER_SELECTOR).first();
  let $actions = $footer.find('.pm-tools-bar-actions').first();
  if ($actions.length > 0 && $actions.attr(INSTANCE_ATTR) !== INSTANCE_ID) $actions = $();
  if ($actions.length === 0) {
    $actions = $('<div class="pm-tools-bar-actions"></div>')
      .attr(INSTANCE_ATTR, INSTANCE_ID)
      .append(
        $('<span></span>')
          .attr({ id: SEARCH_TOGGLE_ID, title: '搜索条目（条目名 + 条目内容）', 'data-pm-tools': 'bar-search' })
          .attr(INSTANCE_ATTR, INSTANCE_ID)
          .addClass('menu_button fa-solid fa-fw fa-magnifying-glass'),
      )
      .append(
        $('<span></span>')
          .attr({ id: FILTER_TOGGLE_ID, title: '筛选条目', 'data-pm-tools': 'bar-filter' })
          .attr(INSTANCE_ATTR, INSTANCE_ID)
          .addClass('menu_button fa-solid fa-fw fa-filter'),
      )
      .append(
        $('<span></span>')
          .attr({ id: BATCH_TOGGLE_ID, title: '批量编辑', 'data-pm-tools': 'bar-batch' })
          .attr(INSTANCE_ATTR, INSTANCE_ID)
          .addClass('menu_button fa-solid fa-fw fa-list-check'),
      )
      .append(
        $('<span></span>')
          .attr({ id: LOCK_TOGGLE_ID, title: '锁定顶栏', 'data-pm-tools': 'bar-lock' })
          .attr(INSTANCE_ATTR, INSTANCE_ID)
          .addClass('menu_button fa-solid fa-fw fa-lock-open'),
      )
      .append(
        $('<span></span>')
          .attr({ id: TOP_MORE_ID, title: '更多', 'data-pm-tools': 'bar-more' })
          .attr(INSTANCE_ATTR, INSTANCE_ID)
          .addClass('menu_button fa-solid fa-fw fa-ellipsis'),
      );
    $footer.append($actions);

    $actions.find(`#${SEARCH_TOGGLE_ID}`).on('click', event => {
      event.stopPropagation();
      openSearchPopup();
    });

    $actions.find(`#${FILTER_TOGGLE_ID}`).on('click', event => {
      event.stopPropagation();
      openFilterMenuFor(event.currentTarget);
    });

    $actions.find(`#${BATCH_TOGGLE_ID}`).on('click', event => {
      event.stopPropagation();
      switchBatchMode();
    });

    $actions.find(`#${LOCK_TOGGLE_ID}`).on('click', event => {
      event.stopPropagation();
      toggleBarLock(event.currentTarget);
    });

    $actions.find(`#${TOP_MORE_ID}`).on('click', event => {
      event.stopPropagation();
      openTopbarMenu(event.currentTarget);
    });
  }
  startMobileWatch();
  applyBarLock();
  syncView();
}

/** 卸载时按当前 DOM 把原生 header / footer 放回 .range-block，移除吸顶包装与工具栏按钮 */
export function uninstallTopbar(): void {
  stopMobileWatch();
  const $range = $(PANEL_SELECTOR).find('.range-block').first();
  let $bar = $range.children(`.${STICKY_BAR_CLASS}`).first();
  if ($bar.length > 0 && $bar.attr(INSTANCE_ATTR) !== INSTANCE_ID) $bar = $();
  if ($bar.length === 0) {
    $bar = $(PANEL_SELECTOR).find(`.${STICKY_BAR_CLASS}[${INSTANCE_ATTR}="${INSTANCE_ID}"]`).first();
  }
  if ($bar.length === 0) return;

  clearBarLock();
  $bar.find(`.pm-tools-bar-actions[${INSTANCE_ATTR}="${INSTANCE_ID}"]`).remove();
  // 按原生顺序归还 header / footer，保持 header → footer → list
  const $header = $bar.children(HEADER_SELECTOR).first();
  const $footer = $bar.children(FOOTER_SELECTOR).first();
  if ($header.length || $footer.length) {
    $bar.before($header, $footer);
  }
  $bar.remove();
}
