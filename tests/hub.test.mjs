import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as store from '../www/js/store.js';
import { normalizeAnimeRecord } from '../www/js/data.js';

test('页面交互：今日 +1、单集标签、重看、档案、统计、导出与设置', async () => {
    const dom = new JSDOM(readFileSync(new URL('../www/index.html',import.meta.url),'utf8'), {url:'https://localhost'});
    const {window} = dom;
    const {document}=window;
    const before = store.state;
    const old = {};
    const globals={ window,document,localStorage:window.localStorage,CustomEvent:window.CustomEvent,Event:window.Event,
        confirm:()=>true,fetch:async()=>{throw new Error('offline');} };
    if (!globalThis.navigator) globals.navigator = window.navigator;
    for (const key of Object.keys(globals)) {
        old[key]=globalThis[key];
        globalThis[key]=globals[key];
    }
    try {
        const {render}=await import('../www/js/renderer/index.js');
        const demo=normalizeAnimeRecord({id:'a',title:'演示',type:'binge',currentEpisode:1,totalEpisodes:2,status:'watching',episodeNotes:{1:{watchedAt:'2026-02-01T01:00:00.000Z'}}});
        store.setRenderer(render);
        store.setState({currentPage:'list',animeList:[demo],searchQuery:'',filter:'all',settings:{...store.DEFAULT_SETTINGS,showAnimeDetails:false}});
        const get=s=>document.querySelector(s);
        get('[data-hub="today"]').click();
        get('[data-advance]').click();
        assert.equal(store.state.animeList[0].currentEpisode,2);
        get('[data-hub="list"]').click();
        get('.anime-card').click();
        const tag=get('[data-ep-tags]');
        tag.value='神回';
        tag.dispatchEvent(new window.Event('input'));
        get('#rewatch').click();
        assert.equal(store.state.animeList[0].currentEpisode,0);
        assert.equal(store.state.animeList[0].history[0].episodeNotes[1].tags[0],'神回');
        get('#backToList').click();
        get('[data-hub="archive"]').click();
        assert.match(get('#logRows').textContent,/神回/);
        get('[data-hub="stats"]').click();
        get('[data-calendar]:not(:disabled)').click();
        assert.match(get('#logRows').textContent,/第2集/);
        get('[data-hub="settings"]').click();
        assert.match(get('.settings-page').textContent,/1\.4\.0/);
        get('[data-home="today"]').click();
        assert.equal(store.state.settings.homePage,'today');
        get('#settingsExportBtn').click();
        get('#exportFilterConfirmBtn').click();
        get('#exportChoiceText').click();
        assert.match(get('#exportResultTextarea').value,/演示/);
        get('#exportResultCloseBtn').click();
        get('#backFromSettings').click();
        get('#addAnimeBtn').click();
        assert.equal(get('#formTotal').value,'');
        get('#formTitle').value='新作';
        get('#saveAnime').click();
        assert.equal(store.state.animeList.length,2);
    } finally {
        await new Promise(resolve => setTimeout(resolve,130));
        store.setRenderer(()=>{});
        store.setState(before,{render:false});
        dom.window.close();
        Object.assign(globalThis,old);
        if (globals.navigator) delete globalThis.navigator;
    }
});
