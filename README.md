# TaskFlow API — практична №9

Окремий Cloudflare Worker із демонстраційним REST API. Дані не зберігаються; POST лише перевіряє вхідний об’єкт. D1 та авторизація не використовуються.

## Запуск

Node.js 22+ та npm:

```sh
npm ci
npm run dev
# В окремому терміналі: npm test
```

Локальна адреса: `http://localhost:8787`. Клієнт: https://github.com/wooxyyy/Cross-platform-development.
API цієї практичної запускається локально; `npm run deploy` доступна для майбутньої публікації після авторизації Cloudflare та налаштування production origin.

## Контракт

JSON-відповіді: `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`.

| Метод | URL | Результат |
| --- | --- | --- |
| GET | /api/health | `{"status":"ok","service":"taskflow-api"}` |
| GET | /api/tasks | `{"data":[...],"total":3}` |
| GET | /api/tasks/1 | `{"data":{"id":1,"title":"Підготувати макет інтерфейсу","description":"Перевірити компоненти Framework7","status":"done","priority":"medium"}}` |
| POST | /api/tasks/validate | `{"valid":true,"normalized":{...},"message":"..."}` без збереження |
| GET | /api/stats | `{"total":3,"statuses":{"todo":1,"progress":1,"done":1}}` |
| OPTIONS | /api/... | 204 для дозволених origins; 403 для забороненого |

GET /api/tasks підтримує сумісні фільтри: `status` (todo/progress/done), `priority` (low/medium/high), `q` (назва й опис, без урахування регістру), `limit`, `offset`. Пагінація застосовується після фільтрації; `total` — кількість збігів до пагінації. Без параметрів повертаються всі три записи. `limit` і `offset` — невід’ємні безпечні цілі числа; `limit=0` повертає порожню сторінку. Типові значення: limit=3, offset=0.

Приклад: `/api/tasks?priority=high&limit=1&offset=0` повертає запис id=2 та total=1. `/api/tasks?q=kanban` знаходить id=2.

Валідація: назва після trim — 1–120 символів, опис — до 500; статуси й пріоритети відповідають перелікам. Пропущені status/priority/description отримують todo/medium/порожній рядок відповідно до базового прикладу PDF.

```sh
curl -i http://localhost:8787/api/tasks/validate \
  -H 'Content-Type: application/json' \
  -d '{"title":"  Перевірити API  ","status":"todo","priority":"high"}'
```

Відповідь 200:

```json
{"valid":true,"normalized":{"title":"Перевірити API","description":"","status":"todo","priority":"high"},"message":"Дані перевірено. Збереження до D1 буде в роботі № 10."}
```

Помилки:

- 400 — пошкоджений JSON або тіло не є об’єктом.
- 404 — невідомий маршрут або відсутній ID.
- 405 — метод не підтримується; заголовок `Allow` містить дозволені методи.
- 422 — порушення валідації; `{"error":"Validation Error","fields":{"title":"..."}}`.

## CORS та клієнт

Дозволено лише `http://localhost:5173` і `http://127.0.0.1:5173`. Preflight повертає `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`. Заборонений origin не отримує `Access-Control-Allow-Origin`. CORS не замінює авторизацію.

У Vite Console:

```js
const api = await import('/src/services/taskflowApi.js')
await api.getHealth()
await api.getTasks({ priority: 'high', limit: 1, offset: 0 })
await api.getStats()
await api.validateTask({ title: 'Перевірити API' }, { timeoutMs: 5000 })
```

Базову адресу визначає `VITE_TASKFLOW_API_URL`, типово localhost:8787. Другий аргумент клієнтських методів задає `timeoutMs` (типово 10000). Для `getHealth` і `getStats` options передається першим аргументом. Перевищення часу породжує `TimeoutError`; HTTP-помилка має `status` і `details`. Жоден метод не змінює Pinia або IndexedDB.

Звіти, скріншоти та результати перевірок зберігаються поза репозиторіями: `~/Downloads/TaskFlow-reports/`.
