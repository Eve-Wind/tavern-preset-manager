import { findPrompt, isNativePrompt } from './config';
import { uuidv4 } from './utils';

const RENDER_IMMEDIATE = { render: 'immediate' } as const;

async function mutatePrompt(promptId: string, updater: (prompts: PresetPrompt[], index: number) => boolean): Promise<void> {
  await updatePresetWith(
    'in_use',
    preset => {
      const index = preset.prompts.findIndex(prompt => prompt.id === promptId);
      if (index === -1) return preset;
      updater(preset.prompts, index);
      return preset;
    },
    RENDER_IMMEDIATE,
  );
}

export async function moveUp(promptId: string): Promise<void> {
  await mutatePrompt(promptId, (prompts, index) => {
    if (index === 0) return false;
    [prompts[index - 1], prompts[index]] = [prompts[index], prompts[index - 1]];
    return true;
  });
}

export async function moveDown(promptId: string): Promise<void> {
  await mutatePrompt(promptId, (prompts, index) => {
    if (index === prompts.length - 1) return false;
    [prompts[index], prompts[index + 1]] = [prompts[index + 1], prompts[index]];
    return true;
  });
}

export function canMoveUp(promptId: string): boolean {
  const prompts = getPreset('in_use').prompts;
  return prompts.findIndex(prompt => prompt.id === promptId) > 0;
}

export function canMoveDown(promptId: string): boolean {
  const prompts = getPreset('in_use').prompts;
  const index = prompts.findIndex(prompt => prompt.id === promptId);
  return index !== -1 && index < prompts.length - 1;
}

export async function duplicatePrompt(promptId: string): Promise<void> {
  const source = findPrompt(promptId);
  if (!source || isNativePrompt(source)) return;
  const copy: PresetPrompt = {
    ...structuredClone(source),
    id: `pm_${uuidv4()}`,
  };
  await mutatePrompt(promptId, (prompts, index) => {
    prompts.splice(index + 1, 0, copy);
    return true;
  });
}

export async function deletePrompt(promptId: string): Promise<void> {
  const source = findPrompt(promptId);
  if (!source || isNativePrompt(source)) return;
  const confirmed = await SillyTavern.callGenericPopup(
    `确定要永久删除「${source.name}」吗？`,
    SillyTavern.POPUP_TYPE.CONFIRM,
  );
  if (!confirmed) return;
  await mutatePrompt(promptId, (prompts, index) => {
    prompts.splice(index, 1);
    return true;
  });
}

/** 按源预设从上到下的顺序，取出可批量编辑的条目 ID（去重并排除原生条目） */
export function getOrderedEditableIds(ids: Iterable<string>): string[] {
  const wanted = new Set(ids);
  return getPreset('in_use').prompts
    .filter(prompt => wanted.has(prompt.id) && !isNativePrompt(prompt))
    .map(prompt => prompt.id);
}

/** 一次事务批量开启或关闭条目 */
export async function batchSetEnabled(ids: string[], enabled: boolean): Promise<void> {
  const ordered = getOrderedEditableIds(ids);
  if (ordered.length === 0) return;
  const target = new Set(ordered);
  await updatePresetWith(
    'in_use',
    preset => {
      preset.prompts.forEach(prompt => {
        if (target.has(prompt.id)) prompt.enabled = enabled;
      });
      return preset;
    },
    RENDER_IMMEDIATE,
  );
}

/** 一次事务批量删除条目（确认后执行） */
export async function batchDelete(ids: string[]): Promise<void> {
  const ordered = getOrderedEditableIds(ids);
  if (ordered.length === 0) return;
  const confirmed = await SillyTavern.callGenericPopup(
    `确定要删除选中的 ${ordered.length} 个条目吗？`,
    SillyTavern.POPUP_TYPE.CONFIRM,
  );
  if (!confirmed) return;
  const target = new Set(ordered);
  await updatePresetWith(
    'in_use',
    preset => {
      preset.prompts = preset.prompts.filter(prompt => !target.has(prompt.id));
      return preset;
    },
    RENDER_IMMEDIATE,
  );
}

/** 按锚点把整组条目相邻插入；无锚点或锚点失效时追加到末尾 */
function insertGroup(list: PresetPrompt[], group: PresetPrompt[], placement?: MovePlacement): void {
  if (!placement) {
    list.push(...group);
    return;
  }
  const anchor = list.findIndex(prompt => prompt.id === placement.anchorId);
  if (anchor === -1) {
    list.push(...group);
    return;
  }
  list.splice(anchor + (placement.place === 'after' ? 1 : 0), 0, ...group);
}

/** 按源预设顺序把选中条目打包成一组，整体复制到目标预设的指定位置 */
export async function batchCopyGroup(
  ids: string[],
  targetPresetName: string,
  placement?: MovePlacement,
): Promise<void> {
  const ordered = getOrderedEditableIds(ids);
  if (ordered.length === 0) return;
  const byId = new Map(getPreset('in_use').prompts.map(prompt => [prompt.id, prompt]));
  const copies = ordered.map(id => ({
    ...structuredClone(byId.get(id)!),
    id: `pm_${uuidv4()}`,
  }));
  await updatePresetWith(
    targetPresetName === getLoadedPresetName() ? 'in_use' : targetPresetName,
    preset => {
      insertGroup(preset.prompts, copies, placement);
      return preset;
    },
    RENDER_IMMEDIATE,
  );
}

/** 按源预设顺序把选中条目打包成一组，整体移动到目标预设的指定位置 */
export async function batchMoveGroup(
  ids: string[],
  targetPresetName: string,
  placement?: MovePlacement,
): Promise<void> {
  const ordered = getOrderedEditableIds(ids);
  if (ordered.length === 0) return;

  if (targetPresetName === getLoadedPresetName()) {
    const target = new Set(ordered);
    await updatePresetWith(
      'in_use',
      preset => {
        const group = preset.prompts.filter(prompt => target.has(prompt.id));
        preset.prompts = preset.prompts.filter(prompt => !target.has(prompt.id));
        insertGroup(preset.prompts, group, placement);
        return preset;
      },
      RENDER_IMMEDIATE,
    );
    return;
  }

  // 跨预设先写目标再删源：中途失败时不会丢失条目
  const byId = new Map(getPreset('in_use').prompts.map(prompt => [prompt.id, prompt]));
  const moved = ordered.map(id => ({
    ...structuredClone(byId.get(id)!),
    id: `pm_${uuidv4()}`,
  }));
  await updatePresetWith(
    targetPresetName,
    preset => {
      insertGroup(preset.prompts, moved, placement);
      return preset;
    },
    RENDER_IMMEDIATE,
  );
  const target = new Set(ordered);
  await updatePresetWith(
    'in_use',
    preset => {
      preset.prompts = preset.prompts.filter(prompt => !target.has(prompt.id));
      return preset;
    },
    RENDER_IMMEDIATE,
  );
}

/** 移动目标：直接追加，或插入到指定锚点条目的上方 / 下方 */
export type MovePlacement = { anchorId: string; place: 'before' | 'after' };

/** 可作为「移动」目标的预设名（含当前预设，用于在当前预设内按条目定位） */
export function getMoveTargetPresetNames(): string[] {
  return getPresetNames().filter(name => name !== 'in_use');
}

/** 目标预设中的条目摘要，按预设内顺序展示；当前预设须读 in_use 的实时数据 */
export function getPresetPromptEntries(presetName: string): { id: string; name: string }[] {
  const name = presetName === getLoadedPresetName() ? 'in_use' : presetName;
  return getPreset(name).prompts.map(prompt => ({ id: prompt.id, name: prompt.name }));
}

/** 将条目移动到目标预设：可追加到末尾，或插入到某个条目的上方 / 下方 */
export async function moveToPreset(promptId: string, targetPresetName: string, placement?: MovePlacement): Promise<void> {
  const source = findPrompt(promptId);
  if (!source || isNativePrompt(source)) return;

  if (targetPresetName === getLoadedPresetName()) {
    await mutatePrompt(promptId, (prompts, index) => {
      const [item] = prompts.splice(index, 1);
      if (!placement) {
        prompts.push(item);
        return true;
      }
      const anchor = prompts.findIndex(prompt => prompt.id === placement.anchorId);
      if (anchor === -1) {
        prompts.splice(index, 0, item);
        return false;
      }
      prompts.splice(anchor + (placement.place === 'after' ? 1 : 0), 0, item);
      return true;
    });
    return;
  }

  const target = getPreset(targetPresetName);
  if (target.prompts.some(prompt => prompt.id === source.id)) return;
  const moved: PresetPrompt = {
    ...structuredClone(source),
    id: `pm_${uuidv4()}`,
  };
  await updatePresetWith(
    targetPresetName,
    preset => {
      if (placement) {
        const anchor = preset.prompts.findIndex(prompt => prompt.id === placement.anchorId);
        if (anchor !== -1) {
          preset.prompts.splice(anchor + (placement.place === 'after' ? 1 : 0), 0, moved);
          return preset;
        }
      }
      preset.prompts.push(moved);
      return preset;
    },
    RENDER_IMMEDIATE,
  );
  await mutatePrompt(promptId, (prompts, index) => {
    prompts.splice(index, 1);
    return true;
  });
}
