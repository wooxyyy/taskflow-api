import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

const call = (path, options) => worker.fetch(new Request(`http://localhost${path}`, options))

test('collection filtering, pagination, and unfiltered statistics agree', async () => {
  const all = await (await call('/api/tasks')).json()
  assert.equal(all.total, 3)
  assert.equal(all.data.length, 3)
  for (const query of ['status=done', 'q=kanban', 'priority=high']) {
    const filtered = await (await call(`/api/tasks?${query}`)).json()
    assert.equal(filtered.total, 1)
    assert.equal(filtered.data.length, 1)
  }
  const page = await (await call('/api/tasks?limit=1&offset=1')).json()
  assert.equal(page.total, 3)
  assert.equal(page.data[0].id, 2)
  assert.deepEqual(await (await call('/api/tasks?limit=0')).json(), { data: [], total: 3 })
  assert.deepEqual(await (await call('/api/stats')).json(), { total: 3, statuses: { todo: 1, progress: 1, done: 1 } })
})

test('invalid filters and pagination return 422', async () => {
  for (const query of ['status=invalid', 'priority=urgent', 'limit=-1', 'offset=-1', 'limit=1.5', 'offset=x', 'limit=', 'offset=9007199254740992']) {
    assert.equal((await call(`/api/tasks?${query}`)).status, 422, query)
  }
})

test('validation boundaries, malformed JSON, and validation never inserts data', async () => {
  const post = body => call('/api/tasks/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const valid = await post({ title: '  API  ' })
  assert.equal(valid.status, 200)
  assert.deepEqual((await valid.json()).normalized, { title: 'API', description: '', status: 'todo', priority: 'medium' })
  assert.equal((await post({ title: 'a'.repeat(120), description: 'a'.repeat(500) })).status, 200)
  for (const body of [{ title: '' }, { title: 'a'.repeat(121) }, { title: 'a', description: 'a'.repeat(501) }, { title: 'a', status: 'invalid' }, { title: 'a', priority: 'urgent' }]) {
    assert.equal((await post(body)).status, 422)
  }
  for (const body of [null, [], 'text', 1]) assert.equal((await post(body)).status, 400)
  assert.equal((await call('/api/tasks/validate', { method: 'POST', body: '{' })).status, 400)
  assert.equal((await (await call('/api/tasks')).json()).total, 3)
})

test('routing and CORS preserve the base contract', async () => {
  for (const path of ['/api/tasks/999', '/api/missing']) assert.equal((await call(path)).status, 404)
  const wrongMethod = await call('/api/tasks', { method: 'DELETE' })
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.headers.get('Allow'), 'GET, OPTIONS')
  const preflight = await call('/api/tasks/validate', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173')
  const blocked = await call('/api/tasks', { method: 'OPTIONS', headers: { Origin: 'https://example.com' } })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.headers.get('Access-Control-Allow-Origin'), null)
  const health = await call('/api/health/')
  assert.equal(health.status, 200)
  assert.equal(health.headers.get('Content-Type'), 'application/json; charset=utf-8')
  assert.equal(health.headers.get('Cache-Control'), 'no-store')
})
