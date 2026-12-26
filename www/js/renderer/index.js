// ============================================================
// 渲染层 · 聚合入口与主分发器 - Anime Tracker
// ============================================================

import { renderHub } from './hub.js';
import { attachHub } from '../events/hub.js';
import { attachIoModals } from '../events/io.js';
import { syncYucSchedules } from '../events/list.js';
import { getCurrentAnime, state } from '../store.js';
import { hydrateBangumiImages } from '../api.js';
import { attachDetailEvents, attachFormEvents, attachListEvents, attachSettingsEvents, attachYucEvents } from '../events/index.js';
import { renderListPage } from './list.js';
import { renderDetailPage } from './detail.js';
import { renderFormPage } from './form.js';
import { renderSettingsPage } from './settings.js';
import { renderYucPage } from './yuc.js';

// 保持对外公共 API：渲染层子模块的可复用导出集中于此再导出。
export { loadListCovers } from './list.js';
export { updateFormRatingUI, updateFormStatusUI, updateFormTypeUI } from './form.js';
export { showReminder } from './reminder.js';

const positions = new WeakMap();

function cardTop(app, id) {
    const card = Array.from(app.querySelectorAll('.anime-card[data-id]')).find(el => el.dataset.id === id);
    if (card && !card.closest('.collapsible-content.collapsed')) return card.getBoundingClientRect().top;
}

// 在替换 DOM 前记住入口；在详情里切换系列或声优作品时仍返回最初的卡片。
function prepareScroll(app) {
    const root = document.scrollingElement || document.documentElement;
    const { currentPage: page, currentAnimeId: id } = state;
    const previous = positions.get(app) || {};
    let origin = previous.origin;
    let restore;
    if (page === 'detail') {
        if (previous.page !== 'detail') {
            origin = { page: previous.page, id, scroll: root.scrollTop,
                top: previous.page === 'list' ? cardTop(app, id) : undefined };
        }
        if (previous.page !== 'detail' || previous.id !== id) {
            restore = () => { root.scrollTop = 0; };
        }
    } else if (page !== 'edit') {
        const saved = origin;
        origin = null;
        if (saved && page === saved.page) {
            restore = () => {
                const top = saved.top == null ? undefined : cardTop(app, saved.id);
                root.scrollTop = top == null ? saved.scroll : Math.max(0, root.scrollTop + top - saved.top);
            };
        }
    }
    positions.set(app, {page, id, origin});
    return restore;
}

/** 主渲染分发器：根据当前页面状态渲染对应视图 */
export function render() {
    // 应用深色模式
    if (state.settings.darkMode) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }

    const app = document.getElementById('app');

    const restoreScroll = prepareScroll(app);
    app.onclick = null;
    attachIoModals();
    switch (state.currentPage) {
        case 'today':
        case 'archive':
        case 'stats':
            app.innerHTML = renderHub();
            attachHub();
            if (state.currentPage === 'today') void syncYucSchedules();
            break;
        case 'list':
            app.innerHTML = renderListPage();
            attachListEvents();
            attachHub();
            break;
        case 'detail':
            app.innerHTML = renderDetailPage();
            attachDetailEvents();
            break;
        case 'add':
            app.innerHTML = renderFormPage(null);
            attachFormEvents(null);
            break;
        case 'edit':
            const anime = getCurrentAnime();
            if (!anime) {
                window.location.hash = '';
                app.innerHTML = renderListPage();
                attachListEvents();
                break;
            }
            app.innerHTML = renderFormPage(anime);
            attachFormEvents(anime);
            break;
        case 'settings':
            app.innerHTML = renderSettingsPage();
            attachSettingsEvents();
            break;
        case 'yucSchedule':
            app.innerHTML = renderYucPage();
            attachYucEvents();
            break;
    }
    hydrateBangumiImages(app);
    restoreScroll?.();
}
