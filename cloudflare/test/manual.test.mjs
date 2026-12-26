import { it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import app from '../src/index';
import { signAccessToken } from '../src/services/jwt';

it('uses separate account-scoped manual and automatic revisions, protecting empty and stale writes', async () => {
    const db = new DatabaseSync(':memory:');
    try {
        for (const file of ['0001_initial.sql','0002_manual_save.sql']) {
            db.exec(readFileSync(new URL('../migrations/' + file, import.meta.url),'utf8'));
        }
        for (const id of ['a','b']) db.prepare(
            "INSERT INTO users(id,email,password_hash,password_salt,password_iterations,created_at,updated_at) VALUES(?,?,'x','y',1,1,1)"
        ).run(id,id + '@example.test');
        const env = {
            JWT_SECRET:'manual-save-test', ALLOWED_ORIGINS:'',
            DB:{ prepare:sql => ({bind:(...args) => ({
                first:() => db.prepare(sql).get(...args) || null,
                run:() => ({meta:db.prepare(sql).run(...args)}),
            })}) },
        };
        const call = async (id, slot, progress, baseRevision = 0) => {
            const token = await signAccessToken(id,1,env.JWT_SECRET);
            const read = progress === undefined;
            return app.request('/api/sync' + slot,{
                method:read ? 'GET':'PUT',
                headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
                body:read ? undefined : JSON.stringify({
                    snapshot:{ records:progress ? [{title:'演示',currentEpisode:progress}] : [] },
                    dataVersion:2,clientUpdatedAt:1,baseRevision,
                }),
            },env);
        };
        expect((await call('a','',1)).status).toBe(200);
        expect((await call('a','/manual',2)).status).toBe(200);
        expect((await call('a','',3,1)).status).toBe(200);
        expect((await call('a','/manual',4,1)).status).toBe(200);
        expect((await call('a','/manual',5,1)).status).toBe(409);
        expect((await call('a','/manual',0,2)).status).toBe(400);
        expect((await (await call('a','/manual')).json()).data.snapshot.records[0].currentEpisode).toBe(4);
        expect((await (await call('a','')).json()).data.snapshot.records[0].currentEpisode).toBe(3);
        expect((await (await call('b','/manual')).json()).data.snapshot).toBeNull();
    } finally { db.close(); }
});
