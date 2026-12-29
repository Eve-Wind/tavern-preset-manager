#!/usr/bin/env node
/**
 * 安装 Git pre-commit 文件大小门禁（幂等）。
 * 用法：node tools/install-hooks.mjs
 */
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gitDir = resolve(ROOT, '.git');
if (!existsSync(gitDir)) {
  console.error('当前工作区不是 git 仓库，请先 git init');
  process.exit(1);
}

const hooksDir = resolve(gitDir, 'hooks');
mkdirSync(hooksDir, { recursive: true });
const hookPath = resolve(hooksDir, 'pre-commit');
const content = [
  '#!/usr/bin/env sh',
  'set -eu',
  'cd "$(git rev-parse --show-toplevel)"',
  'node tools/check-file-size.mjs',
  '',
].join('\n');
writeFileSync(hookPath, content, 'utf-8');
chmodSync(hookPath, 0o755);
console.log(`[install-hooks] 已安装 ${hookPath}`);
