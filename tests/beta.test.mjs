import test from 'node:test';
import assert from 'node:assert/strict';
import { indexedDB } from 'fake-indexeddb';
import { broadcast } from '../www/js/broadcast.js';
import { compareLibraries } from '../www/js/sync-merge.js';
import { watchLog, calendarStats, readableExport } from '../www/js/archive.js';
import { changeProgress } from '../www/js/core.js';
import { normalizeAnimeRecord, readBackup, createBackup } from '../www/js/data.js';
import { selectBangumiMatch } from '../www/js/api.js';
import { findMatch, matchesSearch } from '../www/js/identity.js';
import { mergeRemoteAnimeMetadata } from '../www/js/metadata-refresh.js';
import { buildSeasonalAnime } from '../www/js/seasonal-import.js';
import { newer } from '../www/js/updates.js';

const local = (overrides = {}) => normalizeAnimeRecord({id:'demo',title:'相反的你和我 第二季',titleJp:'正反対な君と僕 第2期',bgmId:'638497',...overrides});

test('预告新番保持日期与总集数待定，第 13 集不被截断', () => {
    let item = normalizeAnimeRecord(buildSeasonalAnime({titleCn:'预告'}, {id:1,name:'预告'},'202607'));
    for (let i=0;i<13;i++) item = normalizeAnimeRecord({...item,...changeProgress(item,1)});
    assert.equal(item.currentEpisode,13);
    assert.equal(item.status,'watching');
    assert.equal(item.airDate,'');
    assert.equal(item.totalEpisodes,0);
});
test('首播异于周更，深夜跨日、休播、完结顺延', () => {
    const record = local({airDate:'2026-07-05',updateWeekDay:3,updateTime:'25:30',totalEpisodes:3,skipDates:['2026-07-15']});
    assert.equal(broadcast(record,new Date(2026,6,9,1,29)).aired,1);
    assert.equal(broadcast(record,new Date(2026,6,9,1,30)).aired,2);
    assert.equal(broadcast(record,new Date(2026,6,16,8)).skipped,true);
    assert.equal(broadcast(record,new Date(2026,6,23,2)).final.getDate(),23);
});
test('版本比较区分测试版和正式版', () => {
    assert.equal(newer('v1.3.1'),false);
    assert.equal(newer('v1.4.0-beta'),false);
    assert.equal(newer('v1.4.0'),false);
    assert.equal(newer('v1.4.0','1.4beta3'),true);
    assert.equal(newer('v1.4.1'),true);
});
test('中文、日文、别名与拼音可查，异 ID 及第一季不误合并', () => {
    const item=local({aliases:['另译名']});
    for(const term of ['相反的你与我','正反対','xfdnyw','xiangfan','另译名']) assert.ok(matchesSearch(item,term),term);
    assert.equal(findMatch([item],local({bgmId:'1'})),null);
    assert.equal(selectBangumiMatch([{id:1,name:'正反対な君と僕'},{id:2,name:item.titleJp}],{titleJp:'正反対な君と僕(第2期)'}).id,2);
});
test('锁定字段不被刷新覆盖', () => {
    const item = local({updateWeekDay:3,locks:['updateWeekDay','title']});
    const result=mergeRemoteAnimeMetadata(item,{subject:{name_cn:'另译名'},yuc:{schedule:{updateWeekDay:4,updateTime:'22:00'}}});
    assert.equal(result.title,item.title);
    assert.equal(result.updateWeekDay,3);
    assert.equal(result.updateTime,'22:00');
});
test('二刷与旧集评可导出并恢复，未知时间不进热力图', () => {
    const item = local({currentEpisode:2,history:[{currentEpisode:1,episodeNotes:{1:{watchedAt:'2026-07-08T10:00:00Z',rating:5,note:'旧集评',tags:['神回']}}}]});
    const restored=readBackup(createBackup([item])).records;
    const log=watchLog(restored);
    assert.equal(log.length,3);
    assert.equal(log[0].tags[0],'神回');
    assert.equal(calendarStats(restored,log,'2026-07').monthCount,1);
    assert.match(readableExport(restored,{markdown:true}),/旧集评/);
    assert.doesNotMatch(readableExport(restored,{episodes:false}),/旧集评/);
});
test('跨端合并同一集不同字段，删除和修改冲突须手选', () => {
    const base=local({currentEpisode:3});
    const l={...base,episodeNotes:{3:{note:'笔记'}}};
    const r={...base,episodeNotes:{3:{rating:5}}};
    const plan=compareLibraries([base],[l],[r]);
    assert.equal(plan.unresolved,0);
    assert.deepEqual(plan.records[0].episodeNotes[3],{note:'笔记',rating:5});
    assert.equal(compareLibraries([base],[],[r]).unresolved,1);
    assert.equal(compareLibraries([base],[],[r],{0:'remote'}).records[0],r);
});
test('IndexedDB 从旧记录迁移，意外关闭时恢复未落盘变更',async () => {
    const old=globalThis.indexedDB;
    const storage=globalThis.localStorage;
    globalThis.indexedDB=indexedDB;
    const memory=new Map();
    globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
    try {
        const db=await import('../www/js/vault.js?migration');
        await db.initializeVault([local()]);
        assert.equal(db.vaultLibrary()[0].title,local().title);
        memory.set('anima-v14-pending',JSON.stringify([['item:demo',local({currentEpisode:9})]]));
        const reopened=await import('../www/js/vault.js?restart');
        await reopened.initializeVault([]);
        assert.equal(reopened.vaultLibrary()[0].currentEpisode,9);
        assert.equal(memory.has('anima-v14-pending'),false);
    } finally {globalThis.indexedDB=old;globalThis.localStorage=storage;}
});
test('默认抽取范围与今日已播待看一致，二刷、追番和补番按状态隔离', async () => {
    const {pickPool} = await import('../www/js/broadcast.js');
    const list = [
        {title:'待看'}, {title:'追平',currentEpisode:2}, {title:'未播',airDate:'2027-05-01'},
        {title:'完结',status:'completed'}, {title:'补番',type:'binge'},
        {title:'搁置',status:'paused'}, {title:'休播',skipDates:['2026-07-08']},
    ].map(row=>({type:'chasing',status:'watching',airDate:'2026-07-01',updateWeekDay:3,...row}));
    const titles = scope => pickPool(list,scope,new Date(2026,6,9)).map(x=>x.title);
    assert.deepEqual(titles(),['待看']);
    assert.deepEqual(titles('completed'),['完结']);
    assert.deepEqual(titles('chasing'),['待看','追平','未播','休播']);
    assert.deepEqual(titles('binge'),['补番']);
});
