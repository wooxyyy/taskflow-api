import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { handleApi } from '../src/d1-api.js'

function fixture() {
  const sql = new DatabaseSync(':memory:')
  sql.exec('PRAGMA foreign_keys = ON')
  for (const name of ['0001_initial.sql', '0002_task_due_date.sql']) sql.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'))
  const DB = { prepare(query) {
    const stmt = sql.prepare(query)
    const wrap = params => ({
      bind: (...values) => wrap(values),
      first: async () => stmt.get(...params) ?? null,
      all: async () => ({ results: stmt.all(...params) }),
      run: async () => ({ meta: { changes: Number(stmt.run(...params).changes) } }),
    })
    return wrap([])
  } }
  const call = (path, method = 'GET', body, headers = {}) => handleApi(new Request(`http://localhost/api${path}`, {
    method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), { DB })
  return { sql, call }
}

test('CRUD, UUID, timestamps, PUT and ON DELETE SET NULL', async t => {
  const { sql, call } = fixture(); t.after(() => sql.close())
  assert.equal((await call('/health')).status, 200)
  const created = await call('/projects', 'POST', { name: ' Project ' })
  assert.equal(created.status, 201)
  const p = (await created.json()).data
  assert.match(p.id, /^[0-9a-f-]{36}$/); assert.equal(p.name, 'Project'); assert.match(p.createdAt, /Z$/)
  const task = (await (await call('/tasks', 'POST', { title: 'Test', projectId: p.id, dueDate: '2028-02-29' })).json()).data
  const update = await call(`/tasks/${task.id}`, 'PUT', { title: 'Updated', status: 'done', priority: 'high', projectId: p.id, dueDate: '2028-02-29' })
  assert.equal(update.status, 200);assert.equal((await update.json()).data.status, 'done')
  assert.equal((await call(`/projects/${p.id}`, 'DELETE')).status, 204)
  assert.equal((await (await call(`/tasks/${task.id}`)).json()).data.projectId, null)
  const deleted = await call(`/tasks/${task.id}`, 'DELETE')
  assert.equal(deleted.status, 204);assert.equal(await deleted.text(), '')
  assert.equal((await call(`/tasks/${task.id}`)).status, 404)
  assert.equal((await call(`/tasks/${task.id}`, 'DELETE')).status, 404)
})

test('parameterized filters, literal LIKE wildcards, pagination, GROUP BY', async t => {
  const { sql, call } = fixture(); t.after(() => sql.close())
  for (const task of [{title:'100% ready',status:'done'},{title:'100_ next',status:'todo'},{title:"x' OR 1=1 --",status:'in_progress'}]) assert.equal((await call('/tasks','POST',task)).status,201)
  for (const q of ['%', '_', "' OR 1=1 --"]) {
    const page = await (await call(`/tasks?q=${encodeURIComponent(q)}`)).json(); assert.equal(page.total,1)
  }
  const filtered = await (await call('/tasks?status=done&limit=1&offset=0')).json();assert.equal(filtered.total,1);assert.equal(filtered.data[0].title,'100% ready')
  const page = await (await call('/tasks?limit=1&offset=1')).json();assert.equal(page.total,3);assert.equal(page.data.length,1)
  assert.deepEqual((await (await call('/statistics')).json()).data,{total:3,statuses:{todo:1,in_progress:1,done:1}})
  for (const query of ['status=invalid','limit=0','limit=101','limit=-1','offset=-1','offset=1000001','limit=1.5','offset=x']) assert.equal((await call(`/tasks?${query}`)).status,400,query)
})

test('validation boundaries, media type, malformed JSON, missing routes and CORS', async t => {
  const { sql, call } = fixture(); t.after(() => sql.close())
  for (const body of [{title:' '},{title:'x'.repeat(151)},{title:'x',description:'x'.repeat(2001)},{title:'x',status:'progress'},{title:'x',priority:'urgent'},{title:'x',projectId:'missing'},{title:'x',dueDate:'2027-02-29'},{title:'x',dueDate:12},null,[]]) assert.equal((await call('/tasks','POST',body)).status,400)
  assert.equal((await call('/tasks','POST',{title:'x'.repeat(150),description:'x'.repeat(2000),dueDate:'2028-02-29'})).status,201)
  const badJson = await handleApi(new Request('http://localhost/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'}),{DB:{}});assert.equal(badJson.status,400)
  assert.equal((await call('/tasks','POST',{title:'ok'},{'Content-Type':'text/plain'})).status,415)
  assert.equal((await call('/missing')).status,404)
  assert.equal((await call('/health','POST')).status,405)
  assert.equal((await call('/tasks','PATCH')).status,405)
  const options=await call('/tasks','OPTIONS',undefined,{Origin:'http://localhost:5173'});assert.equal(options.status,204);assert.match(options.headers.get('Access-Control-Allow-Methods'),/PUT/)
  assert.equal((await call('/tasks','GET',undefined,{Origin:'https://example.com'})).status,403)
})
