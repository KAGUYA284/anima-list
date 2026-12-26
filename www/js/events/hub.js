import { pickPool } from '../broadcast.js';
import { openCredit } from '../credits.js';
import { getAnimeById, setState, state, updateAnime } from '../store.js';
import { changeProgress } from '../core.js';
import { archiveRows } from '../renderer/hub.js';
import { watchLog } from '../archive.js';
import { showToast } from '../utils.js';

export function attachHub() {
    const root = document.getElementById('app');
    const el = id => document.getElementById(id);
    const log = el('logRows') ? watchLog(state.animeList) : [];
    const refresh = () => { el('logRows').innerHTML = archiveRows(log,state.logFilter || {}); };
    if (el('logRows')) {
        refresh();
        const change = () => {
            state.logFilter = {text:el('logText').value, stars:el('logStars').checked, day:el('logDay').value};
            refresh();
        };
        for (const id of ['logText','logStars','logDay']) el(id).oninput = change;
    }
    if (el('statsMonth')) {
        el('statsMonth').onchange = e => setState({statsMonth:e.target.value});
    }
    root.querySelectorAll('[data-facet]').forEach(input => {
        input.onchange = () => setState({facets:{...state.facets,[input.dataset.facet]:input.value}});
    });
    if (el('pickScope')) el('pickScope').onchange = e => setState({pickScope:e.target.value, pickedId:null});
    root.onclick = e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const d = btn.dataset;
        if (d.hub) setState({currentPage:d.hub,currentAnimeId:null});
        if (d.calendar) setState({currentPage:'archive',logFilter:{day:d.calendar}});
        if (d.credit) openCredit(d);
        if (btn.id === 'clearLog') setState({logFilter:{}});
        if (btn.id === 'moreLog') {
            state.logFilter = {...state.logFilter,count:(state.logFilter?.count || 80)+80};
            refresh();
        }
        if (btn.id === 'clearFacets') setState({facets:{},filter:'all',searchQuery:''});
        if (btn.id === 'randomWatch') {
            const pool = pickPool(state.animeList, state.pickScope).filter(a => a.id !== state.pickedId);
            if (!pool.length) return showToast('当前范围没有其他候选番剧');
            setState({pickedId:pool[Math.floor(Math.random() * pool.length)].id});
        }
        if (d.open) setState({returnPage:state.currentPage,currentPage:'detail',currentAnimeId:d.open});
        if (d.advance) updateAnime(d.advance,changeProgress(getAnimeById(d.advance),1));
    };
}
