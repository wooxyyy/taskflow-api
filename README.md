# TaskFlow API — практична №10

Cloudflare Worker із локальною D1 для CRUD проєктів і завдань. Клієнт: https://github.com/wooxyyy/Cross-platform-development.

## Локальний запуск

Node.js 22+ та npm (для тестів із `node:sqlite` потрібна версія Node з цим модулем):

```sh
npm ci
npx wrangler d1 migrations apply taskflow-db --local
npm run dev
# в іншому терміналі
npm test
```

Binding `DB` налаштований у wrangler.jsonc. Хмарний ресурс taskflow-db створено; міграції та робочі дані використовуються лише локально. Локальний стан `.wrangler/state` не додавати до Git і не видаляти для перевірки перезапуску. Без авторизації клієнтів CRUD API не слід публікувати; `wrangler deploy` у цій роботі не виконується.

## Міграції та модель

- `0001_initial.sql`: projects і tasks, первинні ключі TEXT UUID, зовнішній ключ tasks.projectId з ON DELETE SET NULL, індекси projectId/status, CHECK для назви/статусу/пріоритету.
- `0002_task_due_date.sql`: nullable поле dueDate у форматі YYYY-MM-DD.
- UTC createdAt/updatedAt записує сервер. UUID генерує `crypto.randomUUID()`.
- Локальна D1 відокремлена від хмарного ресурсу. Секрети та локальні дані в Git не записуються.

## REST-контракт

База: `http://localhost:8787/api`. JSON: `application/json; charset=utf-8`, Cache-Control: no-store. Помилки: `{"error":"..."}`.

| Метод | Шлях | Результат |
| --- | --- | --- |
| GET | /health | 200, `{"status":"ok","database":"connected"}` після SELECT 1 |
| GET | /projects, /tasks | 200, `{data:[...]}` |
| GET | /projects/:id, /tasks/:id | 200, `{data:{...}}` |
| POST | /projects, /tasks | 201, новий запис у data |
| PUT | /projects/:id, /tasks/:id | 200, повністю оновлений запис у data |
| DELETE | /projects/:id, /tasks/:id | 204, без тіла |
| GET | /statistics | 200, `{data:{total,statuses:{todo,in_progress,done}}}` |
| OPTIONS | /api/... | 204 із CORS для дозволеного origin |

Проєкт: `name` — 1–100 символів після trim, `description` — до 2000. Завдання: `title` — 1–150, `description` — до 2000, `status` — todo/in_progress/done, `priority` — low/medium/high, `projectId` — UUID наявного проєкту або null, `dueDate` — реальна календарна дата YYYY-MM-DD або null. Пропущені необов’язкові поля: порожній опис, todo, medium, null. PUT замінює всі редаговані поля; для часткової зміни спочатку виконайте GET і передайте повний об’єкт.

GET /tasks: status із перевіркою; q — буквальна частина назви (%, _ та зворотна риска екрануються для LIKE); limit — 1–100, типово 20; offset — 0–1000000, типово 0. У відповіді також total (до пагінації), limit та offset. Усі фільтри поєднуються. Запити параметризовані через prepare/bind; назви таблиць/полів беруться лише з фіксованого переліку. /statistics використовує GROUP BY status для всіх завдань.

```sh
curl http://localhost:8787/api/projects -H 'Content-Type: application/json' \
  -d '{"name":"Навчальний проєкт","description":"D1 practice"}'
# Підставте UUID створеного проєкту:
curl http://localhost:8787/api/tasks -H 'Content-Type: application/json' \
  -d '{"title":"Implement CRUD","status":"todo","priority":"high","projectId":"PROJECT_UUID","dueDate":"2028-02-29"}'
curl 'http://localhost:8787/api/tasks?status=done&q=CRUD&limit=5&offset=0'
```

400 — некоректні дані/JSON/параметри; 403 — заборонений origin; 404 — відсутній запис або маршрут; 405 — непідтримуваний метод; 415 — тіло не application/json; 500 — неочікувана серверна помилка без розкриття SQL клієнту.

CORS: дозволено лише http://localhost:5173 і http://127.0.0.1:5173; методи GET/POST/PUT/DELETE/OPTIONS. CORS не замінює автентифікацію.

## Клієнт та перевірки

У фронтенді `src/services/d1-client.js`, сторінка `/server-data/`, перехід із головної. `.env.local`: `VITE_API_URL=http://localhost:8787`; приклад — `.env.example`. Новий екран має власні дані, форму CRUD, дедлайн, статистику, пошук, фільтр і пагінацію. Він не змінює Pinia, IndexedDB або сервіс-воркер.

`npm test` перевіряє контракт і міграції на SQLite в пам’яті. Окремо перевірено справжню локальну D1 через Wrangler: HTTP CRUD, перезапуск Worker, SQL після видалення, Chrome UI, помилку вимкненого Worker і повторне завантаження.

Додаткові демонстраційні маршрути роботи №9 `/api/stats` і `/api/tasks/validate` збережені як історичні приклади, працюють зі старим демонстраційним контрактом (progress, межі 120/500) та не зберігають дані. Основні /health і /tasks замінено D1-контрактом №10. Клієнт №9 залишено окремим файлом; для D1 використовуйте новий d1-client.

Звіти, скріншоти та результати перевірок: лише `~/Downloads/TaskFlow-reports/practice10/`, поза обома репозиторіями.
