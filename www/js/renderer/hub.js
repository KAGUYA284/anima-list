import { state } from '../store.js';
import { STATUS_CONFIG } from '../constants.js';
import { dayKey, broadcast, PICK_SCOPES, pickPool, todayCategory } from '../broadcast.js';
import { calendarStats, watchLog, ranking, rounds } from '../archive.js';
import { escHtml as h, safeImageUrl } from '../utils.js';
import { getAnimeGroup } from '../grouping.js';

const tabs = {list:'番剧库',today:'今日',archive:'观看档案',stats:'统计'};
export function navigation() {
    return `<nav class="hub-nav">${Object.entries(tabs).map(([key, name]) => `<button data-hub="${key}" aria-current="${state.currentPage === key ? 'page' : 'false'}">${name}</button>`).join('')}</nav>`;
}
function select(key, title, values) {
    return `<select class="form-input" aria-label="${title}" data-facet="${key}"><option value="">${title}</option>${[...new Set(values.filter(Boolean))].map(v => `<option value="${h(v)}" ${state.facets?.[key] === v ? 'selected' : ''}>${h(v)}</option>`).join('')}</select>`;
}
export function facets() {
    const all = state.animeList;
    const active = Object.values(state.facets || {}).filter(Boolean).length;
    return `<details class="hub-facets" ${active ? 'open' : ''}><summary>筛选与收藏 ${active ? ' · ' + active : ''}</summary>
        <div class="beta-row">${select('tag','全部标签',all.flatMap(x => x.tags || []))}
        ${select('folder','全部收藏夹',all.flatMap(x => x.folders || []))}
        ${select('year','所有年份',all.map(a => getAnimeGroup(a).year).sort().reverse())}
        ${select('quarter','全部季度',['春','夏','秋','冬'])}
        ${select('min','最低星级',['5','4','3','2','1'])}
        <button class="btn btn-secondary" id="clearFacets">重置</button></div></details>`;
}

function card(item, text, plus = true) {
    const url = safeImageUrl(item.metadata?.thumbnailUrl);
    return `<article class="hub-card">
        <button data-open="${h(item.id)}">${url ? `<img src="${h(url)}" alt="" loading="lazy">` : ''}
        <span><strong>${h(item.title)}</strong><small>${h(text)}</small></span></button>
        ${plus ? `<button class="btn btn-primary" data-advance="${h(item.id)}">+1</button>` : ''}</article>`;
}

function todayPage() {
    const now = new Date();
    const today = dayKey(now);
    const groups = { '已播待看':[], '即将放送':[], '继续补番':[], '本周休播':[], '已追平':[], '等待首播':[], '时间待定':[] };
    for (const a of state.animeList) {
        if (!['watching','want'].includes(a.status)) continue;
        const progress = '已看 ' + a.currentEpisode + '/' + (a.totalEpisodes || '?');
        if (a.type === 'binge') {
            const last = a.episodeNotes?.[a.currentEpisode]?.watchedAt;
            const plan = a.planDate ? (a.planDate <= today ? '计划已到 · ' : '计划 ') + a.planDate : last ? '上次 ' + dayKey(new Date(last)) : '尚未记录时间';
            groups['继续补番'].push(card(a, progress + ' · ' + plan));
            continue;
        }
        const info = broadcast(a, now);
        const next = info.unknown ? info.slot : info.next;
        const slot = next ? (dayKey(next) === today ? '今天' : dayKey(next)) + (a.updateTime ? ' ' + next.toTimeString().slice(0,5) : ' 时刻待定') : '';
        const key = todayCategory(info, now);
        const hint = [progress, info.aired !== null && '预计已播 ' + info.aired, info.behind && '落后 ' + info.behind + ' 集',
            next && slot + (info.unknown ? ' · 首播待定' : ' 第' + (info.aired+1) + '集')].filter(Boolean).join(' · ');
        groups[key].push(card(a, hint));
    }
    const week = Array.from({length:7},(_,index) => {
        const date = new Date(now);
        date.setDate(date.getDate()+index);
        const due = state.animeList.filter(a => (a.status === 'want' || a.status === 'watching') &&
            (a.type === 'binge' ? a.planDate === dayKey(date) : broadcast(a,date).slot));
        return {date,due};
    });
    const scope = state.pickScope || 'aired';
    const pool = pickPool(state.animeList, scope, now);
    const picked = pool.find(item => item.id === state.pickedId);
    const blocks = Object.entries(groups).filter(([,g]) => g.length);
    return `<div class="hub-lead"><b>${today} · 今日追番</b><p>${groups['已播待看'].length} 部待看　${groups['即将放送'].length} 部待播　${groups['继续补番'].length} 部补番</p></div>
        <section class="today-pick">
            <div class="beta-row"><label for="pickScope">抽取范围</label>
            <select id="pickScope">${Object.entries(PICK_SCOPES).map(([key, name]) =>
                `<option value="${key}" ${scope === key ? 'selected' : ''}>${name}</option>`).join('')}</select>
            <strong>${pool.length} 部</strong>
            <button class="btn btn-secondary" id="randomWatch" ${!pool.length || (picked && pool.length === 1) ? 'disabled' : ''}>${!pool.length ? '暂无候选' : !picked ? '随机抽一部' : pool.length > 1 ? '换一部' : '只有这一部'}</button></div>
            <div aria-live="polite">${picked ? card(picked, [picked.totalEpisodes ? '共 ' + picked.totalEpisodes + ' 集' : '', '查看详情 →'].filter(Boolean).join(' · '), false) : ''}</div>
        </section>
        <p class="settings-hint">按放送表估算。未公布时刻的按放送日计，深夜档按实际日期显示。</p>
        <details class="detail-section"><summary>未来七天 · 放送和补番计划</summary>
            ${week.map(({date,due})=>`<h2>${dayKey(date)} · ${due.length} 部</h2>${due.map(a=>card(a,a.type === 'binge' ? '补番计划' : a.updateTime || '时刻待定',false)).join('')}`).join('')}
        </details>
        ${blocks.map(([label,items]) => `<h2>${label} · ${items.length}</h2>${items.join('')}`).join('') || '暂无在看或想看的番剧。'}`;
}

export function archiveRows(log, filter) {
    const term = (filter.text || '').toLowerCase();
    const rows = log.filter(r => r.date && (!filter.day || r.date === filter.day)
        && (!filter.stars || r.rating === 5)
        && [r.item.title, r.item.titleJp, r.note, ...r.tags || []].some(s => String(s || '').toLowerCase().includes(term)));
    let month = '';
    const count = filter.count || 80;
    return `<p class="settings-hint">${rows.length} 条记录 · 只显示有观看时间的集数，按时间倒序</p>` + rows.slice(0,count).map(r => {
        const title = r.date.slice(0,7);
        const header = month === title ? '' : `<h2>${title}</h2>`;
        month = title;
        return header + card(r.item, [
            '第' + (r.index+1) + '轮 · 第' + r.ep + '集', r.watchedAt && new Date(r.watchedAt).toLocaleString('zh-CN'),
            '★'.repeat(r.rating || 0), r.tags?.join(' · '), r.note,
        ].filter(Boolean).join('  '), false);
    }).join('') + (rows.length > count ? '<button class="btn btn-secondary" id="moreLog">查看更多</button>' : '');
}

function archivePage() {
    const filter = state.logFilter || {};
    return `<div class="beta-row"><input class="form-input" id="logText" placeholder="搜索作品、集评或单集标签" value="${h(filter.text)}">
        <label><input type="checkbox" id="logStars" ${filter.stars?'checked':''}> 仅五星</label>
        <label>观看日 <input id="logDay" type="date" value="${h(filter.day)}"></label>
        <button id="clearLog" class="btn btn-secondary">重置</button></div><div id="logRows"></div>`;
}
function statsPage() {
    const list = state.animeList;
    const log = watchLog(list);
    const month = state.statsMonth || dayKey().slice(0,7);
    const { counts, longest, monthCount, stars, rating } = calendarStats(list, log, month);
    const first = new Date(month + '-01T00:00:00');
    const days = new Date(first.getFullYear(), first.getMonth()+1, 0).getDate();
    const metrics = {
        '收藏作品':list.length,'观看集数':log.length,'时长约 / 小时':(log.length*0.4).toFixed(1),'平均评分':rating,
        '五星单集':stars,'最长连续观看':longest + ' 天','追番 / 补番':list.filter(r=>r.type==='chasing').length + ' / ' + list.filter(r=>r.type==='binge').length,
    };
    for (const [k,v] of Object.entries(STATUS_CONFIG)) {
        const n = list.filter(a => a.status === k).length;
        metrics[v.label] = n + (['completed','dropped'].includes(k) && list.length ? ' · ' + Math.round(n*100/list.length) + '%' : '');
    }
    const quarters = new Map();
    for (const a of list.flatMap(rounds)) {
        const lastWatch = Object.entries(a.episodeNotes || {}).reduce((last,[ep,note]) =>
            Number(ep) <= a.currentEpisode && note.watchedAt > last ? note.watchedAt : last, '');
        const date = a.completedDate || (lastWatch ? dayKey(new Date(lastWatch)) : a.startDate);
        if (!date || !a.rating) continue;
        const key = date.slice(0,4) + ' · ' + '冬春夏秋'[Math.floor((Number(date.slice(5,7))-1)/3)];
        const bucket = quarters.get(key) || [];
        bucket.push(a.rating);
        quarters.set(key,bucket);
    }
    const best = [...quarters].map(([k,v])=>[k,v.reduce((a,b)=>a+b,0)/v.length]).sort((a,b)=>b[1]-a[1])[0];
    return `<div class="hub-metrics">${Object.entries(metrics).map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
        <p class="settings-hint">每集约 24 分钟，含重看。未记录时间的集数计入总数。</p>
        <section class="detail-section"><div class="beta-row"><input type="month" id="statsMonth" value="${month}"></div>
        <h2>${month} · ${monthCount} 集</h2>
        <div class="hub-calendar">${[...'一二三四五六日'].map(d=>`<small>${d}</small>`).join('')}
        ${'<span></span>'.repeat((first.getDay()+6)%7)}
        ${Array.from({length: days},(_,i)=>{
            const key = month+'-'+String(i+1).padStart(2,'0');
            const n = counts.get(key) || 0;
            return `<button data-calendar="${key}" class="heat-${Math.min(4,n)}" ${n?'':'disabled'}>${i+1}<small>${n ? n + '集' : ''}</small></button>`;
        }).join('')}</div><p class="settings-hint">按观看日期统计，点击有颜色的日期查看集评。</p>
        ${best ? `<p>最高均分季度 · ${best[0]}　${best[1].toFixed(2)} ★</p>` : ''}</section>
        ${state.settings.showAnimeDetails ? [['animationStudio','制作公司'],['director','导演'],['actors','声优'],['animationStudio','制作公司均分',true]].map(([key,title,avg])=>{
            const rankingRows = ranking(list,key,avg);
            return `<section class="detail-section"><h2>${title}</h2>${rankingRows.slice(0,10).map(r=>`<button class="hub-rank" data-credit="${key}" data-name="${h(r.name)}">${h(r.name)}<strong>${avg?r.score.toFixed(2)+' ★':r.count+' 部'}</strong></button>`).join('') || '暂无资料，打开详情或更新资料后统计。'}</section>`;
        }).join('') : ''}`;
}

export function renderHub() {
    return `<header class="header"><div class="header-content"><span class="header-title">Anima List</span>
        <div class="beta-row"><button class="btn btn-secondary" data-hub="settings">设置</button><button class="btn btn-primary" data-hub="add">＋ 添加</button></div>
        </div></header>${navigation()}<main class="main-content hub-page">
        ${state.currentPage === 'today' ? todayPage() : state.currentPage === 'archive' ? archivePage() : statsPage()}</main>`;
}
