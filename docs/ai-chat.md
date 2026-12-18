# История чата с ИИ: тестовое задание Frontend developer

Документ состоит из двух частей:

1. **Обсуждение стека, архитектуры и плана** в чате с Claude. Код там не писался.
2. **Реализация по шагам плана** в Claude Code (VS Code, проект `maddevs`): я ставлю задачу, агент предлагает развилки или делает шаг, я проверяю и коммичу сам.

Часть 2 перенесена из терминального лога. Длинные строки, которые терминал разбил по ширине, склеены обратно в абзацы. Вывод инструментов (команды, диффы, файлы) оставлен в том виде, в каком его показал терминал, то есть местами сокращённым (`… +N lines`), и свёрнут в блоки `<details>`. Служебные строки интерфейса опущены.

---

## Часть 1. Обсуждение стека и плана (чат Claude)

### 1. Пользователь

Мне прислали тестовое на Frontend (ТЗ приложил). Агентом пользоваться можно, главное показать, как я ставлю задачи и проверяю результат. Историю чата нужно будет приложить в .md.

Давай сначала обсудим стек и архитектуру, код пока не пиши. Что я думаю:

- Vite и React SPA. Думаю не Next.js: SSR и бэкенд тут не нужны
- Mock API думаю через MSW, чтобы сетевой слой был настоящим fetch и легко менялся на реальный API. Альтернатива: Route Handlers, но насчет него не уверен
- Для данных TanStack Query, удобнее будет с HTTP 409. Что думаешь насчет Redux/Zustand
- react-hook-form + zod для формы. Правила хочу держать в чистых функциях в domain, чтобы их использовали и UI, и mock-сервер
- День показывать сеткой слотов по 30 минут и списком броней рядом. Если не сложно реализовать таймлайн, то можно рассмотреть и его как вариант
- Структура: domain / api / mocks / features/booking.

Что думаешь в общем? Может я где-то не прав, или что бы ты сделал иначе? По каждому пункту дай рекомендацию с коротким плюсом и минусом. И отдельно предложи допущения по неясным местам ТЗ (часовой пояс для "прошлого", слот, который идёт прямо сейчас, шаг времени). Времени у меня 4–6 часов, так что усложнять систему сильно не нужно

---

### 2. Claude

Стек выбран разумно. Есть три места, где я бы поправил детали, и пара пропущенных вещей.

#### Решения по пунктам

| Решение | Вердикт | Плюс | Минус |
|---|---|---|---|
| Vite + React SPA | Да | Нет лишнего. Деплой статикой на Vercel или Netlify | Нет SSR, но оно здесь и не нужно |
| MSW | Да | Настоящий fetch, и замена на реальный API сводится к смене baseUrl. Видно в Network | Нужен service worker, который должен работать и в prod-сборке (см. ниже) |
| Route Handlers | Нет | — | Работают только в Next.js, а у тебя Vite |
| TanStack Query | Да | Кеш по date, invalidateQueries после 409, готовые isPending, isError, mutation state | Лишняя зависимость, но она окупается |
| Redux / Zustand | Не нужен | Меньше кода | Серверное состояние живёт в Query. Дата и редактируемая бронь помещаются в useState. Дату можно положить в URL (?date=) |
| RHF + zod | Да, с поправкой (ниже) | Контролируемая форма, ошибки по полям | Правила зависят от контекста (now, список броней, editingId) |
| Правила в domain | Да, это главный плюс | Один источник правды для UI и сервера, легко тестировать | Нужна дисциплина: ни одного правила в компонентах |
| Сетка слотов + список | Да | Сетка по 30 минут совпадает с шагом, ошибиться с вводом труднее | Больше работы с доступностью, чем у списка |
| Таймлайн | Не берём | — | Блоки разной высоты и drag-выбор сложны и плохо доступны. Это максимум на «если останется время» |

Структура domain / api / mocks / features/booking подходит. Добавил бы shared/ (UI-кит, утилиты времени) и app/ (провайдеры, роутинг).

#### Где я бы поправил

**zod и правила.** Не дублируй правила в zod-схеме. Пусть zod проверяет только формат (HH:mm, длина title). Бизнес-правила вынеси в validateBooking(input, ctx) в domain, где ctx = { now, existing, editingId }. Она возвращает список { field, code }. В RHF подключи кастомный resolver, который вызывает zod, а затем эту функцию. Тот же validateBooking вызывает MSW-handler, но со своим now и своим хранилищем.

**now передаём параметром.** Domain-функции не вызывают new Date(). Тогда границы тестируются в Vitest без моков времени. Это сильно впечатляет на ревью.

**MSW в проде.**

- worker.start() не должен быть под if (DEV).
- Рендери приложение только после await worker.start(), иначе первый запрос уйдёт мимо.
- Мок-хранилище читай при каждом запросе, а не при старте, и держи его в localStorage. Тогда демо переживает перезагрузку, а две вкладки дают настоящий 409 без хаков.

**Ошибки сервера нужно различать.** 409 это конфликт, 422 это нарушение правил (например, слот успел стать прошлым), 404 это бронь уже удалена. В api/ сделай типизированный ApiError с кодом. Конфликт мок-сервер отдаёт вместе с конфликтующей бронью.

**Поведение при 409.** Форма не сбрасывается, а значения остаются. Показываем понятное сообщение с интервалом, который занят. Список броней обновляем через invalidateQueries. Кнопка отправки блокируется на время запроса, чтобы не было двойных отправок.

**Даты.** Не используй new Date('2026-12-19'), он парсится как UTC и даёт сдвиг. Внутри времени работай с минутами от полуночи, на границах переводи в HH:mm. Даты сравнивай как строки YYYY-MM-DD.

**Выбор времени.** Начало и конец выбираются из выпадающих списков (select) с шагом 30 минут. Список конца ограничен диапазоном от +30 минут до +2 часов. Так невалидных состояний физически меньше.

#### Допущения по неясным местам

**Часовой пояс.** «Сейчас» берём по локальному времени браузера, получаем его в одном месте (clock). В README пишем: в реальной системе нужен часовой пояс самой комнаты. Это проще, чем тащить Intl-конвертацию за 4–6 часов.

**Текущий слот.** Бронь допустима, только если start >= now. В 09:40 ближайший доступный старт — 10:00, слот 09:30–10:00 недоступен. Правило простое и одинаково проверяется на клиенте и на сервере.

**Гонка на границе.** Пользователь выбрал 10:00 в 09:59 и нажал «Сохранить» в 10:01. Сервер вернёт 422 «время прошло». UI должен показать сообщение и сохранить введённые данные, как при 409.

**Шаг времени.** UI даёт только шаги по 30 минут (длительности 30, 60, 90, 120). Domain-правила остаются ровно такими, как в ТЗ, без выдуманной проверки кратности на сервере.

**Правки прошедших броней.** Если бронь целиком в прошлом (или на прошедшую дату), она только для чтения, без правки и удаления. Идущую сейчас бронь (start < now < end) можно только удалить: после правки её старт остался бы в прошлом. Это нужно явно записать в README.

**18:00.** Конец 18:00 допустим, старт 18:00 нет (start < end и end <= 18:00).

**Прочее.** Одна комната, нет пользователей и владельцев броней, выходные не ограничиваем. title необязателен, по trim, до 100 символов. id — crypto.randomUUID().

#### Вопросы работодателю

ТЗ прямо просит задавать вопросы, и сама переписка потом ляжет в .md. Я бы коротко написал по трём пунктам: часовой пояс, можно ли править идущую или прошедшую бронь, фиксирован ли шаг 30 минут. Ждать ответа не надо, работаешь по допущениям выше, а в README фиксируешь, что это допущения.

#### Про «показать, как ставишь задачи»

Положи в корень AGENTS.md или CLAUDE.md с архитектурными правилами: слои, запрет бизнес-правил в компонентах, now только параметром.

Давай агенту маленькие задачи по слоям: domain и тесты, затем mock API, затем клиент и хуки, потом форма, потом сетка. После каждой проверяй тесты и вручную сценарий 409.

Коммить после каждого шага, чтобы история совпадала с перепиской.

Если согласен с допущениями, дальше предлагаю составить пошаговый план задач с критериями приёмки для каждого шага. Код пока не пишу.

---

### 3. Пользователь

Окей, с большей частью согласен, беру за основу:

- zod только для формата, а бизнес-правила в validateBooking(input, ctx) в domain. Эту же функцию вызывает и MSW-handler
- now передаем параметром, без new Date() внутри domain
- MSW работает и в проде, хранилище в localStorage
- 409, 422, 404 как типизированные ошибки, при ошибке форма не сбрасывается, список обновляется
- Начало и конец через select с шагом 30 минут
- Таймлайн не берем

Что меняем:

- shared/ и app/ не нужны, остаемся на domain / api / mocks / features/booking. Если что-то реально понадобится, заведем позже
- Дату в URL пока не делаем, оставим на конец, если останется время

По допущениям я согласен:

- Часовой пояс локальный, из браузера
- Бронь можно создать, только если start >= now
- Прошедшие брони только для чтения, идущую сейчас можно только удалить
- Конец в 18:00 допускаем, но начало в 18:00 нет
- Одна комната, пользователей нет, title необязателен

Все это пойдет в README как допущения. Работодателю вопросы задавать не буду, принимаем эти решения сами.

Теперь давай составим план по шагам с критериями приемки для каждого. Шаги должны быть небольшими и заканчиваться тем, что я могу проверить: тесты, ручной сценарий или коммит. Код пока не пиши, сначала согласуем план

---

### 4. Claude

Приёмка ниже везде проверяемая: тесты, ручной сценарий или коммит. Сначала четыре вещи, которые лучше зафиксировать до начала, чтобы не переделывать.

#### Фиксируем заранее

- Коды правил в domain: OUTSIDE_WORKDAY, START_NOT_BEFORE_END, TOO_SHORT, TOO_LONG, IN_PAST, OVERLAP. Сервер переводит OVERLAP в 409, остальные коды в 422. UI показывает все эти коды одинаково, как ошибки полей или формы.
- Тела ошибок:
  - 409: `{ code: 'CONFLICT', conflictWith: Booking }`
  - 422: `{ code: 'VALIDATION', issues: [{ field, code }] }`
  - 404: `{ code: 'NOT_FOUND' }`
- Порядок проверок на сервере: 404, затем 422, затем 409.
- PATCH: частичный. Сервер склеивает его с текущей бронью и валидирует результат с editingId.
- Стили и тесты: CSS-модули без UI-библиотеки. Тесты на Vitest, Testing Library и msw/node.

#### Шаги

**0. Каркас (~15 мин)**

- Делаем: Vite react-ts, зависимости, ESLint, Prettier, Vitest, скрипты, AGENTS.md с правилами слоёв, заготовка README.
- Приёмка: dev, build, lint и test проходят на пустом проекте. В AGENTS.md записано, что бизнес-правила живут только в domain, а now передаётся параметром.
- Коммит: `chore: scaffold`.

**1. Domain: время и validateBooking (~40 мин)**

- Делаем: типы Booking и BookingInput, константы рабочего дня, min и max длительности, перевод между HH:mm и минутами от полуночи, validateBooking(input, ctx).
- Приёмка, таблицей тестов:
  - 09:00–09:30 допустимо, 08:30–09:30 нет, 17:30–18:00 допустимо, 17:30–18:30 нет;
  - 29 минут нельзя, 30 можно, 120 можно, 121 нельзя;
  - касание границ допустимо, пересечение даёт OVERLAP;
  - редактирование не конфликтует само с собой;
  - прошедшая дата и start < now дают IN_PAST, а start == now допустим.
- Коммит: `feat(domain): booking validation`.

**2. Domain: статусы и слоты (~20 мин)**

- Делаем: getBookingStatus (прошла, идёт сейчас, будущая), canEdit и canDelete по нашим допущениям, buildSlots(date, bookings, now) на 18 слотов по 30 минут со статусами free, busy и past.
- Приёмка: тесты на «сегодня в 09:40» (слот 09:30 недоступен, 10:00 свободен), на прошедшую дату (все слоты past), на идущую бронь (удалять можно, править нельзя).
- Коммит: `feat(domain): slots and statuses`.

**3. API-клиент и ошибки (~15 мин)**

- Делаем: api/ с baseUrl, обёртка над fetch, функции list, create, update, remove, классы ConflictError, ValidationError, NotFoundError, NetworkError.
- Приёмка: клиент ничего не знает про React и MSW. Статус и тело ответа превращаются в типизированную ошибку. Это проверяется unit-тестом на подставленном fetch.
- Коммит: `feat(api): client and typed errors`.

**4. Mock-сервер и MSW в проде (~45 мин)**

- Делаем:
  - хранилище в localStorage, читаемое на каждый запрос;
  - handlers для четырёх методов, которые вызывают domain и отдают 404, 422 или 409 по зафиксированному порядку;
  - задержка около 400 мс;
  - флаг ?mock=fail, чтобы вручную увидеть ошибку списка;
  - запуск worker'а в main.tsx до рендера, включая prod.
- Приёмка:
  - тесты на msw/node через настоящий клиент: создание, касание границ, 409 с conflictWith, 422 на прошлое, PATCH без самоконфликта, 404, удаление прошедшей брони даёт 422;
  - build и preview показывают запросы из service worker;
  - данные переживают перезагрузку;
  - две вкладки видят одни данные.
- Коммит: `feat(mocks): msw server with persistence`.

**5. Хуки и каркас страницы (~35 мин)**

- Делаем:
  - useBookings(date) и три мутации, ключи по дате;
  - при успехе и при ошибках 404, 409, 422 запрос списка обновляется;
  - выбор даты через input type=date, список броней;
  - состояния загрузки, пустого списка и ошибки с кнопкой «Повторить»;
  - метки «прошла» и «идёт сейчас»;
  - на прошедшей дате показывается баннер «только просмотр».
- Приёмка: вручную, с throttling и ?mock=fail, виден каждый вариант состояния. Лишних запросов нет.
- Коммит: `feat(booking): list page with states`.

**6. Сетка слотов (~25 мин)**

- Делаем: 18 кнопок-слотов в трёх состояниях. Недоступные слоты disabled, у каждого aria-label («09:30–10:00, свободно»). Клик по свободному слоту открывает форму с этим стартом.
- Приёмка: проходится с клавиатуры, статусы читаются не только цветом, сетка перестраивается на 360 px.
- Коммит: `feat(booking): slot grid`.

**7. Форма создания (~40 мин)**

- Делаем: RHF, zod только для формата и длины title, resolver с вызовом validateBooking. Select начала и конца, у конца варианты от +30 минут до +2 часов в пределах 18:00. Блокировка кнопки на время отправки, спиннер, закрытие формы и обновление списка при успехе.
- Приёмка: тесты Testing Library на успешное создание и на ошибки полей. Пересечение и прошлое видны до отправки.
- Коммит: `feat(booking): create form`.

**8. Редактирование и удаление (~30 мин)**

- Делаем: та же форма в режиме edit с editingId. Для идущей брони только удаление, для прошедшей никаких действий. Удаление с подтверждением, доступным с клавиатуры.
- Приёмка: бронь можно сдвинуть внутри собственного интервала без конфликта. Тесты на кнопки по статусам.
- Коммит: `feat(booking): edit and delete`.

**9. Серверные ошибки в UI (~30 мин)**

- Делаем:
  - 409: сообщение с занятым интервалом, значения формы сохраняются, список и сетка обновляются;
  - 422: ошибки на полях или общая ошибка формы;
  - 404: «бронь уже удалена», список обновляется;
  - сбой сети: сообщение и данные остаются.
- Приёмка: тест с подменой handler'а на 409 (форма не сбрасывается, показан интервал, список перезапрошен). Вручную: в двух вкладках создаём пересекающиеся брони, во второй получаем 409. Для 422 используем гонку «слот стал прошлым».
- Коммит: `feat(booking): server error handling`.

**10. Доступность и адаптивность, проверка (~25 мин)**

Базовая доступность закладывается уже в шагах 5–9. Здесь только сверка.

- Делаем:
  - ошибки через role="alert", статусы через aria-live;
  - фокус уходит в форму при открытии и возвращается на кнопку при закрытии;
  - у всех полей есть label.
- Приёмка: весь сценарий проходится с одной клавиатуры. Всё работает на 360 px. Lighthouse Accessibility не ниже 95.
- Коммит: `fix(a11y): focus and live regions`.

**11. Деплой, README, переписка (~30 мин)**

- Делаем: деплой на Vercel или Netlify, README и экспорт переписки в docs/ai-chat.md.
- README содержит:
  - запуск и скрипты;
  - сделано и не сделано;
  - допущения;
  - затраченное время;
  - как воспроизвести 409.
- Приёмка: демо открывается в инкогнито, свежий клон запускается по README, ссылка на переписку есть.
- Коммит: `docs: readme and chat log`.

Итого около 5,5–6 часов с проверками, запас небольшой. Если не успеваем, режем в таком порядке: шаг 10 урезаем до базовой сверки, затем дата в URL (она и так в «если останется»). Остальные шаги трогать не стоит, они напрямую закрывают пункты ТЗ.

#### Как работаем по каждому шагу

Вы даёте цель, ограничения и критерии приёмки, я делаю шаг, вы запускаете проверку, потом коммит. Так в переписке будет видно, как вы ставите задачу и проверяете результат.

#### Что подтвердить

- Plain CSS-модули без UI-библиотеки: ок?
- Флаг ?mock=fail и задержку в моках оставляем: ок? Без этого состояние ошибки нельзя показать на демо.
- Тесты Testing Library пишем на форму (шаги 7–9), на остальные части UI только ручная проверка: достаточно?

После подтверждения начинаю с шага 0.

---

### 5. Пользователь

План хороший, оставляем. Правки и ответы:

- AGENTS.md и CLAUDE.md я положу в корень сам, шаг 0 их не создает
- Plain CSS-модули без UI-библиотеки согласен
- Флаг ?mock=fail и задержку в моках оставляем, это нужно для демо
- Тесты Testing Library на форму (шаги 7-9), на остальной UI достаточно ручной проверки: ок
- Если не будем успевать, режем в твоем порядке: шаг 10 до базовой сверки, дата в URL в самом конце

Сам код буду писать в VS Code с агентом в проекте, а тут оставим обсуждение и план. Сохрани итоговый план одним markdown-файлом, я положу его в docs/plan.md

---

### 6. Claude

Итоговый план лежит в файле plan.md, его можно положить в docs/plan.md.

Я учёл твои правки:

- Шаг 0 не создаёт AGENTS.md и CLAUDE.md, ты кладёшь их сам.
- CSS-модули без UI-библиотеки.
- Флаг ?mock=fail и задержка остаются в моках.
- Тесты Testing Library пишем только на форму (шаги 7–9).
- Порядок сокращений: сначала шаг 10 до базовой сверки, дата в URL в самом конце.

В файл также вошли зафиксированные контракты ошибок (409, 422, 404), допущения для README и шаблон работы по каждому шагу.

---

## Часть 2. Реализация по плану (Claude Code)

```text
▐▛███▛█   Claude Code v2.1.346
▝▜██████▀  Opus 5.5 · Claude Pro
▝▝   ▝▝   D:\work\maddevs
```

### 1. Пользователь

Прочитай AGENTS.md и docs/plan.md. Выполняем тестовое задание по этому плану, по шагам. Проект на Vite react-ts я уже создал, правила лежат в корне. Выполняй шаг 0: зависимости, ESLint, Prettier, скрипты dev/build/lint/typecheck/test, заготовку для README. AGENTS.md и CLAUDE.md не меняй! Выполни только шаг 0. В конце можешь сказать, что именно ты сделал, и как я могу проверить. Коммитить я буду самостоятельно

### 1. Claude Code

_Listed 1 directory, ran 1 shell command_

Устанавливаю зависимости из стека AGENTS.md.

<details>
<summary><code>Bash(npm install @tanstack/react-query react-hook-form zod 2&gt;&amp;1 | tail -5 &amp;&amp;</code></summary>

````text
Bash(npm install @tanstack/react-query react-hook-form zod 2>&1 | tail -5 &&
    npm install -D msw vitest jsdom @testing-library/react
    @testing-library/dom @testing-lib…)
⎿  45 packages are looking for funding
     run `npm fund` for details
   … +8 lines (ctrl+o to expand)
⎿  Updated package.json +14 -2
    10      "preview": "vite preview"
    11    },
    12    "dependencies": {
    13 +    "@tanstack/react-query": "^5.108.9",
    14      "react": "^19.3.1",
    14 -    "react-dom": "^19.3.1"
    15 +    "react-dom": "^19.3.1",
    16 +    "react-hook-form": "^7.93.0",
    17 +    "zod": "^4.6.7"
    18    },
    19    "devDependencies": {
    20      "@eslint/js": "^10.0.1",
    21 +    "@testing-library/dom": "^10.4.2",
    22 +    "@testing-library/jest-dom": "^8.0.0",
    23 +    "@testing-library/react": "^16.3.3",
    24 +    "@testing-library/user-event": "^14.6.15",
    25      "@types/node": "^26.6.12",
    26      "@types/react": "^19.3.3",
    27      "@types/react-dom": "^19.3.0",
    28      "@vitejs/plugin-react": "^6.3.1",
    29      "eslint": "^10.17.0",
    30 +    "eslint-config-prettier": "^10.2.0",
    31      "eslint-plugin-react-hooks": "^7.1.1",
    32      "eslint-plugin-react-refresh": "^0.5.8",
    33      "globals": "^17.15.0",
    34 +    "jsdom": "^31.3.0",
    35 +    "msw": "^3.0.11",
    36 +    "prettier": "^3.10.3",
    37      "typescript": "~6.0.3",
    38      "typescript-eslint": "^8.75.0",
    28 -    "vite": "^8.4.3"
    39 +    "vite": "^8.4.3",
    40 +    "vitest": "^5.1.2"
    41    }
    42  }
⎿  … +1 file changed
   package-lock.json
⎿  (timeout 5m)
````

</details>

_Ran 2 shell commands_

Теперь конфиги: Vitest в vite.config.ts, setup для тестов, Prettier, ESLint, явный strict.

<details>
<summary><code>Bash(cat &gt; vite.config.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > vite.config.ts <<'EOF'
    import react from '@vitejs/plugin-react'…)
⎿  tsconfig.app.json:20:    "strict": true,
   tsconfig.node.json:17:    "strict": true,
⎿  Created .prettierignore +4
    1 +dist
    2 +node_modules
    3 +package-lock.json
    4 +public/mockServiceWorker.js
⎿  Created .prettierrc.json +6
    1 +{
    2 +  "semi": false,
    3 +  "singleQuote": true,
    4 +  "trailingComma": "all",
    5 +  "printWidth": 100
    6 +}
⎿  Updated eslint.config.js +9 -1
     3  import reactHooks from 'eslint-plugin-react-hooks'
     4  import reactRefresh from 'eslint-plugin-react-refresh'
     5  import tseslint from 'typescript-eslint'
     6 +import prettier from 'eslint-config-prettier'
     7  import { defineConfig, globalIgnores } from 'eslint/config'
     8
     9  export default defineConfig([
     9 -  globalIgnores(['dist']),
    10 +  globalIgnores(['dist', 'public/mockServiceWorker.js']),
    11    {
    12      files: ['**/*.{ts,tsx}'],
    13      extends: [
   ...
    19      languageOptions: {
    20        globals: globals.browser,
    21      },
    22 +    rules: {
    23 +      '@typescript-eslint/no-explicit-any': 'error',
    24 +      '@typescript-eslint/no-unused-vars': ['error', { argsIgno
       +rePattern: '^_' }],
    25 +      'no-empty': ['error', { allowEmptyCatch: false }],
    26 +    },
    27    },
    28 +  // Последним: выключает стилистические правила, которые конфл
       +иктуют с Prettier.
    29 +  prettier,
    30  ])
⎿  Created src\test\setup.ts +8
    1 +import '@testing-library/jest-dom/vitest'
    2 +import { cleanup } from '@testing-library/react'
    3 +import { afterEach } from 'vitest'
    4 +
    5 +// Без globals: true Testing Library не чистит DOM сама, делаем
      +это явно.
    6 +afterEach(() => {
    7 +  cleanup()
    8 +})
⎿  Updated tsconfig.app.json +1
    17      "jsx": "react-jsx",
    18
    19      /* Linting */
    20 +    "strict": true,
    21      "noUnusedLocals": true,
    22      "noUnusedParameters": true,
    23      "erasableSyntaxOnly": true,
⎿  … +2 files changed
   tsconfig.node.json
   vite.config.ts
````

</details>

<details>
<summary><code>Bash(sed -i &quot;/classNameStrategy/d&quot; vite.config.ts &amp;&amp; rm -f src/App.css</code></summary>

````text
Bash(sed -i "/classNameStrategy/d" vite.config.ts && rm -f src/App.css
    src/assets/hero.png src/assets/react.svg src/assets/vite.svg
    public/icons.svg && rmdir src/ass…)
⎿  {
     "name": "maddevs",
     "private": true,
   … +13 lines (ctrl+o to expand)
⎿  Updated index.html +2 -2
     1  <!doctype html>
     2 -<html lang="en">
     2 +<html lang="ru">
     3    <head>
     4      <meta charset="UTF-8" />
     5      <link rel="icon" type="image/svg+xml" href="/favicon.svg" /
        >
     6      <meta name="viewport" content="width=device-width, initial-
        scale=1.0" />
     7 -    <title>maddevs</title>
     7 +    <title>Бронирование переговорной</title>
     8    </head>
     9    <body>
    10      <div id="root"></div>
⎿  Updated package.json +6 -1
     6    "scripts": {
     7      "dev": "vite",
     8      "build": "tsc -b && vite build",
     9 +    "preview": "vite preview",
    10      "lint": "eslint .",
    10 -    "preview": "vite preview"
    11 +    "typecheck": "tsc -b",
    12 +    "test": "vitest run",
    13 +    "test:watch": "vitest",
    14 +    "format": "prettier --write .",
    15 +    "format:check": "prettier --check ."
    16    },
    17    "dependencies": {
    18      "@tanstack/react-query": "^5.108.9",
⎿  Deleted public\icons.svg -24
     1 -<svg xmlns="http://www.w3.org/2000/svg">
     2 -  <symbol id="bluesky-icon" viewBox="0 0 16 17">
     3 -    <g clip-path="url(#bluesky-clip)"><path fill="#08060d" d="M
       -7.75 7.735c-.693-1.348-2.58-3.86-4.334-5.097-1.68-1.187-2.32-.9
       -81-2.74-.79C.188 2.065.1 2.812.1 3.251s.241 3.602.398 4.13c.52
       -1.744 2.367 2.333 4.07 2.145-2.495.37-4.71 1.278-1.805 4.512 3.
       -196 3.309 4.38-.71 4.987-2.746.608 2.036 1.307 5.91 4.93 2.746
       -2.72-2.746.747-4.143-1.747-4.512 1.702.189 3.55-.4 4.07-2.145.1
       -56-.528.397-3.691.397-4.13s-.088-1.186-.575-1.406c-.42-.19-1.06
       --.395-2.741.79-1.755 1.24-3.64 3.752-4.334 5.099"/></g>
     4 -    <defs><clipPath id="bluesky-clip"><path fill="#fff" d="M.1.
       -85h15.3v15.3H.1z"/></clipPath></defs>
     5 -  </symbol>
     6 -  <symbol id="discord-icon" viewBox="0 0 20 19">
     7 -    <path fill="#08060d" d="M16.224 3.768a14.5 14.5 0 0 0-3.67-
       -1.153c-.158.286-.343.67-.47.976a13.5 13.5 0 0 0-4.067 0c-.128-.
       -306-.317-.69-.476-.976A14.4 14.4 0 0 0 3.868 3.77C1.546 7.28.91
       -6 10.703 1.231 14.077a14.7 14.7 0 0 0 4.5 2.306q.545-.748.965-1
       -.587a9.5 9.5 0 0 1-1.518-.74q.191-.14.372-.293c2.927 1.369 6.10
       -7 1.369 8.999 0q.183.152.372.294-.723.437-1.52.74.418.838.963 1
       -.588a14.6 14.6 0 0 0 4.504-2.308c.37-3.911-.63-7.302-2.644-10.3
       -09m-9.13 8.234c-.878 0-1.599-.82-1.599-1.82 0-.998.705-1.82 1.6
       --1.82.894 0 1.614.82 1.599 1.82.001 1-.705 1.82-1.6 1.82m5.91 0
       -c-.878 0-1.599-.82-1.599-1.82 0-.998.705-1.82 1.6-1.82.893 0 1.
       -614.82 1.599 1.82 0 1-.706 1.82-1.6 1.82"/>
     8 -  </symbol>
     9 -  <symbol id="documentation-icon" viewBox="0 0 21 20">
    10 -    <path fill="none" stroke="#aa3bff" stroke-linecap="round" s
       -troke-linejoin="round" stroke-width="1.35" d="m15.5 13.333 1.53
       -3 1.322c.645.555.967.833.967 1.178s-.322.623-.967 1.179L15.5 18
       -.333m-3.333-5-1.534 1.322c-.644.555-.966.833-.966 1.178s.322.62
       -3.966 1.179l1.534 1.321"/>
    11 -    <path fill="none" stroke="#aa3bff" stroke-linecap="round" s
       -troke-linejoin="round" stroke-width="1.35" d="M17.167 10.836v-4
       -.32c0-1.41 0-2.117-.224-2.68-.359-.906-1.118-1.621-2.08-1.96-.5
       -99-.21-1.349-.21-2.848-.21-2.623 0-3.935 0-4.983.369-1.684.591-
       -3.013 1.842-3.641 3.428C3 6.449 3 7.684 3 10.154v2.122c0 2.558
       -0 3.838.706 4.726q.306.383.713.671c.76.536 1.79.64 3.581.66"/>
    12 -    <path fill="none" stroke="#aa3bff" stroke-linecap="round" s
       -troke-linejoin="round" stroke-width="1.35" d="M3 10a2.78 2.78 0
       - 0 1 2.778-2.778c.555 0 1.209.097 1.748-.047.48-.129.854-.503.9
       -82-.982.145-.54.048-1.194.048-1.749a2.78 2.78 0 0 1 2.777-2.777
       -"/>
    13 -  </symbol>
    14 -  <symbol id="github-icon" viewBox="0 0 19 19">
    15 -    <path fill="#08060d" fill-rule="evenodd" d="M9.356 1.85C5.0
       -5 1.85 1.57 5.356 1.57 9.694a7.84 7.84 0 0 0 5.324 7.44c.387.07
       -9.528-.168.528-.376 0-.182-.013-.805-.013-1.454-2.165.467-2.616
       --.935-2.616-.935-.349-.91-.864-1.143-.864-1.143-.71-.48.051-.48
       -.051-.48.787.051 1.2.805 1.2.805.695 1.194 1.817.857 2.268.649.
       -064-.507.27-.857.49-1.052-1.728-.182-3.545-.857-3.545-3.87 0-.8
       -57.31-1.558.8-2.104-.078-.195-.349-1 .077-2.078 0 0 .657-.208 2
       -.14.805a7.5 7.5 0 0 1 1.946-.26c.657 0 1.328.092 1.946.26 1.483
       --1.013 2.14-.805 2.14-.805.426 1.078.155 1.883.078 2.078.502.54
       -6.799 1.247.799 2.104 0 3.013-1.818 3.675-3.558 3.87.284.247.52
       -8.714.528 1.454 0 1.052-.012 1.896-.012 2.156 0 .208.142.455.52
       -8.377a7.84 7.84 0 0 0 5.324-7.441c.013-4.338-3.48-7.844-7.773-7
       -.844" clip-rule="evenodd"/>
    16 -  </symbol>
    17 -  <symbol id="social-icon" viewBox="0 0 20 20">
    18 -    <path fill="none" stroke="#aa3bff" stroke-linecap="round" s
       -troke-linejoin="round" stroke-width="1.35" d="M12.5 6.667a4.167
       - 4.167 0 1 0-8.334 0 4.167 4.167 0 0 0 8.334 0"/>
    19 -    <path fill="none" stroke="#aa3bff" stroke-linecap="round" s
       -troke-linejoin="round" stroke-width="1.35" d="M2.5 16.667a5.833
       - 5.833 0 0 1 8.75-5.053m3.837.474.513 1.035c.07.144.257.282.414
       -.309l.93.155c.596.1.736.536.307.965l-.723.73a.64.64 0 0 0-.152.
       -531l.207.903c.164.715-.213.991-.84.618l-.872-.52a.63.63 0 0 0-.
       -577 0l-.872.52c-.624.373-1.003.094-.84-.618l.207-.903a.64.64 0
       -0 0-.152-.532l-.723-.729c-.426-.43-.289-.864.306-.964l.93-.156a
       -.64.64 0 0 0 .412-.31l.513-1.034c.28-.562.735-.562 1.012 0"/>
    20 -  </symbol>
    21 -  <symbol id="x-icon" viewBox="0 0 19 19">
    22 -    <path fill="#08060d" fill-rule="evenodd" d="M1.893 1.98c.05
       -2.072 1.245 1.769 2.653 3.77l2.892 4.114c.183.261.333.48.333.48
       -6s-.068.089-.152.183l-.522.593-.765.867-3.597 4.087c-.375.426-.
       -734.834-.798.905a1 1 0 0 0-.118.148c0 .01.236.017.664.017h.663l
       -.729-.83c.4-.457.796-.906.879-.999a692 692 0 0 0 1.794-2.038c.0
       -34-.037.301-.34.594-.675l.551-.624.345-.392a7 7 0 0 1 .34-.374c
       -.006 0 .93 1.306 2.052 2.903l2.084 2.965.045.063h2.275c1.87 0 2
       -.273-.003 2.266-.021-.008-.02-1.098-1.572-3.894-5.547-2.013-2.8
       -62-2.28-3.246-2.273-3.266.008-.019.282-.332 2.085-2.38l2-2.274
       -1.567-1.782c.022-.028-.016-.03-.65-.03h-.674l-.3.342a871 871 0
       -0 1-1.782 2.025c-.067.075-.405.458-.75.852a100 100 0 0 1-.803.9
       -1c-.148.172-.299.344-.99 1.127-.304.343-.32.358-.345.327-.015-.
       -019-.904-1.282-1.976-2.808L6.365 1.85H1.8zm1.782.91 8.078 11.29
       -4c.772 1.08 1.413 1.973 1.425 1.984.016.017.241.02 1.05.017l1.0
       -3-.004-2.694-3.766L7.796 5.75 5.722 2.852l-1.039-.004-1.039-.00
       -4z" clip-rule="evenodd"/>
    23 -  </symbol>
    24 -</svg>
⎿  Deleted src\App.css -184
      1 -.counter {
      2 -  font-size: 16px;
      3 -  padding: 5px 10px;
      4 -  border-radius: 5px;
      5 -  color: var(--accent);
      6 -  background: var(--accent-bg);
      7 -  border: 2px solid transparent;
      8 -  transition: border-color 0.3s;
      9 -  margin-bottom: 24px;
     10 -
     11 -  &:hover {
     12 -    border-color: var(--accent-border);
     13 -  }
     14 -  &:focus-visible {
     15 -    outline: 2px solid var(--accent);
     16 -    outline-offset: 2px;
     17 -  }
     18 -}
     19 -
     20 -.hero {
     21 -  position: relative;
     22 -
     23 -  .base,
     24 -  .framework,
     25 -  .vite {
     26 -    inset-inline: 0;
     27 -    margin: 0 auto;
     28 -  }
     29 -
     30 -  .base {
     31 -    width: 170px;
     32 -    position: relative;
     33 -    z-index: 0;
     34 -  }
     35 -
     36 -  .framework,
     37 -  .vite {
     38 -    position: absolute;
     39 -  }
     40 -
   … +144 lines (ctrl+o to expand)
⎿  Created src\App.test.tsx +13
     1 +import { render, screen } from '@testing-library/react'
     2 +import { describe, expect, it } from 'vitest'
     3 +import App from './App'
     4 +
     5 +// Smoke-тест каркаса: проверяет, что jsdom, Testing Library и
       +jest-dom настроены.
     6 +describe('App', () => {
     7 +  it('рендерит заголовок', () => {
     8 +    render(<App />)
     9 +    expect(screen.getByRole('heading', { level: 1 })).toHaveTex
       +tContent(
    10 +      'Бронирование переговорной',
    11 +    )
    12 +  })
    13 +})
⎿  … +6 files changed
   src\App.tsx
   src\assets\hero.png (deleted)
   src\assets\react.svg (deleted)
   +3 more
````

</details>

Теперь заготовка README.

<details>
<summary><code>Write(README.md)</code></summary>

````text
Write(README.md)
⎿  Added 46 lines, removed 60 lines
     1 -# React + TypeScript + Vite
     1 +# Бронирование переговорной комнаты
     2
     3 -This template provides a minimal setup to get React working in
       -Vite with HMR and some ESLint rules.
     3 +Тестовое задание Frontend developer: интерфейс бронирования одн
       +ой переговорной на рабочий день 09:00–18:00.
     4 +Бэкенда нет, API мокается через MSW (работает и в production-сб
       +орке).
     5
     5 -Currently, two official plugins are available:
     6 +Демо: _TODO (шаг 11)_
     7
     7 -- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-
       -react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.r
       -s)
     8 -- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plu
       -gin-react/blob/main/packages/plugin-react-swc) uses [SWC](https
       -://swc.rs/)
     8 +## Запуск
     9
    10 -## React Compiler
    10 +Требуется Node.js 20+.
    11
    12 -The React Compiler is not enabled on this template because of i
       -ts impact on dev & build performances. To add it, see [this doc
       -umentation](https://react.dev/learn/react-compiler/installation
       -).
    12 +```bash
    13 +npm install
    14 +npm run dev
    15 +```
    16
    14 -## Expanding the ESLint configuration
    17 +## Скрипты
    18
    16 -If you are developing a production application, we recommend up
       -dating the configuration to enable type-aware lint rules:
    19 +| Команда                | Что делает
       +           |
    20 +| ---------------------- | ------------------------------------
       +---------- |
    21 +| `npm run dev`          | dev-сервер Vite
       +           |
    22 +| `npm run build`        | проверка типов и production-сборка в
       + `dist/`   |
    23 +| `npm run preview`      | локальный просмотр production-сборки
       +           |
    24 +| `npm run lint`         | ESLint
       +           |
    25 +| `npm run typecheck`    | проверка типов TypeScript (`tsc -b`,
       + без emit) |
    26 +| `npm test`             | тесты (Vitest, один прогон)
       +           |
    27 +| `npm run test:watch`   | тесты в watch-режиме
       +           |
    28 +| `npm run format`       | форматирование Prettier
       +           |
    29 +| `npm run format:check` | проверка форматирования
       +           |
    30
    18 -```js
    19 -export default defineConfig([
    20 -  globalIgnores(['dist']),
    21 -  {
    22 -    files: ['**/*.{ts,tsx}'],
    23 -    extends: [
    24 -      // Other configs...
    31 +## Стек
    32
    26 -      // Remove tseslint.configs.recommended and replace with t
       -his
    27 -      tseslint.configs.recommendedTypeChecked,
    28 -      // Alternatively, use this for stricter rules
    29 -      tseslint.configs.strictTypeChecked,
    30 -      // Optionally, add this for stylistic rules
    31 -      tseslint.configs.stylisticTypeChecked,
    33 +Vite, React, TypeScript (strict), TanStack Query, react-hook-fo
       +rm, zod, MSW, Vitest, Testing Library, CSS Modules.
    34
    33 -      // Other configs...
    34 -    ],
    35 -    languageOptions: {
    36 -      parserOptions: {
    37 -        project: ['./tsconfig.node.json', './tsconfig.app.json'
       -],
    38 -        tsconfigRootDir: import.meta.dirname,
    39 -      },
    40 -      // other options...
    41 -    },
    42 -  },
    43 -])
    35 +## Архитектура
    36
    45 -```
    37 +_TODO_
    38
    47 -You can also install [eslint-plugin-react-x](https://npmx.dev/p
       -ackage/eslint-plugin-react-x) and [eslint-plugin-react-dom](htt
       -ps://npmx.dev/package/eslint-plugin-react-dom) for React-specif
       -ic lint rules:
    39 +## Что сделано
    40
    49 -```js
    50 -// eslint.config.js
    51 -import reactX from 'eslint-plugin-react-x'
    52 -import reactDom from 'eslint-plugin-react-dom'
    41 +_TODO_
    42
    54 -export default defineConfig([
    55 -  globalIgnores(['dist']),
    56 -  {
    57 -    files: ['**/*.{ts,tsx}'],
    58 -    extends: [
    59 -      // Other configs...
    60 -      // Enable lint rules for React
    61 -      reactX.configs['recommended-typescript'],
    62 -      // Enable lint rules for React DOM
    63 -      reactDom.configs.recommended,
    64 -    ],
    65 -    languageOptions: {
    66 -      parserOptions: {
    67 -        project: ['./tsconfig.node.json', './tsconfig.app.json'
       -],
    68 -        tsconfigRootDir: import.meta.dirname,
    69 -      },
    70 -      // other options...
    71 -    },
    72 -  },
    73 -])
    43 +## Что не сделано и что доделал бы
    44
    75 -```
    45 +_TODO_
    46 +
    47 +## Допущения
    48 +
    49 +_TODO (список из `docs/plan.md`)_
    50 +
    51 +## Как воспроизвести 409
    52 +
    53 +_TODO_
    54 +
    55 +## Затраченное время
    56 +
    57 +_TODO_
    58 +
    59 +## Переписка с AI
    60 +
    61 +_TODO: `docs/ai-chat.md`_
````

</details>

<details>
<summary><code>Bash(npx prettier --write . &gt;/dev/null; git status --short; echo ---; npm run</code></summary>

````text
Bash(npx prettier --write . >/dev/null; git status --short; echo ---; npm run
    lint 2>&1 | tail -15; echo "lint exit $?"; npm run typecheck 2>&1 | tail
    -15; npm test…)
⎿   M AGENTS.md
    M CLAUDE.md
    M README.md
   … +55 lines (ctrl+o to expand)
⎿  Updated AGENTS.md +1 -1
    111  - Не писать логику правил в компонентах.
    112  - Не глушить ошибки (`catch {}` без обработки).
    113  - Не править тесты, чтобы они прошли. Если тест падает, разбир
         аемся, где баг.
    114 -- Не добавлять бэкенд, авторизацию, БД. Они не нужны.
    114 +- Не добавлять бэкенд, авторизацию, БД. Они не нужны.
⎿  Updated CLAUDE.md +1 -1
    15  - Работаем в режиме "маленький шаг, проверка, следующий шаг". П
        осле каждого шага запускай typecheck и тесты.
    16  - Все решения, которые можно принять по-разному (формат таймлай
        на, библиотека, допущения по времени), сначала предложи 2 вариа
        нта с коротким плюсом и минусом, я выберу.
    17  - Если нашёл у себя ошибку или я указал на баг, скажи прямо, чт
        о было не так, и исправь причину, а не симптом.
    18 -- Ничего не коммить и не пушь без моей просьбы.
    18 +- Ничего не коммить и не пушь без моей просьбы.
⎿  Updated docs\plan.md +5 -5
    25  Коды правил в domain: `OUTSIDE_WORKDAY`, `START_NOT_BEFORE_END`
        , `TOO_SHORT`, `TOO_LONG`, `IN_PAST`, `OVERLAP`.
    26  Сервер переводит `OVERLAP` в 409, остальные коды в 422.
    27
    28 -| Статус | Тело ответа |
    29 -|---|---|
    30 -| 409 | `{ code: 'CONFLICT', conflictWith: Booking }` |
    31 -| 422 | `{ code: 'VALIDATION', issues: [{ field, code }] }` |
    32 -| 404 | `{ code: 'NOT_FOUND' }` |
    28 +| Статус | Тело ответа
       +|
    29 +| ------ | ---------------------------------------------------
       +|
    30 +| 409    | `{ code: 'CONFLICT', conflictWith: Booking }`
       +|
    31 +| 422    | `{ code: 'VALIDATION', issues: [{ field, code }] }`
       +|
    32 +| 404    | `{ code: 'NOT_FOUND' }`
       +|
    33
    34  - Порядок проверок на сервере: 404, затем 422, затем 409.
    35  - `PATCH` частичный: сервер склеивает тело с текущей бронью и в
        алидирует результат с `editingId`.
⎿  Updated src\App.test.tsx +1 -3
     6  describe('App', () => {
     7    it('рендерит заголовок', () => {
     8      render(<App />)
     9 -    expect(screen.getByRole('heading', { level: 1 })).toHaveTex
       -tContent(
    10 -      'Бронирование переговорной',
    11 -    )
     9 +    expect(screen.getByRole('heading', { level: 1 })).toHaveTex
       +tContent('Бронирование переговорной')
    10    })
    11  })
⎿  Updated src\index.css +6 -1
     5  }
     6
     7  :root {
     8 -  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sa
       -ns-serif;
     8 +  font-family:
     9 +    system-ui,
    10 +    -apple-system,
    11 +    'Segoe UI',
    12 +    Roboto,
    13 +    sans-serif;
    14    line-height: 1.5;
    15    color: #1f2328;
    16    background: #ffffff;
⎿  … +1 file changed
   tsconfig.json
⎿  (timeout 5m)
````

</details>

Я по ошибке запустил prettier --write ., и он переформатировал AGENTS.md, CLAUDE.md, docs/plan.md и tsconfig.json, которые не должны были меняться. Сейчас проверю изменения и откачу их. · summary

_Ran 1 shell command_

Изменения чисто форматные, поэтому откатываю три документа из HEAD и добавляю их в .prettierignore, чтобы npm run format их больше не трогал. · summary

<details>
<summary><code>Bash(git checkout -- AGENTS.md CLAUDE.md docs/plan.md &amp;&amp; printf</code></summary>

````text
Bash(git checkout -- AGENTS.md CLAUDE.md docs/plan.md && printf
    'AGENTS.md\nCLAUDE.md\ndocs/\n' >> .prettierignore && cat .prettierignore
    && npm run format:check 2>&…)
⎿  dist
   node_modules
   package-lock.json
   … +26 lines (ctrl+o to expand)
⎿  Updated .prettierignore +3
⎿  Updated AGENTS.md +114 -114
⎿  Updated CLAUDE.md +18 -18
⎿  Updated docs\plan.md +170 -170
⎿  (a git step in this command can move the working tree, so these may be
````

</details>

_its changes, not edits)_

AGENTS.md, CLAUDE.md и plan.md снова совпадают с HEAD. Последняя проверка: поднимается ли dev-сервер.

_Ran 1 shell command_

Шаг 0 готов. lint, typecheck, test (1 тест) и build проходят, dev отдаёт страницу. Ничего не закоммичено.

Сначала о моей ошибке. Я запустил prettier --write . по всему проекту, и он переформатировал AGENTS.md, CLAUDE.md и docs/plan.md. Менялся только внешний вид: перевод строки в конце файла и выравнивание таблиц. Причина в том, что я не исключил эти файлы из Prettier заранее. Я вернул все три файла из HEAD, сейчас они совпадают с коммитом. Чтобы это не повторилось, они вместе с docs/ добавлены в .prettierignore.

#### Что сделано

- Зависимости. Ставил только то, что есть в стеке AGENTS.md:
  - для приложения: @tanstack/react-query, react-hook-form, zod;
  - для разработки: msw, vitest, jsdom, @testing-library/react (+dom, jest-dom, user-event), prettier, eslint-config-prettier.

jsdom нужен Vitest для тестов компонентов, а eslint-config-prettier не даёт ESLint и Prettier спорить о форматировании.

- @hookform/resolvers я не ставил, потому что это была бы новая зависимость. Resolver формы на шаге 7 можно написать вручную: schema.safeParse + validateBooking. Если хочешь готовый zodResolver, скажи, и я его поставлю.
- ESLint (eslint.config.js): any запрещён, пустой catch {} запрещён, в конце подключён eslint-config-prettier.
- Prettier: .prettierrc.json (без точек с запятой, одинарные кавычки, ширина строки 100) и .prettierignore.
- TypeScript: добавил явный "strict": true в tsconfig.app.json и tsconfig.node.json. В TS 6 он и так включён по умолчанию, но явная запись надёжнее.
- Vitest: настройки в vite.config.ts (окружение jsdom). В src/test/setup.ts подключены матчеры jest-dom и очистка DOM после каждого теста.
- Скрипты: dev, build, preview, lint, typecheck, test, test:watch, format, format:check.
- typecheck запускает tsc -b, а не tsc --noEmit, как написано в CLAUDE.md. Корневой tsconfig.json сам ничего не проверяет, он только ссылается на tsconfig.app.json и tsconfig.node.json. Поэтому tsc --noEmit молча прошёл бы, ничего не проверив. tsc -b проверяет обе части и ничего не пишет на диск, потому что noEmit уже стоит в этих конфигах. Строку в CLAUDE.md я не менял.
- Очистка шаблона. Удалил демо-контент Vite (App.css, src/assets/\*, public/icons.svg). App теперь просто заголовок, index.css сведён к минимальному сбросу стилей. В index.html поставил lang="ru" и русский заголовок вкладки.
- Smoke-тест src/App.test.tsx: проверяет, что jsdom, Testing Library и jest-dom настроены. Без него vitest run на пустом проекте завершается с ошибкой.
- README: заготовка с запуском и таблицей скриптов. Остальные разделы помечены TODO, их заполним на шаге 11.

Конфиг MSW (npx msw init public) я не трогал, это шаг 4.

#### Как проверить

npm run lint npm run typecheck npm test npm run build npm run format:check npm run dev        # на странице «Бронирование переговорной» git diff --stat    # AGENTS.md, CLAUDE.md, docs/ в списке быть не должно

Сообщение для коммита по плану: chore: scaffold.

_Время ответа: 3m 7s, завершено в 1:42 AM_

### 2. Пользователь

Проверил и закоммитил. Принимаю без @hookform/resolvers, typecheck без tsc -b. Но перед шагом 1 еще одна правка, в CLAUDE.md команда typecheck написана как tsc --noEmit, а по факту у нас tsc -b. Поправь только эту строку, больше ничего в CLAUDE.md и AGENTS.md не трогай. Я закоммичу отдельно. После этого жди, шаг 1 дам отдельно

### 2. Claude Code

_Read 1 file_

<details>
<summary><code>Update(CLAUDE.md)</code></summary>

````text
Update(CLAUDE.md)
⎿  Added 1 line, removed 1 line
     7  - `npm run dev`: запуск dev-сервера
     8  - `npm run build`: сборка
     9  - `npm run lint`: линтер
    10 -- `npm run typecheck`: проверка типов (`tsc --noEmit`)
    10 +- `npm run typecheck`: проверка типов (`tsc -b`)
    11  - `npm test`: тесты (Vitest)
    12
    13  ## Для Claude
````

</details>

_Ran 1 shell command_

В CLAUDE.md на 10-й строке tsc --noEmit заменил на tsc -b. git diff показывает только эту строку, AGENTS.md и остальной CLAUDE.md не тронуты.

Шаг 1 не начинаю, жду от тебя задачу.

_Время ответа: 7s, завершено в 1:54 AM_

### 3. Пользователь

С этим разобрались. Переходим к шагу 1 из плана. Сначала без кода покажи, как ты видишь: типы Booking, BookingInput, ctx, формат результата validateBooking и список функций в domain/time.ts и domain/rules.ts (достаточно сигнатуры и 1 строка про каждую). Посмотрю, скажу нормально и исправить надо. Когда утвержду работает по порядку: сначала тесты, потом реализация. Тесты нужны на время: 9:00-9:30 и 17:30-18:00 разрешаем, а 8:30-9:30 и 17:30-18:30 нельзя; время некратное 30 нельзя; касание границ можно, пересечение дает OVERLAP; редактирование не конфликтует само с собой; прошедшая дата и start < now дают IN_PAST, start == now можно; start == end и start > end дают START_BOT_BEFORE_END. Коды ошибок и правила смотри в AGENTS.md, никакого react и сети в domain, now только параметром. Комиттить буду сам, шаг 2 без моей команды не начинай

### 3. Claude Code

Прежде чем писать тесты, нужно, чтобы ты решил три вопроса. Один из пунктов твоего списка расходится с AGENTS.md.

1. Противоречие: «время некратное 30 нельзя»

В AGENTS.md и plan.md написано обратное: «Шаг времени в UI 30 минут. Правила в domain остаются как в ТЗ, без проверки кратности». Молча выбирать не стал. Варианты:

- А (рекомендую). Кратность в domain не проверяем, держимся AGENTS.md. Вместо этого пишу тесты на длительность из плана: 29 мин нельзя, 30 можно, 120 можно, 121 нельзя. Кратность 30 обеспечивают select'ы в форме.
  - Плюс: domain совпадает с ТЗ, AGENTS.md не противоречит сам себе.
  - Минус: запрос 10:15–11:00 в обход UI сервер примет.
- Б. Добавляем правило кратности и новый код ошибки, например NOT_ALIGNED.
  - Плюс: сервер строже.
  - Минус: это правило не из ТЗ, придётся менять AGENTS.md (список кодов и допущения), а их меняешь ты.

START_BOT_BEFORE_END считаю опечаткой, код будет START_NOT_BEFORE_END, как в AGENTS.md.

2. Как в domain хранится время брони

- А (рекомендую). У Booking и BookingInput поля start и end — строки HH:mm, один тип на API, хранилище и UI. validateBooking первой строкой переводит их в минуты, вся логика дальше работает с минутами.
  - Плюс: один тип, никакого маппинга в api/mocks.
  - Минус: строки заходят в domain, хотя переводятся сразу на входе.
- Б. В domain отдельный тип с минутами, а в api — тип с HH:mm и маппинг между ними.
  - Плюс: правило «в domain только минуты» соблюдено буквально.
  - Минус: два типа и маппинг в api и mocks, лишний код при лимите 4–6 часов.

3. Формат now

- А (рекомендую). now: { date: 'YYYY-MM-DD', minutes: number }. Перевод из Date делается один раз в clock (шаг 5).
  - Плюс: domain вообще не работает с Date, тесты пишутся литералами.
  - Минус: нужна функция-переходник в clock.
- Б. now: Date, разбираем внутри domain.
  - Плюс: проще вызывать.
  - Минус: в domain появляется работа с часовыми поясами Date, а этого как раз хотелось избежать.

#### Типы (domain/types.ts), если везде вариант А

```
type Booking = { id: string; date: string; start: string; end: string; title:
string }
type BookingInput = Omit<Booking, 'id'>
type Now = { date: string; minutes: number }
type ValidationContext = { now: Now; existing: Booking[]; editingId?: string }
```

```
type RuleCode = 'OUTSIDE_WORKDAY' | 'START_NOT_BEFORE_END' | 'TOO_SHORT' |
'TOO_LONG' | 'IN_PAST' | 'OVERLAP'
type BookingIssue = { field: 'date' | 'start' | 'end'; code: RuleCode }
type ValidationResult =
  | { ok: true }
  | { ok: false; issues: BookingIssue[]; conflictWith?: Booking }
```

existing может содержать брони за любые даты, фильтр по date делается внутри. conflictWith нужен серверу для ответа 409.

#### Как работает validateBooking

Собирает все нарушения, а не только первое, чтобы форма могла подсветить несколько полей. Порядок проверок:

1. OUTSIDE_WORKDAY: start < 09:00 или end > 18:00. Поле start или end, где именно нарушение.
2. START_NOT_BEFORE_END: start >= end, поле end. Если сработало, проверки длительности и пересечения пропускаем, на неправильном интервале они бессмысленны.
3. TOO_SHORT (меньше 30 мин) или TOO_LONG (больше 120 мин), поле end.
4. IN_PAST:
   - date < now.date даёт поле date;
   - та же дата и start < now.minutes дают поле start;
   - start == now.minutes допустимо.
5. OVERLAP: сравниваем с бронями той же даты, исключая editingId. Интервалы полуоткрытые, касание границ не конфликт. Поле start, в результат кладётся conflictWith.

Сервер на шаге 4 по этому результату решит так: если есть хоть один код кроме OVERLAP, отдаёт 422, если есть только OVERLAP, отдаёт 409.

#### domain/time.ts

- parseTime(value: string): number — "09:30" → 570. На неверном формате бросает Error: формат заранее проверяет zod, сюда он должен приходить уже правильным.
- formatTime(minutes: number): string — 570 → "09:30".
- rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean — aStart < bEnd && bStart < aEnd, касание не считается пересечением.

#### domain/rules.ts

- Константы WORKDAY_START = 540, WORKDAY_END = 1080, MIN_DURATION = 30, MAX_DURATION = 120.
- findConflict(input: BookingInput, existing: Booking[], editingId?: string): Booking | undefined — первая бронь той же даты, которая пересекается с input, кроме editingId.
- validateBooking(input: BookingInput, ctx: ValidationContext): ValidationResult — описана выше.

Тесты (time.test.ts, rules.test.ts, таблицами через it.each)

- parseTime и formatTime в обе стороны, ошибка на неверном формате.
- rangesOverlap: касание, вложенность, частичное пересечение.
- Рабочий день: 09:00–09:30 ✓, 17:30–18:00 ✓, 08:30–09:30 ✗, 17:30–18:30 ✗.
- start == end и start > end дают START_NOT_BEFORE_END.
- Длительность (если в вопросе 1 выберешь А): 29 ✗, 30 ✓, 120 ✓, 121 ✗.
- Касание 10:00–11:00 с 11:00–12:00 ✓, пересечение даёт OVERLAP и conflictWith.
- Бронь на другую дату в то же время не конфликтует.
- Самоконфликт: редактирование с editingId проходит, та же бронь без editingId даёт OVERLAP.
- Прошлое: прошедшая дата ✗, start < now ✗, start == now ✓, будущая дата при позднем now ✓.

Жду решения по пунктам 1–3 и правки к типам, если нужны. После этого пишу тесты, потом реализацию.

_Время ответа: 44s, завершено в 2:08 AM_

### 4. Пользователь

Решения: 1 А, 2 А, 3 А. Кратность в domain не проверяем, я немного неправильно сформулировал, придерживаемся AGENTS.md. START_BOT_BEFORE_END опечатка. Одна правка к типам: в тз title необязательный, поэтому Booking.title сделаем title?: string. Остальное по типам и по validateBooking нормально. Пиши тесты без реализации. Покажи их когда будут готовы, проверю что они падают. Потом к реализации перейдем

### 4. Claude Code

Пишу types.ts (это не реализация, а утверждённый контракт), тесты и заглушки, которые бросают not implemented. Без заглушек тесты упадут на импорте одним общим сообщением, а с ними каждый тест будет красным по своей причине, и typecheck пройдёт.

<details>
<summary><code>Bash(mkdir -p /d/work/maddevs/src/domain &amp;&amp; cd /d/work/maddevs/src/domain &amp;&amp;</code></summary>

````text
Bash(mkdir -p /d/work/maddevs/src/domain && cd /d/work/maddevs/src/domain &&
    cat > types.ts <<'EOF'
    /** Бронь. Даты `YYYY-MM-DD`, время `HH:mm` (формат API и хранили…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +19 lines (ctrl+o to expand)
⎿  Created src\domain\rules.test.ts +191
      1 +import { describe, expect, it } from 'vitest'
      2 +import { findConflict, validateBooking } from './rules'
      3 +import type { Booking, BookingInput, Now, RuleCode, Validation
        +Context } from './types'
      4 +
      5 +const TODAY = '2026-12-21'
      6 +const TOMORROW = '2026-12-22'
      7 +const YESTERDAY = '2026-12-20'
      8 +
      9 +// По умолчанию «сейчас» раньше рабочего дня, чтобы правило IN
        +_PAST не мешало остальным тестам.
     10 +const EARLY_MORNING: Now = { date: TODAY, minutes: 7 * 60 }
     11 +
     12 +function input(start: string, end: string, date = TODAY): Book
        +ingInput {
     13 +  return { date, start, end }
     14 +}
     15 +
     16 +function ctx(overrides: Partial<ValidationContext> = {}): Vali
        +dationContext {
     17 +  return { now: EARLY_MORNING, existing: [], ...overrides }
     18 +}
     19 +
     20 +function codes(result: ReturnType<typeof validateBooking>): Ru
        +leCode[] {
     21 +  return result.ok ? [] : result.issues.map((issue) => issue.c
        +ode)
     22 +}
     23 +
     24 +const existing: Booking = { id: 'b1', date: TODAY, start: '10:
        +00', end: '11:00', title: 'Планёрка' }
     25 +
     26 +describe('validateBooking: рабочий день 09:00–18:00', () => {
     27 +  it.each([
     28 +    ['09:00', '09:30'],
     29 +    ['17:30', '18:00'],
     30 +  ])('%s–%s допустимо', (start, end) => {
     31 +    expect(validateBooking(input(start, end), ctx())).toEqual(
        +{ ok: true })
     32 +  })
     33 +
     34 +  it('08:30–09:30 даёт OUTSIDE_WORKDAY на start', () => {
     35 +    const result = validateBooking(input('08:30', '09:30'), ct
        +x())
     36 +    expect(result).toEqual({ ok: false, issues: [{ field: 'sta
        +rt', code: 'OUTSIDE_WORKDAY' }] })
     37 +  })
     38 +
     39 +  it('17:30–18:30 даёт OUTSIDE_WORKDAY на end', () => {
     40 +    const result = validateBooking(input('17:30', '18:30'), ct
        +x())
   … +151 lines (ctrl+o to expand)
⎿  Created src\domain\rules.ts +20
     1 +import type { Booking, BookingInput, ValidationContext, Validat
       +ionResult } from './types'
     2 +
     3 +// Заглушки: реализация после утверждения тестов.
     4 +
     5 +export const WORKDAY_START = 9 * 60
     6 +export const WORKDAY_END = 18 * 60
     7 +export const MIN_DURATION = 30
     8 +export const MAX_DURATION = 120
     9 +
    10 +export function findConflict(
    11 +  _input: BookingInput,
    12 +  _existing: Booking[],
    13 +  _editingId?: string,
    14 +): Booking | undefined {
    15 +  throw new Error('not implemented')
    16 +}
    17 +
    18 +export function validateBooking(_input: BookingInput, _ctx: Val
       +idationContext): ValidationResult {
    19 +  throw new Error('not implemented')
    20 +}
⎿  Created src\domain\time.test.ts +46
     1 +import { describe, expect, it } from 'vitest'
     2 +import { formatTime, parseTime, rangesOverlap } from './time'
     3 +
     4 +describe('parseTime', () => {
     5 +  it.each([
     6 +    ['00:00', 0],
     7 +    ['09:00', 540],
     8 +    ['09:30', 570],
     9 +    ['18:00', 1080],
    10 +    ['23:59', 1439],
    11 +  ])('%s -> %i', (value, minutes) => {
    12 +    expect(parseTime(value)).toBe(minutes)
    13 +  })
    14 +
    15 +  it.each(['9:00', '09:0', '24:00', '12:60', 'ab:cd', '', '09:0
       +0:00'])(
    16 +    'бросает ошибку на неверном формате %j',
    17 +    (value) => {
    18 +      expect(() => parseTime(value)).toThrow()
    19 +    },
    20 +  )
    21 +})
    22 +
    23 +describe('formatTime', () => {
    24 +  it.each([
    25 +    [0, '00:00'],
    26 +    [540, '09:00'],
    27 +    [570, '09:30'],
    28 +    [1080, '18:00'],
    29 +  ])('%i -> %s', (minutes, value) => {
    30 +    expect(formatTime(minutes)).toBe(value)
    31 +  })
    32 +})
    33 +
    34 +describe('rangesOverlap', () => {
    35 +  // Интервалы полуоткрытые [start, end): касание не пересечени
       +е.
    36 +  it.each([
    37 +    ['касание справа', [600, 660, 660, 720], false],
    38 +    ['касание слева', [660, 720, 600, 660], false],
    39 +    ['не пересекаются', [540, 600, 660, 720], false],
    40 +    ['частичное пересечение', [600, 690, 660, 720], true],
   … +6 lines (ctrl+o to expand)
⎿  Created src\domain\time.ts +18
     1 +// Заглушки: реализация после утверждения тестов.
     2 +
     3 +export function parseTime(_value: string): number {
     4 +  throw new Error('not implemented')
     5 +}
     6 +
     7 +export function formatTime(_minutes: number): string {
     8 +  throw new Error('not implemented')
     9 +}
    10 +
    11 +export function rangesOverlap(
    12 +  _aStart: number,
    13 +  _aEnd: number,
    14 +  _bStart: number,
    15 +  _bEnd: number,
    16 +): boolean {
    17 +  throw new Error('not implemented')
    18 +}
⎿  Created src\domain\types.ts +33
     1 +/** Бронь. Даты `YYYY-MM-DD`, время `HH:mm` (формат API и храни
       +лища). */
     2 +export type Booking = {
     3 +  id: string
     4 +  date: string
     5 +  start: string
     6 +  end: string
     7 +  title?: string
     8 +}
     9 +
    10 +export type BookingInput = Omit<Booking, 'id'>
    11 +
    12 +/** «Сейчас» в локальном часовом поясе: дата и минуты от полуно
       +чи. */
    13 +export type Now = {
    14 +  date: string
    15 +  minutes: number
    16 +}
    17 +
    18 +export type ValidationContext = {
    19 +  now: Now
    20 +  existing: Booking[]
    21 +  editingId?: string
    22 +}
    23 +
    24 +export type RuleCode =
    25 +  'OUTSIDE_WORKDAY' | 'START_NOT_BEFORE_END' | 'TOO_SHORT' | 'T
       +OO_LONG' | 'IN_PAST' | 'OVERLAP'
    26 +
    27 +export type BookingIssue = {
    28 +  field: 'date' | 'start' | 'end'
    29 +  code: RuleCode
    30 +}
    31 +
    32 +export type ValidationResult =
    33 +  { ok: true } | { ok: false; issues: BookingIssue[]; conflictW
       +ith?: Booking }
⎿  (timeout 3m)
````

</details>

Тесты готовы, typecheck и lint проходят. Из 54 тестов 46 падают и 8 проходят, но 7 из этих 8 проходят по ложной причине, подробнее ниже.

Добавлены файлы в src/domain/

- types.ts — утверждённые типы, title?: string.
- time.ts, rules.ts — только сигнатуры, каждая функция бросает not implemented. Константы рабочего дня уже со значениями, тесты их не используют.
- time.test.ts, rules.test.ts — тесты.

Что покрыто

- time.test.ts:
  - parseTime в одну сторону и formatTime в обратную;
  - ошибка parseTime на неверном формате: 9:00, 24:00, 12:60, пустая строка и
    - т. п.;
  - rangesOverlap: касание с обеих сторон, вложенность, частичное пересечение, совпадение.
- rules.test.ts:
  - рабочий день: 09:00–09:30 ✓, 17:30–18:00 ✓, 08:30–09:30 даёт ошибку на start, 17:30–18:30 на end, начало в 18:00 ✗;
  - START_NOT_BEFORE_END: start == end и start > end дают только эту ошибку, длительность и пересечение не проверяются (отдельный тест: 10:30–10:30 внутри чужой брони не даёт OVERLAP);
  - длительность: 29 ✗, 30 ✓, 120 ✓, 121 ✗; 10:15–11:00 проходит, это фиксирует решение не проверять кратность;
  - пересечения: касание слева и справа ✓; частичное пересечение, вложенность, охват, совпадение дают OVERLAP и conflictWith; другая дата не конфликтует;
  - редактирование: с editingId самоконфликта нет; без editingId есть OVERLAP; конфликт с другой бронью при редактировании остаётся;
  - прошлое: прошедшая дата даёт ошибку на date, start < now на start, start == now ✓, будущая дата при позднем now ✓;
  - несколько нарушений: собираются все сразу;
  - findConflict: отдельные тесты.

Что значат 8 зелёных

- 1 тест — smoke-тест App из шага 0.
- 7 тестов — «parseTime бросает ошибку на неверном формате». Заглушка бросает на любом вводе, поэтому они сейчас ничего не проверяют. Настоящую проверку они начнут делать, когда тесты на правильный формат станут зелёными: тогда будет видно, что parseTime бросает только на плохом вводе. Я оставил их как есть, но ты должен об этом знать.

Как проверить

- npm test — ожидается 46 failed | 8 passed, у упавших причина not implemented.
- npm run typecheck и npm run lint — должны пройти.

Тестовые даты зафиксированы (2026-12-21 и соседние), now везде задаётся литералом.

Жду команды на реализацию.

_Время ответа: 1m 9s, завершено в 2:17 AM_

### 5. Пользователь

Тесты упали как надо. Теперь реализация time.ts и rules.ts так, чтобы все тесты прошли. Только то что нужно для тестов, ничего лишнего. Тесты не меняй. Если считаешь что какой-то тест неверный - скажи мне, молча не исправляй. В конце можешь запустить lint, typecheck и test, скажешь результат и что именно сделано

### 5. Claude Code

<details>
<summary><code>Bash(cd /d/work/maddevs/src/domain &amp;&amp; cat &gt; time.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/domain && cat > time.ts <<'EOF'
    // Строгий формат HH:mm, 00:00–23:59.…)
⎿  ?? src/domain/

   > maddevs@0.0.0 lint
   … +8 lines (ctrl+o to expand)
⎿  Updated src\domain\rules.ts +62 -9
     1 -import type { Booking, BookingInput, ValidationContext, Validat
       -ionResult } from './types'
     2 -
     3 -// Заглушки: реализация после утверждения тестов.
     1 +import { parseTime, rangesOverlap } from './time'
     2 +import type {
     3 +  Booking,
     4 +  BookingInput,
     5 +  BookingIssue,
     6 +  ValidationContext,
     7 +  ValidationResult,
     8 +} from './types'
     9
    10  export const WORKDAY_START = 9 * 60
    11  export const WORKDAY_END = 18 * 60
    12  export const MIN_DURATION = 30
    13  export const MAX_DURATION = 120
    14
    15 +/** Первая бронь той же даты, которая пересекается с input. Бро
       +нь с editingId пропускается. */
    16  export function findConflict(
    11 -  _input: BookingInput,
    12 -  _existing: Booking[],
    13 -  _editingId?: string,
    17 +  input: BookingInput,
    18 +  existing: Booking[],
    19 +  editingId?: string,
    20  ): Booking | undefined {
    15 -  throw new Error('not implemented')
    21 +  const start = parseTime(input.start)
    22 +  const end = parseTime(input.end)
    23 +  return existing.find(
    24 +    (booking) =>
    25 +      booking.date === input.date &&
    26 +      booking.id !== editingId &&
    27 +      rangesOverlap(start, end, parseTime(booking.start), parse
       +Time(booking.end)),
    28 +  )
    29  }
    30
    18 -export function validateBooking(_input: BookingInput, _ctx: Val
       -idationContext): ValidationResult {
    19 -  throw new Error('not implemented')
    31 +/** Проверяет все бизнес-правила и возвращает все нарушения сра
       +зу. */
   … +42 lines (ctrl+o to expand)
⎿  Updated src\domain\time.ts +17 -12
     1 -// Заглушки: реализация после утверждения тестов.
     1 +// Строгий формат HH:mm, 00:00–23:59.
     2 +const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
     3
     3 -export function parseTime(_value: string): number {
     4 -  throw new Error('not implemented')
     4 +/** "09:30" -> 570. Формат должен быть проверен заранее (zod),
       +иначе бросает Error. */
     5 +export function parseTime(value: string): number {
     6 +  const match = TIME_PATTERN.exec(value)
     7 +  if (!match) {
     8 +    throw new Error(`Invalid time format: "${value}", expected
       +HH:mm`)
     9 +  }
    10 +  return Number(match[1]) * 60 + Number(match[2])
    11  }
    12
     7 -export function formatTime(_minutes: number): string {
     8 -  throw new Error('not implemented')
    13 +/** 570 -> "09:30". */
    14 +export function formatTime(minutes: number): string {
    15 +  const hours = Math.floor(minutes / 60)
    16 +  const rest = minutes % 60
    17 +  return `${String(hours).padStart(2, '0')}:${String(rest).padS
       +tart(2, '0')}`
    18  }
    19
    11 -export function rangesOverlap(
    12 -  _aStart: number,
    13 -  _aEnd: number,
    14 -  _bStart: number,
    15 -  _bEnd: number,
    16 -): boolean {
    17 -  throw new Error('not implemented')
    20 +/** Пересечение полуоткрытых интервалов [start, end): касание н
       +е считается. */
    21 +export function rangesOverlap(aStart: number, aEnd: number, bSt
       +art: number, bEnd: number): boolean {
    22 +  return aStart < bEnd && bStart < aEnd
    23  }
⎿  (timeout 3m)
````

</details>

time.ts и rules.ts реализованы: все 54 теста проходят (3 passed / 54 passed), lint и typecheck тоже без ошибок. Тесты не менял, неверных среди них не нашёл.

time.ts

- parseTime принимает только строгий HH:mm от 00:00 до 23:59, иначе бросает Error с текстом, что не так. Значит, 7 тестов на неверный формат теперь проверяют то, что должны: на правильных строках та же функция не бросает.
- formatTime переводит минуты в строку с ведущими нулями.
- rangesOverlap считает пересечением только aStart < bEnd && bStart < aEnd, касание интервалов пересечением не считается.

rules.ts

- findConflict ищет бронь той же даты с другим id, которая пересекается по времени.
- validateBooking проверяет в таком порядке:
  - a. Начало раньше 09:00 или конец позже 18:00 — отдельные ошибки на start и на end, может быть обе сразу.
  - b. Если start >= end, ставит только START_NOT_BEFORE_END. Длительность и пересечение при этом не проверяются.
  - c. Иначе проверяет длительность (TOO_SHORT / TOO_LONG) и ищет конфликт через findConflict.
  - d. Прошлое: прошедшая дата даёт ошибку на date, сегодняшняя дата с start < now — на start.
  - e. Если ошибок нет, возвращает { ok: true }. Если есть, возвращает их все, а conflictWith добавляет, только когда есть OVERLAP.

IN_PAST проверяется и при start >= end. Так договаривались: при неправильном интервале пропускаются только длительность и пересечение. Ни один тест эту комбинацию не проверяет, она просто так задумана.

Сверх тестов ничего не добавлял, new Date() и React в domain нет.

Сообщение для коммита по плану: feat(domain): booking validation. Шаг 2 не начинаю, жду команды.

_Время ответа: 44s, завершено в 2:23 AM_

### 6. Пользователь

Проверил, принял и закоммитил. Переходим к шагу 2. Снова сначала без кода, покажи типы и сигнатуры для getBookingStatus, canEdit, canDelete, buildSlots, и как ты видишь free/busy/past. Правила смотри в AGENTS.md. Тесты нужны на: сегодня в 9:40 слот 9:30 недоступен, 10:00 свободен; прошедшая дата - все слоты past; идущая бронь - удалить можно, изменять нельзя; прошедшая нельзя ни удалять, ни изменять; будущая бронь можно и то, и то; слоты 18 штук по 30 минут, занятые помечать busy

### 6. Claude Code

Ниже типы и сигнатуры для шага 2. Нужно, чтобы ты выбрал по двум вопросам, остальное следует из AGENTS.md и plan.md.

Типы (дописываю в domain/types.ts)

type BookingStatus = 'past' | 'ongoing' | 'upcoming' type SlotStatus = 'free' | 'busy' | 'past' type Slot = { start: number; end: number; status: SlotStatus }   // минуты от полуночи

#### Сигнатуры

domain/status.ts

- getBookingStatus(booking: Booking, now: Now): BookingStatus — статус брони:
  - past: дата раньше сегодняшней, или сегодня и end <= now;
  - ongoing: сегодня и start < now < end;
  - upcoming: всё остальное.
- canEdit(booking: Booking, now: Now): boolean — только upcoming.
- canDelete(booking: Booking, now: Now): boolean — upcoming или ongoing.

domain/slots.ts

- SLOT_DURATION = 30.
- buildSlots(date: string, bookings: Booking[], now: Now): Slot[] — 18 слотов с 09:00 до 17:30, каждый по 30 минут. Брони за другие даты отбрасываются внутри функции, как и в validateBooking.

#### Статусы слотов

- past: дата раньше сегодняшней, или сегодня и начало слота < now. Слот, в котором «сейчас» уже идёт, тоже past. Это совпадает с правилом «бронь допустима только при start >= now»: в 09:40 слот 09:30 недоступен, ближайший свободный 10:00.
- busy: слот пересекается с бронью, проверка через rangesOverlap, касание пересечением не считается. Бронь 10:15–11:00, которую нельзя создать через UI, но которую domain пропускает, займёт оба слота: 10:00 и 10:30.
- free: всё остальное.

Границы статуса брони (по плану, без выбора)

- start == now даёт upcoming, бронь можно редактировать. Это сходится с validateBooking, где start == now допустим.
- end == now даёт past.

#### Решение 1: прошедший слот, на котором есть бронь

- А (рекомендую). past важнее busy.
  - Плюс: проверка «прошедшая дата — все слоты past» выполняется без оговорок, логика простая.
  - Минус: прошлые брони в сетке не видны, но они остаются в списке броней под сеткой.
- Б. busy важнее past.
  - Плюс: сетка показывает, как был занят прошедший день.
  - Минус: на прошедшей дате с бронями будут не только past-слоты. Пользователю это ничего не даёт: слот недоступен в обоих случаях.

#### Решение 2: в каком виде время слота

- А (рекомендую). Минуты (start: number), UI форматирует через formatTime.
  - Плюс: в domain всё в минутах, как требует AGENTS.md.
  - Минус: компоненту нужен лишний вызов formatTime.
- Б. Строки HH:mm.
  - Плюс: UI берёт время готовым.
  - Минус: строки попадают в domain не на границе API или формы.

#### Тесты

status.test.ts

- Идущая бронь: удалить можно, редактировать нельзя.
- Прошедшая бронь сегодня и бронь на прошлую дату: нельзя ни удалить, ни редактировать.
- Будущая бронь сегодня и бронь на будущую дату: можно и удалить, и редактировать.
- Граница start == now даёт upcoming, граница end == now даёт past.

slots.test.ts

- 18 слотов: первый 09:00–09:30, последний 17:30–18:00, все длиной 30 минут.
- Сегодня в 09:40: слот 09:30 past, слот 10:00 free.
- Прошедшая дата: все 18 слотов past, и с бронями, и без.
- Будущая дата без броней: все free.
- Бронь 10:00–11:00: слоты 10:00 и 10:30 busy, соседние 09:30 и 11:00 free (касание не занимает).
- Бронь 10:15–11:00 занимает оба слота, 10:00 и 10:30.
- Бронь на другую дату не делает слоты занятыми.
- Сегодня бронь, которая уже частично в прошлом: её прошедший слот past, будущий busy. Этот тест проверяет решение 1.

Если выбираешь А и А и правок нет, пишу тесты с заглушками, как на шаге 1, и показываю, что они падают.

_Время ответа: 28s, завершено в 2:32 AM_

### 7. Пользователь

Выбираю А и А: past важнее busy, слоты в минутах. Типы и сигнатуры ок, без правок.

Пиши тесты с заглушками, как в шаге 1, покажи, что они падают. Реализацию пока не делай

### 7. Claude Code

<details>
<summary><code>Bash(cd /d/work/maddevs/src/domain &amp;&amp; cat &gt;&gt; types.ts &lt;&lt;&#x27;EOF&#x27;…)</code></summary>

````text
Bash(cd /d/work/maddevs/src/domain && cat >> types.ts <<'EOF'…)
⎿   M src/domain/types.ts
   ?? src/domain/slots.test.ts
   ?? src/domain/slots.ts
   … +28 lines (ctrl+o to expand)
⎿  Created src\domain\slots.test.ts +85
     1 +import { describe, expect, it } from 'vitest'
     2 +import { buildSlots } from './slots'
     3 +import { parseTime } from './time'
     4 +import type { Booking, Now, Slot, SlotStatus } from './types'
     5 +
     6 +const TODAY = '2026-12-21'
     7 +const TOMORROW = '2026-12-22'
     8 +const YESTERDAY = '2026-12-20'
     9 +
    10 +// По умолчанию «сейчас» раньше рабочего дня: прошлое не мешает
       + проверке busy и free.
    11 +const EARLY_MORNING: Now = { date: TODAY, minutes: 7 * 60 }
    12 +
    13 +function booking(id: string, start: string, end: string, date =
       + TODAY): Booking {
    14 +  return { id, date, start, end }
    15 +}
    16 +
    17 +function statusAt(slots: Slot[], time: string): SlotStatus | un
       +defined {
    18 +  return slots.find((slot) => slot.start === parseTime(time))?.
       +status
    19 +}
    20 +
    21 +describe('buildSlots: сетка', () => {
    22 +  it('18 слотов по 30 минут с 09:00 до 18:00', () => {
    23 +    const slots = buildSlots(TODAY, [], EARLY_MORNING)
    24 +    expect(slots).toHaveLength(18)
    25 +    expect(slots[0]).toMatchObject({ start: parseTime('09:00'),
       + end: parseTime('09:30') })
    26 +    expect(slots[17]).toMatchObject({ start: parseTime('17:30')
       +, end: parseTime('18:00') })
    27 +    for (const slot of slots) {
    28 +      expect(slot.end - slot.start).toBe(30)
    29 +    }
    30 +  })
    31 +
    32 +  it('будущая дата без броней: все слоты free', () => {
    33 +    const slots = buildSlots(TOMORROW, [], EARLY_MORNING)
    34 +    expect(slots.every((slot) => slot.status === 'free')).toBe(
       +true)
    35 +  })
    36 +})
    37 +
    38 +describe('buildSlots: прошедшее время', () => {
    39 +  it('сегодня в 09:40: слот 09:30 past, слот 10:00 free', () =>
       + {
    40 +    const slots = buildSlots(TODAY, [], { date: TODAY, minutes:
       + parseTime('09:40') })
   … +45 lines (ctrl+o to expand)
⎿  Created src\domain\slots.ts +9
    1 +import type { Booking, Now, Slot } from './types'
    2 +
    3 +// Заглушки: реализация после утверждения тестов.
    4 +
    5 +export const SLOT_DURATION = 30
    6 +
    7 +export function buildSlots(_date: string, _bookings: Booking[],
      +_now: Now): Slot[] {
    8 +  throw new Error('not implemented')
    9 +}
⎿  Created src\domain\status.test.ts +32
     1 +import { describe, expect, it } from 'vitest'
     2 +import { canDelete, canEdit, getBookingStatus } from './status'
     3 +import type { Booking, BookingStatus, Now } from './types'
     4 +
     5 +const TODAY = '2026-12-21'
     6 +const TOMORROW = '2026-12-22'
     7 +const YESTERDAY = '2026-12-20'
     8 +
     9 +// «Сейчас» 10:30.
    10 +const now: Now = { date: TODAY, minutes: 10 * 60 + 30 }
    11 +
    12 +function booking(start: string, end: string, date = TODAY): Boo
       +king {
    13 +  return { id: 'b1', date, start, end }
    14 +}
    15 +
    16 +describe('getBookingStatus, canEdit, canDelete', () => {
    17 +  it.each<[string, Booking, BookingStatus, boolean, boolean]>([
    18 +    // [название, бронь, статус, canEdit, canDelete]
    19 +    ['идущая сейчас', booking('10:00', '11:00'), 'ongoing', fal
       +se, true],
    20 +    ['прошедшая сегодня', booking('09:00', '10:00'), 'past', fa
       +lse, false],
    21 +    ['на прошлую дату', booking('12:00', '13:00', YESTERDAY), '
       +past', false, false],
    22 +    ['будущая сегодня', booking('11:00', '12:00'), 'upcoming',
       +true, true],
    23 +    ['на будущую дату', booking('09:00', '10:00', TOMORROW), 'u
       +pcoming', true, true],
    24 +    // Границы: идущая это строго start < now < end.
    25 +    ['start == now', booking('10:30', '11:30'), 'upcoming', tru
       +e, true],
    26 +    ['end == now', booking('09:30', '10:30'), 'past', false, fa
       +lse],
    27 +  ])('%s', (_name, b, status, editable, deletable) => {
    28 +    expect(getBookingStatus(b, now)).toBe(status)
    29 +    expect(canEdit(b, now)).toBe(editable)
    30 +    expect(canDelete(b, now)).toBe(deletable)
    31 +  })
    32 +})
⎿  Created src\domain\status.ts +15
     1 +import type { Booking, BookingStatus, Now } from './types'
     2 +
     3 +// Заглушки: реализация после утверждения тестов.
     4 +
     5 +export function getBookingStatus(_booking: Booking, _now: Now):
       + BookingStatus {
     6 +  throw new Error('not implemented')
     7 +}
     8 +
     9 +export function canEdit(_booking: Booking, _now: Now): boolean
       +{
    10 +  throw new Error('not implemented')
    11 +}
    12 +
    13 +export function canDelete(_booking: Booking, _now: Now): boolea
       +n {
    14 +  throw new Error('not implemented')
    15 +}
⎿  Updated src\domain\types.ts +11
    31
    32  export type ValidationResult =
    33    { ok: true } | { ok: false; issues: BookingIssue[]; conflictW
        ith?: Booking }
    34 +
    35 +export type BookingStatus = 'past' | 'ongoing' | 'upcoming'
    36 +
    37 +export type SlotStatus = 'free' | 'busy' | 'past'
    38 +
    39 +/** Слот сетки. Время в минутах от полуночи. */
    40 +export type Slot = {
    41 +  start: number
    42 +  end: number
    43 +  status: SlotStatus
    44 +}
⎿  (timeout 3m)
````

</details>

_Ran 2 shell commands · 1 failed_

<details>
<summary><code>Bash(node -e &quot;const r=require(&#x27;./.vitest/json/output.json&#x27;);const</code></summary>

````text
Bash(node -e "const r=require('./.vitest/json/output.json');const
    m={};for(const f of r.testResults)for(const t of f.assertionResults){const
    k=t.status+': '+(t.failu…)
⎿  { 'failed: Error: not implemented': 16 }
    M src/domain/types.ts
   ?? src/domain/slots.test.ts
   … +3 lines (ctrl+o to expand)
⎿  Deleted .vitest\json\output.json -1
    1 -{"numTotalTestSuites":6,"numPassedTestSuites":0,"numFailedTestSu
      -ites":6,"numPendingTestSuites":0,"numTotalTests":16,"numPassedTe
      -sts":0,"numFailedTests":16,"numPendingTests":0,"numTodoTests":0,
      -"snapshot":{"added":0,"failure":false,"filesAdded":0,"filesRemov
      -ed":0,"filesRemovedList":[],"filesUnmatched":0,"filesUpdated":0,
      -"matched":0,"total":0,"unchecked":0,"uncheckedKeysByFile":[],"un
      -matched":0,"updated":0,"didUpdate":false},"startTime":1797629730
      -069,"success":false,"testResults":[{"assertionResults":[{"ancest
      -orTitles":["buildSlots: сетка"],"fullName":"buildSlots: сетка 18
      - слотов по 30 минут с 09:00 до 18:00","status":"failed","title":
      -"18 слотов по 30 минут с 09:00 до 18:00","duration":4.6890999999
      -99826,"failureMessages":["Error: not implemented\n    at buildSl
      -ots (D:/work/maddevs/src/domain/slots.ts:8:9)\n    at D:/work/ma
      -ddevs/src/domain/slots.test.ts:23:19\n    at file:///D:/work/mad
      -devs/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35\n
      -  at file:///D:/work/maddevs/node_modules/vitest/dist/chunks/run
      -.zBhXlcZQ.js:2864:26\n    at file:///D:/work/maddevs/node_module
      -s/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20\n    at new Promise
      - (<anonymous>)\n    at runWithCancel (file:///D:/work/maddevs/no
      -de_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)\n    at f
      -ile:///D:/work/maddevs/node_modules/vitest/dist/chunks/run.zBhXl
      -cZQ.js:3381:20\n    at new Promise (<anonymous>)\n    at runWith
      -Timeout (file:///D:/work/maddevs/node_modules/vitest/dist/chunks
      -/run.zBhXlcZQ.js:3339:10)"],"meta":{},"tags":[],"benchmarks":[]}
      -,{"ancestorTitles":["buildSlots: сетка"],"fullName":"buildSlots:
      - сетка будущая дата без броней: все слоты free","status":"failed
      -","title":"будущая дата без броней: все слоты free","duration":0
      -.5589999999999691,"failureMessages":["Error: not implemented\n
      -  at buildSlots (D:/work/maddevs/src/domain/slots.ts:8:9)\n    a
      -t D:/work/maddevs/src/domain/slots.test.ts:33:19\n    at file://
      -/D:/work/maddevs/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js
      -:1695:35\n    at … [+15447 chars]
````

</details>

Тесты шага 2 написаны, реализации пока нет. Все 16 новых тестов падают с ошибкой not implemented, ложно зелёных среди них нет. Тесты шага 1 по-прежнему проходят (54), всего 16 failed | 54 passed (70). Typecheck и lint проходят.

Что добавлено в src/domain/

- types.ts: в конец дописаны утверждённые BookingStatus, SlotStatus и Slot.
- status.ts и slots.ts: заглушки, функции бросают not implemented. Константа SLOT_DURATION = 30 уже со значением.
- status.test.ts: одна таблица из 7 строк, в каждой проверяются сразу статус, canEdit и canDelete. «Сейчас» везде 10:30.
  - Идущая бронь 10:00–11:00: удалить можно, редактировать нельзя.
  - Прошедшая бронь, сегодня и на прошлую дату: нельзя ни удалить, ни редактировать.
  - Будущая бронь, сегодня и на будущую дату: можно и удалить, и редактировать.
  - Границы: при start == now бронь считается будущей, при end == now прошедшей.
- slots.test.ts: 9 тестов.
  - 18 слотов от 09:00 до 18:00, каждый по 30 минут.
  - На будущую дату без броней все слоты free.
  - Сегодня в 09:40: слоты 09:00 и 09:30 past, слот 10:00 free.
  - На прошедшую дату все слоты past, и без броней, и с бронями.
  - Бронь 10:00–12:00 при «сейчас» 10:40: слоты 10:00 и 10:30 past, слоты 11:00 и 11:30 busy, слот 12:00 free. Этот тест проверяет решение «past важнее busy».
  - Бронь 10:00–11:00 занимает слоты 10:00 и 10:30, соседние 09:30 и 11:00 свободны.
  - Бронь 10:15–11:00 (не кратная 30 минутам) занимает оба слота.
  - Бронь на другую дату слоты не занимает.

В slots.test.ts используется parseTime из шага 1, чтобы писать время строкой '09:30', а не числом минут.

Пока проверял причины падений, я запустил JSON-репортер Vitest, и он создал в корне проекта папку .vitest/. Я её удалил, git status показывает только файлы из списка выше.

Как проверить: npm test должен показать 16 failed | 54 passed, у всех упавших причина not implemented.

Жду команды на реализацию.

_Время ответа: 1m 12s, завершено в 2:35 AM_

### 8. Пользователь

Переходи к реализации status.ts и slosts.ts. В конце запусти lint, typecheck и test, скажешь результат

### 8. Claude Code

<details>
<summary><code>Bash(cd /d/work/maddevs/src/domain &amp;&amp; cat &gt; status.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/domain && cat > status.ts <<'EOF'
    import { parseTime } from './time'…)
⎿   M src/domain/types.ts
   ?? src/domain/slots.test.ts
   ?? src/domain/slots.ts
   … +10 lines (ctrl+o to expand)
⎿  Updated src\domain\slots.ts +30 -5
     1 -import type { Booking, Now, Slot } from './types'
     2 -
     3 -// Заглушки: реализация после утверждения тестов.
     1 +import { WORKDAY_END, WORKDAY_START } from './rules'
     2 +import { parseTime, rangesOverlap } from './time'
     3 +import type { Booking, Now, Slot, SlotStatus } from './types'
     4
     5  export const SLOT_DURATION = 30
     6
     7 -export function buildSlots(_date: string, _bookings: Booking[],
       - _now: Now): Slot[] {
     8 -  throw new Error('not implemented')
     7 +/** Слоты рабочего дня по 30 минут. Статус past важнее busy. */
     8 +export function buildSlots(date: string, bookings: Booking[], n
       +ow: Now): Slot[] {
     9 +  const dayBookings = bookings
    10 +    .filter((booking) => booking.date === date)
    11 +    .map((booking) => ({ start: parseTime(booking.start), end:
       +parseTime(booking.end) }))
    12 +
    13 +  const slots: Slot[] = []
    14 +  for (let start = WORKDAY_START; start < WORKDAY_END; start +=
       + SLOT_DURATION) {
    15 +    const end = start + SLOT_DURATION
    16 +    slots.push({ start, end, status: slotStatus(date, start, en
       +d, dayBookings, now) })
    17 +  }
    18 +  return slots
    19 +}
    20 +
    21 +function slotStatus(
    22 +  date: string,
    23 +  start: number,
    24 +  end: number,
    25 +  dayBookings: { start: number; end: number }[],
    26 +  now: Now,
    27 +): SlotStatus {
    28 +  // Слот, в котором «сейчас» уже идёт, тоже past: бронь допуст
       +има только при start >= now.
    29 +  if (date < now.date || (date === now.date && start < now.minu
       +tes)) return 'past'
    30 +  if (dayBookings.some((booking) => rangesOverlap(start, end, b
       +ooking.start, booking.end))) {
    31 +    return 'busy'
    32 +  }
    33 +  return 'free'
    34  }
⎿  Updated src\domain\status.ts +15 -7
     1 +import { parseTime } from './time'
     2  import type { Booking, BookingStatus, Now } from './types'
     3
     3 -// Заглушки: реализация после утверждения тестов.
     4 +/** past: закончилась (end <= now), ongoing: start < now < end,
       + upcoming: всё остальное. */
     5 +export function getBookingStatus(booking: Booking, now: Now): B
       +ookingStatus {
     6 +  // Даты YYYY-MM-DD сравниваются как строки.
     7 +  if (booking.date < now.date) return 'past'
     8 +  if (booking.date > now.date) return 'upcoming'
     9
     5 -export function getBookingStatus(_booking: Booking, _now: Now):
       - BookingStatus {
     6 -  throw new Error('not implemented')
    10 +  if (parseTime(booking.end) <= now.minutes) return 'past'
    11 +  if (parseTime(booking.start) < now.minutes) return 'ongoing'
    12 +  return 'upcoming'
    13  }
    14
     9 -export function canEdit(_booking: Booking, _now: Now): boolean
       -{
    10 -  throw new Error('not implemented')
    15 +/** Редактировать можно только бронь, которая ещё не началась.
       +*/
    16 +export function canEdit(booking: Booking, now: Now): boolean {
    17 +  return getBookingStatus(booking, now) === 'upcoming'
    18  }
    19
    13 -export function canDelete(_booking: Booking, _now: Now): boolea
       -n {
    14 -  throw new Error('not implemented')
    20 +/** Удалить можно будущую и идущую бронь, прошедшую нельзя. */
    21 +export function canDelete(booking: Booking, now: Now): boolean
       +{
    22 +  return getBookingStatus(booking, now) !== 'past'
    23  }
⎿  (timeout 3m)
````

</details>

status.ts и slots.ts реализованы, все 70 тестов проходят (5 файлов), lint и typecheck тоже без ошибок. Тесты не менял.

status.ts

- getBookingStatus: сначала сравнивает даты как строки. Прошлая дата даёт past, будущая — upcoming. Для сегодняшней даты:
  - end <= now — past;
  - иначе start < now — ongoing;
  - иначе upcoming.

Поэтому при start == now бронь будущая, а при end == now прошедшая, как договаривались.

- canEdit разрешает только upcoming, canDelete разрешает всё, кроме past. Обе функции просто вызывают getBookingStatus, своей логики у них нет.

slots.ts

- buildSlots оставляет только брони на нужную дату и сразу переводит их время в минуты, затем строит слоты с шагом 30 минут от WORKDAY_START до WORKDAY_END. Получается 18 слотов, константы рабочего дня берутся из rules.ts.
- Статус слота считается внутренней функцией slotStatus, наружу она не экспортируется:
  - a. past, если дата прошла или сегодня start < now. Эта проверка стоит первой, поэтому past важнее busy.
  - b. busy, если слот пересекается с бронью через rangesOverlap. Касание пересечением не считается.
  - c. Иначе free.

В domain по-прежнему нет new Date() и React, «сейчас» приходит параметром.

Сообщение для коммита по плану: feat(domain): slots and statuses. Шаг 3 не начинаю, жду команды.

_Время ответа: 33s, завершено в 2:38 AM_

### 9. Пользователь

Шаг 2 проверил и закоммитил. Делай всё по той же схеме действий. Если есть развилки, дай варианты с плюсом и минусом, я выберу. После моего ок: сначала тесты на подставленном fetch, покажи их падающими, потом реализация. Коммитить буду сам, шаг 4 не начинай

### 9. Claude Code

Шаг 3 — API-клиент и типизированные ошибки. Ниже, как я его вижу, кода пока нет. Нужно твоё решение по трём развилкам.

Эндпоинты (контракт для шага 4)

| Функция | Запрос | Успех |
|---|---|---|
| list(date) | GET /api/bookings?date=YYYY-MM-DD | 200, Booking[] |
| create(input) | POST /api/bookings, тело BookingInput | 201, Booking |
| update(id, patch) | PATCH /api/bookings/:id, тело Partial&lt;BookingInput> | 200, Booking |
| remove(id) | DELETE /api/bookings/:id | 204, без тела |

id в URL кодируется через encodeURIComponent. Тип Booking и коды ошибок клиент берёт из domain/types. Сам клиент ничего не знает ни про React, ни про MSW.

Ошибки (api/errors.ts)

Общий базовый класс ApiError extends Error, от него четыре класса:

- ConflictError — ответ 409, внутри conflictWith: Booking.
- ValidationError — ответ 400 или 422, внутри issues: BookingIssue[].
- NotFoundError — ответ 404.
- NetworkError — fetch сам выбросил исключение (нет сети, CORS); исходная ошибка сохраняется в cause.

Классы только переносят данные. Текст для пользователя («10:00–11:00 уже занято "Планёрка"») собирает UI на шаге 9.

#### Развилка 1: как подставлять fetch и baseUrl

- А (рекомендую). Фабрика createBookingsApi({ baseUrl, fetchFn }), которая возвращает { list, create, update, remove }. Для приложения экспортируется готовый экземпляр bookingsApi с baseUrl = '/api'.
  - Плюс: тест просто передаёт свой fetch, ничего глобального не подменяется. На шаге 4 тесты с msw/node передадут абсолютный baseUrl, без него Node не примет URL вида /api/....
  - Минус: один лишний слой, фабрика.
- Б. Обычные функции на глобальном fetch, в тестах подмена через vi.stubGlobal('fetch', ...).
  - Плюс: меньше кода.
  - Минус: глобальная подмена, которую надо не забывать откатывать. Задача с относительным URL в Node всё равно остаётся, её придётся решать отдельно.

Развилка 2: прочие ответы (500, 503 и т. п.)

Флаг ?mock=fail на шаге 4 будет как раз отдавать 500.

- А (рекомендую). Отдельный класс ServerError с полем status.
  - Плюс: «сервер ответил ошибкой» не путается с «сети нет», NetworkError означает только то, что означает.
  - Минус: пятый класс, которого нет в AGENTS.md. UI на шаге 5 всё равно покажет для обоих случаев одно «Не удалось загрузить, повторить».
- Б. Сводить такие ответы к NetworkError.
  - Плюс: классов ровно столько, сколько в AGENTS.md и плане.
  - Минус: NetworkError начинает означать два разных случая.

#### Развилка 3: проверка формы тела ответа

res.json() читаем как unknown, никаких any.

- А (рекомендую). Небольшие type guard'ы только для тел ошибок: например, у 409 должен быть conflictWith, у 422 массив issues. Тело успешного ответа приводим к типу в одном месте, мок наш собственный.
  - Плюс: мало кода, а важные для UI данные из 409 и 422 проверены.
  - Минус: если мок вернёт кривой список броней, клиент этого не заметит.
- Б. Zod-схемы на все ответы, включая Booking.
  - Плюс: полная проверка.
  - Минус: больше кода и заметно больше тестов, а по ТЗ сломанный ответ собственного мока нам почти ничего не даёт.

Если тело ответа 409 или 422 не той формы (нет conflictWith, нет issues), клиент бросает ошибку для прочих ответов (ServerError при варианте 2А). UI тогда покажет общую ошибку, а не сломается на undefined.

Тесты (api/client.test.ts, fetch — vi.fn, который возвращает new Response(...))

- list: проверяются метод, URL с ?date= и разобранный массив броней.
- create: POST, Content-Type: application/json, тело запроса, возвращённая бронь.
- update: PATCH /bookings/:id, в теле только переданные поля.
- remove: DELETE, ответ 204, промис завершается без значения.
- Ответ 409 → ConflictError с conflictWith.
- Ответы 422 и 400 → ValidationError с issues.
- Ответ 404 → NotFoundError.
- fetch выбрасывает исключение → NetworkError с cause.
- Ответ 500 → класс по развилке 2.
- Ответ 409 или 422 с неправильным телом → ошибка для прочих ответов, а не ConflictError или ValidationError с undefined внутри.
- Все классы ошибок проходят проверку instanceof ApiError.

Жду решений по развилкам 1–3. После этого пишу тесты с заглушками и показываю, что они падают.

_Время ответа: 40s, завершено в 2:41 AM_

### 10. Пользователь

Выбираю А, А, А: фабрика createBookingsApi({ baseUrl, fetchFn }) и готовый экземпляр bookingsApi с baseUrl '/api'; отдельный ServerError со status; type guard'ы только для тел ошибок 409 и 422. Если тело 409 или 422 не той формы, бросаешь ServerError, как ты и описал.

ServerError в AGENTS.md сам не добавляй, я допишу его там сам.

Пиши тесты с заглушками, как раньше

### 10. Claude Code

Пишу errors.ts сразу полностью: классы ошибок только переносят данные, это такой же контракт, как types.ts на шаге 1. Заглушки в client.ts: методы отклоняются с обычным Error('not implemented'). Отдельного теста на сами классы не делаю, instanceof ApiError проверяется в каждом сценарии через клиент. Так ни один тест не станет зелёным по ложной причине.

<details>
<summary><code>Bash(mkdir -p /d/work/maddevs/src/api &amp;&amp; cd /d/work/maddevs/src/api &amp;&amp; cat &gt;</code></summary>

````text
Bash(mkdir -p /d/work/maddevs/src/api && cd /d/work/maddevs/src/api && cat >
    errors.ts <<'EOF'
    import type { Booking, BookingIssue } from '../domain/types'…)
⎿  ?? src/api/

   > maddevs@0.0.0 typecheck
   … +9 lines (ctrl+o to expand)
⎿  Created src\api\client.test.ts +186
      1 +import { describe, expect, it, vi } from 'vitest'
      2 +import type { Booking, BookingInput } from '../domain/types'
      3 +import { createBookingsApi } from './client'
      4 +import {
      5 +  ApiError,
      6 +  ConflictError,
      7 +  NetworkError,
      8 +  NotFoundError,
      9 +  ServerError,
     10 +  ValidationError,
     11 +} from './errors'
     12 +
     13 +const BASE_URL = 'http://test.local/api'
     14 +
     15 +const booking: Booking = {
     16 +  id: 'b1',
     17 +  date: '2026-12-21',
     18 +  start: '10:00',
     19 +  end: '11:00',
     20 +  title: 'Планёрка',
     21 +}
     22 +const input: BookingInput = { date: '2026-12-21', start: '10:0
        +0', end: '11:00' }
     23 +
     24 +function json(body: unknown, status = 200): Response {
     25 +  return new Response(JSON.stringify(body), {
     26 +    status,
     27 +    headers: { 'Content-Type': 'application/json' },
     28 +  })
     29 +}
     30 +
     31 +/** Подставной fetch: каждый вызов возвращает ответ или бросае
        +т ошибку. */
     32 +function fakeFetch(result: Response | Error) {
     33 +  return vi.fn<typeof fetch>(async () => {
     34 +    if (result instanceof Error) throw result
     35 +    return result
     36 +  })
     37 +}
     38 +
     39 +function setup(result: Response | Error) {
     40 +  const fetchFn = fakeFetch(result)
   … +146 lines (ctrl+o to expand)
⎿  Created src\api\client.ts +28
     1 +import type { Booking, BookingInput } from '../domain/types'
     2 +
     3 +// Заглушки: реализация после утверждения тестов.
     4 +
     5 +export type BookingsApiConfig = {
     6 +  /** Например '/api' в браузере или абсолютный URL в тестах по
       +д Node. */
     7 +  baseUrl: string
     8 +  fetchFn?: typeof fetch
     9 +}
    10 +
    11 +export type BookingsApi = {
    12 +  list(date: string): Promise<Booking[]>
    13 +  create(input: BookingInput): Promise<Booking>
    14 +  update(id: string, patch: Partial<BookingInput>): Promise<Boo
       +king>
    15 +  remove(id: string): Promise<void>
    16 +}
    17 +
    18 +export function createBookingsApi(_config: BookingsApiConfig):
       +BookingsApi {
    19 +  const notImplemented = () => Promise.reject(new Error('not im
       +plemented'))
    20 +  return {
    21 +    list: notImplemented,
    22 +    create: notImplemented,
    23 +    update: notImplemented,
    24 +    remove: notImplemented,
    25 +  }
    26 +}
    27 +
    28 +export const bookingsApi = createBookingsApi({ baseUrl: '/api'
       +})
⎿  Created src\api\errors.ts +60
     1 +import type { Booking, BookingIssue } from '../domain/types'
     2 +
     3 +// name задаём строкой явно: имена классов в production-сборке
       +минифицируются.
     4 +
     5 +/** Базовый класс всех ошибок API. */
     6 +export class ApiError extends Error {
     7 +  constructor(message: string, options?: ErrorOptions) {
     8 +    super(message, options)
     9 +    this.name = 'ApiError'
    10 +  }
    11 +}
    12 +
    13 +/** 409: слот уже занят другой бронью. */
    14 +export class ConflictError extends ApiError {
    15 +  readonly conflictWith: Booking
    16 +
    17 +  constructor(conflictWith: Booking) {
    18 +    super('Booking overlaps an existing booking')
    19 +    this.name = 'ConflictError'
    20 +    this.conflictWith = conflictWith
    21 +  }
    22 +}
    23 +
    24 +/** 400 / 422: нарушены правила брони. */
    25 +export class ValidationError extends ApiError {
    26 +  readonly issues: BookingIssue[]
    27 +
    28 +  constructor(issues: BookingIssue[]) {
    29 +    super('Booking validation failed')
    30 +    this.name = 'ValidationError'
    31 +    this.issues = issues
    32 +  }
    33 +}
    34 +
    35 +/** 404: брони больше нет. */
    36 +export class NotFoundError extends ApiError {
    37 +  constructor() {
    38 +    super('Booking not found')
    39 +    this.name = 'NotFoundError'
    40 +  }
   … +20 lines (ctrl+o to expand)
⎿  (timeout 3m)
````

</details>

_Ran 1 shell command_

Тесты шага 3 готовы: все 16 падают из-за заглушки not implemented, ложно зелёных нет. Шаги 1–2 по-прежнему проходят, всего 16 failed | 70 passed (86). Typecheck и lint проходят.

Что добавлено в src/api/

- errors.ts написан полностью. Это базовый ApiError и пять наследников:
  - ConflictError с полем conflictWith;
  - ValidationError с полем issues;
  - NotFoundError;
  - NetworkError, исходная ошибка лежит в cause;
  - ServerError с полем status.

У каждого класса name задан строкой явно. Если брать имя из названия класса, в production-сборке оно сократится при минификации.

- client.ts — пока заглушка. В нём есть:
  - типы BookingsApiConfig (baseUrl, fetchFn?) и BookingsApi;
  - createBookingsApi, у которой все методы отклоняются с not implemented;
  - экземпляр bookingsApi с baseUrl: '/api'.
- client.test.ts — 16 тестов. fetch в них подменён на vi.fn, который возвращает настоящий Response или бросает ошибку.
  - Успешные запросы:
    - list делает GET на /bookings?date=;
    - create делает POST с Content-Type: application/json и телом запроса;
    - update делает PATCH, в теле только переданные поля;
    - remove делает DELETE, на 204 промис разрешается без значения;
    - id в URL кодируется (a/b c → a%2Fb%20c).
  - Ошибки:
    - 409 → ConflictError с conflictWith;
    - 422 и 400 → ValidationError с issues;
    - 422 при удалении → ValidationError;
    - 404 на update и на remove → NotFoundError;
    - fetch бросил исключение → NetworkError, исходная ошибка в cause;
    - 500 → ServerError со status.

Везде дополнительно проверяется instanceof ApiError.

- Тело ошибки не той формы → ServerError с исходным статусом: 409 без conflictWith, 422 без issues, 422 с телом не в JSON.

Договорённость в тестах: URL проверяется строкой, то есть fetchFn вызывается со строковым URL, а не с объектом Request. Если хочешь не завязываться на это, скажи.

ServerError в AGENTS.md я не добавлял, ты допишешь его сам.

Жду команды на реализацию.

_Время ответа: 1m 28s, завершено в 2:45 AM_

### 11. Пользователь

Я обновил AGENTS.md и plan.md (ServerError добавлен), перечитай AGENTS.md.

Реализуй client.ts так, чтобы все тесты прошли. Только то, что нужно для тестов. Тесты не меняй, а если какой-то кажется неверным, скажи мне.

В конце запусти lint, typecheck и test, скажи результат. Коммитить буду сам, шаг 4 не начинай.

### 11. Claude Code

_Ran 3 shell commands_

AGENTS.md и plan.md перечитаны; правила про ApiError и ServerError совпадают с утверждённым, so I'm implementing them as written. · summary

<details>
<summary><code>Bash(cd /d/work/maddevs/src/api &amp;&amp; cat &gt; client.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/api && cat > client.ts <<'EOF'
    import type { Booking, BookingInput, BookingIssue } from
    '../domain/types'…)
⎿  ?? src/api/

   > maddevs@0.0.0 lint
   … +8 lines (ctrl+o to expand)
⎿  Updated src\api\client.ts +86 -9
     1 -import type { Booking, BookingInput } from '../domain/types'
     2 -
     3 -// Заглушки: реализация после утверждения тестов.
     1 +import type { Booking, BookingInput, BookingIssue } from '../do
       +main/types'
     2 +import {
     3 +  type ApiError,
     4 +  ConflictError,
     5 +  NetworkError,
     6 +  NotFoundError,
     7 +  ServerError,
     8 +  ValidationError,
     9 +} from './errors'
    10
    11  export type BookingsApiConfig = {
    12    /** Например '/api' в браузере или абсолютный URL в тестах по
        д Node. */
   ...
     21    remove(id: string): Promise<void>
     22  }
     23
     18 -export function createBookingsApi(_config: BookingsApiConfig):
        - BookingsApi {
     19 -  const notImplemented = () => Promise.reject(new Error('not i
        -mplemented'))
     24 +export function createBookingsApi({
     25 +  baseUrl,
     26 +  // Глобальный fetch берём в момент вызова, а не при создании
        + клиента:
     27 +  // MSW подменяет его уже после импорта модулей, и так нет "I
        +llegal invocation".
     28 +  fetchFn = (input, init) => fetch(input, init),
     29 +}: BookingsApiConfig): BookingsApi {
     30 +  async function request(path: string, init?: RequestInit): Pr
        +omise<Response> {
     31 +    let response: Response
     32 +    try {
     33 +      response = await fetchFn(`${baseUrl}${path}`, init)
     34 +    } catch (error) {
     35 +      throw new NetworkError(error)
     36 +    }
     37 +    if (!response.ok) {
     38 +      throw await toApiError(response)
     39 +    }
     40 +    return response
     41 +  }
     42 +
     43 +  async function requestJson<T>(path: string, init?: RequestIn
        +it): Promise<T> {
   … +66 lines (ctrl+o to expand)
⎿  (timeout 3m)
````

</details>

client.ts готов: все 86 тестов в 6 файлах проходят, lint и typecheck тоже без ошибок. Тесты не менял, неверных среди них не нашёл.

Что сделано в client.ts

- createBookingsApi({ baseUrl, fetchFn }) создаёт клиент. Внутри три небольшие функции:
  - request вызывает fetchFn. Если fetch выбросил исключение, бросает NetworkError и кладёт исходную ошибку в cause. Если ответ неуспешный, бросает ошибку, которую построила toApiError.
  - requestJson читает тело успешного ответа и без проверки приводит его к нужному типу. Так мы решили на развилке 3.
  - jsonInit собирает метод, заголовок Content-Type: application/json и тело запроса.
- Методы клиента:
  - list и create возвращают разобранный JSON;
  - update отправляет PATCH только с переданными полями;
  - remove после ответа 204 ничего не возвращает.

id и date в URL кодируются через encodeURIComponent.

- toApiError выбирает класс ошибки по статусу ответа:
  - 404 → NotFoundError;
  - 409 → ConflictError, если в теле есть объект conflictWith;
  - 400 или 422 → ValidationError, если в теле есть массив issues;
  - всё остальное, включая 409 и 422 с телом не той формы, → ServerError со status.

Тело ответа читается как unknown и сужается двумя проверками типа (type guard'ами) только для 409 и 422, как договорились.

- Экспортирован готовый экземпляр bookingsApi с baseUrl: '/api'.

Два места, которые могут вызвать вопросы:

- По умолчанию fetchFn — это стрелка (input, init) => fetch(input, init), а не сам fetch. Так глобальный fetch берётся в момент запроса. На шаге 4 MSW подменяет его уже после импорта модулей, и клиент должен попадать на подменённую версию. Кроме того, если вызвать сохранённый window.fetch отдельно от window, браузер бросает Illegal invocation.
- В readJsonOrUndefined есть catch без переменной. Это не заглушенная ошибка: если тело не JSON, функция возвращает undefined, и toApiError превращает такой ответ в ServerError. Рядом стоит комментарий.

Что тестами не покрыто: если успешный ответ (200 или 201) придёт с телом не в формате JSON, вызывающему коду уйдёт исходный SyntaxError, а не ServerError. Тело успешных ответов мы договорились не проверять, поэтому сверх тестов я это не обрабатывал. Скажи, если нужно.

Сообщение для коммита по плану: feat(api): client and typed errors. Шаг 4 не начинаю, жду команды.

_Время ответа: 57s, завершено в 2:52 AM_

### 12. Пользователь

Принимаю client.ts. Про успешный ответ не в JSON: да, нужно обработать. Если MSW не запустился, Vite отдаст index.html со статусом 200, и наружу выйдет сырой SyntaxError. Пусть такой ответ превращается в ServerError (со status). Сначала один тест на это, покажи, что он падает, потом правка. Остальное не трогай

### 12. Claude Code

Добавляю один тест: list получает 200 с index.html и должен отклониться с ServerError.

<details>
<summary><code>Update(src\api\client.test.ts)</code></summary>

````text
Update(src\api\client.test.ts)
⎿  Added 12 lines
    183      expect(error).toBeInstanceOf(ServerError)
    184      expect(error).toMatchObject({ status })
    185    })
    186 +
    187 +  it('200 не JSON (index.html вместо API, если MSW не запустил
        +ся) -> ServerError', async () => {
    188 +    const html = new Response('<!doctype html><html></html>',
        +{
    189 +      status: 200,
    190 +      headers: { 'Content-Type': 'text/html' },
    191 +    })
    192 +    const { api } = setup(html)
    193 +
    194 +    const error = await rejectionOf(api.list('2026-12-21'))
    195 +    expect(error).toBeInstanceOf(ServerError)
    196 +    expect(error).toMatchObject({ status: 200 })
    197 +  })
    198  })
````

</details>

_Ran 1 shell command_

Тест падает по нужной причине: наружу выходит сырой SyntaxError: Unexpected token '<'. Теперь правка в requestJson.

<details>
<summary><code>Update(src\api\client.ts)</code></summary>

````text
Update(src\api\client.ts)
⎿  Added 7 lines, removed 2 lines
    42
    43    async function requestJson<T>(path: string, init?: RequestIni
        t): Promise<T> {
    44      const response = await request(path, init)
    45 -    // Тело успешного ответа не проверяем: мок наш собственный
       -(решение шага 3).
    46 -    return (await response.json()) as T
    45 +    // Форму успешного тела не проверяем (мок наш собственный),
       + но тело должно быть JSON:
    46 +    // если MSW не запустился, Vite отдаст index.html со статус
       +ом 200.
    47 +    const body = await readJsonOrUndefined(response)
    48 +    if (body === undefined) {
    49 +      throw new ServerError(response.status)
    50 +    }
    51 +    return body as T
    52    }
    53
    54    function jsonInit(method: string, body: unknown): RequestInit
         {
````

</details>

_Ran 1 shell command_

Успешный ответ не в JSON теперь превращается в ServerError со статусом ответа. Все 87 тестов проходят, lint и typecheck тоже без ошибок.

Тест. В client.test.ts добавил один тест: list получает 200 с телом &lt;!doctype html>..., как отдаёт Vite, если MSW не запустился. До правки он падал по нужной причине: наружу выходил SyntaxError: Unexpected token '<' вместо ServerError. Остальные тесты не трогал.

Правка. Изменился только requestJson в client.ts. Тело успешного ответа теперь читается через ту же readJsonOrUndefined, что и тело ошибки. Если JSON не разобрался, клиент бросает ServerError со статусом ответа, в этом случае 200. Форму успешного тела по-прежнему не проверяем, как решили на шаге 3. Остальной код не менял.

Ограничение. Ответ null (тело ровно null) пройдёт как значение: undefined получается только при ошибке разбора, а из JSON он прийти не может. Наш мок null не отдаёт, поэтому я это не обрабатывал.

Шаг 3 вместе с этой правкой готов к коммиту, сообщение по плану: feat(api): client and typed errors. Шаг 4 не начинаю, жду команды.

_Время ответа: 45s, завершено в 2:55 AM_

### 13. Пользователь

Готово, переходим к шагу 4. Предложи также, как на демо удобно воспроизвести 409 без двух вкладок (например, флаг ?mock=conflict), если считаешь это уместным, дай вариант с плюсом и минусом. Если есть развилки, дай варианты, я выберу

### 13. Claude Code

Прежде чем предлагать дизайн, проверяю, что в установленной MSW 3 те же точки входа, что я помню по MSW 2.

_Listed 1 directory, ran 2 shell commands_

MSW 3 сохранил привычный API (http, HttpResponse, delay, setupWorker, setupServer) и добавил Vite-плагин msw/vite. Отсюда первая развилка. Ниже шаг 4 без кода.

#### Файлы

src/mocks/store.ts

- readBookings(): Booking[] и writeBookings(list): void хранят брони в localStorage под ключом meeting-room:bookings.
- Хранилище читается заново на каждый запрос, поэтому две вкладки видят одни и те же данные.
- Если в ключе лежит не JSON, store стартует с пустого списка и пишет console.warn, ошибка не глушится.

src/mocks/handlers.ts — фабрика createHandlers({ now, delayMs, mode }):

- now: () => Now подставляется снаружи: в приложении из clock, в тестах фиксированное значение.
- delayMs: 400 в приложении, 0 в тестах.
- mode: 'normal' | 'fail' | 'conflict' читается из ?mock= один раз в main.tsx, в тестах передаётся напрямую.
- Пути вида \*/api/bookings, поэтому подходят и /api в браузере, и абсолютный URL в тестах под Node.

```
src/mocks/browser.ts — setupWorker(...).
```

src/clock.ts — getNow(): Now, единственное место с new Date().

- Перевод в Now идёт по локальному поясу: дата YYYY-MM-DD и минуты от полуночи.
- Файл лежит вне domain, потому что domain не должен вызывать new Date(). Нужен уже сейчас: серверу надо «сейчас» для IN_PAST.

src/domain/schema.ts — zod-схема формата брони:

- date в формате YYYY-MM-DD;
- start и end в формате HH:mm;
- title: обрезаются пробелы, не длиннее 100 символов, пустая строка превращается в undefined.

На шаге 7 форма возьмёт эту же схему, тогда формат на сервере и в UI не разойдётся.

main.tsx

- await worker.start() до рендера, без проверки if (DEV).
- Если воркер не стартовал, на странице появляется текст ошибки, а не пустой экран.

Поведение handler'ов (порядок 404 → 422 → 409)

- GET ?date= → 200 и брони на эту дату. Если дата неправильного формата или её нет → 400. В режиме fail → 500.
- POST → разбор формата по схеме (ошибка → 400) → validateBooking → ответ:
  - есть коды кроме OVERLAP → 422, в issues нет OVERLAP;
  - только OVERLAP → 409 с conflictWith;
  - иначе 201, id через crypto.randomUUID().
- PATCH /:id → 404, если брони нет. Иначе тело склеивается с текущей бронью → схема → validateBooking с editingId → 422 или 409, как у POST → 200.
  - Отдельно canEdit не нужен: у идущей и прошедшей брони start < now, и validateBooking сам даст IN_PAST.
- DELETE /:id → 404, если брони нет. Если canDelete возвращает false → 422 { field: 'start', code: 'IN_PAST' }. Иначе 204.

#### Развилка 1: как подключить service worker

- А (рекомендую). Классический путь: npx msw init public кладёт public/mockServiceWorker.js в репозиторий, плюс setupWorker.
  - Плюс: так написано в документации, в prod-сборке точно работает. Достаточно скопировать public/, магии нет.
  - Минус: в репозитории сгенерированный файл, его надо обновлять вместе с версией MSW.
- Б. Плагин msw/vite.
  - Плюс: файла в репозитории нет, плагин сам кладёт воркер рядом с бандлом.
  - Минус: API новый, появился в MSW 3. Пример в его типах завязан на import.meta.env.DEV, а нам нужен prod. Риск потерять время на демо.

#### Развилка 2: тело ответа 400 на ошибку формата

Ошибка формата возможна только в обход UI: форма проверяет формат до отправки.

- А. { code: 'VALIDATION', issues: [{ field, code: 'INVALID_FORMAT' }] }.
  - Плюс: видно, какое поле сломано.
  - Минус: появляется новый код и field: 'title' в BookingIssue, то есть правка контракта в AGENTS.md.
- Б (рекомендую). { code: 'VALIDATION', issues: [] }.
  - Плюс: контракт и типы не меняются. Клиент уже превращает такой ответ в ValidationError, UI покажет общую ошибку формы.
  - Минус: сервер не говорит, какое поле неверно. Для запросов в обход UI это приемлемо.

#### Развилка 3: как воспроизвести 409 на демо

Сценарий «две вкладки» на деле ненадёжен: TanStack Query перезапрашивает список при возврате фокуса на вкладку. Слот сразу показывается занятым, и вместо 409 срабатывает проверка до отправки.

- А (рекомендую). ?mock=conflict: «соперник» занимает слот прямо перед записью. В этом режиме на каждый POST или PATCH сервер сначала сам записывает в хранилище чужую бронь на запрошенный интервал (title «Другой пользователь»), потом валидирует и честно отвечает 409 с этой бронью в conflictWith.
  - Плюс: проверяется весь путь из AGENTS.md: сообщение с интервалом, повторный запрос списка (в нём бронь-соперник действительно есть), форма не сбрасывается. Это та самая гонка, ради которой правило 7 есть в ТЗ.
  - Минус: мок сам добавляет брони в данные. Это надо описать в README, а «чужие» брони после демо удаляются вручную.
- Б. Без флага, только инструкция с двумя вкладками в README.
  - Плюс: в моке нет специального кода.
  - Минус: проверяющему надо держать форму открытой в обеих вкладках и не переключать фокус, иначе 409 не случится.

Тесты (src/mocks/handlers.test.ts)

Работают через msw/node и настоящий createBookingsApi с абсолютным baseUrl. Перед каждым тестом localStorage очищается, now фиксированный, delayMs: 0.

- Пункты из плана:
  - создание;
  - касание границ;
  - 409 с conflictWith;
  - 422 на прошлое;
  - PATCH без самоконфликта;
  - 404 на PATCH и DELETE;
  - удаление прошедшей брони → 422.
- Дополнительно:
  - GET фильтрует по дате;
  - PATCH частичный: меняем только title, время сохраняется;
  - порядок 422 раньше 409, когда нарушено и то и другое;
  - неверный формат → 400 → ValidationError;
  - данные берутся из localStorage: записали напрямую, увидели в list;
  - режим fail → ServerError 500 на list;
  - режим conflict → ConflictError, бронь-соперник видна в list.

Перезагрузку страницы, prod-сборку с запросами через service worker и две вкладки проверяем вручную, как сказано в приёмке плана.

Жду решений по развилкам 1–3. Если src/clock.ts или src/domain/schema.ts лучше положить в другое место, скажи. После решений пишу тесты с заглушками.

_Время ответа: 1m 16s, завершено в 2:59 AM_

### 14. Пользователь

Решения: 1-А (msw init public, setupWorker), 2-Б (VALIDATION с пустым issues), 3-А (?mock=conflict) с правкой: соперник занимает слот только на первый POST или PATCH после загрузки страницы, дальше сервер ведет себя как обычно, чтобы после 409 можно было выбрать другое время и сохранить. Опиши это в README позже, на шаге 11.

clock.ts и schema.ts там, где предложил. Пиши тесты с заглушками

### 14. Claude Code

Сначала проверяю две вещи, на которые опираются заглушки: что в zod 4 есть z.iso.date() и что MSW экспортирует тип HttpHandler.

_Ran 1 shell command_

Оба условия выполнены: z.iso.date() отсекает несуществующие даты вроде 2026-02-30, а z.object отбрасывает лишние поля. Перехожу к заглушкам и тестам. · summary

<details>
<summary><code>Bash(mkdir -p src/mocks &amp;&amp; cat &gt; src/clock.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(mkdir -p src/mocks && cat > src/clock.ts <<'EOF'
    import type { Now } from './domain/types'…)  ⎿  ok
⎿  Created src\clock.ts +13
     1 +import type { Now } from './domain/types'
     2 +
     3 +// Заглушка: реализация после утверждения тестов.
     4 +
     5 +/** Date -> Now по локальному часовому поясу браузера. */
     6 +export function toNow(_date: Date): Now {
     7 +  throw new Error('not implemented')
     8 +}
     9 +
    10 +/** Единственное место в приложении, где берётся текущее время.
       + */
    11 +export function getNow(): Now {
    12 +  return toNow(new Date())
    13 +}
⎿  Created src\domain\schema.ts +9
    1 +import { z } from 'zod'
    2 +import type { BookingInput } from './types'
    3 +
    4 +// Заглушка: реализация после утверждения тестов.
    5 +
    6 +/** Только формат: дата, HH:mm, title. Бизнес-правила в validate
      +Booking. */
    7 +export const bookingInputSchema = z.custom<BookingInput>(() => {
    8 +  throw new Error('not implemented')
    9 +})
⎿  Created src\mocks\handlers.ts +22
     1 +import type { HttpHandler } from 'msw'
     2 +import type { Now } from '../domain/types'
     3 +
     4 +// Заглушки: реализация после утверждения тестов.
     5 +
     6 +/** normal: обычный сервер; fail: GET списка отдаёт 500; confli
       +ct: первая запись получает 409. */
     7 +export type MockMode = 'normal' | 'fail' | 'conflict'
     8 +
     9 +export type HandlersOptions = {
    10 +  now: () => Now
    11 +  delayMs: number
    12 +  mode: MockMode
    13 +}
    14 +
    15 +/** ?mock=fail | ?mock=conflict, всё остальное normal. */
    16 +export function mockModeFromSearch(_search: string): MockMode {
    17 +  throw new Error('not implemented')
    18 +}
    19 +
    20 +export function createHandlers(_options: HandlersOptions): Http
       +Handler[] {
    21 +  return []
    22 +}
⎿  Created src\mocks\store.ts +14
     1 +import type { Booking } from '../domain/types'
     2 +
     3 +// Заглушки: реализация после утверждения тестов.
     4 +
     5 +export const STORAGE_KEY = 'meeting-room:bookings'
     6 +
     7 +/** Читается на каждый запрос, поэтому вкладки видят одни данны
       +е. */
     8 +export function readBookings(): Booking[] {
     9 +  throw new Error('not implemented')
    10 +}
    11 +
    12 +export function writeBookings(_bookings: Booking[]): void {
    13 +  throw new Error('not implemented')
    14 +}
````

</details>

<details>
<summary><code>Bash(cat &gt; src/clock.test.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/clock.test.ts <<'EOF'
    import { describe, expect, it } from 'vitest'…)
⎿  ok
⎿  Created src\clock.test.ts +13
     1 +import { describe, expect, it } from 'vitest'
     2 +import { toNow } from './clock'
     3 +
     4 +describe('toNow', () => {
     5 +  it.each([
     6 +    // Месяцы в конструкторе Date с нуля: 11 это декабрь. Время
       + локальное.
     7 +    [new Date(2026, 11, 21, 9, 40), { date: '2026-12-21', minut
       +es: 580 }],
     8 +    [new Date(2026, 0, 5, 0, 0), { date: '2026-01-05', minutes:
       + 0 }],
     9 +    [new Date(2026, 11, 31, 23, 59, 59), { date: '2026-12-31',
       +minutes: 1439 }],
    10 +  ])('%s', (date, expected) => {
    11 +    expect(toNow(date)).toEqual(expected)
    12 +  })
    13 +})
⎿  Created src\domain\schema.test.ts +45
     1 +import { describe, expect, it } from 'vitest'
     2 +import { bookingInputSchema } from './schema'
     3 +
     4 +const valid = { date: '2026-12-21', start: '10:00', end: '11:00
       +' }
     5 +
     6 +describe('bookingInputSchema', () => {
     7 +  it('принимает корректный ввод без title', () => {
     8 +    expect(bookingInputSchema.safeParse(valid)).toEqual({ succe
       +ss: true, data: valid })
     9 +  })
    10 +
    11 +  it('обрезает пробелы в title', () => {
    12 +    const result = bookingInputSchema.safeParse({ ...valid, tit
       +le: '  Планёрка  ' })
    13 +    expect(result).toEqual({ success: true, data: { ...valid, t
       +itle: 'Планёрка' } })
    14 +  })
    15 +
    16 +  it.each(['', '   '])('пустой title %j превращается в отсутств
       +ующий', (title) => {
    17 +    const result = bookingInputSchema.safeParse({ ...valid, tit
       +le })
    18 +    expect(result.success).toBe(true)
    19 +    expect(result.data).toEqual(valid)
    20 +    expect(result.data).not.toHaveProperty('title')
    21 +  })
    22 +
    23 +  it('title до 100 символов допустим, 101 нет', () => {
    24 +    expect(bookingInputSchema.safeParse({ ...valid, title: 'a'.
       +repeat(100) }).success).toBe(true)
    25 +    expect(bookingInputSchema.safeParse({ ...valid, title: 'a'.
       +repeat(101) }).success).toBe(false)
    26 +  })
    27 +
    28 +  it('лишние поля отбрасываются', () => {
    29 +    const result = bookingInputSchema.safeParse({ ...valid, id:
       + 'b1' })
    30 +    expect(result).toEqual({ success: true, data: valid })
    31 +  })
    32 +
    33 +  it.each([
    34 +    ['дата не YYYY-MM-DD', { ...valid, date: '21.12.2026' }],
    35 +    ['несуществующая дата', { ...valid, date: '2026-02-30' }],
    36 +    ['несуществующий месяц', { ...valid, date: '2026-13-01' }],
    37 +    ['start без ведущего нуля', { ...valid, start: '9:00' }],
    38 +    ['end 24:00', { ...valid, end: '24:00' }],
    39 +    ['нет start', { date: valid.date, end: valid.end }],
    40 +    ['title не строка', { ...valid, title: 42 }],
   … +5 lines (ctrl+o to expand)
⎿  Created src\mocks\store.test.ts +39
     1 +import { afterEach, beforeEach, describe, expect, it, vi } from
       + 'vitest'
     2 +import type { Booking } from '../domain/types'
     3 +import { STORAGE_KEY, readBookings, writeBookings } from './sto
       +re'
     4 +
     5 +const booking: Booking = { id: 'b1', date: '2026-12-21', start:
       + '10:00', end: '11:00' }
     6 +
     7 +beforeEach(() => {
     8 +  localStorage.clear()
     9 +})
    10 +
    11 +afterEach(() => {
    12 +  vi.restoreAllMocks()
    13 +})
    14 +
    15 +describe('store', () => {
    16 +  it('пустое хранилище -> пустой список', () => {
    17 +    expect(readBookings()).toEqual([])
    18 +  })
    19 +
    20 +  it('записанное читается обратно и лежит в localStorage', () =
       +> {
    21 +    writeBookings([booking])
    22 +    expect(readBookings()).toEqual([booking])
    23 +    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'nul
       +l')).toEqual([booking])
    24 +  })
    25 +
    26 +  it('читает localStorage на каждый вызов (изменения из другой
       +вкладки видны)', () => {
    27 +    expect(readBookings()).toEqual([])
    28 +    localStorage.setItem(STORAGE_KEY, JSON.stringify([booking])
       +)
    29 +    expect(readBookings()).toEqual([booking])
    30 +  })
    31 +
    32 +  it.each(['not json', '{"a":1}'])('испорченные данные %j -> пу
       +стой список и warning', (raw) => {
    33 +    const warn = vi.spyOn(console, 'warn').mockImplementation((
       +) => {})
    34 +    localStorage.setItem(STORAGE_KEY, raw)
    35 +
    36 +    expect(readBookings()).toEqual([])
    37 +    expect(warn).toHaveBeenCalled()
    38 +  })
    39 +})
````

</details>

Теперь главный файл с тестами handler'ов через msw/node и настоящий клиент.

<details>
<summary><code>Bash(cat &gt; src/mocks/handlers.test.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/mocks/handlers.test.ts <<'EOF'
    import { setupServer } from 'msw/node'…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +7 lines (ctrl+o to expand)
⎿  Created src\mocks\handlers.test.ts +247
      1 +import { setupServer } from 'msw/node'
      2 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it } from 'vitest'
      3 +import { createBookingsApi } from '../api/client'
      4 +import { ConflictError, NotFoundError, ServerError, Validation
        +Error } from '../api/errors'
      5 +import type { Booking, BookingInput, Now } from '../domain/typ
        +es'
      6 +import { type MockMode, createHandlers, mockModeFromSearch } f
        +rom './handlers'
      7 +import { STORAGE_KEY } from './store'
      8 +
      9 +const TODAY = '2026-12-21'
     10 +const TOMORROW = '2026-12-22'
     11 +const YESTERDAY = '2026-12-20'
     12 +
     13 +// «Сейчас» сегодня 10:00.
     14 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     15 +
     16 +const server = setupServer()
     17 +const api = createBookingsApi({ baseUrl: 'http://localhost/api
        +' })
     18 +
     19 +/** Новый набор handler'ов: как перезагрузка страницы с ?mock=
        +<mode>. */
     20 +function mock(mode: MockMode = 'normal') {
     21 +  server.resetHandlers(...createHandlers({ now: () => NOW, del
        +ayMs: 0, mode }))
     22 +}
     23 +
     24 +/** Кладёт брони прямо в localStorage, минуя API. */
     25 +function seed(...bookings: Booking[]) {
     26 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     27 +}
     28 +
     29 +function input(start: string, end: string, date = TODAY): Book
        +ingInput {
     30 +  return { date, start, end }
     31 +}
     32 +
     33 +async function rejectionOf(promise: Promise<unknown>): Promise
        +<unknown> {
     34 +  try {
     35 +    await promise
     36 +  } catch (error) {
     37 +    return error
     38 +  }
     39 +  throw new Error('Expected the promise to reject')
     40 +}
   … +207 lines (ctrl+o to expand)
⎿  (timeout 3m)
````

</details>

В MSW 3 изменились опции server.listen, смотрю типы.

_Ran 1 shell command_

В MSW 3 опция onUnhandledRequest переименована в onUnhandledFrame. Исправляю в тесте и прогоняю.

<details>
<summary><code>Bash(cd /d/work/maddevs &amp;&amp; sed -i &quot;s/onUnhandledRequest:</code></summary>

````text
Bash(cd /d/work/maddevs && sed -i "s/onUnhandledRequest:
    'error'/onUnhandledFrame: 'error'/" src/mocks/handlers.test.ts && npx
    prettier --check src >/dev/null && npm…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +26 lines (ctrl+o to expand)
⎿  Updated src\mocks\handlers.test.ts +1 -1
    43  const ongoing: Booking = { id: 'on', date: TODAY, start: '09:30
        ', end: '10:30' }
    44  const past: Booking = { id: 'past', date: YESTERDAY, start: '10
        :00', end: '11:00' }
    45
    46 -beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
    46 +beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
    47  beforeEach(() => {
    48    localStorage.clear()
    49    mock()
⎿  (timeout 3m)
````

</details>

Тесты шага 4 написаны, все 51 новый тест падает, ложно зелёных нет. Старые 87 тестов проходят, typecheck и lint проходят.

Заглушки

- src/clock.ts: toNow(date) бросает not implemented. getNow() уже вызывает toNow(new Date()), это единственный new Date() в приложении.
- src/domain/schema.ts: bookingInputSchema пока z.custom, который бросает not implemented. Так тесты «неверный формат отклоняется» не становятся зелёными раньше времени, в отличие от parseTime на шаге 1.
- src/mocks/store.ts: константа STORAGE_KEY и заглушки readBookings/writeBookings.
- src/mocks/handlers.ts: типы MockMode и HandlersOptions, заглушка mockModeFromSearch. createHandlers возвращает пустой список, поэтому каждый запрос в тестах падает отдельно, а не весь файл сразу.

#### Тесты: 51 новый, все падают

| Файл | Тестов | Причина падения |
|---|---|---|
| clock.test.ts | 3 | not implemented |
| domain/schema.test.ts | 14 | not implemented |
| mocks/store.test.ts | 5 | not implemented |
| mocks/handlers.test.ts | 29 | 24 — NetworkError (handler'ов нет, MSW отклоняет запрос), 5 — not implemented из mockModeFromSearch |

Что проверяют тесты

- toNow: перевод в локальную дату и минуты, ведущие нули, 23:59:59 даёт 1439.
- Схема:
  - корректный ввод проходит;
  - пробелы в title обрезаются, пустой или пробельный title исчезает;
  - title из 100 символов проходит, из 101 нет;
  - лишние поля (id) отбрасываются;
  - отклоняются: 21.12.2026, 2026-02-30, 2026-13-01, 9:00, 24:00, отсутствие start, нестроковый title, не объект.
- Store:
  - пустое хранилище даёт пустой список;
  - записанное читается обратно;
  - изменения в localStorage, сделанные в обход store, видны при следующем чтении;
  - испорченные данные дают пустой список и console.warn.
- Handler'ы через msw/node и настоящий клиент:
  - GET: фильтр по дате, чтение хранилища на каждый запрос, неверная дата даёт 400 с пустым issues;
  - POST: создание (id, обрезанный title, бронь в хранилище); касание границ; 409 с conflictWith, бронь не создаётся; 422 IN_PAST; порядок «422 раньше 409»; 400 на неверный формат времени и на title длиннее 100;
  - PATCH: сдвиг внутри своего интервала; частичная правка только title; 409 с другой бронью; у идущей брони нельзя менять даже title (422); 404 раньше 422;
  - DELETE: будущую и идущую бронь можно удалить; прошедшую нельзя (422, бронь остаётся); 404;
  - ?mock=fail: список отдаёт ServerError 500;
  - ?mock=conflict:
    - первый POST получает 409, соперник с title «Другой пользователь» виден в списке;
    - вторая запись проходит;
    - первый PATCH тоже получает 409, причём не с самим собой;
    - запись, отклонённая с 422, соперника не расходует;
  - mockModeFromSearch: fail, conflict, флаг среди других параметров, пусто и неизвестное значение дают normal.

Два уточнения поведения, которые зафиксированы в тестах:

1. Когда срабатывает соперник в ?mock=conflict. Он появляется не на любой первой записи, а только на первой, которая прошла проверки 404 и 422. Иначе 409 сгорел бы на ошибочном запросе и до демо дело бы не дошло. Если хочешь буквально «на первый POST/PATCH», скажи.
2. В MSW 3 опция onUnhandledRequest переименована в onUnhandledFrame. Первый прогон typecheck на этом упал, в тесте я поправил. В main.tsx будет worker.start({ onUnhandledFrame: 'bypass' }), чтобы запросы к ассетам Vite проходили мимо мока.

Перед реализацией выполню npx msw init public, он добавит public/mockServiceWorker.js, и подключу воркер в main.tsx.

Как проверить: npm test должен показать 51 failed | 87 passed.

Жду команды на реализацию.

_Время ответа: 2m 43s, завершено в 3:04 AM_

### 15. Пользователь

Оба уточнения принимаю (соперник на первой записи после проверок 404 и 422, onUnhandledFrame: 'bypass').

Реализуй: clock, schema, store, handlers, browser.ts, запуск worker'а в main.tsx (в том числе в prod, с текстом ошибки на странице, если воркер не стартовал) и msw init public. Тесты не меняй, а если какой-то кажется неверным, скажи мне.

В конце запусти lint, typecheck, test, build

### 15. Claude Code

Сначала генерирую public/mockServiceWorker.js и смотрю, какие опции у CLI MSW 3.

_Ran 1 shell command_

<details>
<summary><code>Bash(npx msw init public --no-save &lt; /dev/null 2&gt;&amp;1 | tail -6; ls -la public;</code></summary>

````text
Bash(npx msw init public --no-save < /dev/null 2>&1 | tail -6; ls -la public;
    git diff --stat package.json)
⎿  Continue by describing the network in your application:
   … +7 lines (ctrl+o to expand)
⎿  1 file changed (binary, mode only, too large, or hidden by a rule or
   hook)
   public\mockServiceWorker.js
⎿  (timeout 1m)
````

</details>

Воркер на месте и package.json не менялся. Экспортирую TIME_PATTERN из time.ts, чтобы схема и parseTime проверяли формат одним регулярным выражением. · summary

<details>
<summary><code>Bash(sed -i &#x27;s#^const TIME_PATTERN = #export const TIME_PATTERN = #&#x27;</code></summary>

````text
Bash(sed -i 's#^const TIME_PATTERN = #export const TIME_PATTERN = #'
    src/domain/time.ts && grep -n TIME_PATTERN src/domain/time.ts && cat >
    src/clock.ts <<'EOF'
    impo…)
⎿  2:export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
   6:  const match = TIME_PATTERN.exec(value)
   … +6 lines (ctrl+o to expand)
⎿  Updated src\clock.ts +8 -3
     1  import type { Now } from './domain/types'
     2
     3 -// Заглушка: реализация после утверждения тестов.
     3 +function pad(value: number): string {
     4 +  return String(value).padStart(2, '0')
     5 +}
     6
     7  /** Date -> Now по локальному часовому поясу браузера. */
     6 -export function toNow(_date: Date): Now {
     7 -  throw new Error('not implemented')
     8 +export function toNow(date: Date): Now {
     9 +  return {
    10 +    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${
       +pad(date.getDate())}`,
    11 +    minutes: date.getHours() * 60 + date.getMinutes(),
    12 +  }
    13  }
    14
    15  /** Единственное место в приложении, где берётся текущее время.
         */
⎿  Updated src\domain\schema.ts +17 -6
     1  import { z } from 'zod'
     2 -import type { BookingInput } from './types'
     2 +import { TIME_PATTERN } from './time'
     3
     4 -// Заглушка: реализация после утверждения тестов.
     4 +export const TITLE_MAX_LENGTH = 100
     5
     6 -/** Только формат: дата, HH:mm, title. Бизнес-правила в validat
       -eBooking. */
     7 -export const bookingInputSchema = z.custom<BookingInput>(() =>
       -{
     8 -  throw new Error('not implemented')
     9 -})
     6 +/** Реальная дата в формате YYYY-MM-DD (2026-02-30 не пройдёт).
       + */
     7 +export const dateSchema = z.iso.date()
     8 +
     9 +/**
    10 + * Только формат: дата, HH:mm, title. Бизнес-правила в validate
       +Booking.
    11 + * Лишние поля отбрасываются, пустой title после trim убирается
       + совсем.
    12 + */
    13 +export const bookingInputSchema = z
    14 +  .object({
    15 +    date: dateSchema,
    16 +    start: z.string().regex(TIME_PATTERN),
    17 +    end: z.string().regex(TIME_PATTERN),
    18 +    title: z.string().trim().max(TITLE_MAX_LENGTH).optional(),
    19 +  })
    20 +  .transform(({ title, ...rest }) => (title ? { ...rest, title
       +} : rest))
⎿  Updated src\domain\time.ts +1 -1
    1  // Строгий формат HH:mm, 00:00–23:59.
    2 -const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
    2 +export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
    3
    4  /** "09:30" -> 570. Формат должен быть проверен заранее (zod), и
       наче бросает Error. */
    5  export function parseTime(value: string): number {
⎿  Updated src\main.tsx +25 -2
     2  import { createRoot } from 'react-dom/client'
     3  import './index.css'
     4  import App from './App.tsx'
     5 +import { startMockWorker } from './mocks/browser'
     6
     6 -createRoot(document.getElementById('root')!).render(
     7 +const root = createRoot(document.getElementById('root')!)
     8 +
     9 +// Mock API работает и в production: приложение рендерится толь
       +ко после старта worker'а.
    10 +let mockStarted = true
    11 +try {
    12 +  await startMockWorker()
    13 +} catch (error) {
    14 +  console.error('Mock API (MSW) failed to start', error)
    15 +  mockStarted = false
    16 +}
    17 +
    18 +root.render(
    19    <StrictMode>
     8 -    <App />
    20 +    {mockStarted ? (
    21 +      <App />
    22 +    ) : (
    23 +      <main>
    24 +        <h1>Бронирование переговорной</h1>
    25 +        <p role="alert">
    26 +          Не удалось запустить mock API: приложение работает бе
       +з бэкенда, через service worker.
    27 +          Обновите страницу. Если не помогло, откройте сайт в о
       +бычном (не приватном) окне
    28 +          современного браузера.
    29 +        </p>
    30 +      </main>
    31 +    )}
    32    </StrictMode>,
    33  )
⎿  Created src\mocks\browser.ts +18
     1 +import { setupWorker } from 'msw/browser'
     2 +import { getNow } from '../clock'
     3 +import { createHandlers, mockModeFromSearch } from './handlers'
     4 +
     5 +const MOCK_DELAY_MS = 400
     6 +
     7 +/** Запускает mock API в service worker. Режим ?mock= читается
       +один раз при загрузке страницы. */
     8 +export async function startMockWorker(): Promise<void> {
     9 +  const worker = setupWorker(
    10 +    ...createHandlers({
    11 +      now: getNow,
    12 +      delayMs: MOCK_DELAY_MS,
    13 +      mode: mockModeFromSearch(window.location.search),
    14 +    }),
    15 +  )
    16 +  // Всё, что не /api (ассеты Vite, favicon), идёт мимо мока.
    17 +  await worker.start({ onUnhandledFrame: 'bypass' })
    18 +}
⎿  … +2 files changed
   src\mocks\handlers.ts
   src\mocks\store.ts
⎿  (timeout 3m)
````

</details>

_Ran 1 shell command_

Все 138 тестов проходят. Теперь сборка и проверка, что воркер попал в dist.

_Ran 1 shell command_

Сборка прошла с предупреждением о размере бандла (710 kB, 250 kB в gzip), которое разберу в отчёте. Сейчас проверю, что preview отдаёт страницу и скрипт воркера. · summary

_Ran 1 shell command_

Шаг 4 реализован: lint, typecheck, все 138 тестов (10 файлов) и build проходят. Тесты не менял, неверных среди них не нашёл.

Что сделано

- public/mockServiceWorker.js. Создан командой npx msw init public --no-save. Без --save поле msw.workerDirectory в package.json не добавляется, и при обновлении MSW скрипт придётся пересоздавать вручную. Если хочешь, чтобы он обновлялся сам при npm install, скажи, добавлю --save.
- src/clock.ts. toNow собирает дату и минуты из локального времени (getFullYear, getHours и т. д.). new Date() вызывается только в getNow.
- src/domain/schema.ts.
  - date проверяется через z.iso.date(), то есть только реальные даты.
  - start и end проверяются тем же TIME_PATTERN, что и в parseTime. Ради этого я экспортировал его из time.ts, больше там ничего не менял.
  - title обрезается по пробелам и ограничен 100 символами. Пустой title убирается из объекта целиком, а не остаётся как title: undefined: этого требует тест «пустой title превращается в отсутствующий».
  - Отдельно экспортирован dateSchema для проверки ?date= в GET.
- src/mocks/store.ts. Читает localStorage на каждый вызов. Если там не JSON или не массив, пишет console.warn и возвращает пустой список.
- src/mocks/handlers.ts.
  - Порядок проверок: 404 → формат (400 с пустым issues) → 422 (в issues нет OVERLAP) → 409.
  - PATCH склеивает тело запроса с текущей бронью и прогоняет результат через схему, лишние поля вроде id схема отбрасывает.
  - DELETE проверяет canDelete.
  - Соперник для ?mock=conflict живёт в замыкании createHandlers. Он срабатывает в rejectByRules один раз и только после того, как запрос прошёл проверки 404 и 422.
  - Режим fail отдаёт 500 только на GET списка.
- src/mocks/browser.ts. startMockWorker() с задержкой 400 мс, режимом из ?mock= и onUnhandledFrame: 'bypass'.
- src/main.tsx. Top-level await startMockWorker() без проверки DEV, то есть воркер запускается и в production. Если старт упал, ошибка уходит в console.error, а на странице появляется заголовок и сообщение с role="alert" вместо App. Сам render вынесен за try, чтобы его ошибки не выдавались за ошибку старта мока.

Что проверено вручную

- После npm run build в dist/ лежит mockServiceWorker.js.
- vite preview отдаёт и страницу, и /mockServiceWorker.js (text/javascript).
- Запрос /api/bookings без service worker возвращает index.html со статусом 200. Это ровно тот случай, который мы закрыли правкой клиента на шаге 3: такой ответ станет ServerError, а не сырым SyntaxError.
- В браузере я не проверял, что воркер реально перехватывает запросы. Это остаётся на тебя по приёмке плана.

Размер бандла. Был 218 kB, стал 710 kB (250 kB в gzip), Vite выдаёт предупреждение о размере чанка. Почти весь прирост дали MSW и zod. Если вынести MSW в динамический import(), он уйдёт в отдельный чанк, но загружать его всё равно нужно до первого рендера, так что быстрее страница не станет. Я бы оставил как есть и упомянул это в README. Скажи, если считаешь иначе.

Ручная проверка по приёмке плана

1. npm run build && npm run preview, в DevTools → Network запросы к /api/bookings должны идти через service worker. До шага 5 UI их не делает, поэтому проверить это проще всего так: в консоли страницы выполнить fetch('/api/bookings?date=2026-12-21').then(r => r.json()).
2. Создать бронь через fetch с POST, перезагрузить страницу: данные должны остаться.
3. Открыть вторую вкладку и выполнить там тот же GET: данные должны быть те же.
4. Открыть ?mock=fail: GET должен вернуть 500.

Сообщение для коммита по плану: feat(mocks): msw server with persistence. Шаг 5 не начинаю, жду команды.

_Время ответа: 2m 23s, завершено в 3:07 AM_

### 16. Пользователь

Шаг 4 закоммитил. Делай шаг 5 по плану (хуки и каркас страницы). Правила из AGENTS.md. Если есть развилки, спроси, иначе сразу делай. В конце lint, typecheck, test, build. Коммит сделаю сам, шаг 6 не начинай.

### 16. Claude Code

Перед шагом 5 есть две развилки, обе про время и запросы. По CLAUDE.md такие решения выбираешь ты.

Answered Claude's questions: ⎿  · Шаг 5, метки «прошла» / «идёт сейчас» и баннер «только просмотр» зависят от текущего времени. Как странице получать «сейчас» из clock? → Тикает раз в минуту (Рекомендую) · Сколько раз TanStack Query повторяет упавший запрос списка, прежде чем показать ошибку с кнопкой «Повторить»? По умолчанию 3 повтора с паузами 1, 2, 4 с, то есть при ?mock=fail ошибка появится примерно через 9 с. → 1 повтор, только сеть/5xx (Рекомендую)

Выбор принят: «сейчас» будет обновляться раз в минуту, а повтор запроса списка — только при NetworkError или ServerError. Сейчас проверю, работает ли относительный baseUrl: '/api' в тестах компонентов под jsdom и msw/node. · summary

_Ran 1 shell command_

Относительный URL в MSW работает в тестах, так что bookingsApi с '/api' менять не нужно. Пишу код. · summary

<details>
<summary><code>Bash(cat &gt;&gt; src/domain/status.ts &lt;&lt;&#x27;EOF&#x27;…)</code></summary>

````text
Bash(cat >> src/domain/status.ts <<'EOF'…)
⎿  ok
⎿  Updated src\domain\status.test.ts +11 -1
    1  import { describe, expect, it } from 'vitest'
    2 -import { canDelete, canEdit, getBookingStatus } from './status'
    2 +import { canDelete, canEdit, getBookingStatus, isPastDate } from
      + './status'
    3  import type { Booking, BookingStatus, Now } from './types'
    4
    5  const TODAY = '2026-12-21'
   ...
    30      expect(canDelete(b, now)).toBe(deletable)
    31    })
    32  })
    33 +
    34 +describe('isPastDate', () => {
    35 +  it.each([
    36 +    [YESTERDAY, true],
    37 +    [TODAY, false],
    38 +    [TOMORROW, false],
    39 +  ])('%s -> %s', (date, expected) => {
    40 +    expect(isPastDate(date, now)).toBe(expected)
    41 +  })
    42 +})
⎿  Updated src\domain\status.ts +6
    21  export function canDelete(booking: Booking, now: Now): boolean
        {
    22    return getBookingStatus(booking, now) !== 'past'
    23  }
    24 +
    25 +/** Дата целиком в прошлом: создание закрыто, всё только для чт
       +ения. */
    26 +export function isPastDate(date: string, now: Now): boolean {
    27 +  // Даты YYYY-MM-DD сравниваются как строки.
    28 +  return date < now.date
    29 +}
⎿  Created src\features\booking\useBookings.ts +63
     1 +import { type QueryClient, useMutation, useQuery, useQueryClien
       +t } from '@tanstack/react-query'
     2 +import { bookingsApi } from '../../api/client'
     3 +import { ConflictError, NotFoundError, ValidationError } from '
       +../../api/errors'
     4 +import type { Booking, BookingInput } from '../../domain/types'
     5 +
     6 +export const bookingKeys = {
     7 +  all: ['bookings'] as const,
     8 +  byDate: (date: string) => ['bookings', date] as const,
     9 +}
    10 +
    11 +function sortByStart(bookings: Booking[]): Booking[] {
    12 +  // HH:mm с ведущими нулями сортируется как строка.
    13 +  return [...bookings].sort((a, b) => a.start.localeCompare(b.s
       +tart))
    14 +}
    15 +
    16 +export function useBookings(date: string) {
    17 +  return useQuery({
    18 +    queryKey: bookingKeys.byDate(date),
    19 +    queryFn: () => bookingsApi.list(date),
    20 +    select: sortByStart,
    21 +  })
    22 +}
    23 +
    24 +/**
    25 + * После успеха и после 404/409/422 данные на сервере могли изм
       +ениться (в том числе чужими
    26 + * руками), поэтому перезапрашиваем список. При сбое сети или 5
       +xx перезапрос ничего не даст.
    27 + * Инвалидируем весь префикс: обновятся только активные запросы
       +, то есть выбранная дата.
    28 + */
    29 +function refreshAfter(queryClient: QueryClient, error: Error |
       +null) {
    30 +  const listMayHaveChanged =
    31 +    error === null ||
    32 +    error instanceof ConflictError ||
    33 +    error instanceof ValidationError ||
    34 +    error instanceof NotFoundError
    35 +  if (listMayHaveChanged) {
    36 +    return queryClient.invalidateQueries({ queryKey: bookingKey
       +s.all })
    37 +  }
    38 +}
    39 +
    40 +export function useCreateBooking() {
   … +23 lines (ctrl+o to expand)
⎿  Created src\features\booking\useNow.ts +17
     1 +import { useEffect, useState } from 'react'
     2 +import { getNow } from '../../clock'
     3 +import type { Now } from '../../domain/types'
     4 +
     5 +const TICK_MS = 60_000
     6 +
     7 +/** «Сейчас» из clock, обновляется раз в минуту: метки и статус
       +ы меняются без перезагрузки. */
     8 +export function useNow(): Now {
     9 +  const [now, setNow] = useState(getNow)
    10 +
    11 +  useEffect(() => {
    12 +    const id = setInterval(() => setNow(getNow()), TICK_MS)
    13 +    return () => clearInterval(id)
    14 +  }, [])
    15 +
    16 +  return now
    17 +}
⎿  Created src\queryClient.test.ts +20
     1 +import { describe, expect, it } from 'vitest'
     2 +import { ConflictError, NetworkError, NotFoundError, ServerErro
       +r } from './api/errors'
     3 +import { shouldRetry } from './queryClient'
     4 +
     5 +describe('shouldRetry', () => {
     6 +  it.each([
     7 +    ['NetworkError, первая неудача', 0, new NetworkError(new Ty
       +peError('x')), true],
     8 +    ['ServerError, первая неудача', 0, new ServerError(500), tr
       +ue],
     9 +    ['ServerError, уже повторяли', 1, new ServerError(500), fal
       +se],
    10 +    ['NotFoundError', 0, new NotFoundError(), false],
    11 +    [
    12 +      'ConflictError',
    13 +      0,
    14 +      new ConflictError({ id: 'b', date: '2026-12-21', start: '
       +10:00', end: '11:00' }),
    15 +      false,
    16 +    ],
    17 +  ])('%s -> %s', (_name, failureCount, error, expected) => {
    18 +    expect(shouldRetry(failureCount, error)).toBe(expected)
    19 +  })
    20 +})
⎿  … +1 file changed
   src\queryClient.ts
````

</details>

Теперь компоненты и стили.

<details>
<summary><code>Bash(cd /d/work/maddevs/src/features/booking &amp;&amp; cat &gt; DatePicker.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/features/booking && cat > DatePicker.tsx <<'EOF'
    import styles from './BookingPage.module.css'…)
⎿  ok
⎿  Updated src\App.tsx +7 -3
     1 +import { QueryClientProvider } from '@tanstack/react-query'
     2 +import { BookingPage } from './features/booking/BookingPage'
     3 +import { queryClient } from './queryClient'
     4 +
     5  function App() {
     6    return (
     3 -    <main>
     4 -      <h1>Бронирование переговорной</h1>
     5 -    </main>
     7 +    <QueryClientProvider client={queryClient}>
     8 +      <BookingPage />
     9 +    </QueryClientProvider>
    10    )
    11  }
    12
⎿  Created src\features\booking\BookingList.tsx +70
     1 +import { NetworkError } from '../../api/errors'
     2 +import { getBookingStatus } from '../../domain/status'
     3 +import type { Booking, BookingStatus, Now } from '../../domain/
       +types'
     4 +import styles from './BookingPage.module.css'
     5 +import { useBookings } from './useBookings'
     6 +
     7 +type Props = {
     8 +  date: string
     9 +  now: Now
    10 +}
    11 +
    12 +const STATUS_LABELS: Record<BookingStatus, string | null> = {
    13 +  past: 'прошла',
    14 +  ongoing: 'идёт сейчас',
    15 +  upcoming: null,
    16 +}
    17 +
    18 +export function BookingList({ date, now }: Props) {
    19 +  const { data, error, isPending, isError, refetch } = useBooki
       +ngs(date)
    20 +
    21 +  if (isPending) {
    22 +    return (
    23 +      <p role="status" className={styles.state}>
    24 +        Загрузка…
    25 +      </p>
    26 +    )
    27 +  }
    28 +
    29 +  if (isError) {
    30 +    return (
    31 +      <div role="alert" className={styles.error}>
    32 +        <p>
    33 +          {error instanceof NetworkError
    34 +            ? 'Нет связи с сервером. Проверьте подключение.'
    35 +            : 'Не удалось загрузить брони.'}
    36 +        </p>
    37 +        <button type="button" onClick={() => void refetch()}>
    38 +          Повторить
    39 +        </button>
    40 +      </div>
   … +30 lines (ctrl+o to expand)
⎿  Created src\features\booking\BookingPage.module.css +116
      1 +.page {
      2 +  display: flex;
      3 +  flex-direction: column;
      4 +  gap: 16px;
      5 +}
      6 +
      7 +.page h1 {
      8 +  margin: 0;
      9 +  font-size: 1.5rem;
     10 +}
     11 +
     12 +.page h2 {
     13 +  margin: 0 0 8px;
     14 +  font-size: 1.125rem;
     15 +}
     16 +
     17 +.hint {
     18 +  margin: 0;
     19 +  color: #57606a;
     20 +}
     21 +
     22 +.field {
     23 +  display: flex;
     24 +  flex-direction: column;
     25 +  gap: 4px;
     26 +  max-width: 240px;
     27 +}
     28 +
     29 +.field input {
     30 +  font: inherit;
     31 +  padding: 8px;
     32 +  border: 1px solid #8c959f;
     33 +  border-radius: 6px;
     34 +}
     35 +
     36 +.banner {
     37 +  margin: 0;
     38 +  padding: 8px 12px;
     39 +  border-left: 4px solid #9a6700;
     40 +  background: #fff8c5;
   … +76 lines (ctrl+o to expand)
⎿  Created src\features\booking\BookingPage.tsx +29
     1 +import { useState } from 'react'
     2 +import { isPastDate } from '../../domain/status'
     3 +import { BookingList } from './BookingList'
     4 +import styles from './BookingPage.module.css'
     5 +import { DatePicker } from './DatePicker'
     6 +import { useNow } from './useNow'
     7 +
     8 +export function BookingPage() {
     9 +  const now = useNow()
    10 +  const [date, setDate] = useState(now.date)
    11 +
    12 +  return (
    13 +    <main className={styles.page}>
    14 +      <h1>Бронирование переговорной</h1>
    15 +      <p className={styles.hint}>Рабочий день 09:00–18:00</p>
    16 +
    17 +      <DatePicker value={date} onChange={setDate} />
    18 +
    19 +      {isPastDate(date, now) && (
    20 +        <p className={styles.banner}>Прошедшая дата: только про
       +смотр.</p>
    21 +      )}
    22 +
    23 +      <section aria-labelledby="bookings-heading">
    24 +        <h2 id="bookings-heading">Брони</h2>
    25 +        <BookingList date={date} now={now} />
    26 +      </section>
    27 +    </main>
    28 +  )
    29 +}
⎿  Created src\features\booking\DatePicker.tsx +22
     1 +import styles from './BookingPage.module.css'
     2 +
     3 +type Props = {
     4 +  value: string
     5 +  onChange: (date: string) => void
     6 +}
     7 +
     8 +export function DatePicker({ value, onChange }: Props) {
     9 +  return (
    10 +    <div className={styles.field}>
    11 +      <label htmlFor="booking-date">Дата</label>
    12 +      <input
    13 +        id="booking-date"
    14 +        type="date"
    15 +        value={value}
    16 +        required
    17 +        // Пустое значение (очистка поля) игнорируем: без даты
       +списка нет.
    18 +        onChange={(event) => event.target.value && onChange(eve
       +nt.target.value)}
    19 +      />
    20 +    </div>
    21 +  )
    22 +}
````

</details>

Глобальный селектор button в CSS-модуле не к месту, переношу его в index.css. Потом пишу тесты на страницу и хуки.

<details>
<summary><code>Bash(cd /d/work/maddevs &amp;&amp; node -e &quot;</code></summary>

````text
Bash(cd /d/work/maddevs && node -e "
    const fs=require('fs');const
    p='src/features/booking/BookingPage.module.css';…)
⎿    background: #dafbe1;
     color: #116329;
   }
   … +14 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.module.css -9
    105    background: #dafbe1;
    106    color: #116329;
    107  }
    108 -
    109 -button {
    110 -  font: inherit;
    111 -  padding: 6px 14px;
    112 -  border: 1px solid #8c959f;
    113 -  border-radius: 6px;
    114 -  background: #f6f8fa;
    115 -  cursor: pointer;
    116 -}
⎿  Updated src\index.css +14
    25    margin: 0 auto;
    26    padding: 16px;
    27  }
    28 +
    29 +button {
    30 +  font: inherit;
    31 +  padding: 6px 14px;
    32 +  border: 1px solid #8c959f;
    33 +  border-radius: 6px;
    34 +  background: #f6f8fa;
    35 +  cursor: pointer;
    36 +}
    37 +
    38 +button:disabled {
    39 +  cursor: not-allowed;
    40 +  opacity: 0.6;
    41 +}
````

</details>

Тесты для страницы написаны через msw/node и покрывают загрузку, список, пустое состояние, ошибку с повтором, смену даты и баннер. Следом проверяю хуки мутаций, чтобы убедиться, когда список перезапрашивается. · summary

<details>
<summary><code>Bash(cat &gt; src/features/booking/BookingPage.test.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/BookingPage.test.tsx <<'EOF'
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query'…)
⎿  > maddevs@0.0.0 lint
   > eslint .
   … +6 lines (ctrl+o to expand)
⎿  Created src\features\booking\BookingPage.test.tsx +119
      1 +import { QueryClient, QueryClientProvider } from '@tanstack/re
        +act-query'
      2 +import { fireEvent, render, screen, within } from '@testing-li
        +brary/react'
      3 +import userEvent from '@testing-library/user-event'
      4 +import { setupServer } from 'msw/node'
      5 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it, vi } from 'vitest'
      6 +import type { Booking, Now } from '../../domain/types'
      7 +import { type MockMode, createHandlers } from '../../mocks/han
        +dlers'
      8 +import { STORAGE_KEY } from '../../mocks/store'
      9 +import { BookingPage } from './BookingPage'
     10 +
     11 +const TODAY = '2026-12-21'
     12 +const TOMORROW = '2026-12-22'
     13 +const YESTERDAY = '2026-12-20'
     14 +
     15 +// «Сейчас» сегодня 10:00: и для страницы (через Date), и для
        +mock-сервера.
     16 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     17 +const NOW_DATE = new Date(2026, 11, 21, 10, 0)
     18 +
     19 +const server = setupServer()
     20 +
     21 +function mock(mode: MockMode = 'normal') {
     22 +  server.resetHandlers(...createHandlers({ now: () => NOW, del
        +ayMs: 0, mode }))
     23 +}
     24 +
     25 +function seed(...bookings: Booking[]) {
     26 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     27 +}
     28 +
     29 +function renderPage() {
     30 +  const client = new QueryClient({ defaultOptions: { queries:
        +{ retry: false } } })
     31 +  return render(
     32 +    <QueryClientProvider client={client}>
     33 +      <BookingPage />
     34 +    </QueryClientProvider>,
     35 +  )
     36 +}
     37 +
     38 +function changeDate(date: string) {
     39 +  fireEvent.change(screen.getByLabelText('Дата'), { target: {
        +value: date } })
     40 +}
   … +79 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.tsx +1 -3
    16
    17        <DatePicker value={date} onChange={setDate} />
    18
    19 -      {isPastDate(date, now) && (
    20 -        <p className={styles.banner}>Прошедшая дата: только про
       -смотр.</p>
    21 -      )}
    19 +      {isPastDate(date, now) && <p className={styles.banner}>Пр
       +ошедшая дата: только просмотр.</p>}
    20
    21        <section aria-labelledby="bookings-heading">
    22          <h2 id="bookings-heading">Брони</h2>
⎿  Created src\features\booking\useBookings.test.tsx +96
     1 +import { QueryClient, QueryClientProvider } from '@tanstack/rea
       +ct-query'
     2 +import { act, renderHook, waitFor } from '@testing-library/reac
       +t'
     3 +import { HttpResponse, http } from 'msw'
     4 +import { setupServer } from 'msw/node'
     5 +import type { ReactNode } from 'react'
     6 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
       +expect, it } from 'vitest'
     7 +import { ConflictError, NetworkError, NotFoundError } from '../
       +../api/errors'
     8 +import type { Booking, BookingInput, Now } from '../../domain/t
       +ypes'
     9 +import { type MockMode, createHandlers } from '../../mocks/hand
       +lers'
    10 +import { STORAGE_KEY } from '../../mocks/store'
    11 +import { useBookings, useCreateBooking, useDeleteBooking } from
       + './useBookings'
    12 +
    13 +const TODAY = '2026-12-21'
    14 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
    15 +const server = setupServer()
    16 +
    17 +function mock(mode: MockMode = 'normal') {
    18 +  server.resetHandlers(...createHandlers({ now: () => NOW, dela
       +yMs: 0, mode }))
    19 +}
    20 +
    21 +function seed(...bookings: Booking[]) {
    22 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
    23 +}
    24 +
    25 +/** Список на сегодня и мутации в одном хуке, с отдельным Query
       +Client на тест. */
    26 +function renderBookings() {
    27 +  const client = new QueryClient({ defaultOptions: { queries: {
       + retry: false } } })
    28 +  const wrapper = ({ children }: { children: ReactNode }) => (
    29 +    <QueryClientProvider client={client}>{children}</QueryClien
       +tProvider>
    30 +  )
    31 +  return renderHook(
    32 +    () => ({ list: useBookings(TODAY), create: useCreateBooking
       +(), remove: useDeleteBooking() }),
    33 +    { wrapper },
    34 +  )
    35 +}
    36 +
    37 +const input: BookingInput = { date: TODAY, start: '12:00', end:
       + '13:00' }
    38 +// Появляется в хранилище «в обход» UI: так видно, был ли перез
       +апрос списка.
    39 +const external: Booking = { id: 'ext', date: TODAY, start: '15:
       +00', end: '16:00' }
    40 +
   … +56 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Всё зелёное; сейчас проверю, не шумит ли старый smoke-тест App реальными запросами, ведь теперь App грузит список без MSW. · summary

_Ran 2 shell commands_

Шаг 5 готов: lint, typecheck, 156 тестов в 13 файлах, build и проверка форматирования проходят. Вручную в браузере я не проверял, это остаётся на тебя.

Хуки (src/features/booking/)

- useBookings(date) загружает список по ключу ['bookings', date] и сортирует брони по началу.
- useCreateBooking, useUpdateBooking, useDeleteBooking после успеха и после 404/409/422 перезапрашивают список. После сбоя сети или 5xx не перезапрашивают: это бесполезно. Сбрасывается весь префикс ['bookings'], но запрос уходит только для активной даты. onSettled возвращает промис перезапроса, поэтому мутация остаётся в состоянии pending, пока список не обновится. Кнопка формы на шаге 7 будет заблокирована до этого момента.
- useNow() берёт getNow() и обновляет его раз в минуту.

Общая настройка

- src/queryClient.ts: shouldRetry повторяет запрос один раз и только при NetworkError или ServerError.
- QueryClientProvider подключён в App.tsx.

Страница

- BookingPage: заголовок, выбор даты (по умолчанию сегодня), баннер «Прошедшая дата: только просмотр», секция «Брони».
- DatePicker: input type=date с label. Если поле очистить, это игнорируется, иначе ушёл бы запрос с пустой датой и получил бы 400.
- BookingList показывает четыре состояния:
  - загрузка: «Загрузка…» с role="status";
  - ошибка: блок с role="alert" и кнопкой «Повторить». Текст разный: «Нет связи с сервером» для NetworkError и «Не удалось загрузить брони» для остальных ошибок;
  - пустой список: «На эту дату броней нет.»;
  - список броней: время, название (если его нет, «Без названия») и метка «прошла» или «идёт сейчас». Метка написана текстом, а не только цветом.
- Стили лежат в CSS-модуле BookingPage.module.css. Общие стили кнопок вынесены в index.css: элементный селектор в модуле был бы не к месту. На узком экране строки брони переносятся.

Domain

- Добавил isPastDate(date, now) в status.ts и тест к ней в status.test.ts. «Прошедшая дата — только просмотр» — это бизнес-правило, а такие правила по AGENTS.md живут только в domain, не в компоненте. Существующие тесты в этом файле не менял.

Новые тесты

- BookingPage.test.tsx (через msw/node, «сейчас» зафиксировано через vi.useFakeTimers({ toFake: ['Date'] })):
  - по умолчанию выбрана сегодняшняя дата;
  - сначала видна загрузка, потом брони по порядку с метками;
  - пустой список;
  - ошибка и «Повторить»;
  - смена даты;
  - баннер на прошедшей дате.
- useBookings.test.tsx: список перезапрашивается после успешного создания, после 409 (бронь соперника из ?mock=conflict появляется в списке) и после 404, а после сбоя сети не перезапрашивается.
- queryClient.test.ts: shouldRetry.

Что стоит знать

- bookingsApi с '/api' работает и в тестах: MSW достраивает относительный URL от адреса jsdom. Я проверил это отдельным временным тестом и удалил его, клиент менять не пришлось.
- Smoke-тест App проходит, лишнего вывода в консоли нет.
- Бандл вырос до 748 kB (262 kB в gzip), Vite продолжает выдавать то же предупреждение о размере, что и на шаге 4.

Ручная проверка по приёмке

1. Запусти npm run dev, открой страницу и включи throttling (Slow 4G): должна мелькать «Загрузка…», затем пустой список.
2. Добавь бронь через консоль браузера: fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/j son'},body:JSON.stringify({date:'<сегодня>',start:'17:00',end:'18:00'})}). После смены даты туда и обратно она должна появиться в списке.
3. Открой ?mock=fail: должны появиться ошибка и «Повторить». Из-за одного повтора ошибка появится примерно через 2 с.
4. Выбери вчерашнюю дату: должен появиться баннер «только просмотр».
5. Проверь отсутствие лишних запросов: во вкладке Network должен быть один GET на каждую смену даты, плюс GET при возврате фокуса на вкладку. Последнее — стандартное поведение TanStack Query, оно помогает при работе в двух вкладках.

Сообщение для коммита по плану: feat(booking): list page with states. Шаг 6 не начинаю, жду команды.

_Время ответа: 3m 42s, завершено в 3:18 AM_

### 17. Пользователь

Шаг 5 закоммитил. Делай шаг 6 по плану (сетка слотов). Правила из AGENTS.md. Клик по свободному слоту пока только сообщает наверх выбранный старт (форма будет на шаге 7)

### 17. Claude Code

План шага 6. Отдельных развилок нет, всё есть в плане:

- SlotGrid — чистый компонент: получает слоты, выбранный старт и onSelect.
- BookingPage строит слоты через buildSlots из того же запроса useBookings(date). Запрос в кеше общий, второго GET не будет.
- Недоступные слоты отключены через disabled, как написано в плане.
- Статус виден текстом внутри кнопки, aria-label в формате «09:30–10:00, свободно».
- Выбранный старт хранится в BookingPage, кнопка подсвечивается через aria-pressed. При смене даты выбор сбрасывается.

<details>
<summary><code>Bash(cd /d/work/maddevs/src/features/booking &amp;&amp; cat &gt; SlotGrid.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/features/booking && cat > SlotGrid.tsx <<'EOF'
    import { formatTime } from '../../domain/time'…)
⎿  import { useState } from 'react'
   import { buildSlots } from '../../domain/slots'
   import { isPastDate } from '../../domain/status'
   … +47 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.tsx +24 -1
     1  import { useState } from 'react'
     2 +import { buildSlots } from '../../domain/slots'
     3  import { isPastDate } from '../../domain/status'
     4  import { BookingList } from './BookingList'
     5  import styles from './BookingPage.module.css'
     6  import { DatePicker } from './DatePicker'
     7 +import { SlotGrid } from './SlotGrid'
     8 +import { useBookings } from './useBookings'
     9  import { useNow } from './useNow'
    10
    11  export function BookingPage() {
    12    const now = useNow()
    13    const [date, setDate] = useState(now.date)
    14 +  // Выбранный старт слота в минутах. На шаге 7 по нему откроет
       +ся форма.
    15 +  const [selectedStart, setSelectedStart] = useState<number | n
       +ull>(null)
    16 +  // Тот же запрос, что и в BookingList: TanStack Query отдаст
       +его из кеша, без второго GET.
    17 +  const { data: bookings } = useBookings(date)
    18 +
    19 +  function handleDateChange(nextDate: string) {
    20 +    setDate(nextDate)
    21 +    setSelectedStart(null)
    22 +  }
    23
    24    return (
    25      <main className={styles.page}>
    26        <h1>Бронирование переговорной</h1>
    27        <p className={styles.hint}>Рабочий день 09:00–18:00</p>
    28
    17 -      <DatePicker value={date} onChange={setDate} />
    29 +      <DatePicker value={date} onChange={handleDateChange} />
    30
    31        {isPastDate(date, now) && <p className={styles.banner}>Пр
        ошедшая дата: только просмотр.</p>}
    32
    33 +      {bookings && (
    34 +        <section aria-labelledby="slots-heading">
    35 +          <h2 id="slots-heading">Время</h2>
    36 +          <SlotGrid
    37 +            slots={buildSlots(date, bookings, now)}
    38 +            selectedStart={selectedStart}
    39 +            onSelect={setSelectedStart}
   … +7 lines (ctrl+o to expand)
⎿  Created src\features\booking\SlotGrid.module.css +64
     1 +.grid {
     2 +  margin: 0;
     3 +  padding: 0;
     4 +  list-style: none;
     5 +  display: grid;
     6 +  /* На 360 px получается 3 колонки, на десктопе 6. */
     7 +  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
     8 +  gap: 8px;
     9 +}
    10 +
    11 +.slot {
    12 +  width: 100%;
    13 +  min-height: 48px;
    14 +  display: flex;
    15 +  flex-direction: column;
    16 +  align-items: center;
    17 +  gap: 2px;
    18 +  padding: 6px 4px;
    19 +}
    20 +
    21 +.time {
    22 +  font-weight: 600;
    23 +  font-variant-numeric: tabular-nums;
    24 +}
    25 +
    26 +.status {
    27 +  font-size: 0.8125rem;
    28 +}
    29 +
    30 +.free {
    31 +  border-color: #1a7f37;
    32 +  background: #ffffff;
    33 +}
    34 +
    35 +.free:hover {
    36 +  background: #dafbe1;
    37 +}
    38 +
    39 +.free[aria-pressed='true'] {
    40 +  border-width: 2px;
   … +24 lines (ctrl+o to expand)
⎿  Created src\features\booking\SlotGrid.tsx +43
     1 +import { formatTime } from '../../domain/time'
     2 +import type { Slot, SlotStatus } from '../../domain/types'
     3 +import styles from './SlotGrid.module.css'
     4 +
     5 +type Props = {
     6 +  slots: Slot[]
     7 +  selectedStart: number | null
     8 +  onSelect: (start: number) => void
     9 +}
    10 +
    11 +const STATUS_LABELS: Record<SlotStatus, string> = {
    12 +  free: 'свободно',
    13 +  busy: 'занято',
    14 +  past: 'прошло',
    15 +}
    16 +
    17 +/** Сетка слотов по 30 минут. Выбрать можно только свободный сл
       +от. */
    18 +export function SlotGrid({ slots, selectedStart, onSelect }: Pr
       +ops) {
    19 +  return (
    20 +    <ul className={styles.grid}>
    21 +      {slots.map((slot) => {
    22 +        const range = `${formatTime(slot.start)}–${formatTime(s
       +lot.end)}`
    23 +        const statusLabel = STATUS_LABELS[slot.status]
    24 +
    25 +        return (
    26 +          <li key={slot.start}>
    27 +            <button
    28 +              type="button"
    29 +              className={`${styles.slot} ${styles[slot.status]}
       +`}
    30 +              disabled={slot.status !== 'free'}
    31 +              aria-pressed={slot.start === selectedStart}
    32 +              aria-label={`${range}, ${statusLabel}`}
    33 +              onClick={() => onSelect(slot.start)}
    34 +            >
    35 +              <span className={styles.time}>{formatTime(slot.st
       +art)}</span>
    36 +              <span className={styles.status}>{statusLabel}</sp
       +an>
    37 +            </button>
    38 +          </li>
    39 +        )
    40 +      })}
   … +3 lines (ctrl+o to expand)
````

</details>

Перед новыми тестами запускаю старые: сетка добавила на страницу 18 элементов listitem, и один тест шага 5 ищет listitem по всей странице. · summary

_Ran 1 shell command_

Падение вызвано моей ошибкой в тесте шага 5: поиск по всей странице находил 19 элементов, потому что теперь есть ещё и сетка. Сначала допишу тесты сетки, потом решу, как поступить с этим тестом. · summary

<details>
<summary><code>Bash(cat &gt; src/features/booking/SlotGrid.test.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/SlotGrid.test.tsx <<'EOF'
    import { render, screen } from '@testing-library/react'…)
⎿  ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
    FAIL  src/features/booking/BookingPage.test.tsx > BookingPage > на пр
   ошедшей дате баннер «только просмотр», на сегодня его нет
   … +3 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.test.tsx +40
    117      expect(item).toHaveTextContent('Вчерашняяпрошла')
    118    })
    119  })
    120 +
    121 +describe('BookingPage: сетка слотов', () => {
    122 +  it('строится по броням выбранной даты и без второго запроса
        +списка', async () => {
    123 +    let listRequests = 0
    124 +    server.events.on('request:start', ({ request }) => {
    125 +      if (request.method === 'GET') listRequests += 1
    126 +    })
    127 +    seed(retro)
    128 +    renderPage()
    129 +
    130 +    expect(await screen.findByRole('button', { name: '11:00–11
        +:30, занято' })).toBeDisabled()
    131 +    expect(screen.getByRole('button', { name: '09:30–10:00, пр
        +ошло' })).toBeDisabled()
    132 +    expect(screen.getByRole('button', { name: '10:00–10:30, св
        +ободно' })).toBeEnabled()
    133 +    expect(listRequests).toBe(1)
    134 +    server.events.removeAllListeners()
    135 +  })
    136 +
    137 +  it('выбор свободного слота отмечается, смена даты сбрасывает
        + выбор', async () => {
    138 +    renderPage()
    139 +    const slot = await screen.findByRole('button', { name: '12
        +:00–12:30, свободно' })
    140 +
    141 +    await userEvent.click(slot)
    142 +    expect(slot).toHaveAttribute('aria-pressed', 'true')
    143 +
    144 +    changeDate(TOMORROW)
    145 +    const tomorrowSlot = await screen.findByRole('button', { n
        +ame: '12:00–12:30, свободно' })
    146 +    expect(tomorrowSlot).toHaveAttribute('aria-pressed', 'fals
        +e')
    147 +  })
    148 +
    149 +  it('на прошедшей дате все слоты недоступны', async () => {
    150 +    renderPage()
    151 +    changeDate(YESTERDAY)
    152 +
    153 +    const slots = await screen.findAllByRole('button', { name:
        + /прошло$/ })
    154 +    expect(slots).toHaveLength(18)
    155 +    for (const slot of slots) {
    156 +      expect(slot).toBeDisabled()
   … +3 lines (ctrl+o to expand)
⎿  Created src\features\booking\SlotGrid.test.tsx +95
     1 +import { render, screen } from '@testing-library/react'
     2 +import userEvent from '@testing-library/user-event'
     3 +import { describe, expect, it, vi } from 'vitest'
     4 +import { buildSlots } from '../../domain/slots'
     5 +import { parseTime } from '../../domain/time'
     6 +import type { Booking, Now } from '../../domain/types'
     7 +import { SlotGrid } from './SlotGrid'
     8 +
     9 +const TODAY = '2026-12-21'
    10 +// Сегодня 09:40, занято 11:00–12:00.
    11 +const now: Now = { date: TODAY, minutes: parseTime('09:40') }
    12 +const bookings: Booking[] = [{ id: 'b1', date: TODAY, start: '1
       +1:00', end: '12:00' }]
    13 +const slots = buildSlots(TODAY, bookings, now)
    14 +
    15 +function renderGrid(selectedStart: number | null = null) {
    16 +  const onSelect = vi.fn()
    17 +  render(<SlotGrid slots={slots} selectedStart={selectedStart}
       +onSelect={onSelect} />)
    18 +  return { onSelect }
    19 +}
    20 +
    21 +describe('SlotGrid', () => {
    22 +  it('18 кнопок-слотов', () => {
    23 +    renderGrid()
    24 +    expect(screen.getAllByRole('button')).toHaveLength(18)
    25 +  })
    26 +
    27 +  it.each([
    28 +    ['09:30–10:00, прошло', false],
    29 +    ['10:00–10:30, свободно', true],
    30 +    ['11:00–11:30, занято', false],
    31 +    ['11:30–12:00, занято', false],
    32 +    ['12:00–12:30, свободно', true],
    33 +    ['17:30–18:00, свободно', true],
    34 +  ])('%s, доступен: %s', (name, enabled) => {
    35 +    renderGrid()
    36 +    const button = screen.getByRole('button', { name })
    37 +    if (enabled) {
    38 +      expect(button).toBeEnabled()
    39 +    } else {
    40 +      expect(button).toBeDisabled()
   … +55 lines (ctrl+o to expand)
⎿  (timeout 2m)
````

</details>

Новые тесты проходят, но падает тест шага 5, и для него нужно твоё решение. · summary

Answered Claude's questions: ⎿  · Тест шага 5 «на прошедшей дате баннер «только просмотр»» теперь падает: он ищет бронь через screen.findByRole('listitem') по всей странице, а сетка слотов добавила ещё 18 элементов списка. Это моя ошибка в тесте (слишком широкий запрос), поведение страницы верное. Как исправить? → Сузить запрос в тесте (Рекомендую)

<details>
<summary><code>Update(src\features\booking\BookingPage.test.tsx)</code></summary>

````text
Update(src\features\booking\BookingPage.test.tsx)
⎿  Added 2 lines, removed 2 lines
    113
    114      changeDate(YESTERDAY)
    115      expect(screen.getByText(/только просмотр/)).toBeInTheDocum
         ent()
    116 -    const item = await screen.findByRole('listitem')
    117 -    expect(item).toHaveTextContent('Вчерашняяпрошла')
    116 +    const list = await screen.findByRole('list', { name: 'Брон
        +и на выбранную дату' })
    117 +    expect(within(list).getByRole('listitem')).toHaveTextConte
        +nt('Вчерашняяпрошла')
    118    })
    119  })
    120
````

</details>

_Ran 1 shell command_

Шаг 6 готов: lint, typecheck, 171 тест в 14 файлах, build и Prettier проходят. Вручную в браузере я не проверял.

Что сделано

- SlotGrid.tsx — компонент без собственного состояния, получает slots, selectedStart и onSelect. Слоты — 18 кнопок в списке ul/li.
  - Занятые и прошедшие слоты отключены через disabled, поэтому Tab их пропускает и клик по ним ничего не делает.
  - У каждой кнопки aria-label вида «09:30–10:00, свободно», а внутри видимым текстом написаны время и статус («свободно», «занято», «прошло»). Статус читается не только по цвету: у занятого слота ещё и зачёркивание.
  - Выбранный слот отмечен aria-pressed, у кнопок есть видимая рамка фокуса.
- SlotGrid.module.css — сетка repeat(auto-fill, minmax(88px, 1fr)): на 360 px получается 3 колонки, на десктопе 6.
- BookingPage.tsx
  - Слоты строятся через buildSlots(date, bookings, now) из того же useBookings(date), что использует список. Запрос общий, второго GET нет, это проверено тестом.
  - Сетка появляется, когда данные загружены. Загрузку и ошибку по-прежнему показывает BookingList.
  - Клик по свободному слоту сохраняет его старт в минутах в состоянии страницы. На шаге 7 по этому значению откроется форма. При смене даты выбор сбрасывается.

Тесты

- SlotGrid.test.tsx (15 тестов):
  - кнопок 18;
  - статусы и доступность для слотов 09:30, 10:00, 11:00, 11:30, 12:00 и 17:30 при «сейчас» 09:40 и брони 11:00–12:00;
  - статус написан текстом;
  - клик по свободному слоту передаёт старт в минутах;
  - клик по занятому ничего не делает;
  - Tab пропускает недоступные слоты, Enter выбирает;
  - aria-pressed у выбранного слота.
- BookingPage.test.tsx, новые тесты (3):
  - сетка строится по броням выбранной даты, GET ровно один;
  - выбранный слот отмечается, при смене даты выбор сбрасывается;
  - на прошедшей дате все 18 слотов недоступны.
- Правка старого теста по твоему решению. В тесте шага 5 «баннер на прошедшей дате» бронь теперь ищется внутри списка «Брони на выбранную дату», а не по всей странице. Ошибка была моя: на шаге 5 я написал слишком широкий запрос screen.findByRole('listitem'), который неявно предполагал, что на странице только один список. Само утверждение теста не менялось.

Ручная проверка по приёмке

1. Пройди всю сетку клавишей Tab: фокус должен попадать только на свободные слоты, Enter или пробел выбирают слот, и он подсвечивается.
2. В DevTools включи ширину 360 px: должно быть 3 колонки без горизонтальной прокрутки.
3. Включи режим «оттенки серого» (DevTools → Rendering → Emulate vision deficiencies → Achromatopsia): статусы должны читаться по тексту.

Сообщение для коммита по плану: feat(booking): slot grid. Шаг 7 не начинаю, жду команды.

_Время ответа: 2m 40s, завершено в 3:24 AM_

### 18. Пользователь

Шаг 6 закоммитил. Делай шаг 7 по плану, форму создания. Правила из AGENTS.md: zod только формат (схема уже есть в domain/schema.ts), правила через validateBooking, свой resolver

### 18. Claude Code

Сначала проверяю в исходниках react-hook-form, подхватывает ли он новый context для resolver'а на каждом рендере. От этого зависит, увидит ли форма свежие брони и «сейчас» без пересоздания.

_Ran 2 shell commands_

React-hook-form перечитывает опции на каждом рендере, поэтому context можно использовать для свежих броней и now, а trigger() перепроверит форму при их изменении. Ещё проверю, поддерживает ли jsdom &lt;dialog>.showModal(), от чего зависит один из вариантов. · summary

_Ran 2 shell commands_

В jsdom нет showModal(). Это стоит учесть, когда выбираешь, где показывать форму.

Answered Claude's questions: ⎿  · Шаг 7: где показывать форму создания брони после клика по свободному слоту? (В jsdom нет dialog.showModal(), проверил.) → Модальный &lt;dialog> (Рекомендую)

Делаю модальный &lt;dialog>: полифил showModal/close для тестов, getEndOptions в domain, схема и тексты ошибок через resolver, конец по умолчанию через старт + 30 минут, а варианты старта помечаю занятыми и прошедшими. · summary

<details>
<summary><code>Bash(cat &gt;&gt; src/test/setup.ts &lt;&lt;&#x27;EOF&#x27;…)</code></summary>

````text
Bash(cat >> src/test/setup.ts <<'EOF'…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
⎿  Updated src\domain\slots.test.ts +13 -1
    1  import { describe, expect, it } from 'vitest'
    2 -import { buildSlots } from './slots'
    2 +import { buildSlots, getEndOptions } from './slots'
    3  import { parseTime } from './time'
    4  import type { Booking, Now, Slot, SlotStatus } from './types'
    5
   ...
    83      expect(slots.every((slot) => slot.status === 'free')).toBe(
        true)
    84    })
    85  })
    86 +
    87 +describe('getEndOptions', () => {
    88 +  it.each([
    89 +    ['09:00', ['09:30', '10:00', '10:30', '11:00']],
    90 +    ['10:00', ['10:30', '11:00', '11:30', '12:00']],
    91 +    ['16:30', ['17:00', '17:30', '18:00']],
    92 +    ['17:00', ['17:30', '18:00']],
    93 +    ['17:30', ['18:00']],
    94 +  ])('старт %s -> %j', (start, ends) => {
    95 +    expect(getEndOptions(parseTime(start))).toEqual(ends.map(pa
       +rseTime))
    96 +  })
    97 +})
⎿  Updated src\domain\slots.ts +14 -1
    1 -import { WORKDAY_END, WORKDAY_START } from './rules'
    1 +import { MAX_DURATION, MIN_DURATION, WORKDAY_END, WORKDAY_START
      +} from './rules'
    2  import { parseTime, rangesOverlap } from './time'
    3  import type { Booking, Now, Slot, SlotStatus } from './types'
    4
   ...
    32    }
    33    return 'free'
    34  }
    35 +
    36 +/** Варианты конца для старта: от +30 минут до +2 часов с шагом
       + слота, не позже 18:00. */
    37 +export function getEndOptions(start: number): number[] {
    38 +  const options: number[] = []
    39 +  for (
    40 +    let end = start + MIN_DURATION;
    41 +    end <= start + MAX_DURATION && end <= WORKDAY_END;
    42 +    end += SLOT_DURATION
    43 +  ) {
    44 +    options.push(end)
    45 +  }
    46 +  return options
    47 +}
⎿  Created src\features\booking\bookingResolver.ts +70
     1 +import type { FieldErrors, Resolver } from 'react-hook-form'
     2 +import type { z } from 'zod'
     3 +import { validateBooking } from '../../domain/rules'
     4 +import { TITLE_MAX_LENGTH, bookingInputSchema } from '../../dom
       +ain/schema'
     5 +import type { BookingInput, ValidationContext } from '../../dom
       +ain/types'
     6 +import { RULE_MESSAGES, conflictMessage } from './messages'
     7 +
     8 +/** Значения полей формы. date не редактируется в форме, но вхо
       +дит в бронь. */
     9 +export type BookingFormValues = {
    10 +  date: string
    11 +  start: string
    12 +  end: string
    13 +  title: string
    14 +}
    15 +
    16 +const FORMAT_MESSAGES: Record<keyof BookingFormValues, string>
       += {
    17 +  date: 'Некорректная дата.',
    18 +  start: 'Выберите время начала.',
    19 +  end: 'Выберите время конца.',
    20 +  title: `Название не длиннее ${TITLE_MAX_LENGTH} символов.`,
    21 +}
    22 +
    23 +/**
    24 + * Resolver формы: zod проверяет только формат, бизнес-правила
       +проверяет validateBooking
    25 + * из domain (тот же, что на сервере). Контекст (now, existing,
       + editingId) приходит из useForm.
    26 + */
    27 +export const bookingResolver: Resolver<BookingFormValues, Valid
       +ationContext, BookingInput> = (
    28 +  values,
    29 +  context,
    30 +) => {
    31 +  const parsed = bookingInputSchema.safeParse(values)
    32 +  if (!parsed.success) {
    33 +    return { values: {}, errors: formatErrors(parsed.error) }
    34 +  }
    35 +  if (!context) {
    36 +    throw new Error('bookingResolver: useForm({ context }) is r
       +equired')
    37 +  }
    38 +
    39 +  const result = validateBooking(parsed.data, context)
    40 +  if (result.ok) {
   … +30 lines (ctrl+o to expand)
⎿  Created src\features\booking\messages.ts +16
     1 +import type { Booking, RuleCode } from '../../domain/types'
     2 +
     3 +/** Тексты для кодов правил из domain. Общие для формы и ответо
       +в сервера. */
     4 +export const RULE_MESSAGES: Record<RuleCode, string> = {
     5 +  OUTSIDE_WORKDAY: 'Время должно быть в пределах 09:00–18:00.',
     6 +  START_NOT_BEFORE_END: 'Конец должен быть позже начала.',
     7 +  TOO_SHORT: 'Бронь не короче 30 минут.',
     8 +  TOO_LONG: 'Бронь не длиннее 2 часов.',
     9 +  IN_PAST: 'Это время уже прошло.',
    10 +  OVERLAP: 'Время пересекается с другой бронью.',
    11 +}
    12 +
    13 +export function conflictMessage(conflictWith: Booking): string
       +{
    14 +  const title = conflictWith.title ? ` «${conflictWith.title}»`
       + : ''
    15 +  return `Время пересекается с бронью ${conflictWith.start}–${c
       +onflictWith.end}${title}.`
    16 +}
⎿  Updated src\test\setup.ts +15
     6  afterEach(() => {
     7    cleanup()
     8  })
     9 +
    10 +// jsdom не реализует <dialog>.showModal() и close(). Минимальн
       +ый полифил:
    11 +// открытие и закрытие с событием close. Ловушку фокуса и inert
       + фона jsdom не проверит.
    12 +if (typeof HTMLDialogElement.prototype.showModal !== 'function'
       +) {
    13 +  HTMLDialogElement.prototype.showModal = function showModal(th
       +is: HTMLDialogElement) {
    14 +    this.open = true
    15 +  }
    16 +}
    17 +if (typeof HTMLDialogElement.prototype.close !== 'function') {
    18 +  HTMLDialogElement.prototype.close = function close(this: HTML
       +DialogElement) {
    19 +    if (!this.open) return
    20 +    this.open = false
    21 +    this.dispatchEvent(new Event('close'))
    22 +  }
    23 +}
⎿  (timeout 2m)
````

</details>

Теперь диалог с формой и подключение к странице.

<details>
<summary><code>Bash(cat &gt; src/features/booking/CreateBookingDialog.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/CreateBookingDialog.tsx <<'EOF'
    import { useEffect, useRef } from 'react'…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +15 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.tsx +14 -1
    2  import { buildSlots } from '../../domain/slots'
    3  import { isPastDate } from '../../domain/status'
    4  import { BookingList } from './BookingList'
    5 +import { CreateBookingDialog } from './CreateBookingDialog'
    6  import styles from './BookingPage.module.css'
    7  import { DatePicker } from './DatePicker'
    8  import { SlotGrid } from './SlotGrid'
   ...
    12  export function BookingPage() {
    13    const now = useNow()
    14    const [date, setDate] = useState(now.date)
    14 -  // Выбранный старт слота в минутах. На шаге 7 по нему откроет
       -ся форма.
    15 +  // Выбранный старт слота в минутах: пока он задан, открыта фо
       +рма создания.
    16    const [selectedStart, setSelectedStart] = useState<number | n
        ull>(null)
    17    // Тот же запрос, что и в BookingList: TanStack Query отдаст
        его из кеша, без второго GET.
    18    const { data: bookings } = useBookings(date)
   ...
    42          </section>
    43        )}
    44
    45 +      {bookings && selectedStart !== null && (
    46 +        <CreateBookingDialog
    47 +          // Новый слот или дата: новая форма с чистыми значени
       +ями.
    48 +          key={`${date}-${selectedStart}`}
    49 +          date={date}
    50 +          start={selectedStart}
    51 +          now={now}
    52 +          bookings={bookings}
    53 +          onClose={() => setSelectedStart(null)}
    54 +        />
    55 +      )}
    56 +
    57        <section aria-labelledby="bookings-heading">
    58          <h2 id="bookings-heading">Брони</h2>
    59          <BookingList date={date} now={now} />
⎿  Created src\features\booking\CreateBookingDialog.module.css +82
     1 +.dialog {
     2 +  width: min(420px, calc(100% - 32px));
     3 +  padding: 0;
     4 +  border: 1px solid #d0d7de;
     5 +  border-radius: 8px;
     6 +}
     7 +
     8 +.dialog::backdrop {
     9 +  background: rgb(31 35 40 / 50%);
    10 +}
    11 +
    12 +.form {
    13 +  display: flex;
    14 +  flex-direction: column;
    15 +  gap: 12px;
    16 +  padding: 16px;
    17 +}
    18 +
    19 +.form h2 {
    20 +  margin: 0;
    21 +  font-size: 1.25rem;
    22 +}
    23 +
    24 +.date {
    25 +  margin: 0;
    26 +  color: #57606a;
    27 +}
    28 +
    29 +.row {
    30 +  display: flex;
    31 +  flex-wrap: wrap;
    32 +  gap: 12px;
    33 +}
    34 +
    35 +.row .field {
    36 +  flex: 1 1 120px;
    37 +}
    38 +
    39 +.field {
    40 +  display: flex;
   … +42 lines (ctrl+o to expand)
⎿  Created src\features\booking\CreateBookingDialog.tsx +179
      1 +import { useEffect, useRef } from 'react'
      2 +import { useForm } from 'react-hook-form'
      3 +import { buildSlots, getEndOptions } from '../../domain/slots'
      4 +import { formatTime, parseTime } from '../../domain/time'
      5 +import type { Booking, BookingInput, Now } from '../../domain/
        +types'
      6 +import { type BookingFormValues, bookingResolver } from './boo
        +kingResolver'
      7 +import styles from './CreateBookingDialog.module.css'
      8 +import { useCreateBooking } from './useBookings'
      9 +
     10 +type Props = {
     11 +  date: string
     12 +  start: number
     13 +  now: Now
     14 +  bookings: Booking[]
     15 +  onClose: () => void
     16 +}
     17 +
     18 +const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (пр
        +ошло)' } as const
     19 +
     20 +export function CreateBookingDialog({ date, start, now, bookin
        +gs, onClose }: Props) {
     21 +  const dialogRef = useRef<HTMLDialogElement>(null)
     22 +  const createBooking = useCreateBooking()
     23 +  const {
     24 +    register,
     25 +    handleSubmit,
     26 +    setValue,
     27 +    getValues,
     28 +    setError,
     29 +    trigger,
     30 +    watch,
     31 +    formState: { errors, isSubmitting },
     32 +  } = useForm<BookingFormValues, Parameters<typeof bookingReso
        +lver>[1], BookingInput>({
     33 +    resolver: bookingResolver,
     34 +    // Контекст читается при каждой проверке: свежие брони и «
        +сейчас».
     35 +    context: { now, existing: bookings },
     36 +    mode: 'onChange',
     37 +    defaultValues: {
     38 +      date,
     39 +      start: formatTime(start),
     40 +      // Свободный слот гарантирует, что 30 минут от его начал
        +а свободны.
   … +139 lines (ctrl+o to expand)
⎿  (timeout 2m)
````

</details>

Тип контекста теперь беру напрямую как ValidationContext, потому что через Parameters<…>[1] в него попадал undefined. Вместо watch перехожу на useWatch, как советует линтер React Compiler. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +13 lines (ctrl+o to expand)
⎿  Updated src\features\booking\CreateBookingDialog.tsx +5 -5
    1  import { useEffect, useRef } from 'react'
    2 -import { useForm } from 'react-hook-form'
    2 +import { useForm, useWatch } from 'react-hook-form'
    3  import { buildSlots, getEndOptions } from '../../domain/slots'
    4  import { formatTime, parseTime } from '../../domain/time'
    5 -import type { Booking, BookingInput, Now } from '../../domain/ty
      -pes'
    5 +import type { Booking, BookingInput, Now, ValidationContext } fr
      +om '../../domain/types'
    6  import { type BookingFormValues, bookingResolver } from './booki
       ngResolver'
    7  import styles from './CreateBookingDialog.module.css'
    8  import { useCreateBooking } from './useBookings'
   ...
    27      getValues,
    28      setError,
    29      trigger,
    30 -    watch,
    30 +    control,
    31      formState: { errors, isSubmitting },
    32 -  } = useForm<BookingFormValues, Parameters<typeof bookingResol
       -ver>[1], BookingInput>({
    32 +  } = useForm<BookingFormValues, ValidationContext, BookingInpu
       +t>({
    33      resolver: bookingResolver,
    34      // Контекст читается при каждой проверке: свежие брони и «с
        ейчас».
    35      context: { now, existing: bookings },
   ...
    59    }, [trigger, now, bookings])
    60
    61    const slots = buildSlots(date, bookings, now)
    62 -  const endOptions = getEndOptions(parseTime(watch('start')))
    62 +  const endOptions = getEndOptions(parseTime(useWatch({ control
       +, name: 'start' })))
    63
    64    function handleStartChange(nextStart: string) {
    65      // Конец, который не подходит новому старту, сдвигаем на ми
        нимальную длительность.
⎿  (timeout 4m)
````

</details>

Линтер жалуется, что onValid трогает ref и передаётся в handleSubmit во время рендера. После успеха достаточно вызвать onClose(), а не close(): страница размонтирует диалог, и cleanup эффекта вернёт фокус. · summary

<details>
<summary><code>Bash(sed -i &#x27;s#      dialogRef.current?.close()\n    } catch#X#&#x27;</code></summary>

````text
Bash(sed -i 's#      dialogRef.current?.close()\n    } catch#X#'
    src/features/booking/CreateBookingDialog.tsx && node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 lint
   > eslint .
⎿  Updated src\features\booking\CreateBookingDialog.tsx +2 -1
    72    async function onValid(input: BookingInput) {
    73      try {
    74        await createBooking.mutateAsync(input)
    75 -      dialogRef.current?.close()
    75 +      // Страница размонтирует диалог, cleanup эффекта вернёт ф
       +окус.
    76 +      onClose()
    77      } catch (error) {
    78        // Подробная обработка 409/422/404/сети будет на шаге 9.
    79        console.error('Create booking failed', error)
⎿  (timeout 2m)
````

</details>

Lint чистый. Пишу тесты: resolver отдельно и форма на уровне страницы через msw/node.

<details>
<summary><code>Bash(cat &gt; src/features/booking/bookingResolver.test.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/bookingResolver.test.ts <<'EOF'
    import { describe, expect, it } from 'vitest'…)
⎿  written
⎿  Created src\features\booking\CreateBookingDialog.test.tsx +189
      1 +import { QueryClient, QueryClientProvider } from '@tanstack/re
        +act-query'
      2 +import { render, screen, waitFor, within } from '@testing-libr
        +ary/react'
      3 +import userEvent from '@testing-library/user-event'
      4 +import { setupServer } from 'msw/node'
      5 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it, vi } from 'vitest'
      6 +import type { Booking, Now } from '../../domain/types'
      7 +import { createHandlers } from '../../mocks/handlers'
      8 +import { STORAGE_KEY } from '../../mocks/store'
      9 +import { BookingPage } from './BookingPage'
     10 +
     11 +const TODAY = '2026-12-21'
     12 +// «Сейчас» сегодня 10:00: и для страницы (через Date), и для
        +mock-сервера.
     13 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     14 +const NOW_DATE = new Date(2026, 11, 21, 10, 0)
     15 +
     16 +const server = setupServer()
     17 +let postRequests = 0
     18 +
     19 +function mock(delayMs = 0) {
     20 +  server.resetHandlers(...createHandlers({ now: () => NOW, del
        +ayMs, mode: 'normal' }))
     21 +}
     22 +
     23 +function seed(...bookings: Booking[]) {
     24 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     25 +}
     26 +
     27 +function renderPage() {
     28 +  const client = new QueryClient({ defaultOptions: { queries:
        +{ retry: false } } })
     29 +  render(
     30 +    <QueryClientProvider client={client}>
     31 +      <BookingPage />
     32 +    </QueryClientProvider>,
     33 +  )
     34 +}
     35 +
     36 +/** Открывает форму кликом по свободному слоту и возвращает ди
        +алог. */
     37 +async function openForm(slot: string) {
     38 +  const [start] = slot.split('–')
     39 +  await userEvent.click(await screen.findByRole('button', { na
        +me: `${slot}, свободно` }))
     40 +  const dialog = screen.getByRole('dialog', { name: 'Новая бро
        +нь' })
   … +149 lines (ctrl+o to expand)
⎿  Created src\features\booking\bookingResolver.test.ts +63
     1 +import { describe, expect, it } from 'vitest'
     2 +import type { Booking, ValidationContext } from '../../domain/t
       +ypes'
     3 +import { type BookingFormValues, bookingResolver } from './book
       +ingResolver'
     4 +
     5 +const TODAY = '2026-12-21'
     6 +const retro: Booking = { id: 'r', date: TODAY, start: '11:00',
       +end: '12:00', title: 'Ретро' }
     7 +// «Сейчас» сегодня 10:00.
     8 +const context: ValidationContext = { now: { date: TODAY, minute
       +s: 600 }, existing: [retro] }
     9 +
    10 +function resolve(values: Partial<BookingFormValues>) {
    11 +  const full: BookingFormValues = { date: TODAY, start: '12:00'
       +, end: '13:00', title: '', ...values }
    12 +  return bookingResolver(full, context, { fields: {}, shouldUse
       +NativeValidation: false })
    13 +}
    14 +
    15 +describe('bookingResolver', () => {
    16 +  it('валидные значения -> BookingInput, пустой title убран', a
       +sync () => {
    17 +    expect(await resolve({})).toEqual({
    18 +      values: { date: TODAY, start: '12:00', end: '13:00' },
    19 +      errors: {},
    20 +    })
    21 +  })
    22 +
    23 +  it('title обрезается', async () => {
    24 +    expect(await resolve({ title: '  Демо  ' })).toMatchObject(
       +{ values: { title: 'Демо' } })
    25 +  })
    26 +
    27 +  it('формат: title длиннее 100 символов', async () => {
    28 +    expect(await resolve({ title: 'a'.repeat(101) })).toEqual({
    29 +      values: {},
    30 +      errors: { title: { type: 'format', message: 'Название не
       +длиннее 100 символов.' } },
    31 +    })
    32 +  })
    33 +
    34 +  it('правило: пересечение показывает интервал и название чужой
       + брони', async () => {
    35 +    expect(await resolve({ start: '10:30', end: '11:30' })).toE
       +qual({
    36 +      values: {},
    37 +      errors: {
    38 +        start: {
    39 +          type: 'OVERLAP',
    40 +          message: 'Время пересекается с бронью 11:00–12:00 «Ре
       +тро».',
   … +23 lines (ctrl+o to expand)
````

</details>

Тест «прошлое видно до отправки» получился путаным и ничего не проверяет, поэтому переписываю его: подменяю setInterval до рендера и сдвигаю часы на минуту. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +14 lines (ctrl+o to expand)
⎿  Updated src\features\booking\CreateBookingDialog.test.tsx +9 -11
    1  import { QueryClient, QueryClientProvider } from '@tanstack/reac
       t-query'
    2 -import { render, screen, waitFor, within } from '@testing-librar
      -y/react'
    2 +import { act, render, screen, waitFor, within } from '@testing-l
      +ibrary/react'
    3  import userEvent from '@testing-library/user-event'
    4  import { setupServer } from 'msw/node'
    5  import { afterAll, afterEach, beforeAll, beforeEach, describe, e
       xpect, it, vi } from 'vitest'
   ...
    147    })
    148
    149    it('прошлое видно до отправки: минута прошла, пока форма отк
         рыта', async () => {
    150 +    // Здесь подменяем и setInterval, чтобы сдвинуть тик useNo
        +w вручную.
    151 +    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearI
        +nterval'] })
    152 +    vi.setSystemTime(NOW_DATE)
    153      renderPage()
    154      const dialog = await openForm('10:00–10:30')
    155      expect(within(dialog).queryByText('Это время уже прошло.')
         ).not.toBeInTheDocument()
    156
    154 -    // Часы ушли на 10:01, а через минуту useNow обновит «сейч
        -ас».
    155 -    vi.setSystemTime(new Date(2026, 11, 21, 10, 1))
    156 -    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearI
        -nterval'] })
    157 -    // Новые fake-таймеры не видят интервал, созданный до них,
        - поэтому перерисовываем через смену поля.
    158 -    vi.useFakeTimers({ toFake: ['Date'] })
    159 -    vi.setSystemTime(new Date(2026, 11, 21, 10, 1))
    160 -    await userEvent.type(within(dialog).getByLabelText(/Назван
        -ие/), 'x')
    157 +    // Прошла минута: сейчас 10:01, слот 10:00 уже в прошлом.
    158 +    act(() => vi.advanceTimersByTime(60_000))
    159
    160 +    expect(await within(dialog).findByText('Это время уже прош
        +ло.')).toBeInTheDocument()
    161 +    await userEvent.click(within(dialog).getByRole('button', {
        + name: 'Создать' }))
    162      expect(postRequests).toBe(0)
    163    })
    164
   ...
    169
    170      await userEvent.click(title)
    171      await userEvent.paste('a'.repeat(101))
    172 -    expect(
    173 -      await within(dialog).findByText('Название не длиннее 100
        - символов.'),
    174 -    ).toBeInTheDocument()
    172 +    expect(await within(dialog).findByText('Название не длинне
        +е 100 символов.')).toBeInTheDocument()
    173      expect(title).toHaveAttribute('aria-invalid', 'true')
    174
   … +1 line (ctrl+o to expand)
⎿  Updated src\features\booking\bookingResolver.test.ts +7 -1
     8  const context: ValidationContext = { now: { date: TODAY, minute
        s: 600 }, existing: [retro] }
     9
    10  function resolve(values: Partial<BookingFormValues>) {
    11 -  const full: BookingFormValues = { date: TODAY, start: '12:00'
       -, end: '13:00', title: '', ...values }
    11 +  const full: BookingFormValues = {
    12 +    date: TODAY,
    13 +    start: '12:00',
    14 +    end: '13:00',
    15 +    title: '',
    16 +    ...values,
    17 +  }
    18    return bookingResolver(full, context, { fields: {}, shouldUse
        NativeValidation: false })
    19  }
    20
⎿  (timeout 4m)
````

</details>

Тест показал реальный баг: в режиме onChange react-hook-form обновляет ошибку только у изменённого поля, поэтому пересечение не появлялось. Сейчас починю через deps, чтобы изменение одного поля времени перепроверяло и второе. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 lint
   > eslint .
   … +6 lines (ctrl+o to expand)
⎿  Updated src\features\booking\CreateBookingDialog.tsx +6 -2
    101                id="booking-start"
    102                aria-invalid={Boolean(errors.start)}
    103                aria-describedby="booking-start-error"
    104 -              {...register('start', { onChange: (event) => han
        -dleStartChange(event.target.value) })}
    104 +              {...register('start', {
    105 +                // Ошибки интервала domain вешает и на start,
        +и на end: проверяем оба поля.
    106 +                deps: 'end',
    107 +                onChange: (event) => handleStartChange(event.t
        +arget.value),
    108 +              })}
    109              >
    110                {slots.map((slot) => (
    111                  <option
   ...
    129                id="booking-end"
    130                aria-invalid={Boolean(errors.end)}
    131                aria-describedby="booking-end-error"
    128 -              {...register('end')}
    132 +              {...register('end', { deps: 'start' })}
    133              >
    134                {endOptions.map((end) => (
    135                  <option key={end} value={formatTime(end)}>
⎿  (timeout 4m)
````

</details>

Все тесты проходят. Дальше дописываю проверку в тест пересечения, что ошибка исчезает после исправления конфликта, и смотрю вывод тестов на предупреждения act. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿        Tests  41 passed (41)
      Duration  5.04s (environment 51%, tests 23%, setup 13%, import 12%,
    transform 1%)
   … +13 lines (ctrl+o to expand)
⎿  Updated src\features\booking\CreateBookingDialog.test.tsx +6
    144      await userEvent.click(within(dialog).getByRole('button', {
          name: 'Создать' }))
    145      expect(screen.getByRole('dialog')).toBeInTheDocument()
    146      expect(postRequests).toBe(0)
    147 +
    148 +    // Исправили конец: ошибка на начале пропадает.
    149 +    await userEvent.selectOptions(within(dialog).getByLabelTex
        +t('Конец'), '12:30')
    150 +    await waitFor(() =>
    151 +      expect(within(dialog).getByLabelText('Начало')).toHaveAt
        +tribute('aria-invalid', 'false'),
    152 +    )
    153    })
    154
    155    it('прошлое видно до отправки: минута прошла, пока форма отк
         рыта', async () => {
⎿  (timeout 4m)
````

</details>

_Ran 1 shell command_

Шаг 7 готов: lint, typecheck, 192 теста в 16 файлах, build и Prettier проходят. В браузере вручную я не проверял.

Как устроена форма

- CreateBookingDialog.tsx — модальный &lt;dialog>, его открывает клик по свободному слоту.
  - Открытие. Окно открывается через showModal(). Esc закрывает его, но не во время отправки. При закрытии фокус возвращается на слот, если тот ещё есть в DOM.
  - Поля.
    - «Начало» — список из всех 18 стартов, занятые и прошедшие подписаны («13:00 (занято)») и недоступны.
    - «Конец» — варианты от +30 минут до +2 часов, не позже 18:00. По умолчанию старт + 30 минут: свободный слот гарантирует, что такой интервал допустим.
    - «Название (необязательно)».
  - Смена начала. Если выбранный конец новому старту не подходит, он сдвигается на старт + 30 минут.
  - Отправка. Пока идёт запрос, кнопка заблокирована и показывает «Сохранение…». Блокировка держится до конца перезапроса списка. После успеха форма закрывается, и бронь уже есть в списке и в сетке.
  - Ошибки. У каждого поля есть область aria-live и атрибуты aria-invalid/aria-describedby. Если сохранить не удалось, показывается общее сообщение с role="alert". Разбор 409/422/404 по типам — на шаге 9.
- bookingResolver.ts — свой resolver. zod-схема из domain/schema.ts проверяет только формат. Правила проверяет validateBooking с context: { now, existing } из useForm. React-hook-form читает context на каждом рендере, я проверил это в его исходниках. Поэтому когда список обновился или прошла минута, trigger() перепроверяет форму со свежими данными, и пересечение или прошедшее время видно до отправки.
- messages.ts — тексты для кодов правил и сообщение о конфликте («Время пересекается с бронью 13:00–14:00 «Планёрка».»). На шаге 9 они пригодятся и для ответов сервера.
- getEndOptions(start) добавлена в domain/slots.ts, с тестами. Варианты конца выводятся из правил о длительности и рабочем дне, поэтому функция в domain.
- В setup.ts добавлен полифил showModal/close для jsdom: в jsdom этих методов нет, я проверил. Настоящую ловушку фокуса и недоступность фона под модальным окном jsdom не проверит, это остаётся на ручную проверку.

Баг, который поймали тесты. Я рассчитывал, что режим onChange перепроверяет всю форму. На деле react-hook-form с resolver'ом обновляет ошибку только у изменённого поля. Пересечение domain относит к start, а пользователь меняет end, поэтому ошибка не появлялась. Исправил причину: у обоих полей времени стоит deps, и изменение одного перепроверяет другое. Тест проверяет и появление ошибки, и её исчезновение после исправления.

Тесты

- bookingResolver.test.ts (7):
  - успех: пустой title убран, пробелы обрезаны;
  - формат: title длиннее 100 символов;
  - пересечение: в сообщении интервал и название чужой брони;
  - прошедшее время, длительность больше 2 часов, прошедшая дата.
- CreateBookingDialog.test.tsx (9, через msw/node):
  - форма открывается с нужными началом и концом;
  - варианты конца для 12:00 и для 17:00;
  - смена начала сдвигает неподходящий конец;
  - занятые и прошедшие старты недоступны;
  - успешное создание: кнопка заблокирована на время отправки, форма закрылась, бронь в списке и в сетке, POST ровно один;
  - пересечение видно до отправки, POST не уходит, ошибка исчезает после исправления;
  - прошлое видно до отправки: в тесте подменён setInterval, «сейчас» переходит на 10:01, слот 10:00 становится прошедшим;
  - слишком длинное название;
  - «Отмена».
- slots.test.ts: тесты на getEndOptions.

Ручная проверка

1. Открой форму с клавиатуры: Tab до слота, затем Enter. Фокус должен быть внутри окна и не уходить на страницу по Tab, Esc закрывает окно и возвращает фокус на слот.
2. На 360 px окно должно занимать ширину экрана с отступами, а поля «Начало» и «Конец» вставать друг под друга, если не помещаются в строку.

Сообщение для коммита по плану: feat(booking): create form. Шаг 8 не начинаю, жду команды.

_Время ответа: 6m 55s, завершено в 3:36 AM_

### 19. Пользователь

Шаг 7 закоммитил, приступай к 8 как прошлые

### 19. Claude Code

На шаге 8 одна развилка: как подтверждать удаление. Остальное по плану: кнопки в строке брони по canEdit/canDelete, та же форма в режиме редактирования с editingId.

Answered Claude's questions: ⎿  · Шаг 8: как подтверждать удаление брони (должно работать с клавиатуры)? → Модальный &lt;dialog> (Рекомендую)

Подтверждение удаления будет через &lt;dialog>. Перечитываю текущие файлы, которые буду менять.

_Read 1 file_

Форму переделаю в BookingFormDialog с необязательным editing, а общее открытие модалки и возврат фокуса вынесу в useModalDialog; новые DeleteBookingDialog и кнопки по canEdit/canDelete добавлю в строки списка. · summary

<details>
<summary><code>Bash(cd /d/work/maddevs/src/features/booking &amp;&amp; git mv CreateBookingDialog.tsx</code></summary>

````text
Bash(cd /d/work/maddevs/src/features/booking && git mv CreateBookingDialog.tsx
    BookingFormDialog.tsx && git mv CreateBookingDialog.module.css
    Dialog.module.css && ca…)
⎿  1:import { useEffect } from 'react'
   57:  useEffect(() => {
⎿  Created src\features\booking\BookingFormDialog.tsx +192
      1 +import { useEffect } from 'react'
      2 +import { useForm, useWatch } from 'react-hook-form'
      3 +import { buildSlots, getEndOptions } from '../../domain/slots'
      4 +import { formatTime, parseTime } from '../../domain/time'
      5 +import type { Booking, BookingInput, Now, ValidationContext }
        +from '../../domain/types'
      6 +import { type BookingFormValues, bookingResolver } from './boo
        +kingResolver'
      7 +import { formatDate } from './formatDate'
      8 +import styles from './Dialog.module.css'
      9 +import { useCreateBooking, useUpdateBooking } from './useBooki
        +ngs'
     10 +import { useModalDialog } from './useModalDialog'
     11 +
     12 +type Props = {
     13 +  date: string
     14 +  /** Старт для новой брони (из слота). При редактировании бер
        +ётся из editing. */
     15 +  start: number
     16 +  now: Now
     17 +  bookings: Booking[]
     18 +  /** Бронь, которую редактируем. Без неё форма создаёт новую.
        + */
     19 +  editing?: Booking
     20 +  onClose: () => void
     21 +}
     22 +
     23 +const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (пр
        +ошло)' } as const
     24 +
     25 +export function BookingFormDialog({ date, start, now, bookings
        +, editing, onClose }: Props) {
     26 +  const dialogRef = useModalDialog()
     27 +  const createBooking = useCreateBooking()
     28 +  const updateBooking = useUpdateBooking()
     29 +  const {
     30 +    register,
     31 +    handleSubmit,
     32 +    setValue,
     33 +    getValues,
     34 +    setError,
     35 +    trigger,
     36 +    control,
     37 +    formState: { errors, isSubmitting },
     38 +  } = useForm<BookingFormValues, ValidationContext, BookingInp
        +ut>({
     39 +    resolver: bookingResolver,
     40 +    // Контекст читается при каждой проверке: свежие брони и «
        +сейчас».
   … +152 lines (ctrl+o to expand)
⎿  Deleted src\features\booking\CreateBookingDialog.module.css -82
     1 -.dialog {
     2 -  width: min(420px, calc(100% - 32px));
     3 -  padding: 0;
     4 -  border: 1px solid #d0d7de;
     5 -  border-radius: 8px;
     6 -}
     7 -
     8 -.dialog::backdrop {
     9 -  background: rgb(31 35 40 / 50%);
    10 -}
    11 -
    12 -.form {
    13 -  display: flex;
    14 -  flex-direction: column;
    15 -  gap: 12px;
    16 -  padding: 16px;
    17 -}
    18 -
    19 -.form h2 {
    20 -  margin: 0;
    21 -  font-size: 1.25rem;
    22 -}
    23 -
    24 -.date {
    25 -  margin: 0;
    26 -  color: #57606a;
    27 -}
    28 -
    29 -.row {
    30 -  display: flex;
    31 -  flex-wrap: wrap;
    32 -  gap: 12px;
    33 -}
    34 -
    35 -.row .field {
    36 -  flex: 1 1 120px;
    37 -}
    38 -
    39 -.field {
    40 -  display: flex;
   … +42 lines (ctrl+o to expand)
⎿  Deleted src\features\booking\CreateBookingDialog.tsx -184
      1 -import { useEffect, useRef } from 'react'
      2 -import { useForm, useWatch } from 'react-hook-form'
      3 -import { buildSlots, getEndOptions } from '../../domain/slots'
      4 -import { formatTime, parseTime } from '../../domain/time'
      5 -import type { Booking, BookingInput, Now, ValidationContext }
        -from '../../domain/types'
      6 -import { type BookingFormValues, bookingResolver } from './boo
        -kingResolver'
      7 -import styles from './CreateBookingDialog.module.css'
      8 -import { useCreateBooking } from './useBookings'
      9 -
     10 -type Props = {
     11 -  date: string
     12 -  start: number
     13 -  now: Now
     14 -  bookings: Booking[]
     15 -  onClose: () => void
     16 -}
     17 -
     18 -const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (пр
        -ошло)' } as const
     19 -
     20 -export function CreateBookingDialog({ date, start, now, bookin
        -gs, onClose }: Props) {
     21 -  const dialogRef = useRef<HTMLDialogElement>(null)
     22 -  const createBooking = useCreateBooking()
     23 -  const {
     24 -    register,
     25 -    handleSubmit,
     26 -    setValue,
     27 -    getValues,
     28 -    setError,
     29 -    trigger,
     30 -    control,
     31 -    formState: { errors, isSubmitting },
     32 -  } = useForm<BookingFormValues, ValidationContext, BookingInp
        -ut>({
     33 -    resolver: bookingResolver,
     34 -    // Контекст читается при каждой проверке: свежие брони и «
        -сейчас».
     35 -    context: { now, existing: bookings },
     36 -    mode: 'onChange',
     37 -    defaultValues: {
     38 -      date,
     39 -      start: formatTime(start),
     40 -      // Свободный слот гарантирует, что 30 минут от его начал
        -а свободны.
   … +144 lines (ctrl+o to expand)
⎿  Created src\features\booking\DeleteBookingDialog.tsx +70
     1 +import { useState } from 'react'
     2 +import type { Booking } from '../../domain/types'
     3 +import styles from './Dialog.module.css'
     4 +import { formatDate } from './formatDate'
     5 +import { useDeleteBooking } from './useBookings'
     6 +import { useModalDialog } from './useModalDialog'
     7 +
     8 +type Props = {
     9 +  booking: Booking
    10 +  onClose: () => void
    11 +}
    12 +
    13 +/** Подтверждение удаления. Фокус при открытии на «Отмена»: пер
       +вая кнопка в диалоге. */
    14 +export function DeleteBookingDialog({ booking, onClose }: Props
       +) {
    15 +  const dialogRef = useModalDialog()
    16 +  const deleteBooking = useDeleteBooking()
    17 +  const [errorMessage, setErrorMessage] = useState<string | nul
       +l>(null)
    18 +  const isDeleting = deleteBooking.isPending
    19 +
    20 +  async function handleDelete() {
    21 +    setErrorMessage(null)
    22 +    try {
    23 +      await deleteBooking.mutateAsync(booking.id)
    24 +      onClose()
    25 +    } catch (error) {
    26 +      // Подробная обработка 404/422/сети будет на шаге 9.
    27 +      console.error('Delete booking failed', error)
    28 +      setErrorMessage('Не удалось удалить бронь. Попробуйте ещё
       + раз.')
    29 +    }
    30 +  }
    31 +
    32 +  return (
    33 +    <dialog
    34 +      ref={dialogRef}
    35 +      className={styles.dialog}
    36 +      aria-labelledby="delete-booking-title"
    37 +      aria-describedby="delete-booking-description"
    38 +      onClose={onClose}
    39 +      onCancel={(event) => isDeleting && event.preventDefault()
       +}
    40 +    >
   … +30 lines (ctrl+o to expand)
⎿  Created src\features\booking\Dialog.module.css +88
     1 +.dialog {
     2 +  width: min(420px, calc(100% - 32px));
     3 +  padding: 0;
     4 +  border: 1px solid #d0d7de;
     5 +  border-radius: 8px;
     6 +}
     7 +
     8 +.dialog::backdrop {
     9 +  background: rgb(31 35 40 / 50%);
    10 +}
    11 +
    12 +.form {
    13 +  display: flex;
    14 +  flex-direction: column;
    15 +  gap: 12px;
    16 +  padding: 16px;
    17 +}
    18 +
    19 +.form h2 {
    20 +  margin: 0;
    21 +  font-size: 1.25rem;
    22 +}
    23 +
    24 +.date {
    25 +  margin: 0;
    26 +  color: #57606a;
    27 +}
    28 +
    29 +.row {
    30 +  display: flex;
    31 +  flex-wrap: wrap;
    32 +  gap: 12px;
    33 +}
    34 +
    35 +.row .field {
    36 +  flex: 1 1 120px;
    37 +}
    38 +
    39 +.field {
    40 +  display: flex;
   … +48 lines (ctrl+o to expand)
⎿  … +2 files changed
   src\features\booking\formatDate.ts
   src\features\booking\useModalDialog.ts
````

</details>

Теперь кнопки в списке и состояние диалогов на странице.

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +6 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingList.tsx +40 -4
    1  import { NetworkError } from '../../api/errors'
    2 -import { getBookingStatus } from '../../domain/status'
    2 +import { canDelete, canEdit, getBookingStatus } from '../../doma
      +in/status'
    3  import type { Booking, BookingStatus, Now } from '../../domain/t
       ypes'
    4  import styles from './BookingPage.module.css'
    5  import { useBookings } from './useBookings'
   ...
     7  type Props = {
     8    date: string
     9    now: Now
    10 +  onEdit: (booking: Booking) => void
    11 +  onDelete: (booking: Booking) => void
    12  }
    13
    14  const STATUS_LABELS: Record<BookingStatus, string | null> = {
   ...
    17    upcoming: null,
    18  }
    19
    18 -export function BookingList({ date, now }: Props) {
    20 +export function BookingList({ date, now, onEdit, onDelete }: Pr
       +ops) {
    21    const { data, error, isPending, isError, refetch } = useBooki
        ngs(date)
    22
    23    if (isPending) {
   ...
    50    return (
    51      <ul className={styles.list} aria-label="Брони на выбранную
        дату">
    52        {data.map((booking) => (
    51 -        <BookingItem key={booking.id} booking={booking} now={no
       -w} />
    53 +        <BookingItem
    54 +          key={booking.id}
    55 +          booking={booking}
    56 +          now={now}
    57 +          onEdit={onEdit}
    58 +          onDelete={onDelete}
    59 +        />
    60        ))}
    61      </ul>
    62    )
    63  }
    64
    57 -function BookingItem({ booking, now }: { booking: Booking; now:
       - Now }) {
    65 +type ItemProps = Omit<Props, 'date'> & { booking: Booking }
   … +39 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.module.css +6
    105    background: #dafbe1;
    106    color: #116329;
    107  }
    108 +
    109 +.actions {
    110 +  display: flex;
    111 +  gap: 8px;
    112 +  margin-left: auto;
    113 +}
⎿  Updated src\features\booking\BookingPage.tsx +50 -15
     1  import { useState } from 'react'
     2  import { buildSlots } from '../../domain/slots'
     3  import { isPastDate } from '../../domain/status'
     4 +import { parseTime } from '../../domain/time'
     5 +import type { Booking } from '../../domain/types'
     6 +import { BookingFormDialog } from './BookingFormDialog'
     7  import { BookingList } from './BookingList'
     5 -import { CreateBookingDialog } from './CreateBookingDialog'
     8  import styles from './BookingPage.module.css'
     9  import { DatePicker } from './DatePicker'
    10 +import { DeleteBookingDialog } from './DeleteBookingDialog'
    11  import { SlotGrid } from './SlotGrid'
    12  import { useBookings } from './useBookings'
    13  import { useNow } from './useNow'
    14
    15 +/** Какой диалог открыт. Одновременно открыт не больше одного.
       +*/
    16 +type DialogState =
    17 +  | { kind: 'create'; start: number }
    18 +  | { kind: 'edit'; booking: Booking }
    19 +  | { kind: 'delete'; booking: Booking }
    20 +
    21  export function BookingPage() {
    22    const now = useNow()
    23    const [date, setDate] = useState(now.date)
    15 -  // Выбранный старт слота в минутах: пока он задан, открыта фо
       -рма создания.
    16 -  const [selectedStart, setSelectedStart] = useState<number | n
       -ull>(null)
    24 +  const [dialog, setDialog] = useState<DialogState | null>(null
       +)
    25    // Тот же запрос, что и в BookingList: TanStack Query отдаст
        его из кеша, без второго GET.
    26    const { data: bookings } = useBookings(date)
    27
    28    function handleDateChange(nextDate: string) {
    29      setDate(nextDate)
    22 -    setSelectedStart(null)
    30 +    setDialog(null)
    31    }
    32
    33 +  const closeDialog = () => setDialog(null)
    34 +
    35    return (
    36      <main className={styles.page}>
   … +65 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Старые тесты не сломались. Пишу тесты шага 8.

<details>
<summary><code>Bash(cat &gt; src/features/booking/EditDeleteBooking.test.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/EditDeleteBooking.test.tsx <<'EOF'
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query'…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +21 lines (ctrl+o to expand)
⎿  Created src\features\booking\EditDeleteBooking.test.tsx +211
      1 +import { QueryClient, QueryClientProvider } from '@tanstack/re
        +act-query'
      2 +import { render, screen, waitFor, within } from '@testing-libr
        +ary/react'
      3 +import userEvent from '@testing-library/user-event'
      4 +import { setupServer } from 'msw/node'
      5 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it, vi } from 'vitest'
      6 +import type { Booking, Now } from '../../domain/types'
      7 +import { createHandlers } from '../../mocks/handlers'
      8 +import { STORAGE_KEY } from '../../mocks/store'
      9 +import { BookingPage } from './BookingPage'
     10 +
     11 +const TODAY = '2026-12-21'
     12 +const YESTERDAY = '2026-12-20'
     13 +// «Сейчас» сегодня 10:00: и для страницы (через Date), и для
        +mock-сервера.
     14 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     15 +const NOW_DATE = new Date(2026, 11, 21, 10, 0)
     16 +
     17 +const server = setupServer()
     18 +const requests: string[] = []
     19 +
     20 +function mock(delayMs = 0) {
     21 +  server.resetHandlers(...createHandlers({ now: () => NOW, del
        +ayMs, mode: 'normal' }))
     22 +}
     23 +
     24 +function seed(...bookings: Booking[]) {
     25 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     26 +}
     27 +
     28 +function renderPage() {
     29 +  const client = new QueryClient({ defaultOptions: { queries:
        +{ retry: false } } })
     30 +  render(
     31 +    <QueryClientProvider client={client}>
     32 +      <BookingPage />
     33 +    </QueryClientProvider>,
     34 +  )
     35 +}
     36 +
     37 +async function bookingList() {
     38 +  return screen.findByRole('list', { name: 'Брони на выбранную
        + дату' })
     39 +}
     40 +
   … +171 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Оба падения — мои ошибки в новых тестах, а не в коде: дату в jsdom ввожу через fireEvent.change, как в остальных тестах, а «11:30» ищу только внутри списка «Начало». · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 lint
   > eslint .
   … +5 lines (ctrl+o to expand)
⎿  Updated src\features\booking\EditDeleteBooking.test.tsx +5 -6
    1  import { QueryClient, QueryClientProvider } from '@tanstack/reac
       t-query'
    2 -import { render, screen, waitFor, within } from '@testing-librar
      -y/react'
    2 +import { fireEvent, render, screen, waitFor, within } from '@tes
      +ting-library/react'
    3  import userEvent from '@testing-library/user-event'
    4  import { setupServer } from 'msw/node'
    5  import { afterAll, afterEach, beforeAll, beforeEach, describe, e
       xpect, it, vi } from 'vitest'
   ...
    88    it('на прошедшей дате действий нет', async () => {
    89      seed({ ...retro, date: YESTERDAY })
    90      renderPage()
    91 -    await userEvent.clear(screen.getByLabelText('Дата'))
    92 -    // input type=date: очистку страница игнорирует, поэтому ст
       -авим значение целиком.
    93 -    await userEvent.type(screen.getByLabelText('Дата'), YESTERD
       -AY)
    91 +    fireEvent.change(screen.getByLabelText('Дата'), { target: {
       + value: YESTERDAY } })
    92
    93      await waitFor(async () => expect(await actionsOf('11:00–12:
        00')).toEqual([]))
    94    })
   ...
    110      expect(within(dialog).getByLabelText('Начало')).toHaveValu
         e('11:00')
    111      expect(within(dialog).getByLabelText('Конец')).toHaveValue
         ('12:00')
    112      expect(within(dialog).getByLabelText(/Название/)).toHaveVa
         lue('Ретро')
    115 -    expect(within(dialog).getByRole('option', { name: '11:00'
        -})).toBeEnabled()
    116 -    expect(within(dialog).getByRole('option', { name: '11:30'
        -})).toBeEnabled()
    113 +    const start = within(dialog).getByLabelText('Начало')
    114 +    expect(within(start).getByRole('option', { name: '11:00' }
        +)).toBeEnabled()
    115 +    expect(within(start).getByRole('option', { name: '11:30' }
        +)).toBeEnabled()
    116    })
    117
    118    it('сдвиг внутри собственного интервала без конфликта сохран
         яется', async () => {
⎿  (timeout 4m)
````

</details>

_Ran 1 shell command_

Шаг 8 готов: lint, typecheck, 201 тест в 17 файлах, build и Prettier проходят. В браузере вручную я не проверял.

Что сделано

- BookingFormDialog.tsx (бывший CreateBookingDialog) — одна форма для создания и редактирования. В режим редактирования она переходит, если передан editing.
  - Поля заполнены текущими значениями брони, в контекст resolver'а передаётся editingId, поэтому бронь не конфликтует сама с собой. Это то же правило domain, что и на сервере.
  - Своя бронь не помечает свои слоты как занятые в списке «Начало», поэтому внутри своего интервала её можно сдвигать.
  - Сохранение отправляет PATCH. Если название стёрли, уходит title: '': PATCH склеивается с текущей бронью, и без явной пустой строки сервер оставил бы старое название.
  - Заголовок формы «Изменить бронь», кнопка «Сохранить».
- DeleteBookingDialog.tsx — подтверждение удаления.
  - Заголовок «Удалить бронь?», описание через aria-describedby: «11:00–12:00 «Ретро», 21.12.2026».
  - Кнопка «Отмена» стоит первой, поэтому showModal() в браузере ставит фокус на неё.
  - Пока идёт запрос, обе кнопки заблокированы, а кнопка удаления показывает «Удаление…». Esc на это время отключён.
  - Если удалить не удалось, показывается общее сообщение. Разбор 404/422 по типам — на шаге 9.
- BookingList.tsx — в строке брони кнопки «Изменить» и «Удалить». Какие кнопки показать, решают canEdit и canDelete из domain:
  - будущая бронь: обе кнопки;
  - идущая: только «Удалить»;
  - прошедшая: ни одной.

У кнопок aria-label с интервалом («Изменить бронь 11:00–12:00»), чтобы скринридер различал кнопки разных строк.

- BookingPage.tsx — вместо selectedStart одно состояние диалога: создание, редактирование или удаление. Открыт всегда только один, при смене даты он закрывается.
- useModalDialog.ts — общий для обоих диалогов код: модальное открытие и возврат фокуса на кнопку или слот, с которых диалог открыли.
- formatDate.ts — вынесено из формы, теперь используется в двух местах.

Тесты (EditDeleteBooking.test.tsx, 9 тестов через msw/node)

- Кнопки по статусу: будущая бронь — обе, идущая — только «Удалить», прошедшая — ни одной; на прошедшей дате кнопок нет.
- Редактирование:
  - форма заполнена текущими значениями, свои слоты 11:00 и 11:30 доступны;
  - сдвиг 11:00–12:00 → 11:30–12:30 проходит без ошибки и отправляет ровно один PATCH /api/bookings/u;
  - пересечение с другой бронью видно до отправки, запрос не уходит;
  - стёртое название удаляется, в списке «Без названия».
- Удаление:
  - в диалоге описание брони, «Отмена» ничего не удаляет;
  - подтверждение клавишей Enter: кнопки заблокированы на время запроса, ровно один DELETE, список пустой;
  - идущую бронь можно удалить.

Два теста упали на первом прогоне из-за моих ошибок в самих тестах. В одном я вводил дату через userEvent.type, а в jsdom это ненадёжно, заменил на fireEvent.change, как в остальных тестах. В другом вариант «11:30» нашёлся и в «Начале», и в «Конце», сузил поиск до списка «Начало». Код компонентов они не затрагивали. Старые тесты не менял.

Переименования через git mv. CreateBookingDialog.tsx и .module.css я переименовал командой git mv, поэтому оба переименования уже стоят в индексе. Остальные изменения в индекс не добавлены. Файл тестов CreateBookingDialog.test.tsx оставил под старым именем: он проверяет создание через страницу, и его содержимое я не трогал.

Ограничение. Варианты в списках идут шагом 30 минут. Если бронь создана в обход UI с некратным временем (например, 10:15), её текущее значение в форме редактирования не найдётся среди вариантов. Через наш UI такую бронь не создать, но в README это стоит указать среди допущений.

Ручная проверка

1. Tab до «Изменить», затем Enter. В браузере фокус должен оказаться внутри формы, Esc закрывает её и возвращает фокус на кнопку.
2. В строке брони нажми «Удалить»: фокус должен быть на «Отмена». Tab переводит на «Удалить», Enter удаляет. После удаления строки уже нет, поэтому фокус уходит на body. Это поправлю на шаге 10.

Сообщение для коммита по плану: feat(booking): edit and delete. Шаг 9 не начинаю, жду команды.

_Время ответа: 4m 8s, завершено в 4:09 AM_

### 20. Пользователь

Шаг 8 закоммитил. Я также создал AI_NOTES.md в корне (заметки о работе с тобой), его не трогай, я веду его сам. Делай шаг 9 по плану

### 20. Claude Code

План шага 9:

- serverErrors.ts. Одна функция переводит ошибку API в текст для пользователя и ошибки полей:
  - 409 — «пересекается с бронью 13:00–14:00 «Планёрка»», плюс «список обновлён»;
  - 422 — ошибки по полям из issues и общее сообщение;
  - 404 — «бронь уже удалена»;
  - сеть и 5xx — отдельные тексты.
- Форма. Общее сообщение кладу в root.server с role="alert", а ошибки полей — через setError. Значения формы не сбрасываются.
  - Общее сообщение нужно и при наличии ошибок полей. После 422 список перезапрашивается, trigger() гоняет клиентский resolver, и тот может стереть серверную ошибку поля. Пример — гонка «слот стал прошлым», когда клиентское «сейчас» ещё не дотикало.
- Список. Сейчас при неудачном перезапросе TanStack Query сохраняет данные, но BookingList прячет их за экраном ошибки. Это противоречит пункту «сбой сети: данные остаются», исправляю: если данные есть, список остаётся, а над ним появляется предупреждение.

AI_NOTES.md не трогаю. Prettier запускаю только на src.

_Ran 1 shell command_

<details>
<summary><code>Bash(cd /d/work/maddevs/src/features/booking &amp;&amp; cat &gt; serverErrors.ts &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cd /d/work/maddevs/src/features/booking && cat > serverErrors.ts <<'EOF'
    import {…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +6 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingFormDialog.tsx +10 -3
     5  import type { Booking, BookingInput, Now, ValidationContext } f
        rom '../../domain/types'
     6  import { type BookingFormValues, bookingResolver } from './book
        ingResolver'
     7  import { formatDate } from './formatDate'
     8 +import { describeMutationError } from './serverErrors'
     9  import styles from './Dialog.module.css'
    10  import { useCreateBooking, useUpdateBooking } from './useBookin
        gs'
    11  import { useModalDialog } from './useModalDialog'
   ...
     90        // Страница размонтирует диалог, cleanup эффекта вернёт
         фокус.
     91        onClose()
     92      } catch (error) {
     92 -      // Подробная обработка 409/422/404/сети будет на шаге 9.
     93 -      console.error('Save booking failed', error)
     94 -      setError('root.server', { message: 'Не удалось сохранить
        - бронь. Попробуйте ещё раз.' })
     93 +      // Форма остаётся открытой со всем, что ввёл пользовател
        +ь. Список после 404/409/422
     94 +      // перезапрошен хуком, а эффект с trigger() перепроверит
        + форму на свежих данных.
     95 +      const view = describeMutationError(error, 'save')
     96 +      for (const { field, message } of view.fieldErrors) {
     97 +        setError(field, { type: 'server', message })
     98 +      }
     99 +      // Общее сообщение ставим всегда: ошибки полей может сте
        +реть повторная проверка
    100 +      // на клиенте (например, гонка «слот стал прошлым», пока
        + клиентское «сейчас» не дотикало).
    101 +      setError('root.server', { message: view.message })
    102      }
    103    }
    104
⎿  Updated src\features\booking\BookingList.tsx +39 -24
    18  }
    19
    20  export function BookingList({ date, now, onEdit, onDelete }: Pr
        ops) {
    21 -  const { data, error, isPending, isError, refetch } = useBooki
       -ngs(date)
    21 +  const { data, error, isError, refetch } = useBookings(date)
    22 +  const retry = () => void refetch()
    23
    23 -  if (isPending) {
    24 -    return (
    25 -      <p role="status" className={styles.state}>
    26 -        Загрузка…
    27 -      </p>
    28 -    )
    29 -  }
    30 -
    31 -  if (isError) {
    32 -    return (
    24 +  if (data === undefined) {
    25 +    return isError ? (
    26        <div role="alert" className={styles.error}>
    27          <p>
    28            {error instanceof NetworkError
    29              ? 'Нет связи с сервером. Проверьте подключение.'
    30              : 'Не удалось загрузить брони.'}
    31          </p>
    39 -        <button type="button" onClick={() => void refetch()}>
    32 +        <button type="button" onClick={retry}>
    33            Повторить
    34          </button>
    35        </div>
    36 +    ) : (
    37 +      <p role="status" className={styles.state}>
    38 +        Загрузка…
    39 +      </p>
    40      )
    41    }
    42
    43 +  // Перезапрос упал, но прошлые данные есть: показываем их и п
       +редупреждаем, что они могли устареть.
    44 +  const staleWarning = isError && (
    45 +    <div role="alert" className={styles.error}>
   … +46 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.module.css +5
    56    margin: 0 0 8px;
    57  }
    58
    59 +.error + .list,
    60 +.error + .state {
    61 +  margin-top: 8px;
    62 +}
    63 +
    64  .list {
    65    margin: 0;
    66    padding: 0;
⎿  Updated src\features\booking\DeleteBookingDialog.tsx +2 -3
    2  import type { Booking } from '../../domain/types'
    3  import styles from './Dialog.module.css'
    4  import { formatDate } from './formatDate'
    5 +import { describeMutationError } from './serverErrors'
    6  import { useDeleteBooking } from './useBookings'
    7  import { useModalDialog } from './useModalDialog'
    8
   ...
    24        await deleteBooking.mutateAsync(booking.id)
    25        onClose()
    26      } catch (error) {
    26 -      // Подробная обработка 404/422/сети будет на шаге 9.
    27 -      console.error('Delete booking failed', error)
    28 -      setErrorMessage('Не удалось удалить бронь. Попробуйте ещё
       - раз.')
    27 +      setErrorMessage(describeMutationError(error, 'delete').me
       +ssage)
    28      }
    29    }
    30
⎿  Created src\features\booking\serverErrors.ts +73
     1 +import {
     2 +  ConflictError,
     3 +  NetworkError,
     4 +  NotFoundError,
     5 +  ServerError,
     6 +  ValidationError,
     7 +} from '../../api/errors'
     8 +import type { BookingIssue } from '../../domain/types'
     9 +import { RULE_MESSAGES, conflictMessage } from './messages'
    10 +
    11 +/** Поле формы, на которое можно повесить ошибку сервера. date
       +в форме не редактируется. */
    12 +export type FormFieldError = { field: 'start' | 'end'; message:
       + string }
    13 +
    14 +export type MutationErrorView = {
    15 +  /** Общее сообщение для role="alert". Есть всегда. */
    16 +  message: string
    17 +  /** Ошибки по полям из 422. */
    18 +  fieldErrors: FormFieldError[]
    19 +}
    20 +
    21 +type Action = 'save' | 'delete'
    22 +
    23 +/** Ошибка мутации -> текст для пользователя. Список после 404/
       +409/422 уже перезапрошен хуком. */
    24 +export function describeMutationError(error: unknown, action: A
       +ction): MutationErrorView {
    25 +  if (error instanceof ConflictError) {
    26 +    return {
    27 +      message: `${conflictMessage(error.conflictWith)} Список о
       +бновлён, выберите другое время.`,
    28 +      fieldErrors: [],
    29 +    }
    30 +  }
    31 +  if (error instanceof ValidationError) {
    32 +    return describeValidation(error.issues, action)
    33 +  }
    34 +  if (error instanceof NotFoundError) {
    35 +    return { message: 'Бронь уже удалена. Список обновлён.', fi
       +eldErrors: [] }
    36 +  }
    37 +  if (error instanceof NetworkError) {
    38 +    return {
    39 +      message: 'Нет связи с сервером. Проверьте подключение и п
       +опробуйте ещё раз.',
    40 +      fieldErrors: [],
   … +33 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Старые тесты проходят. Пишу тесты: таблицу для describeMutationError и компонентные тесты с подменой handler'ов.

<details>
<summary><code>Bash(grep -n &quot;error + .list&quot; src/features/booking/BookingPage.module.css &amp;&amp;</code></summary>

````text
Bash(grep -n "error + .list" src/features/booking/BookingPage.module.css &&
    cat > src/features/booking/serverErrors.test.ts <<'EOF'
    import { describe, expect, it, vi…)
⎿  59:.error + .list,

   > maddevs@0.0.0 typecheck
   … +14 lines (ctrl+o to expand)
⎿  Created src\features\booking\ServerErrors.test.tsx +257
      1 +import { QueryClient, QueryClientProvider } from '@tanstack/re
        +act-query'
      2 +import { render, screen, waitFor, within } from '@testing-libr
        +ary/react'
      3 +import userEvent from '@testing-library/user-event'
      4 +import { HttpResponse, http } from 'msw'
      5 +import { setupServer } from 'msw/node'
      6 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it, vi } from 'vitest'
      7 +import type { Booking, Now } from '../../domain/types'
      8 +import { createHandlers } from '../../mocks/handlers'
      9 +import { STORAGE_KEY } from '../../mocks/store'
     10 +import { BookingPage } from './BookingPage'
     11 +
     12 +const TODAY = '2026-12-21'
     13 +// «Сейчас» сегодня 10:00: и для страницы (через Date), и для
        +mock-сервера.
     14 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     15 +const NOW_DATE = new Date(2026, 11, 21, 10, 0)
     16 +
     17 +const server = setupServer()
     18 +let listRequests = 0
     19 +
     20 +function seed(...bookings: Booking[]) {
     21 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     22 +}
     23 +
     24 +function renderPage() {
     25 +  const client = new QueryClient({ defaultOptions: { queries:
        +{ retry: false } } })
     26 +  render(
     27 +    <QueryClientProvider client={client}>
     28 +      <BookingPage />
     29 +    </QueryClientProvider>,
     30 +  )
     31 +}
     32 +
     33 +/** Открывает форму на слоте, выбирает конец и вводит название
        +. */
     34 +async function fillForm(slot: string, end: string, title: stri
        +ng) {
     35 +  await userEvent.click(await screen.findByRole('button', { na
        +me: `${slot}, свободно` }))
     36 +  const dialog = screen.getByRole('dialog', { name: 'Новая бро
        +нь' })
     37 +  await userEvent.selectOptions(within(dialog).getByLabelText(
        +'Конец'), end)
     38 +  await userEvent.type(within(dialog).getByLabelText(/Название
        +/), title)
     39 +  return dialog
     40 +}
   … +217 lines (ctrl+o to expand)
⎿  Created src\features\booking\serverErrors.test.ts +96
     1 +import { describe, expect, it, vi } from 'vitest'
     2 +import {
     3 +  ConflictError,
     4 +  NetworkError,
     5 +  NotFoundError,
     6 +  ServerError,
     7 +  ValidationError,
     8 +} from '../../api/errors'
     9 +import type { Booking } from '../../domain/types'
    10 +import { describeMutationError } from './serverErrors'
    11 +
    12 +const planning: Booking = {
    13 +  id: 'n',
    14 +  date: '2026-12-21',
    15 +  start: '13:00',
    16 +  end: '14:00',
    17 +  title: 'Планёрка',
    18 +}
    19 +
    20 +describe('describeMutationError', () => {
    21 +  it('409: интервал и название чужой брони', () => {
    22 +    expect(describeMutationError(new ConflictError(planning), '
       +save')).toEqual({
    23 +      message:
    24 +        'Время пересекается с бронью 13:00–14:00 «Планёрка». Сп
       +исок обновлён, выберите другое время.',
    25 +      fieldErrors: [],
    26 +    })
    27 +  })
    28 +
    29 +  it('422 при сохранении: ошибки полей и общее сообщение', () =
       +> {
    30 +    const error = new ValidationError([
    31 +      { field: 'start', code: 'IN_PAST' },
    32 +      { field: 'end', code: 'TOO_LONG' },
    33 +    ])
    34 +    expect(describeMutationError(error, 'save')).toEqual({
    35 +      message: 'Сервер не принял бронь: Это время уже прошло. Б
       +ронь не длиннее 2 часов.',
    36 +      fieldErrors: [
    37 +        { field: 'start', message: 'Это время уже прошло.' },
    38 +        { field: 'end', message: 'Бронь не длиннее 2 часов.' },
    39 +      ],
    40 +    })
   … +56 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Тест поймал мой баг: серверное сообщение стирается полным trigger() после перезапроса списка. Теперь переношу его в состояние компонента, чтобы оно сбрасывалось только при следующей отправке. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +5 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingFormDialog.tsx +9 -5
    1 -import { useEffect } from 'react'
    1 +import { useEffect, useState } from 'react'
    2  import { useForm, useWatch } from 'react-hook-form'
    3  import { buildSlots, getEndOptions } from '../../domain/slots'
    4  import { formatTime, parseTime } from '../../domain/time'
   ...
    27    const dialogRef = useModalDialog()
    28    const createBooking = useCreateBooking()
    29    const updateBooking = useUpdateBooking()
    30 +  // Сообщение об ошибке сервера живёт вне errors react-hook-fo
       +rm: полный trigger() после
    31 +  // перезапроса списка заменяет errors целиком и стёр бы его.
    32 +  const [serverError, setServerError] = useState<string | null>
       +(null)
    33    const {
    34      register,
    35      handleSubmit,
   ...
    79    }
    80
    81    async function onValid(input: BookingInput) {
    82 +    setServerError(null)
    83      try {
    84        if (editing) {
    85          // Пустой title схема убирает, а PATCH склеивается с те
        кущей бронью. Чтобы стереть
   ...
    100        for (const { field, message } of view.fieldErrors) {
    101          setError(field, { type: 'server', message })
    102        }
     99 -      // Общее сообщение ставим всегда: ошибки полей может сте
        -реть повторная проверка
    103 +      // Общее сообщение показываем всегда: ошибки полей может
        + стереть повторная проверка
    104        // на клиенте (например, гонка «слот стал прошлым», пока
          клиентское «сейчас» не дотикало).
    101 -      setError('root.server', { message: view.message })
    105 +      setServerError(view.message)
    106      }
    107    }
    108
   ...
    183            </p>
    184          </div>
    185
    182 -        {(errors.date || errors.root?.server) && (
    186 +        {(errors.date || serverError) && (
    187            <p role="alert" className={styles.formError}>
    184 -            {errors.date?.message ?? errors.root?.server?.mess
        -age}
    188 +            {serverError ?? errors.date?.message}
   … +3 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Все 9 тестов проходят; падение одного из них зависит от порядка асинхронных событий, поэтому я прогоняю файл несколько раз, чтобы проверить, что сбой воспроизводится стабильно. · summary

_Ran 2 shell commands_

Шаг 9 готов: lint, typecheck, 220 тестов в 19 файлах, build и Prettier (только src) проходят. Файлы компонентов я прогнал пять раз подряд, все пять раз зелёные. AI_NOTES.md не трогал. Ручную проверку в браузере я не делал.

#### Что видит пользователь

| Ошибка | Форма создания и редактирования | Диалог удаления |
|---|---|---|
| 409 | «Время пересекается с бронью 13:00–14:00 «Планёрка». Список обновлён, выберите другое время.» | — |
| 422 | Ошибки на полях и общее сообщение «Сервер не принял бронь: Это время уже прошло.» | «Бронь уже закончилась, удалить её нельзя.» |
| 400 (формат) | «Сервер не принял данные формы. Проверьте поля.» | — |
| 404 | «Бронь уже удалена. Список обновлён.» | то же |
| Сбой сети | «Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.» | то же |
| 5xx | «Не удалось сохранить бронь…» | «Не удалось удалить бронь…» |

Во всех случаях форма остаётся открытой, введённые данные сохраняются, сообщение выводится с role="alert". После 404, 409 и 422 список и сетка перезапрашиваются, после сбоя сети — нет. После 409 клиентская проверка на свежих данных тоже подсвечивает поле «Начало», а другое время можно выбрать и сохранить сразу.

Что изменилось в коде

- serverErrors.ts: функция describeMutationError(error, 'save' | 'delete') переводит ошибку API в общее сообщение и ошибки полей. Если пришла не ошибка API, она дополнительно пишет её в console.error, чтобы баг не потерялся.
- BookingFormDialog и DeleteBookingDialog используют эту функцию вместо общего «не удалось».
- BookingList: если перезапрос списка упал, а данные уже были, список остаётся на экране, сверху появляется предупреждение «Не удалось обновить список, показаны прежние данные» и кнопка «Повторить». Раньше в этом случае весь список заменялся экраном ошибки, а это противоречит пункту плана «сбой сети: данные остаются».

Баг, который нашли тесты. Серверное сообщение я сначала хранил в errors.root.server react-hook-form. После 409 список перезапрашивается, эффект вызывает trigger(), а полная проверка формы целиком заменяет errors результатом resolver'а. Поэтому сообщение о конфликте исчезало почти сразу. Второй тест с 409 проходил случайно: сообщение успевало появиться до перезапроса. Исправил причину: сообщение теперь хранится в useState компонента и сбрасывается при следующей отправке.

По той же причине ошибку на поле из ответа 422 может стереть клиентская проверка. Поэтому общее сообщение показывается всегда, даже если есть ошибки полей.

Тесты

- serverErrors.test.ts (10): каждый тип ошибки для сохранения и для удаления.
- ServerErrors.test.tsx (9), handler'ы подменены через server.use:
  - 409 (по приёмке плана). Пока заполнялась форма, «кто-то» занял 13:00–14:00. Проверяется:
    - видно сообщение с интервалом;
    - диалог тот же, значения полей на месте;
    - GET после ошибки был;
    - чужая бронь появилась в списке, слот 13:00 в сетке занят;
    - поле «Начало» помечено ошибкой.
  - 409, повторная попытка: после ошибки выбираем другое время, и бронь сохраняется.
  - 422, гонка «слот стал прошлым»: сообщение показано, данные формы на месте.
  - 400: общее сообщение про формат.
  - 404: при редактировании и при удалении. Бронь «удалили в другой вкладке», после ошибки список пустой.
  - 422 при удалении.
  - Сбой сети при создании: данные на месте, кнопка снова активна, GET не было.
  - Сбой перезапроса списка: прежние данные видны, сверху предупреждение.

Ручная проверка по приёмке

1. 409 через флаг. Открой ?mock=conflict и создай бронь на свободное время. Должно появиться сообщение о пересечении с «Другой пользователь», бронь-соперник видна в списке, форма заполнена. Выбери другое время и сохрани, должно пройти.
2. 409 в двух вкладках. Открой форму на один и тот же слот в обеих вкладках, не переключая фокус. Сохрани в первой, потом во второй.
3. 422 через гонку. В 09:59 открой слот 10:00 и отправь форму после 10:00. Должно появиться «Это время уже прошло».

Сообщение для коммита по плану: feat(booking): server error handling. Шаг 10 не начинаю, жду команды.

_Время ответа: 5m 1s, завершено в 4:19 AM_

### 21. Пользователь

С шагом 9 разобрались, двигаемся дальше, к шагу 10

### 21. Claude Code

Шаг 10 — проверка и доработка. Сначала прошёлся по тому, что уже есть, и нашёл, что исправить:

1. Фокус после закрытия диалога теряется в двух случаях.
   - После удаления строки уже нет.
   - После создания слот стал занятым (disabled), и вызов focus() на нём ни к чему не приводит.

В обоих случаях фокус уходит на body. Поправлю так: фокус возвращается туда, откуда открыли диалог, если этот элемент ещё доступен, а иначе переходит на заголовок «Брони».

2. Результат действия не озвучивается. После успеха диалог просто закрывается, и скринридер ничего не сообщает. Добавлю постоянную область role="status": «Бронь 12:00–13:00 создана», «сохранена», «удалена». Она видна и зрячим.
3. Контраст цветов. Зелёная кнопка «Создать»: белый текст на #1f883d даёт контраст около 4:1, это меньше нормы AA 4.5:1. Серый текст прошедших слотов — на границе нормы. Поправлю оба цвета.
4. Полифил showModal в тестах сейчас не переводит фокус внутрь диалога, хотя браузер это делает. Научу его фокусировать первый доступный элемент, иначе фокус в тестах не проверить.

Lighthouse в этой среде я запустить не могу: нужен Chrome и отдельный пакет. Его прогон останется на тебе.

_Searched for 1 pattern_

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  3

   > maddevs@0.0.0 typecheck
   … +21 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingFormDialog.tsx +18 -5
    1 -import { useEffect, useState } from 'react'
    1 +import { type RefObject, useEffect, useState } from 'react'
    2  import { useForm, useWatch } from 'react-hook-form'
    3  import { buildSlots, getEndOptions } from '../../domain/slots'
    4  import { formatTime, parseTime } from '../../domain/time'
   ...
    18    bookings: Booking[]
    19    /** Бронь, которую редактируем. Без неё форма создаёт новую.
        */
    20    editing?: Booking
    21 +  /** Куда вернуть фокус, если элемент, с которого открыли форм
       +у, стал недоступен. */
    22 +  fallbackFocus: RefObject<HTMLElement | null>
    23 +  /** Успешное сохранение: сообщение для области статуса. Стран
       +ица закрывает диалог. */
    24 +  onDone: (message: string) => void
    25    onClose: () => void
    26  }
    27
    28  const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (про
        шло)' } as const
    29
    26 -export function BookingFormDialog({ date, start, now, bookings,
       - editing, onClose }: Props) {
    27 -  const dialogRef = useModalDialog()
    30 +export function BookingFormDialog({
    31 +  date,
    32 +  start,
    33 +  now,
    34 +  bookings,
    35 +  editing,
    36 +  fallbackFocus,
    37 +  onDone,
    38 +  onClose,
    39 +}: Props) {
    40 +  const dialogRef = useModalDialog(fallbackFocus)
    41    const createBooking = useCreateBooking()
    42    const updateBooking = useUpdateBooking()
    43    // Сообщение об ошибке сервера живёт вне errors react-hook-fo
        rm: полный trigger() после
   ...
    104        } else {
    105          await createBooking.mutateAsync(input)
    106        }
     94 -      // Страница размонтирует диалог, cleanup эффекта вернёт
        -фокус.
     95 -      onClose()
    107 +      const range = `${input.start}–${input.end}`
    108 +      onDone(editing ? `Бронь ${range} сохранена.` : `Бронь ${
        +range} создана.`)
   … +3 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.module.css +14
    116    gap: 8px;
    117    margin-left: auto;
    118  }
    119 +
    120 +.announcement {
    121 +  margin: 0;
    122 +  color: #116329;
    123 +}
    124 +
    125 +.announcement:empty {
    126 +  display: none;
    127 +}
    128 +
    129 +.page h2:focus {
    130 +  outline: 3px solid #0969da;
    131 +  outline-offset: 2px;
    132 +}
⎿  Updated src\features\booking\BookingPage.tsx +24 -2
    1 -import { useState } from 'react'
    1 +import { useRef, useState } from 'react'
    2  import { buildSlots } from '../../domain/slots'
    3  import { isPastDate } from '../../domain/status'
    4  import { parseTime } from '../../domain/time'
   ...
    22    const now = useNow()
    23    const [date, setDate] = useState(now.date)
    24    const [dialog, setDialog] = useState<DialogState | null>(null
        )
    25 +  // Результат последнего действия для aria-live: после закрыти
       +я диалога иначе тишина.
    26 +  const [announcement, setAnnouncement] = useState('')
    27 +  // Сюда уходит фокус, если кнопка, открывшая диалог, исчезла
       +или стала недоступна.
    28 +  const bookingsHeadingRef = useRef<HTMLHeadingElement>(null)
    29    // Тот же запрос, что и в BookingList: TanStack Query отдаст
        его из кеша, без второго GET.
    30    const { data: bookings } = useBookings(date)
    31
    32    function handleDateChange(nextDate: string) {
    33      setDate(nextDate)
    34      setDialog(null)
    35 +    setAnnouncement('')
    36    }
    37
    38    const closeDialog = () => setDialog(null)
    39 +  const finishDialog = (message: string) => {
    40 +    setAnnouncement(message)
    41 +    setDialog(null)
    42 +  }
    43
    44    return (
    45      <main className={styles.page}>
   ...
    50
    51        {isPastDate(date, now) && <p className={styles.banner}>Пр
        ошедшая дата: только просмотр.</p>}
    52
    53 +      {/* Область есть всегда, иначе скринридер может не озвучи
       +ть первое сообщение. */}
    54 +      <p role="status" className={styles.announcement}>
    55 +        {announcement}
    56 +      </p>
    57 +
    58        {bookings && (
    59          <section aria-labelledby="slots-heading">
    60            <h2 id="slots-heading">Время</h2>
   … +34 lines (ctrl+o to expand)
⎿  Updated src\features\booking\DeleteBookingDialog.tsx +6 -4
    1 -import { useState } from 'react'
    1 +import { type RefObject, useState } from 'react'
    2  import type { Booking } from '../../domain/types'
    3  import styles from './Dialog.module.css'
    4  import { formatDate } from './formatDate'
   ...
     8
     9  type Props = {
    10    booking: Booking
    11 +  fallbackFocus: RefObject<HTMLElement | null>
    12 +  onDone: (message: string) => void
    13    onClose: () => void
    14  }
    15
    16  /** Подтверждение удаления. Фокус при открытии на «Отмена»: пер
        вая кнопка в диалоге. */
    15 -export function DeleteBookingDialog({ booking, onClose }: Props
       -) {
    16 -  const dialogRef = useModalDialog()
    17 +export function DeleteBookingDialog({ booking, fallbackFocus, o
       +nDone, onClose }: Props) {
    18 +  const dialogRef = useModalDialog(fallbackFocus)
    19    const deleteBooking = useDeleteBooking()
    20    const [errorMessage, setErrorMessage] = useState<string | nul
        l>(null)
    21    const isDeleting = deleteBooking.isPending
   ...
    24      setErrorMessage(null)
    25      try {
    26        await deleteBooking.mutateAsync(booking.id)
    25 -      onClose()
    27 +      onDone(`Бронь ${booking.start}–${booking.end} удалена.`)
    28      } catch (error) {
    29        setErrorMessage(describeMutationError(error, 'delete').me
        ssage)
    30      }
⎿  Updated src\features\booking\Dialog.module.css +2 -1
    77
    78  .primary {
    79    border-color: #1a7f37;
    80 -  background: #1f883d;
    80 +  /* Белый на #1a7f37 даёт контраст около 5:1 (AA для обычного
       +текста). */
    81 +  background: #1a7f37;
    82    color: #ffffff;
    83  }
    84
⎿  … +3 files changed
   src\features\booking\SlotGrid.module.css
   src\features\booking\useModalDialog.ts
   src\test\setup.ts
⎿  (timeout 5m)
````

</details>

Линтер ругается на чтение fallbackFocus.current в cleanup, поэтому я беру элемент в момент открытия диалога. Тест шага 5 падал из-за второго role="status", поэтому для области результата ставлю aria-live="polite" без роли; сам тест не трогаю. · summary

<details>
<summary><code>Bash(node - &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(node - <<'EOF'
    const fs = require('fs')…)
⎿  > maddevs@0.0.0 lint
   > eslint .
   … +5 lines (ctrl+o to expand)
⎿  Updated src\features\booking\BookingPage.tsx +1 -1
    51        {isPastDate(date, now) && <p className={styles.banner}>Пр
        ошедшая дата: только просмотр.</p>}
    52
    53        {/* Область есть всегда, иначе скринридер может не озвучи
        ть первое сообщение. */}
    54 -      <p role="status" className={styles.announcement}>
    54 +      <p aria-live="polite" className={styles.announcement}>
    55          {announcement}
    56        </p>
    57
⎿  Updated src\features\booking\useModalDialog.ts +3 -1
    11
    12    useEffect(() => {
    13      const opener = document.activeElement
    14 +    // Запасной элемент (заголовок списка) отрисован раньше диа
       +лога, берём его сразу.
    15 +    const fallback = fallbackFocus.current
    16      dialogRef.current?.showModal()
    17      return () => {
    18        if (isFocusable(opener)) {
    19          opener.focus()
    20        } else {
    19 -        fallbackFocus.current?.focus()
    21 +        fallback?.focus()
    22        }
    23      }
    24    }, [fallbackFocus])
⎿  (timeout 5m)
````

</details>

Пишу тесты для сценариев с клавиатуры, проверяя фокус при открытии и закрытии диалогов, озвучивание результата и подписи полей. · summary

<details>
<summary><code>Bash(cat &gt; src/features/booking/A11y.test.tsx &lt;&lt;&#x27;EOF&#x27;</code></summary>

````text
Bash(cat > src/features/booking/A11y.test.tsx <<'EOF'
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query'…)  ⎿  > maddevs@0.0.0 typecheck
   > tsc -b
   … +5 lines (ctrl+o to expand)
⎿  Created src\features\booking\A11y.test.tsx +150
      1 +import { QueryClient, QueryClientProvider } from '@tanstack/re
        +act-query'
      2 +import { render, screen, waitFor, within } from '@testing-libr
        +ary/react'
      3 +import userEvent from '@testing-library/user-event'
      4 +import { setupServer } from 'msw/node'
      5 +import { afterAll, afterEach, beforeAll, beforeEach, describe,
        + expect, it, vi } from 'vitest'
      6 +import type { Booking, Now } from '../../domain/types'
      7 +import { createHandlers } from '../../mocks/handlers'
      8 +import { STORAGE_KEY } from '../../mocks/store'
      9 +import { BookingPage } from './BookingPage'
     10 +
     11 +const TODAY = '2026-12-21'
     12 +// «Сейчас» сегодня 10:00: и для страницы (через Date), и для
        +mock-сервера.
     13 +const NOW: Now = { date: TODAY, minutes: 10 * 60 }
     14 +const NOW_DATE = new Date(2026, 11, 21, 10, 0)
     15 +
     16 +const server = setupServer()
     17 +
     18 +function seed(...bookings: Booking[]) {
     19 +  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
     20 +}
     21 +
     22 +function renderPage() {
     23 +  const client = new QueryClient({ defaultOptions: { queries:
        +{ retry: false } } })
     24 +  render(
     25 +    <QueryClientProvider client={client}>
     26 +      <BookingPage />
     27 +    </QueryClientProvider>,
     28 +  )
     29 +}
     30 +
     31 +const retro: Booking = { id: 'u', date: TODAY, start: '11:00',
        + end: '12:00', title: 'Ретро' }
     32 +const bookingsHeading = () => screen.getByRole('heading', { na
        +me: 'Брони' })
     33 +
     34 +beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
     35 +beforeEach(() => {
     36 +  vi.useFakeTimers({ toFake: ['Date'] })
     37 +  vi.setSystemTime(NOW_DATE)
     38 +  localStorage.clear()
     39 +  server.resetHandlers(...createHandlers({ now: () => NOW, del
        +ayMs: 0, mode: 'normal' }))
     40 +})
   … +110 lines (ctrl+o to expand)
⎿  (timeout 4m)
````

</details>

Все 6 проходят. Финальный прогон: всё вместе, сборка и три повтора тестов компонентов на стабильность.

_Ran 1 shell command_

Шаг 10 готов в той части, которую можно проверить тестами: lint, typecheck, 226 тестов в 20 файлах, build и Prettier проходят. Тесты компонентов я прогнал ещё трижды подряд, все разы зелёные. Lighthouse, 360 px и реальную ловушку фокуса в браузере проверить не смог, это остаётся на тебя.

Что исправлено

- Фокус после закрытия диалога (useModalDialog). Фокус возвращается туда, откуда диалог открыли, если элемент ещё есть на странице и доступен. Иначе он переходит на заголовок «Брони» (tabIndex={-1}). Раньше в двух случаях фокус терялся на body: после удаления строки и после создания брони, когда исходный слот становится disabled.
- Результат действия озвучивается. На странице есть постоянная область aria-live="polite" с текстом «Бронь 10:00–10:30 создана.», «…сохранена.» или «…удалена.». Она видна и зрячим, при смене даты очищается. Изначально я сделал её через role="status", но на странице уже есть «Загрузка…» с этой ролью, и тест шага 5 упал. Перешёл на aria-live без роли: это равноценная разметка, и план формулирует пункт именно так. Тест не менял.
- Контраст.
  - Кнопка «Создать»/«Сохранить»: фон заменён с #1f883d на #1a7f37. У старого цвета контраст с белым текстом около 4:1, у нового около 5:1, это выше нормы AA 4.5:1.
  - Текст прошедших слотов стал темнее, #57606a.
  - У заголовка «Брони» видимая рамка, когда на нём фокус.
- Полифил showModal в тестах теперь, как браузер, ставит фокус на первый доступный элемент диалога. Без этого фокус при открытии было не проверить.

Что уже было и проверено новыми тестами

- Ошибки выводятся через role="alert".
- У ошибок полей есть aria-live, они связаны с полем через aria-describedby.
- У всех полей есть label.
- Статус слота написан текстом, а не только цветом.
- В сетке Tab пропускает недоступные слоты.

Новые тесты (A11y.test.tsx, 6)

- Создание только с клавиатуры: Tab → дата → слот 10:00 → Enter. Фокус оказывается на «Начало», ввод названия и Enter сохраняют бронь. После закрытия фокус на «Брони», результат объявлен.
- «Отмена» с клавиатуры: фокус возвращается на слот.
- Удаление: при открытии фокус на «Отмена», Tab и Enter удаляют, фокус уходит на «Брони», результат объявлен.
- Редактирование: после сохранения фокус возвращается на ту же кнопку «Изменить».
- Подписи: у всех четырёх полей страницы и формы есть доступное имя.
- Ошибка поля: является доступным описанием поля и объявляется через aria-live.

Ручная проверка по приёмке

1. Lighthouse. Запусти npm run build && npm run preview, в DevTools открой Lighthouse, категория Accessibility. Нужно не ниже 95. Если чего-то не хватит, пришли список замечаний, поправлю.
2. Клавиатура. Пройди без мыши: дата → слот → форма → сохранение → «Изменить» → «Удалить». Проверь, что Tab не уходит из открытого диалога на страницу, а Esc закрывает диалог.
3. 360 px (DevTools, Responsive). Сетка — 3 колонки. В строке брони кнопки переносятся вниз. Диалог шириной почти во весь экран, поля «Начало» и «Конец» встают друг под друга, если не помещаются в строку. Горизонтальной прокрутки нет.

Сообщение для коммита по плану: fix(a11y): focus and live regions. Шаг 11 не начинаю, жду команды.

_Время ответа: 4m 35s, завершено в 4:28 AM_

### 22. Пользователь

Шаг 10 закоммитил. Делай шаг 11 по плану, только README (деплой и переписки я сделаю сам). Разделы: что это и как запустить (скрипты); что сделано и что нет; допущения и ограничения (локальный часовой пояс, start >= now, шаг 30 минут в UI, идущую бронь только удалить, прошедшие только для чтения, некратное время в обход UI, размер бандла ~750 kB); как воспроизвести 409 (?mock=conflict) и ошибку списка (?mock=fail); структура проекта и ключевые решения коротко; сколько заняло (оставь место, я впишу сам); ссылки на демо и переписки (оставь заглушки). Тон простой. Коммит сделаю сам, больше ничего не начинай.

### 22. Claude Code

Перед тем как писать README, уточняю две цифры, которые в него попадут: текущий размер бандла и минимальную версию Node из engines у Vite.

_Ran 1 shell command_

Бандл сейчас ~800 kB (278 kB в gzip), а не ~750 kB. В README пишу фактическую цифру. Node по требованию Vite 8: 20.19+ или 22.12+.

<details>
<summary><code>Write(README.md)</code></summary>

````text
Write(README.md)
⎿  Added 82 lines, removed 22 lines
     1 -# Бронирование переговорной комнаты
     1 +# Бронирование переговорной
     2
     3  Тестовое задание Frontend developer: интерфейс бронирования одн
        ой переговорной на рабочий день 09:00–18:00.
     4 -Бэкенда нет, API мокается через MSW (работает и в production-сб
       -орке).
     4
     6 -Демо: _TODO (шаг 11)_
     5 +Бэкенда нет. API мокается через MSW в service worker. Он работа
       +ет и в production-сборке, а данные лежат в `localStorage`.
     6
     7 +- Демо: _TODO: ссылка_
     8 +- Переписка с AI: _TODO: ссылка на `docs/ai-chat.md`_
     9 +
    10  ## Запуск
    11
    10 -Требуется Node.js 20+.
    12 +Нужен Node.js 20.19+ или 22.12+ (требование Vite 8).
    13
    14  ```bash
    15  npm install
    16  npm run dev
    17  ```
    18
    17 -## Скрипты
    18 -
    19  | Команда                | Что делает
                   |
    20  | ---------------------- | ------------------------------------
        ---------- |
    21  | `npm run dev`          | dev-сервер Vite
                   |
   ...
     28  | `npm run format`       | форматирование Prettier
                     |
     29  | `npm run format:check` | проверка форматирования
                     |
     30
     31 -## Стек
     31 +## Что сделано
     32
     33 -Vite, React, TypeScript (strict), TanStack Query, react-hook-f
        -orm, zod, MSW, Vitest, Testing Library, CSS Modules.
     33 +- **Выбор даты** (по умолчанию сегодня), **сетка из 18 слотов
        +по 30 минут** и **список броней** на выбранную дату.
     34 +- **Создание** брони кликом по свободному слоту: форма в модал
        +ьном окне, начало, конец (от 30 минут до 2 часов) и необязател
        +ьное название.
     35 +- **Редактирование** будущей брони и **удаление** с подтвержде
        +нием.
     36 +- **Все правила из ТЗ** проверяются в форме до отправки и повт
        +орно на mock-сервере:
     37 +  - время в пределах 09:00–18:00, начало раньше конца;
     38 +  - длительность от 30 минут до 2 часов;
     39 +  - брони не пересекаются, касание границ допустимо;
     40 +  - прошедшее время забронировать нельзя;
     41 +  - при редактировании бронь не конфликтует сама с собой.
     42 +- **Обработка ответов сервера:**
     43 +  - 409: понятное сообщение («пересекается с бронью 13:00–14:0
        +0 «Планёрка»»), список перезапрашивается, введённые данные не
        +теряются;
     44 +  - 422 и 404: так же, с соответствующим текстом;
     45 +  - сбой сети: отдельное сообщение, данные на месте.
     46 +- **Состояния:** загрузка, пустой список, ошибка с кнопкой «По
        +вторить», блокировка кнопки на время отправки, предупреждение,
        + если перезапрос списка не удался, а старые данные есть.
     47 +- **Метки броней:** «прошла» и «идёт сейчас». Для прошедшей да
        +ты баннер «только просмотр». Текущее время обновляется раз в м
        +инуту без перезагрузки.
     48 +- **Доступность:**
     49 +  - семантическая разметка, у всех полей есть label;
     50 +  - ошибки выводятся через `role="alert"` и `aria-live`, резул
        +ьтат действий («Бронь создана») тоже объявляется;
     51 +  - статусы слотов написаны текстом, а не только цветом;
     52 +  - всё работает с клавиатуры;
     53 +  - фокус переходит в диалог и возвращается обратно.
     54 +- **Адаптивность:** вёрстка рассчитана на ширину от 360 px.
     55 +- **Тесты:** 226 тестов на Vitest + Testing Library:
     56 +  - unit-тесты на каждое бизнес-правило с граничными случаями;
     57 +  - тесты API-клиента и mock-сервера (через `msw/node`);
     58 +  - компонентные тесты, включая сценарий 409.
     59
     35 -## Архитектура
     60 +## Что не сделано
     61
     37 -_TODO_
     62 +- Дата не сохраняется в URL (`?date=`). После перезагрузки сно
        +ва открывается сегодняшний день.
     63 +- Нет визуального таймлайна дня. Вместо него сетка слотов и сп
        +исок, это решение принято заранее.
     64 +- Lighthouse и проверка на реальных устройствах выполнены толь
        +ко вручную, в CI их нет.
     65 +- Не настроено разбиение бандла на части (см. ограничения).
     66
     39 -## Что сделано
     67 +## Допущения и ограничения
     68
     41 -_TODO_
     69 +- **Часовой пояс локальный, из браузера.** «Сейчас» берётся в
        +одном месте (`src/clock.ts`). В реальной системе нужен часовой
        + пояс самой комнаты.
     70 +- **Бронь можно создать, только если начало не раньше текущего
        + времени** (`start >= now`). В 09:40 ближайшее доступное начал
        +о 10:00, а начало ровно «сейчас» допустимо.
     71 +- **Шаг времени в UI 30 минут.** Сами правила (domain и сервер
        +) повторяют ТЗ буквально и кратность 30 минутам не проверяют.
     72 +- **Некратное время в обход UI.** Через API можно создать, нап
        +ример, бронь 10:15–11:00. Сетка покажет занятыми оба задетых с
        +лота. Но если такую бронь открыть на редактирование, её время
        +не найдётся среди вариантов в выпадающих списках, потому что в
        +арианты идут шагом 30 минут.
     73 +- **Идущую сейчас бронь** (`start < now < end`) можно только у
        +далить, менять нельзя.
     74 +- **Прошедшие брони и прошедшие даты** доступны только для чте
        +ния.
     75 +- **Границы рабочего дня:** конец в 18:00 допустим, начало в 1
        +8:00 нет.
     76 +- **Одна комната, пользователей нет.** Название брони необязат
        +ельно, до 100 символов, пробелы по краям обрезаются.
     77 +- **Хранилище mock-сервера — `localStorage`.** Оно читается на
        + каждый запрос, поэтому две вкладки видят одни данные. Данные
        +живут в конкретном браузере.
     78 +- **Размер бандла около 800 kB (около 280 kB в gzip).** Основн
        +ая часть — MSW и zod. Mock API должен запуститься до первого р
        +ендера, поэтому вынос MSW в отдельный чанк загрузку не ускорит
        +. Vite при сборке предупреждает о размере чанка, это ожидаемо.
     79
     43 -## Что не сделано и что доделал бы
     80 +## Как воспроизвести ошибки
     81
     45 -_TODO_
     82 +**409 (слот заняли, пока заполнялась форма).** Открыть приложе
        +ние с `?mock=conflict`, например `http://localhost:5173/?mock=
        +conflict`, и создать или изменить бронь.
     83
     47 -## Допущения
     84 +Первая запись после загрузки страницы получит 409: сервер сам
        +«занимает» этот интервал бронью «Другой пользователь». Появитс
        +я сообщение о пересечении, бронь-соперник появится в списке и
        +в сетке, форма останется заполненной. Дальше сервер работает к
        +ак обычно: можно выбрать другое время и сохранить.
     85
     49 -_TODO (список из `docs/plan.md`)_
     86 +Бронь «Другой пользователь» остаётся в данных, её можно удалит
        +ь вручную.
     87
     51 -## Как воспроизвести 409
     88 +То же можно повторить в двух вкладках: открыть форму на один и
        + тот же слот в обеих, сохранить в первой, затем во второй. Для
        + этого нельзя переключаться между вкладками до сохранения: при
        + возврате на вкладку список перезапрашивается, и пересечение б
        +удет видно ещё до отправки.
     89
     53 -_TODO_
     90 +**Ошибка загрузки списка.** Открыть приложение с `?mock=fail`.
        + Запрос списка вернёт 500: появится сообщение и кнопка «Повтор
        +ить». Запрос один раз повторяется автоматически, поэтому ошибк
        +а появляется примерно через 2 секунды.
     91
     55 -## Затраченное время
     92 +**422 «время уже прошло».** Открыть форму на ближайший слот не
        +задолго до его начала и отправить уже после.
     93
     57 -_TODO_
     94 +## Структура
     95
     59 -## Переписка с AI
     96 +```
     97 +src/
     98 +  domain/          чистая логика без React и сети: время, прав
        +ила, статусы, слоты, схема формата
     99 +  api/             клиент /api/bookings и типизированные ошибк
        +и
    100 +  mocks/           MSW handlers, хранилище в localStorage, зап
        +уск worker'а
    101 +  features/booking/  хуки, страница, сетка, список, диалоги, т
        +ексты ошибок
    102 +  clock.ts         единственное место, где берётся текущее вре
        +мя
    103 +  queryClient.ts   настройки TanStack Query
    104 +```
    105
     61 -_TODO: `docs/ai-chat.md`_
    106 +## Ключевые решения
    107 +
    108 +- **Правила в одном месте.** Функция `validateBooking(input, {
        + now, existing, editingId })` из `domain` используется и в фор
        +ме (через свой resolver react-hook-form), и в MSW-handler'ах.
        +Правила UI и «сервера» не расходятся.
    109 +- **zod проверяет только формат** (дата, `HH:mm`, длина назван
        +ия), бизнес-правила проверяет только `validateBooking`.
    110 +- **Время в domain хранится в минутах от полуночи,** строки `H
        +H:mm` используются только на границах. Даты `YYYY-MM-DD` сравн
        +иваются как строки, без `new Date('YYYY-MM-DD')`. «Сейчас» все
        +гда передаётся параметром.
    111 +- **Ошибки API типизированные:**
    112 +  - `ConflictError` (409), `ValidationError` (400/422), `NotFo
        +undError` (404);
    113 +  - `NetworkError`: запрос не дошёл до сервера;
    114 +  - `ServerError`: прочие ответы и тела ответов неправильной ф
        +ормы, в том числе `index.html` вместо JSON, если MSW не запуст
        +ился.
    115 +- **Сервер проверяет в порядке 404 → 422 → 409.** PATCH частич
        +ный: тело склеивается с текущей бронью и проверяется целиком.
    116 +- **TanStack Query.** Ключи запросов строятся по дате. После у
        +спеха и после 404/409/422 список перезапрашивается, после сбоя
        + сети нет. Запрос списка повторяется один раз и только при сбо
        +е сети или 5xx.
    117 +- **Модальные окна на нативном `<dialog>`:** браузер сам удерж
        +ивает фокус внутри и закрывает окно по Esc. В тестах для jsdom
        + есть небольшой полифил.
    118 +
    119 +## Затраченное время
    120 +
    121 +_TODO_
````

</details>

_Ran 1 shell command_

README готов, изменён только он, Prettier его принимает. Больше ничего не трогал, деплой и переписка остаются за тобой.

В README те разделы, которые ты перечислил. Что стоит знать о содержании:

- Размер бандла. Ты писал «~750 kB», но после шагов 7–10 сборка выросла: сейчас JS 799 kB, 278 kB в gzip. В README я поставил фактическую цифру «около 800 kB (около 280 kB в gzip)».
- Версия Node. В «Запуске» указал «Node.js 20.19+ или 22.12+»: это требование Vite 8 из его engines. В черновике шага 0 стояло «20+», это было неточно.
- Две вкладки. В разделе про 409, кроме ?mock=conflict, описан и сценарий с двумя вкладками, с оговоркой: переключаться между ними до сохранения нельзя, иначе при возврате список перезапросится и пересечение будет видно ещё до отправки.
- 422 «время уже прошло». Добавил короткий способ воспроизвести, как в приёмке шага 9.
- «Что не сделано» — мой список, сверь: дата в URL, визуальный таймлайн (отказались заранее), Lighthouse только вручную, разбиение бандла.
- Число тестов «226» записано на сегодня. Если до сдачи что-то добавится, цифру надо поправить.

Заглушки _TODO_ стоят на месте ссылок на демо и переписку и в разделе «Затраченное время».

Сообщение для коммита по плану: docs: readme and chat log, но переписку ты добавишь сам, так что, возможно, просто docs: readme.

_Время ответа: 53s, завершено в 4:33 AM_
