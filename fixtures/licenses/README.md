# Общий тестовый набор лицензий Slider Diagram

Тестовые данные разрешены пользователем к хранению в проекте. Значения не
выводить в логи. Источник: slider-test-keys.xlsx.b64; реестр: issued.json в main.

## Windows и Mac

Обновить main на обоих ПК. Все сценарии используют EnterpriseKeyPool (default
shared) или SharedKeyLedger. Декодировать книгу/настраивать keysWorkbookPath
для shared режима не требуется. Нужны Git и штатные права fetch/push main
канонического remote. Существующая Git-аутентификация не меняется.

```ts
import { SharedKeyLedger } from "../../src/r7/slider/shared-key-ledger.js";
const pool = new SharedKeyLedger();
const lease = await pool.acquire(); // reservation уже подтверждён remote.
// Передать lease.key штатному экрану активации; не логировать lease.
await pool.markUsed(lease); // После успеха или подтверждённого отказа сервера.
```

status возвращает только total/used/remaining; used включает reserved.
EnterpriseKeyPool(workbookPath) совместим по API, но читает общий remote, а не
устаревшую локальную книгу. mode: local-test — только для искусственных unit
fixtures. Старые XLSX-only клиенты надо остановить до параллельного запуска.
Если Mac уже расходовал ключи без ledger, сначала импортировать его used marks:
реестр не может узнать историю клиента, который его обходит.

## Гарантии

Операция создаёт свой временный bare object store и fetch main. Книга и ledger
читаются одной ревизии; ключи дедуплицируются SHA256, used любой копии побеждает.
Начальный ledger содержит29used общей книги. Резерв содержит hash, UUID lease,
owner, время, state=reserved; значений ключей в ledger нет. Commit-tree наследует
полное дерево main. Push без force отклоняется при конкурирующем commit;
повтор fetch пересчитывает выбор. Потерянный ответ push разрешается чтением
того же UUID; второй ключ не расходуется. Ключ возвращается только после durable
reservation. Недоступность remote, missing/malformed ledger, exhaustion и
исчерпание повторов запрещают выдачу без local fallback.

markUsed проверяет lease/owner и идемпотентен. После crash reservation остаётся
навсегда: неизвестно, успела ли пройти активация. Автоматических TTL/release нет.
Замена книги не очищает ledger. Локальное рабочее дерево и ветки не изменяются.

## Проверки

```sh
npx playwright test tests/unit/r7/shared-key-ledger.spec.ts tests/unit/r7/enterprise-key-pool.spec.ts --project=unit --workers=1
npm run typecheck
```

Искусственные ключи и локальный bare remote: concurrent acquire, durable leases,
crashed lease, duplicate used/free, ownership, idempotency, сохранение постороннего
commit, exhaustion, malformed schema, remote unavailable. Реальные ключи не
расходуются. Это не аттестация GUI-активации на Mac.

## Основание и покрытие
Инвариант: никакие два подтверждённых acquire не возвращают один hash; crash не освобождает ключ. Классы: free/reserved/used/duplicate/corrupt/offline; границы0/1/2+ свободных и клиентов; позитивный acquire→markUsed, негативные forged lease/exhaustion/offline; домен leaseId+owner+hash+main revision. Oracle — независимое чтение durable ledger через git show локального сервера, а не только return функции. SocratiCode health/status green, graph pool→activation/transitions/unit, impact3; source route и imports сверены exact-content. Новый backend резервирует до возврата, прежний acquire только читал XLSX. Недостижимость online Mac в данном Windows сеансе не заменяется заявлением GUI PASS.

Итог проверки15.10: pool suites5PASS + lost-ack/removed-candidate delta1PASS, markdown-map2PASS, typecheck и scoped ESLint PASS. Реальный GitLab status: total300/used29/remaining271 без активации. Lost-ack сценарий реально моделирует принятый push с потерянным ответом; обычный посторонний commit проверен между выдачами, не заявляется отдельная гонка с arbitrary main commit.

Ограничение финального gate15.10: post-task exit1 — SocratiCode search timeout. Health доступен, watcher active; это не отказ Git ledger, чей remote status300/29/271 проверен отдельно. Полное закрытие инфраструктурных gates не заявляется.
