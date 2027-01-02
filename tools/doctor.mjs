#!/usr/bin/env node
/**
 * 「实机没更新」一键体检：逐项检查整条加载链路，给出明确结论与修复命令。
 *
 * 用法：node tools/doctor.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SETTINGS = 'D:/Games/SillyTavern/SillyTavern/data/default-user/settings.json';
const LOCAL_URL = 'http://127.0.0.1:5500/dist/preset-manager/index.js';
const CDN_URL = 'https://testingcf.jsdelivr.net/gh/Eve-Wind/tavern-preset-manager/dist/preset-manager/index.js';

const results = [];
function check(name, ok, detail, fix) {
  results.push({ name, ok, detail, fix });
}

async function http(url, options = {}) {
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(2500), ...options });
    return { status: resp.status, headers: resp.headers, text: await resp.text() };
  } catch (e) {
    return { status: 0, error: String(e) };
  }
}

// 1. 酒馆本体
const st = await http('http://127.0.0.1:8000/');
check('SillyTavern 8000', st.status > 0 && st.status < 500, `HTTP ${st.status}`, '启动 SillyTavern');

// 2. 静态服务 5500
const asset = await http(LOCAL_URL);
const cors = asset.headers?.get('access-control-allow-origin') === '*';
check(
  '静态服务 5500',
  asset.status === 200 && cors,
  `HTTP ${asset.status}, CORS=${cors}, bytes=${asset.text?.length ?? 0}`,
  'node tools/dev-static-server.mjs（或 node tools/start-dev.mjs）',
);

// 3. 热重载广播 6621
const sio = await http('http://127.0.0.1:6621/socket.io/?EIO=4&transport=polling');
check('热重载广播 6621', sio.text?.startsWith('0{'), `socket.io ${sio.status}`, 'pnpm watch（或 node tools/start-dev.mjs）');

// 4. 磁盘设置
let settings;
try {
  settings = JSON.parse(readFileSync(SETTINGS, 'utf-8'));
} catch (e) {
  check('settings.json 可读', false, String(e), '检查酒馆设置文件');
}
let script = null;
if (settings) {
  const walk = o => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      if (o.type === 'script' && o.name === '预设管理工具') script = o;
      Object.values(o).forEach(walk);
    }
  };
  walk(settings);
  const content = script?.content ?? '';
  const lines = content.trim().split('\n').filter(Boolean);
  const isOneLineImport = /^import '\S+';$/.test(lines[0] ?? '') && lines.length === 1;
  const validUrl = lines[0] === `import '${LOCAL_URL}';` || lines[0] === `import '${CDN_URL}';`;
  check(
    '脚本配置（一行 import）',
    !!script && script.enabled === true && isOneLineImport && validUrl,
    `enabled=${script?.enabled}, lines=${lines.length}, content=${content.slice(0, 100)}`,
    'node tools/install-to-tavern.mjs',
  );
  const listenerOn = settings.extension_settings?.tavern_helper?.listener?.enabled === true;
  check(
    '实时监听开关（tavern_helper）',
    listenerOn,
    `enabled=${settings.extension_settings?.tavern_helper?.listener?.enabled}`,
    '在酒馆助手设置里打开「实时监听-允许监听」',
  );
}

// 5. 产物零外部 ESM import（CDN 抖动会让整条 import 链静默中断）
try {
  const code = readFileSync(resolve(ROOT, 'dist/preset-manager/index.js'), 'utf-8');
  const externals = [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])https?:\/\/[^'"]+\1/g)].map(m => m[0]);
  check(
    '产物零外部 ESM import',
    externals.length === 0,
    externals.length ? `${externals.length} 处: ${externals.slice(0, 3).join(', ')}` : '0 处外部 import',
    '把 @util/common 的 compare-versions / json5 / jsonrepair / zod 换成项目内零依赖实现（参考 src/preset-manager/utils.ts）',
  );
} catch (e) {
  check('产物零外部 ESM import', false, String(e), '先跑 pnpm build:dev');
}

// 5b. 发布白名单与自动打包工作流（结构性防止工作区内容误传）
try {
  const ignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf-8');
  const hasWhitelist =
    /^\/\*$/m.test(ignore) &&
    /^!\/src\/[^/]+\/$/m.test(ignore) &&
    /^!\/dist\/[^/]+\/$/m.test(ignore) &&
    !/^!\/src\/$/m.test(ignore) &&
    !/^!\/dist\/$/m.test(ignore) &&
    !/^!\/README\.md$/m.test(ignore);
  const hasWorkflow = existsSync(resolve(ROOT, '.github/workflows/bundle.yaml'));
  check(
    '发布白名单与自动打包',
    hasWhitelist && hasWorkflow,
    `whitelist=${hasWhitelist}, bundle.yaml=${hasWorkflow}`,
    '按 docs/github-publish.md §1.5 恢复 .gitignore 白名单与 .github/workflows/bundle.yaml',
  );
} catch (e) {
  check('发布白名单与自动打包', false, String(e), '按 docs/github-publish.md §1.5 恢复');
}

// 6. 调试浏览器 9224（按需启停，不计入链路异常）
const ver = await http('http://127.0.0.1:9224/json/version');
const debugState = ver.status === 200 ? '运行中（按需，验收后应关闭）' : '未开启（正常，实测时再启动）';

console.log('=== 酒馆助手脚本链路体检 ===');
for (const r of results) {
  console.log(`${r.ok ? 'OK  ' : 'FAIL'}  ${r.name.padEnd(28)} ${r.detail}`);
  if (!r.ok) console.log(`      修复: ${r.fix}`);
}
console.log(`INFO  调试浏览器 9224             ${debugState}`);
const failed = results.filter(r => !r.ok).length;
console.log(`\n结论: ${failed === 0 ? '全部通过，改 src 保存即可自动热重载' : `${failed} 项异常，按上面的修复命令处理`}`);
console.log(`工作区: ${ROOT}`);
process.exitCode = failed === 0 ? 0 : 1;
