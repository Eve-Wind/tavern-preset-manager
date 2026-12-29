#!/usr/bin/env node
/**
 * 交互态高亮贴边审计：找出「hover / active / focus 时铺了背景色，但背景紧贴文字/图标」
 * 的控件，避免出现预设下拉那种「高亮贴边、箭头不在高亮里」的观感。
 *
 * 判定逻辑（按「背景 → 内容」的实际留白量，不看 padding，避免图标按钮误报）：
 *   1. 元素有可见内容（文字或图形）；纯空容器跳过
 *   2. hover / active / focus 某一态下背景非透明（存在高亮底）
 *   3. 高亮底左边缘到首个可见内容的距离 < 2px，或右边缘到末个可见内容的距离 < 2px
 *   4. 跳过开关类（aria-checked / role=switch）：其背景就是开关轨道，本就贴边
 *
 * 结果分两类：
 *   A. 内联文字按钮贴边（宽占比 < 0.9）：高亮底只包内容、左右贴边 → 一般应加内边距
 *   B. 整行可点击区域（宽占比 >= 0.9）：背景铺满整行是列表项惯例，通常无需改
 *
 * 用法（需先起 9224 调试浏览器 + 酒馆在 8000）：
 *   node scripts/hover-edge-audit.mjs [插件根目录]
 *   node scripts/hover-edge-audit.mjs "E:/酒馆助手脚本"
 *
 * 注意：弹窗类选择器（.blai-modal-shell / .blai-portal-menu / 深度清理工作区）只有在弹窗
 * 打开时才命中；要审计某个弹窗，先手动打开它再运行本脚本。
 *
 * 输出每条：页面/伪类、选择器、贴哪边、左右留白、padding、背景色、宽占比、文字片段。
 */
import path from 'node:path';
import { createProbe } from './probe-template.mjs';

const pluginRoot = path.resolve(process.argv[2] || process.cwd());
console.log(`审计插件：${pluginRoot}`);

const p = await createProbe();
const c = p.checker();
await p.reload();
await p.page.waitForSelector('#blai-purifier-popup', { state: 'attached', timeout: 15000 });

// 面板默认 display:none，必须强制打开；切页后会被关，每页都要重开。
const forceOpen = () => p.page.evaluate(() => {
    const panel = document.getElementById('blai-purifier-popup');
    if (!panel) return;
    panel.classList.add('blai-is-open');
    panel.style.display = 'flex';
    panel.setAttribute('aria-hidden', 'false');
});
await forceOpen();
await p.sleep(400);

const cdp = await p.context.newCDPSession(p.page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');

const PAGES = ['overview', 'ai', 'clean', 'tools', 'feedback'];
const CANDIDATE_SELECTORS = [
    '#blai-purifier-popup button',
    '#blai-purifier-popup [role="button"]',
    '#blai-purifier-popup [role="menuitem"]',
    '#blai-purifier-popup [role="tab"]',
    '#blai-purifier-popup a',
    // 弹窗与独立工作区：预览弹窗、深度清理工作区、编辑弹窗、各类 modal
    '#blai-deep-clean-workspace button',
    '.blai-modal-shell button',
    '.blai-modal-shell [role="button"]',
    '.blai-portal-menu button',
    '.blai-portal-menu [role="menuitem"]',
    '.blai-native-select-menu button',
].join(',');

const isOpaque = (bg, bgImg) => {
    if (bgImg && bgImg !== 'none') return true;
    const m = String(bg || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    const a = m[1].split(',').map((x) => parseFloat(x));
    return (a.length === 4 ? a[3] : 1) > 0.05;
};

// 测量元素首/末可见内容矩形，得到「背景边缘 → 内容」的真实留白。
const MEASURE = `function(){
    const el = this;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const visible = (n) => {
        if (n.nodeType === 3) {
            if (!(n.textContent || '').trim()) return null;
            const rg = document.createRange();
            rg.selectNodeContents(n);
            const b = rg.getBoundingClientRect();
            return b.width > 0.5 && b.height > 0.5 ? b : null;
        }
        if (n.nodeType === 1) {
            const s = getComputedStyle(n);
            if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return null;
            // 视觉隐藏（clip: rect(0 0 0 0) / clip-path: inset(50%)）的读屏文本不算可见内容
            if (s.clip && s.clip !== 'auto' && /rect\\(0/.test(s.clip)) return null;
            if (s.clipPath === 'inset(50%)') return null;
            const b = n.getBoundingClientRect();
            return b.width > 1 && b.height > 1 ? b : null;
        }
        return null;
    };
    let first = null, last = null;
    const walk = (parent) => {
        for (const n of parent.childNodes) {
            const b = visible(n);
            if (b) { if (!first) first = b; last = b; }
            else if (n.nodeType === 1) walk(n);
        }
    };
    walk(el);
    // 自身背景被唯一不透明子元素完全覆盖（典型：开关胶囊的轨道就是全部可见内容）→ 不算贴边
    let covered = false;
    const kids = [...el.children].filter((k) => visible(k));
    if (kids.length === 1) {
        const kb = kids[0].getBoundingClientRect();
        const ks = getComputedStyle(kids[0]);
        const ka = new RegExp('rgba?\\(([^)]+)\\)').exec(String(ks.backgroundColor));
        const alpha = ka ? (ka[1].split(',').length === 4 ? parseFloat(ka[1].split(',')[3]) : 1) : 0;
        const opaque = (ks.backgroundImage && ks.backgroundImage !== 'none') || alpha > 0.05;
        if (opaque && kb.width >= r.width * 0.95 && kb.height >= r.height * 0.95) covered = true;
    }
    const parent = el.parentElement;
    const pr = parent ? parent.getBoundingClientRect() : null;
    return {
        w: Math.round(r.width), h: Math.round(r.height),
        text: (el.textContent || '').trim().replace(/\\s+/g, ' '),
        tag: el.tagName.toLowerCase(),
        id: el.id ? '#' + el.id : '',
        cls: String(el.className || '').slice(0, 70),
        widthRatio: pr && pr.width > 0 ? +(r.width / pr.width).toFixed(2) : 1,
        isSwitch: el.getAttribute('role') === 'switch' || el.hasAttribute('aria-checked'),
        covered,
        gapL: first ? +(first.left - r.left).toFixed(1) : null,
        gapR: last ? +(r.right - last.right).toFixed(1) : null,
        padL: parseFloat(cs.paddingLeft) || 0,
        padR: parseFloat(cs.paddingRight) || 0,
    };
}`;

const STATE = `function(){
    const cs = getComputedStyle(this);
    return { bg: cs.backgroundColor, bgImg: cs.backgroundImage, radius: cs.borderRadius };
}`;

const results = [];

for (const pageName of PAGES) {
    await p.page.evaluate((name) => {
        document.querySelector(`#blai-purifier-popup [data-page-target="${name}"].nav-item`)?.click();
    }, pageName);
    await p.sleep(250);
    await forceOpen();
    await p.sleep(250);

    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    let nodeIds;
    try {
        ({ nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: CANDIDATE_SELECTORS }));
    } catch (_) { continue; }

    for (const nodeId of nodeIds) {
        let base;
        try {
            const { object } = await cdp.send('DOM.resolveNode', { nodeId });
            const { result } = await cdp.send('Runtime.callFunctionOn', {
                objectId: object.objectId,
                functionDeclaration: MEASURE,
                returnByValue: true,
            });
            base = result.value;
        } catch (_) { continue; }

        if (!base || base.w < 4 || base.h < 4) continue;
        if (base.isSwitch) continue; // 开关背景即轨道，贴边属设计
        if (base.covered) continue; // 自身背景被唯一不透明子元素盖满，实际看不到底色
        if (base.gapL === null && base.gapR === null) continue; // 无可见内容
        if (!base.text && base.gapL !== null) {
            // 纯图标按钮：背景铺满图标属常见设计，只在左右都贴边且很宽时才提示
            if (!(base.gapL < 2 && base.gapR < 2 && base.w > 40)) continue;
        }
        if (base.text.length > 40) continue; // 正文容器跳过

        for (const pseudo of ['hover', 'active', 'focus']) {
            try {
                await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [pseudo] });
                const { object } = await cdp.send('DOM.resolveNode', { nodeId });
                const { result } = await cdp.send('Runtime.callFunctionOn', {
                    objectId: object.objectId,
                    functionDeclaration: STATE,
                    returnByValue: true,
                });
                const s = result.value;
                if (!isOpaque(s.bg, s.bgImg)) continue;
                const leftTight = base.gapL !== null && base.gapL < 2;
                const rightTight = base.gapR !== null && base.gapR < 2;
                if (!leftTight && !rightTight) continue;
                results.push({
                    page: pageName, pseudo,
                    label: (base.id || base.tag + '.' + base.cls).slice(0, 90),
                    text: base.text.slice(0, 20),
                    gapL: base.gapL, gapR: base.gapR,
                    padL: base.padL, padR: base.padR,
                    bg: s.bg, radius: s.radius,
                    widthRatio: base.widthRatio,
                    sides: [leftTight ? '左' : '', rightTight ? '右' : ''].filter(Boolean).join('/'),
                });
            } catch (_) { /* ignore */ }
        }
        await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }).catch(() => {});
    }
}

const uniq = [];
const key = new Set();
for (const x of results) {
    const k = `${x.page}|${x.pseudo}|${x.label}|${x.sides}`;
    if (key.has(k)) continue;
    key.add(k);
    uniq.push(x);
}

const inline = uniq.filter((x) => x.widthRatio < 0.9);
const block = uniq.filter((x) => x.widthRatio >= 0.9);
const line = (x) => `[${x.page}/${x.pseudo}] ${x.label}  贴${x.sides}边  留白 左${x.gapL}/右${x.gapR}px  padding ${x.padL}/${x.padR}  宽占比=${x.widthRatio}  bg=${x.bg}  "${x.text}"`;

console.log(`\n=== A. 内联文字按钮贴边（宽占比<0.9，建议加内边距）：${inline.length} 条 ===`);
for (const x of inline) console.log(line(x));
if (!inline.length) console.log('（无）');

console.log(`\n=== B. 整行可点击区域贴边（宽占比>=0.9，背景铺满整行属设计）：${block.length} 条 ===`);
for (const x of block) console.log(line(x));
if (!block.length) console.log('（无）');

process.exit(await c.finish('交互态高亮贴边审计'));
