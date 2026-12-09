// The old health/tasks contract was replaced by D1 in practice 10.
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

test('practice 9 extra demonstration routes remain available', async () => {
  const stats = await worker.fetch(new Request('http://localhost/api/stats'), {})
  assert.equal(stats.status, 200)
  assert.equal((await stats.json()).total, 3)
  const result = await worker.fetch(new Request('http://localhost/api/tasks/validate', {
    method: 'POST', body: JSON.stringify({ title: 'Legacy validation' }),
  }), {})
  assert.equal(result.status, 200)
  assert.equal((await result.json()).valid, true)
})
