import { getBangumiPersons } from './api.js';
import { STATUS_CONFIG } from './constants.js';
import { escHtml as h } from './utils.js';
import { state, setState } from './store.js';
import { showDialog } from './dialog.js';

export function studios(value) {
    return [...new Set(String(value || '').split(/[、，,／/;；\n×]|\s+[xX&＋+]\s+/).map(s => s.trim()).filter(Boolean))];
}

export function creditLink(key, name, personId = '') {
    if (!name?.trim()) return '';
    return `<button class="credit-link" data-credit="${key}" data-name="${h(name.trim())}" data-person-id="${/^\d+$/.test(personId) ? personId : ''}">${h(name)}</button>`;
}

export function openCredit({ credit, name, personId }) {
    if (!state.settings.showAnimeDetails || !name) return;
    const actor = credit === 'actors';
    const label = actor ? '声优' : credit === 'director' ? '导演' : '制作公司';
    const works = state.animeList.filter(item => {
        const names = actor ? item.metadata?.actors || [] : studios(item.metadata?.staff?.[credit]);
        return names.some(value => value.trim() === name);
    }).sort((a,b) => (b.airDate || '').localeCompare(a.airDate || ''));
    const direct = actor && /^\d+$/.test(personId);
    const path = direct ? 'person/' + personId : 'mono_search/' + encodeURIComponent(name) + '?cat=prsn';
    const { overlay, close } = showDialog(label + ' · ' + name, `
        <a class="credit-link" href="https://bgm.tv/${h(path)}" target="_blank" rel="noopener noreferrer">${direct ? '查看 Bangumi 人物资料' : '在 Bangumi 搜索' + label} ↗</a>
        <p>本地参与作品 · ${works.length} 部</p>
        ${works.map(item => `<button class="hub-rank" data-work="${h(item.id)}">${h(item.title)}
            <small>${STATUS_CONFIG[item.status].label}${item.rating ? ' · ' + item.rating + ' ★' : ''}</small></button>`).join('')}
        <p class="settings-hint">按番剧库已保存的资料匹配，可在设置中更新番剧信息。</p>`);
    if (credit === 'animationStudio') {
        const source = works.find(item => item.id === state.currentAnimeId && item.bgmId) || works.find(item => item.bgmId);
        if (source) {
            const normalize = s => s.normalize('NFKC').replace(/\s/g,'').toLowerCase();
            getBangumiPersons(source.bgmId).then(people => {
                const ids = new Set(people.filter(person =>
                    ['动画制作','動畫製作','アニメーション制作'].includes(person.relation)
                    && /^\d+$/.test(person.id) && normalize(person.name || '') === normalize(name)
                ).map(person => String(person.id)));
                if (!overlay.isConnected || ids.size !== 1) return;
                const link = overlay.querySelector('a');
                link.href = 'https://bgm.tv/person/' + [...ids][0];
                link.textContent = '查看 Bangumi 制作公司资料 ↗';
            }).catch(() => { /* 仍可按名称搜索 */ });
        }
    }
    overlay.addEventListener('click', e => {
        const id = e.target.closest('[data-work]')?.dataset.work;
        if (!id) return;
        close();
        if (state.currentPage === 'detail' && state.currentAnimeId === id) return;
        setState({currentPage:'detail', currentAnimeId:id, returnPage:state.currentPage === 'detail' ? state.returnPage : state.currentPage});
    });
}
