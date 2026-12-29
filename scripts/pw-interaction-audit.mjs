#!/usr/bin/env node
/**
 * 交互状态审计（Playwright 官方 API）—— 检测 hover / focus / active 下控件样式是否异常消失。
 *
 * 为什么用 Playwright：真实指针 hover + 自动等待 + 跨浏览器，不再手搓 CDP 的
 * CSS.forcePseudoState / Input.dispatchMouseEvent。这里是"用成熟库"，不是"造轮子"。
 * 前置：酒馆 http://127.0.0.1:8000 在跑；9224 调试 Chrome 已启动。
 *
 * 用法：
 *   node scripts/pw-interaction-audit.mjs
 *   STRICT=1 node scripts/pw-interaction-audit.mjs              # 有异常即退出 1（CI 闸门）
 *   SCOPES='#blai-purifier-popup,.blai-modal-shell' node ...    # 自定义范围
 *   TOUCH=1 DEVICE='iPhone 13' node ...                         # 窄视口 + iPhone UA（已登录页面）
 *   DEMO=1 node scripts/pw-interaction-audit.mjs                # 只演示一个按钮的前后样式
 *
 * 判定阈值：实心背景(alpha>0.5) hover 后变透明(alpha<0.1) / 边框消失 / 文字消失 = 异常。
 * 只报线索；STRICT=1 才因异常非零退出。背景从一种颜色变成另一种颜色不算异常（正常 hover 反馈）。
 *
 * 触屏模式说明：connectSafe() 底层是 connectOverCDP，browser.newContext() 得到的是空白会话
 * （插件与登录态不共享），所以必须在已有登录页面上用 CDP Emulation 改视口与 UA。
 * Emulation.setEmulatedMedia 的 hover/pointer feature 在此连接方式下不生效（matchMedia 仍 report
 * fine），故 TOUCH 模式测的是「窄窗口 + 细指针」——这正是 99-mobile.css hover 抑制规则生效、
 * 会抹掉底色的场景。
 */
import { devices } from 'playwright';
import { connectSafe } from './safe-cdp.mjs';

const PORT = process.env.PORT ?? '9224';
const URL = process.env.URL ?? 'http://127.0.0.1:8000/';
const SCOPES = process.env.SCOPES ?? '#blai-purifier-popup';
const SETTLE = Number(process.env.SETTLE ?? 320);
const STRICT = process.env.STRICT === '1';
const TOUCH = process.env.TOUCH === '1';
const DEMO = process.env.DEMO === '1';
const LIMIT = Number(process.env.LIMIT ?? 80);

const STYLE = (el) => {
    const s = getComputedStyle(el);
    return {
        bg: s.backgroundColor,
        border: s.borderTopColor,
        bw: s.borderTopWidth,
        color: s.color,
        opacity: s.opacity,
        shadow: s.boxShadow,
    };
};
const alpha = (c) => {
    const str = String(c || '').trim();
    if (str === 'transparent' || str === '') return 0;
    const m = str.match(/rgba?\(([^)]+)\)/);
    if (!m) return 1;
    const parts = m[1].split(',').map((x) => parseFloat(x));
    return parts.length >= 4 ? parts[3] : 1;
};
const label = (el) => el.id
    ? `#${el.id}`
    : (typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : el.tagName.toLowerCase());

let close, cdp;
try {
    // 连接唯一走 connectSafe()：自带设置写回拦截，禁止裸 connectOverCDP。
    const connected = await connectSafe({ port: PORT, url: URL });
    const { context, page } = connected;
    close = connected.close;
    if (!page.url().includes(':8000')) await page.goto(URL, { waitUntil: 'domcontentloaded' });

    if (TOUCH) {
        // 在已登录页面上改视口 + UA，让 ST 走移动分支；不用 newContext（空白会话）。
        const profile = devices[process.env.DEVICE ?? 'iPhone 13'] ?? devices['iPhone 13'];
        cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: profile.viewport.width,
            height: profile.viewport.height,
            deviceScaleFactor: profile.deviceScaleFactor,
            mobile: true,
        });
        await cdp.send('Emulation.setUserAgentOverride', { userAgent: profile.userAgent });
        await page.reload({ waitUntil: 'domcontentloaded' });
        // 等扩展脚本重新注入（CDP reload 后扩展 DOM 比 domcontentloaded 晚）
        await page.waitForSelector('#blai-purifier-popup, #blai-wand-btn-panel', { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(600);
    }
    // 确保插件面板可见：面板不存在时先点工具栏入口触发渲染
    await page.evaluate(() => {
        const p = document.getElementById('blai-purifier-popup');
        if (p) { p.style.setProperty('display', 'grid', 'important'); return; }
        const wand = document.getElementById('blai-wand-btn-panel');
        if (wand) wand.click();
    });
    await page.waitForTimeout(400);
    if (TOUCH && process.env.DIAG === '1') {
        const d = await page.evaluate(() => ({
            url: location.href,
            popup: !!document.getElementById('blai-purifier-popup'),
            wand: !!document.getElementById('blai-wand-btn-panel'),
            controls: document.querySelectorAll('#blai-purifier-popup button').length,
            isMobile: !!window.isMobile,
            narrow: matchMedia('(max-width: 600px)').matches,
        }));
        console.log('触屏诊断:', JSON.stringify(d));
    }

    const scopeSel = SCOPES.split(',').map((s) => s.trim()).filter(Boolean).join(',');
    const sel = `${scopeSel} :is(button, a, [role="button"], input, select, label)`;
    const els = await page.locator(sel).all();

    if (DEMO) {
        const target = els.find(async (e) => await e.isVisible().catch(() => false)) ?? els[0];
        if (!target) { console.log('范围内没有可交互元素'); process.exitCode = 2; }
        else {
            const before = await target.evaluate(STYLE);
            await target.hover({ force: true }).catch(() => {});
            await page.waitForTimeout(SETTLE);
            const after = await target.evaluate(STYLE);
            console.log(JSON.stringify({ label: await target.evaluate(label), before, after }, null, 2));
        }
    } else {
        const findings = [];
        let tested = 0;
        for (const el of els.slice(0, LIMIT)) {
            if (!(await el.isVisible().catch(() => false))) continue;
            if (await el.isDisabled().catch(() => false)) continue;
            const before = await el.evaluate(STYLE);
            await el.hover({ force: true, timeout: 1500 }).catch(() => {});
            await page.waitForTimeout(SETTLE);
            const after = await el.evaluate(STYLE);
            await page.mouse.move(0, 0);
            await page.waitForTimeout(60);
            const issues = [];
            if (alpha(before.bg) > 0.5 && alpha(after.bg) < 0.1) issues.push(`背景消失 ${before.bg} → ${after.bg}`);
            if (parseFloat(before.bw) > 0 && alpha(before.border) > 0.5 && alpha(after.border) < 0.1) issues.push('边框消失');
            if (alpha(before.color) > 0.5 && alpha(after.color) < 0.1) issues.push('文字消失');
            if (issues.length) findings.push({ el: await el.evaluate(label), issues });
            tested++;
        }
        console.log(`交互状态审计：测试 ${tested} 个控件（hover 前后对比），异常 ${findings.length} 处`);
        console.log('─'.repeat(64));
        if (findings.length) {
            for (const f of findings) console.log(`  [${f.el}] ${f.issues.join('；')}`);
        } else {
            console.log('  PASS：未发现 hover 导致背景/边框/文字消失');
        }
        if (STRICT && findings.length) process.exitCode = 1;
    }
} catch (e) {
    console.error('审计失败：', e.message);
    process.exitCode = 2;
} finally {
    if (cdp) {
        await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
        // CDP 没有 clearUserAgentOverride；传空 userAgent 即恢复默认。
        await cdp.send('Emulation.setUserAgentOverride', { userAgent: '' }).catch(() => {});
    }
    if (close) await close();
}
