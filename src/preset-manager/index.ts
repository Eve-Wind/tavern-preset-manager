import styleText from './style.css?raw';
import { checkMinimumVersion, compareVersion } from './utils';
import { loadReadme } from '@util/script';
import {
  CONTROLS_SELECTOR,
  EDIT_SELECTOR,
  INSTANCE_ATTR,
  INSTANCE_ID,
  MANAGED_ATTR,
  menuHooks,
  menuState,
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
import { closeSearch, destroyView, installTopbar, installViewListeners, syncView, uninstallTopbar, viewState } from './topbar';

/** 保存每行控件区的原生子节点，供脚本停用时无损还原 */
const originalChildren = new WeakMap<HTMLElement, JQuery<HTMLElement>>();
let destroyed = false;
let watchdogTimer: number | null = null;
let watchdogObserver: MutationObserver | null = null;

function installStyle(): void {
  if ($(`#${STYLE_ID}`).length > 0) return;
  $('<style></style>')
    .attr('id', STYLE_ID)
    .attr(INSTANCE_ATTR, INSTANCE_ID)
    .text(styleText)
    .appendTo($('head'));
}

function rebuildControls(): void {
  if (destroyed) return;
  // 菜单可见时只记账、不重建：否则延迟重建会误关刚打开的子菜单；
  // 菜单真正关闭后由 menuHooks.onClose 补跑，绝不把重绘事件丢掉
  if (menuState.open) {
    menuState.pendingRebuild = true;
    return;
  }
  observer.disconnect();
  debouncedRebuild.cancel();
  menuState.pendingRebuild = false;
  closeMoreMenu();

  $(ROW_SELECTOR).each((_index, row) => {
    const $row = $(row);
    const promptId = $row.attr('data-pm-identifier');
    if (!promptId) return;
    const $controls = $row.find(CONTROLS_SELECTOR);
    if ($controls.length === 0) return;

    const controls = $controls[0];
    let $original = originalChildren.get(controls);
    if (!$original) {
      $original = $controls.children().detach();
      originalChildren.set(controls, $original);
    }

    // 从备份中取出原生开关与编辑铅笔（含其原生事件），其余旧版按钮/占位统一清空
    const $toggle = $original.filter(TOGGLE_SELECTOR);
    const $nativeEdit = $original.filter(EDIT_SELECTOR);
    $controls.empty();

    // 编辑：只保留原生 isPromptEditAllowed() 渲染的铅笔（沿用其既有事件）；
    // 酒馆默认不可编辑条目（marker 且非强制可编辑）本身无 edit-action，不补禁用铅笔占位
    $nativeEdit.attr('title', '编辑').appendTo($controls);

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
    $controls.attr(MANAGED_ATTR, INSTANCE_ID).attr(INSTANCE_ATTR, INSTANCE_ID);
  });

  installTopbar();
  syncView();
  const panel = $('#completion_prompt_manager')[0];
  if (panel) observer.observe(panel, { childList: true, subtree: true });
}

/** 及时回收：只还原本实例注入的 DOM、样式、菜单与事件，免去刷新页面才能关闭脚本 */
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
  menuState.open = false;
  menuState.pendingRebuild = false;
  // 归还顶栏菜单借用的原生按钮，再拆吸顶栏、关搜索弹窗，最后按原备份还原每行控件
  closeMoreMenu();
  destroyView();
  uninstallTopbar();
  closeSearch();

  $(`[${MANAGED_ATTR}="${INSTANCE_ID}"]`).each((_index, el) => {
    const $controls = $(el);
    const backup = originalChildren.get(el);
    $controls.empty();
    if (backup) $controls.append(backup);
    $controls.removeAttr(MANAGED_ATTR).removeAttr(INSTANCE_ATTR);
  });

  const $style = $(`#${STYLE_ID}`);
  if ($style.attr(INSTANCE_ATTR) === INSTANCE_ID) $style.remove();
  // 兜底清扫本实例残留的自建节点，绝不触碰其他实例与原生节点
  $(`[${INSTANCE_ATTR}="${INSTANCE_ID}"]`).not(`[${MANAGED_ATTR}]`).remove();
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
    // 拿不到自身 iframe ID 时不误判为已卸载，避免刚开启就被 destroy()
    if (!iframeId) return true;
    return Boolean(parentDoc.getElementById(iframeId));
  };
  const check = (): void => {
    if (!isAlive()) destroy();
  };

  watchdogTimer = window.setInterval(check, 200);
  if (parentDoc.documentElement) {
    watchdogObserver = new MutationObserver(check);
    watchdogObserver.observe(parentDoc.documentElement, { childList: true });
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
/** 菜单关闭或视图同步结束后调度补跑；debounce 保证不会与正在进行的重建递归 */
menuHooks.onClose = () => {
  if (destroyed || !menuState.pendingRebuild || menuState.open) return;
  debouncedRebuild();
};

const observer = new MutationObserver(records => {
  if (destroyed) return;
  // 只响应节点增删（酒馆原生 render 会清空并重建整个管理器），忽略 class/title 等属性变动
  if (!records.some(record => record.addedNodes.length > 0 || record.removedNodes.length > 0)) return;
  // 菜单自身的开合与多级切换不应触发行控件重建
  const fromMenu = records.every(record => {
    const el = record.target instanceof Element ? record.target : record.target.parentElement;
    return Boolean(el?.closest('.pm-tools-menu'));
  });
  if (fromMenu) return;
  if (menuState.open || viewState.syncing) {
    menuState.pendingRebuild = true;
    return;
  }
  debouncedRebuild();
});
function onPageHide(): void {
  destroy();
}

$(() => {
  installStyle();
  checkMinimumVersion(MIN_TAVERN_HELPER_VERSION, SCRIPT_NAME);
  void loadReadme(README_URL).catch(() => false);
  void   checkUpdate();
  installViewListeners();
  rebuildControls();
  installUnloadWatchdog();
});

$(window).on('pagehide', onPageHide);
