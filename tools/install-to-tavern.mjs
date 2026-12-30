/**
 * 把「预设管理工具」以一行 import 链接的形式安装到本机酒馆助手。
 *
 * 酒馆助手脚本内容只应是一行链接，严禁把 dist 产物内联进 settings.json。
 *
 * 用法：
 *   node tools/install-to-tavern.mjs          # 默认 dev：本地 5500 实时开发链接
 *   node tools/install-to-tavern.mjs --cdn    # GitHub CDN 自动更新链接（仓库推送后使用）
 *
 * 安装前自动备份 settings.json 到 scripts/backup/settings.backup.json。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SETTINGS = 'D:/Games/SillyTavern/SillyTavern/data/default-user/settings.json';
const BACKUP = resolve(ROOT, 'scripts/backup/settings.backup.json');
const README = resolve(ROOT, 'src/preset-manager/README.md');
const SCRIPT_NAME = '预设管理工具';
const LEGACY_NAME = '[改版]预设更多按钮';

const DEV_URL = 'http://127.0.0.1:5500/dist/preset-manager/index.js';
const CDN_URL = 'https://testingcf.jsdelivr.net/gh/Eve-Wind/tavern-preset-manager/dist/preset-manager/index.js';
const url = process.argv.includes('--cdn') ? CDN_URL : DEV_URL;
const content = `import '${url}';`;

if (!existsSync(SETTINGS)) {
  throw new Error(`找不到酒馆设置文件：${SETTINGS}`);
}

mkdirSync(dirname(BACKUP), { recursive: true });
copyFileSync(SETTINGS, BACKUP);

const settings = JSON.parse(readFileSync(SETTINGS, 'utf-8'));
let target = null;

function walk(node) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item);
  } else if (node && typeof node === 'object') {
    if (node.type === 'script' && (node.name === SCRIPT_NAME || node.name === LEGACY_NAME)) {
      if (!target || node.name === SCRIPT_NAME) target = node;
    }
    for (const value of Object.values(node)) walk(value);
  }
}
walk(settings);

if (!target) {
  throw new Error('设置中未找到「预设管理工具」或「[改版]预设更多按钮」脚本条目');
}

target.name = SCRIPT_NAME;
target.enabled = true;
target.content = content;
if (existsSync(README)) {
  target.info = readFileSync(README, 'utf-8');
}

writeFileSync(SETTINGS, JSON.stringify(settings, null, 4), 'utf-8');
console.log(`已安装「${SCRIPT_NAME}」：${content}`);
console.log(`备份：${BACKUP}`);
