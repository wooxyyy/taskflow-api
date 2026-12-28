import { HttpError, json, body, text } from './http.js';
const statuses = ['todo', 'in_progress', 'done'];
const priorities = ['low', 'medium', 'high'];
function choice(value, values) {
  if (!values.includes(value)) throw new HttpError(400, 'Invalid value');
  return value;
}
async function values(db, table, data, owner) {
  if (table === 'projects') return [text(data.name, 100)];
  const project = data.project_id ?? null;
  if (project !== null) {
    if (!(typeof project === 'string' && /^[a-f0-9-]{36}$/.test(project))) {
      throw new HttpError(400, 'Invalid project');
    }
    const row = await db.prepare(`SELECT id FROM projects
      WHERE id = ? AND owner_id = ?`).bind(project, owner).first();
    if (!row) throw new HttpError(404, 'Project not found');
  }
  return [text(data.title, 150), text(data.description ?? '', 2000, false),
    choice(data.status ?? 'todo', statuses),
    choice(data.priority ?? 'medium', priorities), project];
}
export async function resourceRoute(request, db, path, owner) {
  const match = path.match(/^\/api\/(tasks|projects)(?:\/([^/]+))?$/);
  if (!match) throw new HttpError(404, 'Not found');
  const [, table, rawId] = match;
  const id = rawId ? rawId : null;
  if (id !== null && !/^[a-f0-9-]{36}$/.test(id)) {
    throw new HttpError(400, 'Invalid id');
  }
  const method = request.method;
  const fields = table === 'projects' ? ['name'] :
    ['title', 'description', 'status', 'priority', 'projectId'];
  if (method === 'GET' && id === null) {
    const { results } = await db.prepare(`SELECT * FROM ${table}
      WHERE owner_id = ? ORDER BY id DESC`).bind(owner).all();
    return json(results.map(serialize));
  }
  if (method === 'GET' && id !== null) {
    const row = await db.prepare(`SELECT * FROM ${table}
      WHERE id = ? AND owner_id = ?`).bind(id, owner).first();
    if (!row) throw new HttpError(404, 'Not found');
    return json(serialize(row));
  }
  if (method === 'POST' && id === null) {
    const v = await values(db, table, await body(request), owner);
    const now = new Date().toISOString();
    const placeholders = fields.map(() => '?').join(', ');
    const row = await db.prepare(`INSERT INTO ${table}
      (${fields.join(', ')}, owner_id, id, createdAt, updatedAt)
      VALUES (${placeholders}, ?, ?, ?, ?) RETURNING *`)
      .bind(...v, owner, crypto.randomUUID(), now, now).first();
    return json(serialize(row), 201);
  }
  if (method === 'PUT' && id !== null) {
    const v = await values(db, table, await body(request), owner);
    const assignments = fields.map(f => `${f} = ?`).join(', ');
    const row = await db.prepare(`UPDATE ${table} SET ${assignments}, updatedAt = ?
      WHERE id = ? AND owner_id = ? RETURNING *`)
      .bind(...v, new Date().toISOString(), id, owner).first();
    if (!row) throw new HttpError(404, 'Not found');
    return json(serialize(row));
  }
  if (method === 'DELETE' && id !== null) {
    if (table === 'projects') {
      const task = await db.prepare(`SELECT id FROM tasks
        WHERE projectId = ? AND owner_id = ? LIMIT 1`)
        .bind(id, owner).first();
      if (task) throw new HttpError(409, 'Project is not empty');
    }
    const result = await db.prepare(`DELETE FROM ${table}
      WHERE id = ? AND owner_id = ?`).bind(id, owner).run();
    if (!result.meta.changes) throw new HttpError(404, 'Not found');
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}
function serialize(row) {
  if (!('projectId' in row)) return row;
  const { projectId, ...task } = row;
  return { ...task, project_id: projectId };
}
