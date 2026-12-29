/**
 * 项目内零外部依赖工具。
 *
 * 不复用 @util/common 的原因：该文件顶部 import 了 compare-versions / json5 /
 * jsonrepair / zod 四个 npm 包，webpack 会将其全部作为 jsdelivr 外部 ESM 打进产物。
 * 只要其中任意一个 CDN 抖动（429/超时），整个 script iframe 的 import 链就会静默中断。
 * 本脚本只需要 UUID 与版本提示，直接零依赖实现，产物完全自包含。
 */

export function uuidv4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function parseVersion(value: string): number[] {
  return value
    .replace(/^v/i, '')
    .split('.')
    .map(part => Number.parseInt(part, 10) || 0);
}

export function compareVersion(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function checkMinimumVersion(expected: string, title: string): Promise<void> {
  try {
    const current = await getTavernHelperVersion();
    if (compareVersion(current, expected) < 0) {
      toastr.error(`'${title}' 需要酒馆助手版本 >= '${expected}'`, '版本不兼容');
    }
  } catch {
    // 版本检查失败不阻断脚本功能
  }
}
