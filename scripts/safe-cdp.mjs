#!/usr/bin/env node
/**
 * 9224 安全连接（唯一出处）—— 连调试 Chrome 时物理阻断酒馆设置写回。
 *
 * 为什么存在：酒馆 `/api/settings/save` 是整包覆盖。9224 页面内存里是它打开
 * 那一刻的 extension_settings 快照；此后用户在自己浏览器改的任何设置（关悬浮球、
 * 导入脚本等）都不在 9224 内存里。只要 9224 触发一次保存，整份旧快照就会盖回
 * settings.json，冲掉用户改动。已在 2026-12-04 实际冲掉过词汇映射悬浮球与
 * 「酒馆菜单精简器」脚本。
 *
 * 做法：连上后立刻 route 拦截 `/api/settings/save`，伪造一个成功响应（200
 * `{ result: 'ok' }`）。9224 上无论触发多少次 saveSettings，都到不了后端，
 * 磁盘设置文件绝不被这个页面改写；同时酒馆前端不会因请求失败弹红色错误提示。
 * 这只影响调试连接，不装到酒馆、不改任何产品代码。
 *
 * 用法：
 *   import { connectSafe } from './safe-cdp.mjs';
 *   const { browser, page, close } = await connectSafe();
 *   ... 测 ...
 *   await close();                       // 恢复路由，页面回到原状
 *
 * 可选：connectSafe({ port, url, blockPaths })；blockPaths 默认是设置写回端点。
 */
import { chromium } from 'playwright';

const DEFAULT_BLOCK = ['/api/settings/save'];

/**
 * 连接 9224 调试 Chrome，并在每个已有页面上拦截设置写回。
 * @returns {Promise<{browser, context, page, blocked, close}>}
 */
export async function connectSafe(options = {}) {
    const port = options.port ?? process.env.PORT ?? '9224';
    const url = options.url ?? process.env.URL ?? 'http://127.0.0.1:8000/';
    const blockPaths = options.blockPaths ?? DEFAULT_BLOCK;

    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    if (!context) {
        await browser.close();
        throw new Error('9224 连接没有可用 context，检查调试 Chrome');
    }

    const blocked = [];
    const pages = context.pages();
    for (const p of pages) {
        await installGuard(p, blockPaths, blocked);
    }

    const page = pages.find((p) => p.url().includes(':8000')) ?? pages[0];
    if (!page) {
        await browser.close();
        throw new Error('9224 没有打开任何酒馆页面');
    }

    return {
        browser,
        context,
        page,
        blocked,
        /** 恢复路由并断开 CDP（不关闭浏览器本身） */
        async close() {
            await Promise.all(pages.map((p) => p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})));
            await browser.close();
        },
    };
}

/**
 * 在单个页面上安装写回拦截。可供已连接的页面补装。
 */
export async function installGuard(page, blockPaths = DEFAULT_BLOCK, blocked = []) {
    await page.route('**/*', async (route) => {
        const u = route.request().url();
        if (blockPaths.some((b) => u.includes(b))) {
            blocked.push(u);
            // 不能 abort：酒馆 saveSettings 会把失败弹成红色 toast
            // 「Settings could not be saved / Check the server connection…」。
            // 伪造与后端一致的成功响应，请求仍不落盘，但前端认为保存成功。
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ result: 'ok' }),
            });
            return;
        }
        await route.continue();
    });
}

/** 断言：调试期间没有任何设置写回被放行（应为 0 条真正到达后端）。 */
export function guardReport(blocked) {
    return {
        blockedWrites: blocked.length,
        detail: [...new Set(blocked)],
    };
}
