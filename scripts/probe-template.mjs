/**
 * 9224 实测起手模板。所有连 9224 的脚本从这里起手，不要从零手写连接代码。
 *
 * 已封装的历史踩坑：
 *  1. 必须走 connectSafe()（禁止裸 connectOverCDP），收尾 close() —— 写回拦截红线
 *  2. 禁缓存用 CDP Network.setCacheDisabled，不是 page.setCacheEnabled（后者不存在）
 *  3. 打开面板用 #blai-wand-btn，且按 state:'attached' 判定（按钮在折叠侧栏里不可见）
 *  4. UA 切换 + resize 双管齐下（ST 读 UA），切完要等一拍
 *  5. 探针只碰 #blai-purifier-popup，不用 evaluate 改 extension_settings
 *  6. 收尾统一打写回拦截数 + PASS/FAIL，避免忘记断言
 *  7. 内置读取 / 截图 / 点击与常用断言，探针不重复写 evaluate
 *
 * 用法：
 *   import { createProbe } from './probe-template.mjs';
 *   const p = await createProbe();
 *   await p.reload();
 *   await p.setMobile(true);
 *   await p.openPanel();
 *   await p.goto('feedback');
 *   const c = p.checker();
 *   const info = await p.read('#blai-purifier-popup .tab', ['font-size', 'font-weight']);
 *   c.check(info !== null, '标签存在');
 *   await c.style('#blai-purifier-popup .tab', 'font-weight', '400');
 *   await c.rect('#blai-purifier-popup .tab', 'h', 44, 2);
 *   c.eq(info.text, '提交反馈', '标签文本');
 *   await p.shot('feedback-mobile');
 *   process.exit(await c.finish('本次验证标签'));
 *   // 脚本末尾不要自己 close()——finish() 已处理
 */
import fs from 'node:fs';
import path from 'node:path';
import { connectSafe, guardReport } from './safe-cdp.mjs';

const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

export async function createProbe(options = {}) {
    const { page, context, blocked, close } = await connectSafe(options);
    const cdp = await context.newCDPSession(page);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    const probe = {
        page,
        context,
        blocked,
        sleep,

        /**
         * 禁缓存 + 软刷新原标签页 + 等插件挂载。绝不另开标签页。
         * 酒馆刷新后齿轮 UI（#blai-wand-btn）要几秒才挂载；等它 attached 就是就绪判定，
         * 不要改成固定 sleep，也不要把 timeout 缩到 2 秒以内。
         */
        async reload() {
            await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.waitForSelector('#blai-wand-btn', { state: 'attached', timeout: 20000 });
        },

        /** 打开插件面板：按钮藏在折叠侧栏，必须按 attached 判定，不能等 visible。 */
        async openPanel() {
            await page.evaluate(() => {
                const panel = document.getElementById('blai-purifier-popup');
                if (panel && getComputedStyle(panel).display === 'none') {
                    document.getElementById('blai-wand-btn')?.click();
                }
            });
            await page.waitForFunction(() => {
                const panel = document.getElementById('blai-purifier-popup');
                return panel && getComputedStyle(panel).display !== 'none';
            }, { timeout: 10000 });
        },

        /** 切页：target 是 data-page-target 的值，如 feedback / clean / overview。 */
        async goto(target) {
            await page.evaluate((t) => {
                document.querySelector(`#blai-purifier-popup [data-page-target="${t}"]`)?.click();
            }, target);
            await sleep(350);
        },

        /** 手机 / 桌面：UA + 视口一起切，切完等布局稳定。 */
        async setMobile(on) {
            await page.setViewportSize({ width: on ? 390 : 1200, height: 844 });
            await page.evaluate(({ mobile, uaDesktop, uaMobile }) => {
                Object.defineProperty(navigator, 'userAgent', {
                    value: mobile ? uaMobile : uaDesktop,
                    configurable: true,
                });
                window.dispatchEvent(new Event('resize'));
            }, { mobile: on, uaDesktop: UA_DESKTOP, uaMobile: UA_MOBILE });
            await sleep(400);
        },

        /** 一次 evaluate 取全 DOM 信息：文本、几何、计算样式、关键属性。 */
        async read(selector, styles = []) {
            return page.evaluate(({ sel, styleProps }) => {
                const el = document.querySelector(sel);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                const cs = getComputedStyle(el);
                const computed = {};
                for (const p of styleProps) computed[p] = cs.getPropertyValue(p).trim();
                return {
                    text: (el.textContent || '').trim().replace(/\s+/g, ' '),
                    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
                    computed,
                    display: cs.display,
                    visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                    dataset: { ...el.dataset },
                    ariaSelected: el.getAttribute('aria-selected'),
                    className: el.className,
                };
            }, { sel: selector, styleProps: styles });
        },

        /** 截图到插件 shots/current/；默认路径固定，文件名自行给出。 */
        async shot(name) {
            const dir = path.resolve(process.cwd(), 'shots/current');
            await fs.promises.mkdir(dir, { recursive: true });
            const file = path.join(dir, name.endsWith('.png') ? name : `${name}.png`);
            await page.screenshot({ path: file });
            console.log('SHOT ' + file);
            return file;
        },

        /** 断言收集器：逐条打印，最后统一给结论并关连接。 */
        checker() {
            const errors = [];
            let closed = false;
            const record = (ok, msg) => {
                console.log((ok ? 'OK   ' : 'FAIL ') + msg);
                if (!ok) errors.push(msg);
                return ok;
            };
            return {
                check: record,
                eq(actual, expected, msg) {
                    return record(Object.is(actual, expected), `${msg} [实际=${JSON.stringify(actual)} 期望=${JSON.stringify(expected)}]`);
                },
                async style(selector, prop, expected, msg) {
                    const info = await probe.read(selector, [prop]);
                    return record(info?.computed?.[prop] === expected, `${msg || `${selector} ${prop}`} [实际=${info?.computed?.[prop]} 期望=${expected}]`);
                },
                async rect(selector, key, expected, tolerance, msg) {
                    const info = await probe.read(selector);
                    const actual = info?.rect?.[key];
                    const ok = typeof actual === 'number' && Math.abs(actual - expected) <= tolerance;
                    return record(ok, `${msg || `${selector} rect.${key}`} [实际=${actual} 期望=${expected}±${tolerance}]`);
                },
                async finish(label) {
                    const guard = guardReport(blocked);
                    console.log(`BLOCKED WRITES ${guard.blockedWrites}`);
                    console.log(errors.length ? `FAIL: ${errors.join(' | ')}` : `PASS: ${label}`);
                    if (!closed) { await close(); closed = true; }
                    return errors.length;
                },
            };
        },

        close,
    };

    return probe;
}
