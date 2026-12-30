import {
  EDIT_SELECTOR,
  findPrompt,
  FOOTER_SELECTOR,
  HEADER_SELECTOR,
  LIST_SELECTOR,
  PANEL_SELECTOR,
  ROW_SELECTOR,
  SEARCH_TOGGLE_ID,
  STICKY_BAR_CLASS,
  TOP_MORE_ID,
} from './config';
import { openTopbarMenu } from './menu';

const MAX_HITS = 40;
const SEARCH_DIALOG_CLASS = 'pm-tools-search-dialog';
let $popup: JQuery<HTMLElement> | null = null;
let $savedHeader: JQuery<HTMLElement> | null = null;
let $savedFooter: JQuery<HTMLElement> | null = null;
let stickyCleanup: (() => void) | null = null;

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
    const editButton = editable
      ? `<span class="menu_button fa-solid fa-pencil fa-fw pm-tools-hit-edit" title="编辑条目" data-pm-hit-edit="${escapeHtml(id)}"></span>`
      : '<span class="menu_button fa-solid fa-pencil fa-fw pm-tools-hit-edit pm-tool-disabled" title="原生条目不可编辑" aria-disabled="true"></span>';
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

/** 仅在吸顶栏真正吸顶时加下划线，未吸顶时保持无边框 */
function syncStickyState(bar: HTMLElement): void {
  let root: HTMLElement | null = bar.parentElement;
  while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) {
    root = root.parentElement;
  }
  const scroll = root ?? document.querySelector<HTMLElement>(`${PANEL_SELECTOR} .scrollableInner`);
  if (!scroll) return;
  const threshold = scroll.getBoundingClientRect().top + 1;
  bar.classList.toggle('pm-tools-stuck', bar.getBoundingClientRect().top <= threshold);
}

/** 将原生小顶栏包进吸顶容器，并挂上搜索按钮与顶栏更多菜单 */
export function installTopbar(): void {
  const $panel = $(PANEL_SELECTOR);
  const $range = $panel.find('.range-block').first();
  if ($range.length === 0) return;

  let $bar = $range.children(`.${STICKY_BAR_CLASS}`).first();
  if ($bar.length === 0) {
    $bar = $('<div></div>').addClass(STICKY_BAR_CLASS);
    const $header = $range.children(HEADER_SELECTOR).first();
    const $footer = $range.children(FOOTER_SELECTOR).first();
    if ($header.length === 0 || $footer.length === 0) return;
    $savedHeader = $header;
    $savedFooter = $footer;
    $bar.append($header, $footer);
    $range.prepend($bar);
  }

  const $footer = $bar.children(FOOTER_SELECTOR).first();
  let $actions = $footer.find('.pm-tools-bar-actions').first();
  if ($actions.length === 0) {
    $actions = $('<div class="pm-tools-bar-actions"></div>')
      .append(
        $('<span></span>')
          .attr({ id: SEARCH_TOGGLE_ID, title: '搜索条目（条目名 + 条目内容）', 'data-pm-tools': 'bar-search' })
          .addClass('menu_button fa-solid fa-fw fa-magnifying-glass'),
      )
      .append(
        $('<span></span>')
          .attr({ id: TOP_MORE_ID, title: '更多', 'data-pm-tools': 'bar-more' })
          .addClass('menu_button fa-solid fa-fw fa-ellipsis'),
      );
    $footer.append($actions);

    $actions.find(`#${SEARCH_TOGGLE_ID}`).on('click', event => {
      event.stopPropagation();
      openSearchPopup();
    });

    $actions.find(`#${TOP_MORE_ID}`).on('click', event => {
      event.stopPropagation();
      openTopbarMenu(event.currentTarget);
    });
  }

  const bar = $bar[0];
  if (bar && !bar.dataset.pmStickyBound) {
    bar.dataset.pmStickyBound = '1';
    let root: HTMLElement | null = bar.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) {
      root = root.parentElement;
    }
    const scrollTarget = $(root ?? window);
    const onScroll = () => syncStickyState(bar);
    scrollTarget.on('scroll', onScroll);
    $(window).on('resize', onScroll);
    const panelEl = document.querySelector(PANEL_SELECTOR);
    let stickyObserver: MutationObserver | null = null;
    if (panelEl) {
      stickyObserver = new MutationObserver(() => syncStickyState(bar));
      stickyObserver.observe(panelEl, { attributes: true, attributeFilter: ['class'] });
    }
    requestAnimationFrame(() => syncStickyState(bar));
    setTimeout(() => syncStickyState(bar), 400);
    stickyCleanup = () => {
      scrollTarget.off('scroll', onScroll);
      $(window).off('resize', onScroll);
      stickyObserver?.disconnect();
      stickyCleanup = null;
    };
  }
}

/** 卸载时把原生 header / footer 放回 .range-block，移除吸顶包装与工具栏按钮 */
export function uninstallTopbar(): void {
  stickyCleanup?.();
  const $range = $(PANEL_SELECTOR).find('.range-block').first();
  const $bar = $range.children(`.${STICKY_BAR_CLASS}`).first();
  const $header = $savedHeader?.length ? $savedHeader : $bar.children(HEADER_SELECTOR).first();
  const $footer = $savedFooter?.length ? $savedFooter : $bar.children(FOOTER_SELECTOR).first();

  $footer.find('.pm-tools-bar-actions').remove();
  if ($header.length || $footer.length) {
    $range.prepend($header, $footer);
  }
  $bar.remove();
  $(PANEL_SELECTOR).find(`.${STICKY_BAR_CLASS}`).remove();
  $savedHeader = null;
  $savedFooter = null;
}
