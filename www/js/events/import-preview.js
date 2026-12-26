import { reviewBiliMatches } from './bili-review.js';
import { enrichImportedAnimeList } from '../import-enrichment.js';
import { showDialog } from '../dialog.js';
import { escHtml as h, showToast } from '../utils.js';

export function skippedTitles(skipped) {
    if (!skipped.length) return '';
    return `<details class="import-skipped"><summary>跳过 ${skipped.length} 部，查看原因</summary>
        <div class="bili-scroll">${skipped.map(({title,reason}) => `<p>${h(title)} · ${h(reason)}</p>`).join('')}</div>
    </details>`;
}

export async function prepareImport(records, bili = false) {
    if (!records.length) { showToast('没有可导入的番剧'); return null; }
    const owner = localStorage.getItem('anima-library-owner');
    const {overlay,close} = showDialog('匹配 Bangumi 并获取资料', `
        <progress max="${records.length}" value="0" style="width:100%"></progress>
        <p role="status">正在匹配 0 / ${records.length}</p>
        <p class="settings-hint">全部处理完成后才会写入番剧库。点击返回可取消。</p>`);
    const counter = overlay.querySelector('[role=status]');
    const bar = overlay.querySelector('progress');
    try {
        const result = await enrichImportedAnimeList(records,{
            bili, cancelled:() => !overlay.isConnected,
            onProgress(done,total) {
                counter.textContent = `已处理 ${done} / ${total} 部`;
                bar.value = done;
            },
        });
        if (!result) return null;
        close();
        if (bili && result.skipped.some(entry => entry.record)) {
            if (!await reviewBiliMatches(result)) return null;
        }
        if (owner !== localStorage.getItem('anima-library-owner')) {
            showToast('账号已切换，已取消导入');
            return null;
        }
        if (!result.matched.length) {
            showDialog('没有可导入的番剧','<p>番剧库未修改。请检查名称和网络后重试。</p>' + skippedTitles(result.skipped));
            return null;
        }
        return result;
    } catch (error) {
        close();
        showToast(error.message || '匹配失败，未导入番剧');
        return null;
    }
}
