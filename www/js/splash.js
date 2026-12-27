import { Capacitor } from '@capacitor/core';
import { fetchBangumiImageBlob, getBangumiSubject } from './api.js';
import { imageStoreRequest, resolveLibraryThumbnail } from './library-cache.js';
import { state } from './store.js';
import { matchesSearch } from './identity.js';
import { showDialog } from './dialog.js';
import { showToast } from './utils.js';

const key = 'splash:custom';
const pc = new URL('../start-pc.jpeg', import.meta.url).href;
const android = new URL('../start-android.jpeg', import.meta.url).href;

export function defaultSplash(platform = Capacitor.getPlatform(), portrait = window.innerHeight > window.innerWidth) {
    return platform === 'android' || (platform === 'web' && !window.animaListDesktop && portrait) ? android : pc;
}

// Store one independent snapshot so opening the app never needs a network request.
async function savedSplash() {
    const saved = await imageStoreRequest('readonly', store => store.get(key)).catch(() => null);
    return saved?.blob instanceof Blob ? saved : null;
}

async function saveSplash(value) {
    if (!globalThis.indexedDB) throw new Error('本机存储不可用');
    await imageStoreRequest('readwrite', store => value ? store.put({...value,url:key}) : store.delete(key));
}

function paint(frame, value) {
    const source = value ? URL.createObjectURL(value.blob) : defaultSplash();
    const img = document.createElement('img');
    img.alt = '';
    img.src = source;
    const fill = img.cloneNode();
    fill.className = 'splash-fill';
    frame.classList.toggle('is-default', !value);
    frame.replaceChildren(fill,img);
    if (value) img.onerror = () => {
        URL.revokeObjectURL(source);
        if (img.isConnected) paint(frame,null);
    };
    return () => { if (value) URL.revokeObjectURL(source); };
}

export async function displayStartup(frame) {
    const saved = await savedSplash();
    if (!frame?.isConnected) return;
    const release = paint(frame,saved);
    if (saved) window.setTimeout(release,6000);
}

async function preparePicture(blob) {
    if (!/^image\/(jpeg|png|webp)$/i.test(blob.type) || !blob.size || blob.size > 15 * 1024 * 1024) {
        throw new Error('请选择 15 MB 以内的 JPG、PNG 或 WebP 图片');
    }
    const bitmap = await createImageBitmap(blob).catch(() => null);
    if (!bitmap) throw new Error('无法读取图片，请换一张');
    try {
        const scale = Math.min(1, 2560 / Math.max(bitmap.width,bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1,Math.round(bitmap.width*scale));
        canvas.height = Math.max(1,Math.round(bitmap.height*scale));
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
        const image = await new Promise(resolve => canvas.toBlob(resolve,'image/webp',.92));
        if (!image) throw new Error('图片处理失败');
        return image;
    } finally { bitmap.close(); }
}

async function coverFor(anime) {
    const fallback = async () => {
        const local = await resolveLibraryThumbnail(anime);
        return local && (await fetch(local)).blob();
    };
    try {
        if (navigator.onLine === false) return await fallback();
        let url = anime.metadata?.coverUrl;
        if (!url && anime.bgmId) {
            const images = (await getBangumiSubject(anime.bgmId))?.images;
            url = images?.large || images?.common || images?.medium;
        }
        url ||= anime.metadata?.thumbnailUrl;
        if (url) return await fetchBangumiImageBlob(url);
    } catch { /* Try the offline thumbnail below. */ }
    return fallback();
}

export function openSplashSettings() {
    let release;
    let draft;
    let revision = 0;
    const {overlay,close} = showDialog('自定义开屏', `
        <div class="splash-editor">
            <div class="splash-frame"></div>
            <p role="status" aria-live="polite">读取开屏中…</p>
            <div class="beta-row">
                <button class="btn btn-secondary" data-library>选择番剧</button>
                <button class="btn btn-secondary" data-upload>上传图片</button>
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden>
            </div>
            <div data-picker hidden>
                <input class="form-input" type="search" placeholder="搜索番剧库" aria-label="搜索番剧库">
                <select class="form-input" aria-label="选择番剧封面" size="4"></select>
                <p class="settings-hint" data-empty></p>
            </div>
            <p class="settings-hint">支持 JPG、PNG、WebP，最大 15 MB。开屏仅保存在本机，下次启动生效。</p>
            <div class="beta-row splash-footer">
                <button class="btn btn-secondary" data-reset>恢复默认</button>
                <button class="btn btn-primary" data-save disabled>保存开屏</button>
            </div>
        </div>`, () => { revision++; release?.(); });
    const get = s => overlay.querySelector(s);
    const frame = get('.splash-frame');
    frame.classList.toggle('portrait',defaultSplash() === android);
    const status = get('[role=status]');
    const file = get('[type=file]');
    const picker = get('[data-picker]');
    const search = get('[type=search]');
    const list = get('select');
    const save = get('[data-save]');
    async function preview(load,initial = false) {
        const token = ++revision;
        save.disabled = true;
        status.textContent = '正在读取图片…';
        try {
            const next = await load();
            if (token !== revision) return;
            release?.();
            draft = next;
            release = paint(frame,draft);
            status.textContent = draft?.label || '默认开屏';
            save.disabled = initial;
        } catch (error) {
            if (token === revision) status.textContent = error.message || '图片读取失败';
        }
    }
    void preview(savedSplash,true);
    get('[data-reset]').onclick = () => {
        picker.hidden = true;
        return preview(() => null);
    };
    get('[data-upload]').onclick = () => file.click();
    file.onchange = () => {
        const chosen = file.files[0];
        file.value = '';
        if (!chosen) return;
        picker.hidden = true;
        return preview(async () => ({label:'自定义图片',blob:await preparePicture(chosen)}));
    };
    function filter() {
        const query = search.value.trim().toLowerCase();
        const items = state.animeList.filter(item => !query || matchesSearch(item,query));
        list.replaceChildren(...items.map(item => new window.Option(item.title,item.id)));
        list.selectedIndex = -1;
        list.hidden = !items.length;
        get('[data-empty]').textContent = items.length ? '' : state.animeList.length ? '没有匹配的作品' : '番剧库为空，请先添加番剧或上传图片';
    }
    get('[data-library]').onclick = () => {
        picker.hidden = !picker.hidden;
        if (!picker.hidden) filter();
    };
    search.oninput = filter;
    list.onchange = () => {
        const anime = state.animeList.find(item => item.id === list.value);
        if (!anime) return;
        return preview(async () => {
            const blob = await coverFor(anime).catch(() => null);
            if (!blob) throw new Error('暂无可用封面，请联网更新资料或选择其他作品');
            return {label:'《' + anime.title + '》',blob:await preparePicture(blob)};
        });
    };
    save.onclick = async () => {
        const controls = overlay.querySelectorAll('button,input,select');
        controls.forEach(el => { el.disabled = true; });
        try {
            await saveSplash(draft);
            close();
            showToast(draft ? '已保存，下次启动生效' : '已恢复默认开屏');
        } catch {
            controls.forEach(el => { el.disabled = false; });
            status.textContent = '保存失败，请检查本机存储空间后重试';
        }
    };
}
