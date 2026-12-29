// 最小脚本入口：src/demo/index.ts -> dist/demo/index.js
// 加载/卸载时机用 jQuery，不要用 DOMContentLoaded（iframe 动态加载时不触发）

function init() {
  console.info('[demo] 酒馆助手脚本已加载');
  toastr.success('酒馆助手脚本已加载', 'demo');
}

$(() => {
  errorCatched(init)();
});

$(window).on('pagehide', () => {
  console.info('[demo] 酒馆助手脚本已卸载');
});
