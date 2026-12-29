import { findPrompt, isNativePrompt } from './config';
import { uuidv4 } from './utils';

/** 顶栏下拉框当前选中的条目 ID（原生「删除提示词」所用） */
export function getFooterSelectedPromptId(): string {
  return String($('#completion_prompt_manager_footer_append_prompt').val() ?? '');
}

/** 取消预设与 API 连接的绑定（触发原生复选框事件，由酒馆保存设置） */
export function unlinkPresetFromConnection(): void {
  const $checkbox = $('#bind_preset_to_connection');
  if ($checkbox.length === 0) return;
  if (!$checkbox.prop('checked')) {
    toastr.info('预设当前未链接到 API 连接', '预设管理工具');
    return;
  }
  $checkbox.prop('checked', false).trigger('input');
  toastr.success('已取消预设与 API 连接的链接', '预设管理工具');
}

/** 重置当前角色的提示词顺序（复用原生重置按钮及其确认弹窗） */
export function resetPromptOrder(): void {
  $('#prompt-manager-reset-character').trigger('click');
}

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

/** 将条目移动到当前预设中的指定位置（1 起算） */
export async function moveToPosition(promptId: string, targetPosition: number): Promise<void> {
  await mutatePrompt(promptId, (prompts, index) => {
    const target = Math.max(0, Math.min(prompts.length - 1, targetPosition - 1));
    if (target === index) return false;
    const [item] = prompts.splice(index, 1);
    prompts.splice(target, 0, item);
    return true;
  });
}

/** 列出可作为「移动」目标的其他预设名 */
export function getMovablePresetNames(): string[] {
  const loaded = getLoadedPresetName();
  return getPresetNames().filter(name => name !== loaded && name !== 'in_use');
}

/** 将条目移动到另一个预设：目标预设追加副本，当前预设移除原条目 */
export async function moveToPreset(promptId: string, targetPresetName: string): Promise<void> {
  const source = findPrompt(promptId);
  if (!source || isNativePrompt(source)) return;
  const target = getPreset(targetPresetName);
  if (target.prompts.some(prompt => prompt.id === source.id)) return;
  const moved: PresetPrompt = {
    ...structuredClone(source),
    id: `pm_${uuidv4()}`,
  };
  await updatePresetWith(
    targetPresetName,
    preset => {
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
