#!/usr/bin/env node
/**
 * 一键启动开发态链路（幂等）：5500 静态服务 + pnpm watch（含 6621 热重载广播）。
 *
 * 用法：node tools/start-dev.mjs
 * 已运行的端口不会重复启动。启动后用 node src/preset-manager/tools/doctor.mjs 体检。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = process.execPath;
const PNPM_CMD = 'C:/Users/feng/AppData/Roaming/npm/pnpm.cmd';
const PNPM = existsSync(PNPM_CMD) ? PNPM_CMD : 'pnpm';

async function alive(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return r.status > 0;
  } catch {
    return false;
  }
}

function start(name, cmd, args) {
  const child = spawn(cmd, args, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    shell: process.platform === 'win32',
  });
  child.unref();
  console.log(`[start-dev] 已拉起 ${name} (pid ${child.pid})`);
}

if (await alive('http://127.0.0.1:5500/__health')) {
  console.log('[start-dev] 5500 静态服务已在运行');
} else {
  start('5500 静态服务', NODE, ['tools/dev-static-server.mjs']);
}

if (await alive('http://127.0.0.1:6621/socket.io/?EIO=4&transport=polling')) {
  console.log('[start-dev] 6621 热重载广播已在运行');
} else {
  start('pnpm watch', PNPM, ['watch']);
}

// 等待端口就绪并输出体检结果
for (let i = 0; i < 20; i++) {
  await new Promise(r => setTimeout(r, 500));
  if (
    (await alive('http://127.0.0.1:5500/__health')) &&
    (await alive('http://127.0.0.1:6621/socket.io/?EIO=4&transport=polling'))
  ) {
    console.log('[start-dev] 5500 + 6621 已就绪');
    break;
  }
}
