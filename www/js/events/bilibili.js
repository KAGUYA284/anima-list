import { parseBiliJson, readBiliFollows, uniqueBiliRecords } from '../bilibili.js';
import { STATUS_CONFIG } from '../constants.js';
import { prepareImport, skippedTitles } from './import-preview.js';
import { mergeImport } from '../grouping.js';
import { showDialog } from '../dialog.js';
import { replaceAnimeList, state } from '../store.js';
import { escHtml as h, showToast } from '../utils.js';

function groupPreview(records, status) {
    const group = records.filter(item => item.status === status);
    if (!group.length) return '';
    return `<section class="bili-group">
        <label><input type="checkbox" data-group checked> ${STATUS_CONFIG[status].label} · ${group.length} 部</label>
        ${group.map(item => `<label>
            <input type="checkbox" data-record="${h(item.id)}" checked>
            <span>${h(item.title)}</span>
            <small>${item.status === 'watching' && !item.currentEpisode ? '进度未知' : item.status === 'completed' && !item.totalEpisodes ? '已看完' : item.currentEpisode + '/' + (item.totalEpisodes || '?') + ' 集'}</small>
        </label>`).join('')}
    </section>`;
}

export function openBiliImport() {
    const { overlay, close } = showDialog('从哔哩哔哩导入', `
        <p>读取公开的追番及影视中的动画。无需登录，不保存 UID。</p>
        <form class="beta-row" data-bili-form>
            <input class="form-input" required aria-label="UID 或个人空间链接" placeholder="数字、UID：数字或空间链接" autocomplete="off">
            <button class="btn btn-primary">读取列表</button>
        </form>
        <details class="bili-paste">
            <summary>已有追番列表 JSON？</summary>
            <p>粘贴哔哩哔哩追番接口返回的单页 JSON，或带有 follow_status 的番剧数组。</p>
            <textarea rows="3" class="form-input" aria-label="追番列表 JSON"></textarea>
            <button class="btn btn-secondary" data-parse>读取 JSON</button>
        </details>
        <p role="status" aria-live="polite"></p>
        <div class="bili-preview"></div>`);
    const get = selector => overlay.querySelector(selector);
    const form = get('form');
    const preview = get('.bili-preview');
    const notice = get('[role="status"]');
    const json = get('textarea');
    const clear = () => { preview.replaceChildren(); notice.textContent = ''; };
    form.oninput = json.oninput = clear;
    async function read(paste) {
        clear();
        const controls = [...form.elements, json, get('[data-parse]')];
        for (const el of controls) el.disabled = true;
        try {
            const records = paste ? parseBiliJson(json.value) : await readBiliFollows(form.querySelector('input').value, {
                cancelled: () => !overlay.isConnected,
                progress:(kind, n) => { notice.textContent = `正在读取${kind === 1 ? '追番' : '影视动画'} · 第 ${n} 页…`; },
            });
            if (!overlay.isConnected) return;
            get('details').open = false;
            const rows = uniqueBiliRecords(records, state.animeList);
            notice.textContent = records.length ? `共 ${records.length} 部，跳过本地已有 ${records.length-rows.length} 部。${rows.length ? '先按媒体编号和原名匹配 Bangumi，未匹配的可手动选择。' : '没有新番剧可添加。'}` : '未找到可导入的追番记录。';
            if (rows.length) showPreview(rows);
        } catch (error) {
            notice.textContent = error instanceof SyntaxError ? 'JSON 格式错误，请检查粘贴内容。' : error.message;
        } finally {
            for (const el of controls) el.disabled = false;
        }
    }
    form.onsubmit = e => { e.preventDefault(); return read(false); };
    get('[data-parse]').onclick = () => read(true);
    form.querySelector('input').focus();

    function showPreview(rows) {
        preview.innerHTML = `<div class="bili-scroll">${['want','watching','completed'].map(s => groupPreview(rows,s)).join('')}</div>
            <div class="beta-row"><button class="btn btn-secondary" data-dismiss>取消</button>
            <button class="btn btn-primary" data-apply></button></div>`;
        const apply = get('[data-apply]');
        const selected = () => new Set([...preview.querySelectorAll('[data-record]:checked')].map(input => input.dataset.record));
        function update() {
            const size = selected().size;
            apply.disabled = !size;
            apply.textContent = '确认导入 ' + size + ' 部';
        }
        preview.onchange = e => {
            const group = e.target.closest('section');
            const all = group.querySelector('[data-group]');
            const inputs = [...group.querySelectorAll('[data-record]')];
            if (e.target === all) inputs.forEach(el => { el.checked = all.checked; });
            all.checked = inputs.every(el => el.checked);
            all.indeterminate = !all.checked && inputs.some(el => el.checked);
            update();
        };
        update();
        apply.onclick = async () => {
            const ids = selected();
            const chosen = uniqueBiliRecords(rows.filter(row => ids.has(row.id)), state.animeList);
            if (!chosen.length) { clear(); notice.textContent = '所选番剧均已存在。'; return; }
            close();
            const result = await prepareImport(chosen,true);
            if (!result) return;
            const { merged, addedCount } = mergeImport(state.animeList,result.matched,'only-new');
            const skipped = [...result.skipped];
            const additions = new Set(merged.slice(state.animeList.length).map(row => row.bgmId));
            for (const row of result.matched) {
                if (!additions.has(row.bgmId)) skipped.push({title:row.title,reason:'番剧库已有该条目'});
            }
            if (addedCount && !replaceAnimeList(merged, {backupReason:'从哔哩哔哩导入前'})) {
                showToast('备份或保存失败，请检查本地存储空间。');
                return;
            }
            if (skipped.length) showDialog(`已导入 ${addedCount} 部番剧`, skippedTitles(skipped));
            else showToast(`已导入并保存 ${addedCount} 部番剧`);
        };
    }
}
