import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

test('private collections require a session and legacy endpoints cannot bypass it', async () => {
  for (const path of ['tasks', 'projects', 'tasks/validate', 'stats', 'statistics']) {
    const response = await worker.fetch(new Request('http://localhost/api/' + path), {})
    assert.ok([401, 404].includes(response.status), path)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
})
