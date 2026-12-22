import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testD1} from './helpers/cloudflare-d1.mjs';
import {builderRpc,BUILDER_RPCS} from '../cloudflare/collection-builder-v235.mjs';
import {canAccessCollection} from '../cloudflare/access.mjs';

const owner={id:'owner'};
function fixture(t,n=0){
  const db=testD1();t.after(()=>db.close());
  db.sqlite.exec(`INSERT INTO profiles(id,display_name) VALUES ('owner','所有者'),('editor','編集者'),('stranger','他の人');
    INSERT INTO collections(id,owner_id,title,share_slug,book_tone,visibility) VALUES ('c','owner','テスト問題集','book','teal','private');
    INSERT INTO collection_members(collection_id,user_id,role) VALUES ('c','editor','editor');`);
  for(let i=1;i<=n;i++)db.sqlite.prepare(`INSERT INTO questions(id,collection_id,created_by,legacy_key,sort_order,source_report_id,payload,title) VALUES (?,'c','owner',?,?,?,?,?)`).run(`q${i}`,`legacy${i}`,i,`report${i}`,JSON.stringify({number:i,id:`q${i}`}),`問題${i}`);
  return db;
}
const row=(db,id='c')=>db.sqlite.prepare('SELECT visibility,published_at FROM collections WHERE id=?').get(id);

test('V385 the owner can switch a private book to public and back', async t=>{
  const db=fixture(t);
  assert.ok(BUILDER_RPCS.includes('set_collection_visibility'));
  assert.equal(await canAccessCollection(db,{id:'stranger'},'c'),false);
  const result=await builderRpc('set_collection_visibility',{p_collection_id:'c',p_visibility:'public'},{db,actor:owner});
  assert.equal(result.visibility,'public');
  assert.ok(row(db).published_at,'public books are published at once');
  assert.equal(await canAccessCollection(db,{id:'stranger'},'c'),true);
  const publishedAt=row(db).published_at;
  await builderRpc('set_collection_visibility',{p_collection_id:'c',p_visibility:'request'},{db,actor:owner});
  assert.deepEqual({...row(db)},{visibility:'request',published_at:publishedAt},'the first publication time is kept');
  await builderRpc('set_collection_visibility',{p_collection_id:'c',p_visibility:'private'},{db,actor:owner});
  assert.deepEqual({...row(db)},{visibility:'private',published_at:null});
  assert.equal(await canAccessCollection(db,{id:'stranger'},'c'),false);
});

test('V385 only the owner may change visibility, and only to the three choices', async t=>{
  const db=fixture(t);
  for(const actor of [{id:'editor'},{id:'stranger'}])
    await assert.rejects(builderRpc('set_collection_visibility',{p_collection_id:'c',p_visibility:'public'},{db,actor}),e=>e.code==='collection_visibility_not_allowed');
  for(const value of ['unlisted','workspace','',null])
    await assert.rejects(builderRpc('set_collection_visibility',{p_collection_id:'c',p_visibility:value},{db,actor:owner}),e=>e.code==='invalid_collection_visibility');
  await assert.rejects(builderRpc('set_collection_visibility',{p_collection_id:'missing',p_visibility:'public'},{db,actor:owner}),e=>e.code==='collection_not_found');
  assert.equal(row(db).visibility,'private');
});

test('V385 every volume of a series follows the change', async t=>{
  const db=fixture(t,195);
  const second=await builderRpc('create_collection_volume',{p_share_slug:'book'},{db,actor:owner});
  const parent=db.sqlite.prepare('SELECT series_parent_id id FROM collections WHERE id=?').get(second.id).id;
  await builderRpc('set_collection_visibility',{p_collection_id:second.id,p_visibility:'public'},{db,actor:owner});
  for(const id of ['c',second.id,parent])assert.equal(row(db,id).visibility,'public',id);
  assert.equal(await canAccessCollection(db,{id:'stranger'},'c'),true);
});

test('V385 the book settings form calls the server function that now exists', async ()=>{
  const sync=await readFile(new URL('../public/supabase-sync-v48.js',import.meta.url),'utf8');
  assert.match(sync,/rpc\("set_collection_visibility",\{p_collection_id:t,p_visibility:e\}\)/);
  const worker=await readFile(new URL('../cloudflare/worker.mjs',import.meta.url),'utf8');
  assert.match(worker,/builderNames=new Set\(BUILDER_RPCS\)/);
});

test('V386 the shelf book dialog includes the visibility form for the owner', async ()=>{
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/if \(shelfOnly\) return details \+ appearance \+ studyDefault \+ shelfVisibility \+ managerPicker \+ deletion;/);
  assert.match(html,/const visibilityForm = canAdminister && collection \? `<form class="settings-form" id="collectionVisibilityForm">/);
  assert.equal((html.match(/id="collectionVisibilityForm"/g)||[]).length,1,'the form markup is defined once and reused');
});
