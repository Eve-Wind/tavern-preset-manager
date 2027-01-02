import { INSTANCE_ATTR, INSTANCE_ID, LOCKED_CLASS, PANEL_SELECTOR, STICKY_BAR_CLASS } from './config';

// ---- 顶栏锁定 ----
/**
 * 锁定且顶栏贴顶后，在 wheel / touchmove 到达上边界前直接阻止默认滚动，
 * 上滑即「滑不动」，不再先滑出顶栏再被弹回；
 * scroll 兜底钳制仍应对键盘、滚动条拖拽等程序化滚动。
 * 顶栏始终用原生 sticky：不切 fixed、不插占位、不写死视口坐标，
 * 因此窗口缩放、手机模拟器等任何布局下都不会产生位移。
 * 锁定时隐藏原生滚动条滑块（保留 gutter 宽度），用自建滚动条按
 * 「锁定最小 scrollTop → 最大 scrollTop」映射，使滑块范围与实际可滚范围一致。
 */
let barLocked = false;
let lockGuard: (() => void) | null = null;
let lockTouchStartY: number | null = null;

const LOCK_SCROLL_HIDDEN_CLASS = 'pm-tools-lock-scroll-hidden';
const SCROLLBAR_HOST_CLASS = 'pm-tools-scrollbar-host';
const LOCK_SCROLLBAR_CLASS = 'pm-tools-lock-scrollbar';
const LOCK_THUMB_CLASS = 'pm-tools-lock-scrollbar-thumb';
let lockScrollbar: HTMLElement | null = null;
let lockScrollThumb: HTMLElement | null = null;
let lockScrollHost: HTMLElement | null = null;
let lockHostPositionBackup: string | null = null;
let lockScrollRO: ResizeObserver | null = null;
let lockDrag: { startY: number; minTop: number; maxTop: number; travel: number; scale: number } | null = null;

export function getStickyBar(): JQuery<HTMLElement> {
  return $(PANEL_SELECTOR).find(`.${STICKY_BAR_CLASS}[${INSTANCE_ATTR}="${INSTANCE_ID}"]`).first();
}

export function getScrollContainer(): HTMLElement | null {
  return $(PANEL_SELECTOR).closest('.scrollableInner')[0] ?? null;
}

/**
 * 吸顶条应贴合的视口纵坐标：滚动容器顶部 + 原生 padding-top + sticky top。
 * 后两项互相抵消，即容器可视区顶部；按实际计算以兼容后续主题样式调整。
 */
function getBarAnchorTop(scroller: HTMLElement, bar: HTMLElement): number {
  const padTop = parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  const stickyTop = parseFloat(getComputedStyle(bar).top) || 0;
  const rect = scroller.getBoundingClientRect();
  return rect.top + scroller.clientTop + padTop + stickyTop;
}

/**
 * 上滑越过锁定位置时，把顶栏原始位置相对吸顶点的偏移量补回 scrollTop。
 * 只按当前差值修正，不推算上方内容的布局高度，因此动态内容与窗口缩放都不会造成位移。
 */
function clampLockedScroll(): void {
  if (!barLocked) return;
  const bar = getStickyBar()[0];
  const range = bar?.parentElement;
  const scroller = getScrollContainer();
  if (!bar || !range || !scroller) return;
  const rect = scroller.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const delta = range.getBoundingClientRect().top - getBarAnchorTop(scroller, bar);
  if (delta > 0.5) scroller.scrollTop += delta;
}

/**
 * 顶栏是否已到达锁定上边界（.range-block 顶部到达吸顶点）：
 * 只有到达这里再继续上滑才会把顶栏带出视野；列表深处仍可正常上滑浏览条目。
 */
function isAtLockBoundary(scroller: HTMLElement, bar: HTMLElement): boolean {
  const range = bar.parentElement;
  if (!range) return false;
  return range.getBoundingClientRect().top - getBarAnchorTop(scroller, bar) >= -0.5;
}

/** 事件目标是否属于目标滚动容器或自建滚动条（父文档节点，不能用 iframe 内的 Node 做 instanceof） */
function isInScroller(target: EventTarget | null, scroller: HTMLElement): boolean {
  if (target && 'nodeType' in target) {
    const node = target as Node;
    if (scroller.contains(node) || lockScrollbar?.contains(node)) return true;
  }
  return false;
}

/** 锁定时上滑滚轮：仅到达顶栏上边界才拦截，列表深处仍可正常上滑 */
function onLockedWheel(event: WheelEvent): void {
  if (!barLocked || event.deltaY >= 0) return;
  const bar = getStickyBar()[0];
  const scroller = getScrollContainer();
  if (!bar || !scroller || !isInScroller(event.target, scroller)) return;
  if (isAtLockBoundary(scroller, bar)) {
    event.preventDefault();
    clampLockedScroll();
  }
}

/** 触屏上滑记录起点；向下拖（内容下滑、scrollTop 减少）到锁定边界时阻止默认滚动与橡皮筋 */
function onLockedTouchStart(event: TouchEvent): void {
  if (!barLocked) return;
  const scroller = getScrollContainer();
  if (!scroller || !isInScroller(event.target, scroller)) return;
  lockTouchStartY = event.touches[0]?.clientY ?? null;
}

function onLockedTouchMove(event: TouchEvent): void {
  if (!barLocked || lockTouchStartY === null || event.touches.length === 0) return;
  const bar = getStickyBar()[0];
  const scroller = getScrollContainer();
  if (!bar || !scroller || !isInScroller(event.target, scroller)) return;
  if (event.touches[0].clientY > lockTouchStartY && isAtLockBoundary(scroller, bar)) {
    event.preventDefault();
    clampLockedScroll();
  }
}

/** 锁定最小 scrollTop：把顶栏原始位置对齐到吸顶点的滚动位置 */
function getLockMinScrollTop(scroller: HTMLElement, bar: HTMLElement): number {
  const range = bar.parentElement;
  if (!range) return 0;
  const delta = range.getBoundingClientRect().top - getBarAnchorTop(scroller, bar);
  return Math.max(0, scroller.scrollTop + delta);
}

/** 自建滚动条相对父容器的布局坐标（用 rect 差值换算回布局像素，兼容手机模拟器缩放） */
function positionLockScrollbar(scroller: HTMLElement): void {
  if (!lockScrollbar || !lockScrollHost) return;
  const hostRect = lockScrollHost.getBoundingClientRect();
  const scRect = scroller.getBoundingClientRect();
  const scaleX = hostRect.width > 0 ? lockScrollHost.offsetWidth / hostRect.width : 1;
  const scaleY = hostRect.height > 0 ? lockScrollHost.offsetHeight / hostRect.height : 1;
  lockScrollbar.style.top = `${Math.round((scRect.top - hostRect.top) * scaleY)}px`;
  lockScrollbar.style.right = `${Math.round((hostRect.right - scRect.right) * scaleX)}px`;
  lockScrollbar.style.height = `${Math.round(scroller.clientHeight * scaleY)}px`;
}

/** 按「锁定最小 scrollTop → 最大 scrollTop」同步自建滑块长度与位置 */
function syncLockScrollbar(): void {
  if (!barLocked || !lockScrollbar || !lockScrollThumb) return;
  const bar = getStickyBar()[0];
  const scroller = getScrollContainer();
  if (!bar || !scroller) return;
  positionLockScrollbar(scroller);
  const trackH = scroller.clientHeight;
  if (trackH <= 0) return;
  const minTop = getLockMinScrollTop(scroller, bar);
  const maxTop = Math.max(minTop, scroller.scrollHeight - trackH);
  const virtualHeight = Math.max(trackH, maxTop - minTop + trackH);
  const thumbH = Math.min(trackH, Math.max(40, Math.round(trackH * trackH / virtualHeight)));
  const travel = Math.max(0, trackH - thumbH);
  const scrollable = Math.max(0, maxTop - minTop);
  const ratio = scrollable > 0 ? Math.min(1, Math.max(0, (scroller.scrollTop - minTop) / scrollable)) : 0;
  lockScrollThumb.style.height = `${thumbH}px`;
  lockScrollThumb.style.transform = `translateY(${Math.round(ratio * travel)}px)`;
}

function onLockedScroll(): void {
  clampLockedScroll();
  syncLockScrollbar();
}

function endLockDrag(): void {
  lockDrag = null;
  window.parent.removeEventListener('pointermove', onLockDragMove, true);
  window.parent.removeEventListener('pointerup', endLockDrag, true);
  window.parent.removeEventListener('pointercancel', endLockDrag, true);
}

function onLockDragMove(event: PointerEvent): void {
  if (!lockDrag || !lockScrollThumb) return;
  event.preventDefault();
  const scroller = getScrollContainer();
  if (!scroller) return;
  const dy = (event.clientY - lockDrag.startY) / lockDrag.scale;
  const ratio = lockDrag.travel > 0 ? Math.min(1, Math.max(0, dy / lockDrag.travel)) : 0;
  scroller.scrollTop = lockDrag.minTop + ratio * Math.max(0, lockDrag.maxTop - lockDrag.minTop);
  syncLockScrollbar();
}

function onLockScrollbarDown(event: PointerEvent): void {
  if (!lockScrollbar || !lockScrollThumb) return;
  const bar = getStickyBar()[0];
  const scroller = getScrollContainer();
  if (!bar || !scroller) return;
  event.preventDefault();
  event.stopPropagation();
  const trackH = scroller.clientHeight;
  const thumbH = lockScrollThumb.offsetHeight;
  const travel = Math.max(0, trackH - thumbH);
  const minTop = getLockMinScrollTop(scroller, bar);
  const maxTop = Math.max(minTop, scroller.scrollHeight - trackH);
  const scale = lockScrollbar.getBoundingClientRect().height / Math.max(1, trackH);
  const safeScale = scale > 0 ? scale : 1;

  if (event.target !== lockScrollThumb) {
    // 点击轨道：按点击位置换算到锁定范围内的滚动位置
    const yLayout = (event.clientY - lockScrollbar.getBoundingClientRect().top) / safeScale;
    const ratio = travel > 0 ? Math.min(1, Math.max(0, (yLayout - thumbH / 2) / travel)) : 0;
    scroller.scrollTop = minTop + ratio * Math.max(0, maxTop - minTop);
    syncLockScrollbar();
    return;
  }

  lockDrag = { startY: event.clientY, minTop, maxTop, travel, scale: safeScale };
  window.parent.addEventListener('pointermove', onLockDragMove, true);
  window.parent.addEventListener('pointerup', endLockDrag, true);
  window.parent.addEventListener('pointercancel', endLockDrag, true);
}

/** 在滚动容器父元素内挂载自建滚动条，保留原生 gutter 宽度以免布局位移 */
function mountLockScrollbar(): void {
  const scroller = getScrollContainer();
  const host = scroller?.parentElement;
  if (!scroller || !host) return;
  if (lockScrollbar && lockScrollbar.parentElement === host) {
    scroller.classList.add(LOCK_SCROLL_HIDDEN_CLASS);
    syncLockScrollbar();
    return;
  }
  unmountLockScrollbar();
  scroller.classList.add(LOCK_SCROLL_HIDDEN_CLASS);
  lockScrollHost = host;
  host.classList.add(SCROLLBAR_HOST_CLASS);
  // 宿主多为 position: fixed（酒馆 AI 配置抽屉），绝不能覆盖；仅 static 才临时补 relative
  if (window.parent.getComputedStyle(host).position === 'static') {
    lockHostPositionBackup = host.style.position;
    host.style.position = 'relative';
  } else {
    lockHostPositionBackup = null;
  }
  const doc = window.parent.document;
  lockScrollbar = doc.createElement('div');
  lockScrollbar.className = LOCK_SCROLLBAR_CLASS;
  lockScrollThumb = doc.createElement('div');
  lockScrollThumb.className = LOCK_THUMB_CLASS;
  // 主题用 --theme-color-1 覆盖原生滚动条时，同步套用主题滑块外观
  if (window.parent.getComputedStyle(doc.documentElement).getPropertyValue('--theme-color-1').trim()) {
    lockScrollThumb.classList.add('pm-tools-lock-thumb-themed');
  }
  lockScrollbar.append(lockScrollThumb);
  lockScrollbar.addEventListener('pointerdown', onLockScrollbarDown as EventListener);
  host.append(lockScrollbar);

  const ParentRO = (window.parent as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver ?? ResizeObserver;
  lockScrollRO = new ParentRO(onLockedScroll);
  lockScrollRO.observe(scroller);
  if (scroller.firstElementChild) lockScrollRO.observe(scroller.firstElementChild);
  syncLockScrollbar();
}

function unmountLockScrollbar(): void {
  endLockDrag();
  lockScrollRO?.disconnect();
  lockScrollRO = null;
  lockScrollbar?.removeEventListener('pointerdown', onLockScrollbarDown as EventListener);
  lockScrollbar?.remove();
  lockScrollbar = null;
  lockScrollThumb = null;
  lockScrollHost?.classList.remove(SCROLLBAR_HOST_CLASS);
  if (lockScrollHost && lockHostPositionBackup !== null) {
    lockScrollHost.style.position = lockHostPositionBackup;
  }
  lockHostPositionBackup = null;
  lockScrollHost = null;
  getScrollContainer()?.classList.remove(LOCK_SCROLL_HIDDEN_CLASS);
}

/** 挂载/卸载锁定态的滚动拦截与兜底监听 */
function setLockGuards(enabled: boolean): void {
  const doc = window.parent.document;
  if (enabled) {
    doc.addEventListener('wheel', onLockedWheel as EventListener, { capture: true, passive: false });
    doc.addEventListener('touchstart', onLockedTouchStart as EventListener, { capture: true, passive: true });
    doc.addEventListener('touchmove', onLockedTouchMove as EventListener, { capture: true, passive: false });
    doc.addEventListener('scroll', onLockedScroll, true);
    window.parent.addEventListener('resize', onLockedScroll);
  } else {
    doc.removeEventListener('wheel', onLockedWheel as EventListener, true);
    doc.removeEventListener('touchstart', onLockedTouchStart as EventListener, true);
    doc.removeEventListener('touchmove', onLockedTouchMove as EventListener, true);
    doc.removeEventListener('scroll', onLockedScroll, true);
    window.parent.removeEventListener('resize', onLockedScroll);
    lockTouchStartY = null;
  }
}

/** 把当前 barLocked 状态应用到滚动容器（重建后也调用，保证锁定态跨原生重绘保留） */
export function applyBarLock(): void {
  getStickyBar().toggleClass(LOCKED_CLASS, barLocked);
  if (barLocked) {
    if (!lockGuard) {
      lockGuard = clampLockedScroll;
      setLockGuards(true);
    }
    clampLockedScroll();
    mountLockScrollbar();
    requestAnimationFrame(() => onLockedScroll());
  } else if (lockGuard) {
    unmountLockScrollbar();
    setLockGuards(false);
    lockGuard = null;
  }
}

/** 点击锁图标切换顶栏锁定，并同步图标与提示文案 */
export function toggleBarLock(iconEl: HTMLElement): void {
  barLocked = !barLocked;
  $(iconEl)
    .toggleClass('pm-tools-active', barLocked)
    .toggleClass('fa-lock', barLocked)
    .toggleClass('fa-lock-open', !barLocked)
    .attr('title', barLocked ? '解锁顶栏' : '锁定顶栏');
  applyBarLock();
}

/** 卸载时清理锁定态与监听，恢复原生滚动行为与原生滚动条 */
export function clearBarLock(): void {
  barLocked = false;
  if (lockGuard) {
    unmountLockScrollbar();
    setLockGuards(false);
    lockGuard = null;
  }
  getStickyBar().removeClass(LOCKED_CLASS);
}
