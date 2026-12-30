import styleText from './style.css?raw';
import { checkMinimumVersion, compareVersion } from './utils';
import { loadReadme } from '@util/script';
import {
  CONTROLS_SELECTOR,
  EDIT_SELECTOR,
  MANAGED_ATTR,
  MIN_TAVERN_HELPER_VERSION,
  README_URL,
  ROW_SELECTOR,
  SCRIPT_NAME,
  STYLE_ID,
  TOGGLE_SELECTOR,
  VERSION,
  VERSION_URL,
} from './config';
import { closeMoreMenu, openMoreMenu } from './menu';
import { closeSearch, installTopbar, uninstallTopbar } from './topbar';

/** 保存每行控件区的原生子节点，供脚本停用时无损还原 */
const originalChildren = new WeakMap<HTMLElement, JQuery<HTMLElement>>();
let destroyed = false;
let watchdogTimer: number | null = null;
let watchdogObserver: MutationObserver | null = null;

function installStyle(): void {
  if ($(`#${STYLE_ID}`).length > 0) return;
  $('<style></style>')
    .attr('id', STYLE_ID)
    .text(styleText)
    .appendTo($('head'));
}

function rebuildControls(): void {
  if (destroyed) return;
  observer.disconnect();
  debouncedRebuild.cancel();
  closeMoreMenu();

  $(ROW_SELECTOR).each((_index, row) => {
    const $row = $(row);
    const promptId = $row.attr('data-pm-identifier');
    if (!promptId) return;
    const $controls = $row.find(CONTROLS_SELECTOR);
    if ($controls.length === 0) return;

    const controls = $controls[0];
    if (!originalChildren.has(controls)) {
      originalChildren.set(controls, $controls.children().detach());
    }

    // 保留原生开关与原生编辑铅笔（含其原生事件），其余旧版按钮/占位统一清空
    const $toggle = $controls.children(TOGGLE_SELECTOR).detach();
    const $nativeEdit = $controls.children(EDIT_SELECTOR).detach();
    $controls.empty();

    // 编辑：原生已有的铅笔沿用其既有事件；不可编辑的原生条目显示一致的禁用图标占位
    if ($nativeEdit.length > 0) {
      $nativeEdit.attr('title', '编辑').appendTo($controls);
    } else {
      $('<span></span>')
        .attr({
          title: '原生条目不可编辑',
          'aria-disabled': 'true',
          'data-pm-tools': 'edit-disabled',
        })
        .addClass('fa-solid fa-pencil fa-xs pm-tool-disabled')
        .appendTo($controls);
    }

    // 更多：统一打开菜单（横向省略号）；再次点击同一锚点则收起菜单
    $('<span></span>')
      .attr({ title: '更多', 'data-pm-tools': 'more' })
      .addClass('fa-solid fa-ellipsis fa-xs')
      .on('click', event => {
        event.stopPropagation();
        openMoreMenu(event.currentTarget, promptId);
      })
      .appendTo($controls);

    $toggle.appendTo($controls);
    $controls.attr(MANAGED_ATTR, VERSION);
  });

  installTopbar();
  const panel = $('#completion_prompt_manager')[0];
  if (panel) observer.observe(panel, { childList: true, subtree: true });
}

/** 及时回收：还原原生 DOM、样式、菜单与事件，免去刷新页面才能关闭脚本 */
function destroy(): void {
  if (destroyed) return;
  destroyed = true;

  if (watchdogTimer !== null) {
    window.clearInterval(watchdogTimer);
    watchdogTimer = null;
  }
  watchdogObserver?.disconnect();
  watchdogObserver = null;

  debouncedRebuild.cancel();
  observer.disconnect();
  closeMoreMenu();
  closeSearch();
  uninstallTopbar();

  $(`[${MANAGED_ATTR}]`).each((_index, el) => {
    const $controls = $(el);
    const backup = originalChildren.get(el);
    $controls.empty();
    if (backup) $controls.append(backup);
    $controls.removeAttr(MANAGED_ATTR);
  });

  $(`#${STYLE_ID}`).remove();
  $(window).off('pagehide', onPageHide);
}

/** 监听自身 iframe 从父文档移除，触发即时回收（酒馆助手关闭/重载脚本时） */
function installUnloadWatchdog(): void {
  const frame = window.frameElement as HTMLIFrameElement | null;
  const iframeId = (window as Window & { __TH_IFRAME_ID?: string }).__TH_IFRAME_ID
    || frame?.id
    || window.name;
  const parentDoc = window.parent.document;
  const isAlive = (): boolean => {
    if (frame && !frame.isConnected) return false;
    return Boolean(iframeId && parentDoc.getElementById(iframeId));
  };
  const check = (): void => {
    if (!isAlive()) destroy();
  };

  watchdogTimer = window.setInterval(check, 200);
  if (parentDoc.body) {
    watchdogObserver = new MutationObserver(check);
    watchdogObserver.observe(parentDoc.body, { childList: true });
  }
}

async function checkUpdate(): Promise<void> {
  try {
    const resp = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!resp.ok) return;
    const info = (await resp.json()) as { version?: string };
    if (info.version && compareVersion(info.version, VERSION) > 0) {
      console.info(`[${SCRIPT_NAME}] 发现新版本 ${info.version}，当前 ${VERSION}；使用自动更新链接重新加载即可升级。`);
      toastr.info(`发现新版本 ${info.version}，重载脚本即可更新`, SCRIPT_NAME);
    }
  } catch (error) {
    console.debug(`[${SCRIPT_NAME}] 版本检查跳过`, error);
  }
}

const debouncedRebuild = _.debounce(rebuildControls, 120);
const observer = new MutationObserver(debouncedRebuild);
function onPageHide(): void {
  destroy();
}

$(() => {
  installStyle();
  checkMinimumVersion(MIN_TAVERN_HELPER_VERSION, SCRIPT_NAME);
  void loadReadme(README_URL).catch(() => false);
  void checkUpdate();
  rebuildControls();
  installUnloadWatchdog();
});

$(window).on('pagehide', onPageHide);
