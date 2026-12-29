import { compare as t } from 'https://testingcf.jsdelivr.net/npm/compare-versions@6.1.1/+esm';
import 'https://testingcf.jsdelivr.net/npm/json5@2.2.3/+esm';
import 'https://testingcf.jsdelivr.net/npm/jsonrepair@3.15.0/+esm';
import 'https://testingcf.jsdelivr.net/npm/zod/v4/core/+esm';

function getIdentifier(el) {
    return el.closest('.completion_prompt_manager_prompt').attr('data-pm-identifier');
}

function rebuildControls() {
    observer.disconnect();

    const prompts = $('.completion_prompt_manager_prompt:has(.fa-asterisk), .completion_prompt_manager_prompt:has(.fa-syringe), .completion_prompt_manager_prompt:has(.fa-square-poll-horizo​​ntal)');
    const controls = prompts.find('.prompt_manager_prompt_controls');

    prompts.find('.prompt_manager_prompt_tokens').css('pointer-events', 'none');
    controls.find('span[title="Remove"], span[title="copy"], span[title="delete"]').remove();

    // 复制按钮（先添加，prepend 后会被挤到右边）
    controls.prepend(
        $('<span title="copy" class="prompt-manager-copy-action fa-solid fa-copy fa-xs"></span>')
            .on('click', async function () {
                if (!await SillyTavern.callGenericPopup('确定要复制此条目吗？', SillyTavern.POPUP_TYPE.CONFIRM)) return;
                const id = getIdentifier($(this));
                await updatePresetWith('in_use', preset => {
                    const idx = preset.prompts.findIndex(p => p.id === id);
                    if (idx === -1) return preset;
                    preset.prompts.splice(idx + 1, 0, preset.prompts[idx]);
                    return preset;
                }, { render: 'immediate' });
            })
    );

    // 删除按钮（后添加，prepend 后出现在最左边）
    controls.prepend(
        $('<span title="delete" class="prompt-manager-remove-action warning fa-solid fa-trash fa-xs"></span>')
            .on('click', async function () {
                if (!await SillyTavern.callGenericPopup('确定要永久删除此条目吗？', SillyTavern.POPUP_TYPE.CONFIRM)) return;
                const id = getIdentifier($(this));
                await updatePresetWith('in_use', preset => {
                    const idx = preset.prompts.findIndex(p => p.id === id);
                    if (idx === -1) return preset;
                    preset.prompts.splice(idx, 1);
                    return preset;
                }, { render: 'immediate' });
            })
    );

    observer.observe($('#completion_prompt_manager')[0], { childList: true, subtree: true });
}

const debouncedRebuild = _.debounce(rebuildControls, 500);
const observer = new MutationObserver(debouncedRebuild);

$(function () {
    (async function checkVersion(required, name) {
        if (t(await getTavernHelperVersion(), required, '<')) {
            toastr.error(`'${name}' 需要酒馆助手版本 >= '${required}'`, '版本不兼容');
        }
    })('3.4.4', '预设国内更多按钮');

    (async function loadReadme(url) {
        const resp = await fetch(url);
        if (!resp.ok) return false;
        const text = await resp.text();
        replaceScriptInfo(text);
    })('https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/src/酒馆助手/预设更多按钮/README.md');

    rebuildControls();
});

$(window).on('pagehide', function () {
    replacePreset('in_use', getPreset('in_use'));
    observer.disconnect();
});