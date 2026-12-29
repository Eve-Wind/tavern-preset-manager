#!/usr/bin/env node
/**
 * 提交前文件大小门禁：暂存文件超过 10000 token（字节 ÷ 3 ≈ 30000 字节）即拒绝提交。
 * 跳过 lockfile、构建产物与自动生成代码——这些不是 agent 每次要读的文件。
 *
 * 由 .git/hooks/pre-commit 调用；也可单独运行：node tools/check-file-size.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const MAX_BYTES = 30000; // ≈ 10000 token
const SKIP = [
  /^(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lock|bun\.lockb)$/,
  /^dist\//,
  /^types\/(auto-imports\.d\.ts|components\.d\.ts)$/,
  /^tools\/tavern_sync\.mjs$/, // 上游 bump_deps.yaml 自动同步
  /^docs\/reference\//, // 上游参考原文
  /\.(png|jpe?g|gif|webp|ico|pdf|zip|woff2?|ttf|mp3|mp4|bin)$/i, // 二进制资产
  /\.min\.[cm]?js$/,
  /\.map$/,
];

const raw = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM', '-z'], {
  encoding: 'utf8',
});
const files = raw.split('\0').filter(Boolean).filter(f => !SKIP.some(re => re.test(f)));

const oversized = [];
for (const file of files) {
  let size;
  try {
    size = statSync(file).size;
  } catch {
    continue; // 已删除或路径异常，跳过
  }
  if (size > MAX_BYTES) {
    oversized.push({ file, size, tokens: Math.round(size / 3) });
  }
}

if (oversized.length > 0) {
  console.error(`提交被文件大小门禁拦下（上限 ${Math.round(MAX_BYTES / 3)} token ≈ ${MAX_BYTES} 字节）：`);
  for (const { file, size, tokens } of oversized) {
    console.error(`  - ${file}: ${size} 字节（≈ ${tokens} token）`);
  }
  console.error('请按职责拆成多个文件再提交；不要在原文件里压缩字数绕过闸门。');
  console.error('跳过：lockfile / 构建产物（dist/、types/auto-imports.d.ts 等）');
  process.exit(1);
}

console.log(`[file-size-guard] 通过，检查 ${files.length} 个暂存文件（上限 ${MAX_BYTES} 字节）`);
