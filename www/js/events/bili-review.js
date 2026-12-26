import { searchBangumi } from '../api.js';
import { mainEpisodeCount } from '../core.js';
import { showDialog } from '../dialog.js';
import { enrichImportedAnime } from '../import-enrichment.js';
import { escHtml as h } from '../utils.js';

// 自动和手动匹配的结果一起暂存，关闭弹窗则整批取消。
export function reviewBiliMatches(result) {
    const pending = result.skipped.filter(entry => entry.record);
    return new Promise(resolve => {
        const {overlay,close} = showDialog('核对未匹配番剧', `
            <p data-count></p>
            <p class="settings-hint">选择作品后可修改关键词搜索。未选择的作品会跳过，返回将取消整批导入。</p>
            <label class="beta-field">待处理作品
                <select class="form-input" data-pending></select>
            </label>
            <p class="settings-hint" data-bili-info></p>
            <form class="beta-row" data-search>
                <input class="form-input" aria-label="搜索 Bangumi" required maxlength="300">
                <button class="btn btn-secondary">搜索</button>
            </form>
            <p role="status"></p>
            <div class="match-results"></div>
            <div class="beta-row">
                <button class="btn btn-secondary" data-skip>跳过这部</button>
                <button class="btn btn-primary" data-finish></button>
            </div>`, () => resolve(false));
        const get = selector => overlay.querySelector(selector);
        const select = get('[data-pending]');
        const input = get('input');
        const notice = get('[role=status]');
        const results = get('.match-results');
        const finish = get('[data-finish]');
        const current = () => pending[select.selectedIndex];
        function reset() {
            const record = current()?.record;
            input.value = record?.title || '';
            get('[data-bili-info]').textContent = record
                ? ['B 站：' + record.title,record.airDate,record.totalEpisodes && record.totalEpisodes + ' 集'].filter(Boolean).join(' · ')
                : '';
            results.replaceChildren();
            notice.textContent = '';
        }
        function refresh(index = 0) {
            select.innerHTML = pending.map(entry => `<option>${h(entry.title)} · ${h(entry.reason)}</option>`).join('');
            select.selectedIndex = Math.min(index, pending.length - 1);
            get('[data-count]').textContent = `已匹配 ${result.matched.length} 部 · 待处理 ${pending.length} 部`;
            finish.textContent = result.matched.length ? `导入已匹配的 ${result.matched.length} 部` : '结束，不导入';
            get('[data-skip]').hidden = get('.beta-field').hidden = !pending.length;
            get('form').style.display = pending.length ? '' : 'none';
            reset();
        }
        function advance() {
            const i = select.selectedIndex;
            pending.splice(i,1);
            refresh(i);
        }
        async function run(message, action) {
            const controls = overlay.querySelectorAll('input,select,button:not([data-dismiss])');
            controls.forEach(el => { el.disabled = true; });
            notice.textContent = message;
            try { await action(); }
            catch { notice.textContent = '读取失败，请重试或跳过。'; }
            finally { controls.forEach(el => { el.disabled = false; }); }
        }
        select.onchange = reset;
        input.oninput = () => { results.replaceChildren(); notice.textContent = ''; };
        get('[data-skip]').onclick = advance;
        finish.onclick = () => { resolve(result.matched.length > 0); close(); };
        get('form').onsubmit = event => {
            event.preventDefault();
            if (!current() || !input.value.trim()) return;
            return run('正在搜索…',async () => {
                results.replaceChildren();
                const matches = await searchBangumi(input.value.trim());
                if (!overlay.isConnected) return;
                notice.textContent = matches.length ? '核对首播日和集数，点击对应条目。' : '没有结果，请尝试其他译名。';
                for (const item of matches) {
                    const button = document.createElement('button');
                    button.className = 'hub-rank';
                    button.dataset.subject = item.id;
                    const eps = mainEpisodeCount(item);
                    button.innerHTML = `<span>${h(item.name_cn || item.name)}<small>${h(item.name_cn ? item.name : '')}</small></span>
                        <small>${h(item.date || '日期未知')}<br>${eps ? eps + ' 集' : '集数未知'} · #${h(item.id)}</small>`;
                    button.onclick = () => run('正在读取条目资料…',async () => {
                        const entry = current();
                        const record = await enrichImportedAnime({...entry.record,bgmId:String(item.id)}, {
                            bili:true, cancelled:() => !overlay.isConnected,
                        });
                        if (!overlay.isConnected) return;
                        if (!record) throw new Error();
                        if (result.matched.some(a => a.bgmId === record.bgmId)) {
                            notice.textContent = '该条目已经匹配，请选择其他作品或跳过。';
                            return;
                        }
                        result.matched.push(record);
                        result.skipped = result.skipped.filter(row => row !== entry);
                        advance();
                    });
                    results.append(button);
                }
            });
        };
        refresh();
    });
}
