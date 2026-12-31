# Ограниченный сбор событий CDP

## Основание и исследование — 06.10.2026

Цель — видеть асинхронные ошибки установленного Р‑7 при GUI-проверках.
До изменения транспорт обрабатывал только ответы с request id и отбрасывал
события. Новый captureEvents собирает только явно выбранный метод в памяти.
Он не включает домены CDP автоматически и не сохраняет параметры на диск.

Test basis фреймворка до изменения: ac1fb887b80eb8681dff952a763284b97d194b94.
Product sources/payload для контракта транспорта: NOT_APPLICABLE.
Независимое основание событий — [официальный CDP Runtime](https://chromedevtools.github.io/devtools-protocol/tot/Runtime/).
Политика буфера — контракт фреймворка: последние N событий, dropped считает
вытесненные события, stop идемпотентен, повторная подписка независима.

SocratiCode health OK, индекс фреймворка green, watcher active. Поиск нашёл
cdp-client и руководство подключения. Symbols нашёл CdpClient.receive,
call, close и evaluate; flow receive оказался листом: DYNAMIC_RUNTIME для
WebSocket callback. Точное чтение подтвердило socket.on(message) -> receive
-> pending map -> resolve/reject. Graph query подтвердил импорт транспортного
клиента в R7Application и тесты; impact depth2 после перестроения указал
73 затронутых файла. Граф импорта и call graph отличаются, их числа не являются
полнотой runtime-связей. Основная регрессия — существующие CDP unit-тесты и
полный unit-набор; GUI отдельно зависит от доступности установленного plugin.

Новый путь: WebSocket event без id -> фильтр method -> независимые ограниченные
буферы -> чтение events/dropped. Responses с id сохраняют старый pending path.
Хранение только в памяти, close снимает сбор; ранее полученные evidence
остаются у вызывающего теста. Пользовательские данные не отправляются.

## Пять техник и достаточность

| Техника | Случаи / независимое ожидание |
| --- | --- |
| Эквивалентность | response, выбранный event, чужой event; целый положительный limit, ноль/отрицательный/дробный/NaN/Infinity; открытая/закрытая сессия |
| Домен | method × limit × число событий × число captures × lifecycle; два captures одного метода имеют независимую ёмкость и остановку |
| Границы | 0/1/2 события; N−1/N/N+1 при N=2; минимальный limit=1; смена stopped -> новая подписка |
| Позитивные | ошибка среди responses, пустые params, FIFO последних событий, сохранность нормального evaluate result |
| Негативные | невалидный limit и пустой method отвергаются без влияния на следующий валидный сбор; чужой event не попадает; close отвергает новую подписку; старый stop не удаляет новую подписку |

Проверки используют настоящий локальный WebSocket и синтетические сообщения
CDP, не подменяют receive. Девять новых случаев в cdp-event-capture.spec.ts;
вместе с прежним CDP набором 19/19 PASS. Typecheck и lint PASS.
Полный unit-набор на новых release sources: 434/435 PASS; отдельная проверка
evidence старого rounding catalog упала, поскольку BorderRadiusTarget.Stack
удалён из указанного source. Её нельзя считать дефектом транспорта или продукта.

## Применение

Перед проверяемым действием создать captureEvents("Runtime.exceptionThrown", 100),
включить Runtime через call("Runtime.enable"), выполнить GUI-действие,
проверить events и dropped, затем вызвать stop в finally. Для старого Chromium
сначала подтвердить поддержку Runtime.enable; protocol error не скрывать.
Для сетевой диагностики отдельно выбрать конкретные Network events и включить
Network. Не сохранять headers/body/credentials без отбора и очистки.
Нулевой dropped необходим для утверждения о полноте выбранного интервала;
ошибки до включения домена или в другом target не покрываются.

Целевой запуск из корня фреймворка:

~~~powershell
npx playwright test --project=unit tests/unit/r7/cdp-event-capture.spec.ts tests/unit/r7/cdp-client.spec.ts
~~~


Family runtime smoke теперь включает Runtime.exceptionThrown отдельно для
создания и restart и сохраняет безопасные поля в <presentation>-runtime.json.
Сообщения событий не являются самостоятельным verdict: они требуют triage
и привязки к действию. Полные params/exception objects не сохраняются.

Rounding evidence обновлён по свежему графу core dcbd0ebb: вызов
barChartUtils.resolveBorderRadiusTarget находится в BarChartDataServiceBase,
а BorderRadiusTarget.Stack — в src/utils/chartjs/barChartUtils.ts:260.
Object method resolver не найден symbol extractor: NO_SYMBOL; graph import
подтверждён, точное чтение доказывает ветвь. Semantic search source пока
INDEX_STALE, fallback_reason=INDEX_STALE для exact-content verification.
Это исправление ссылки evidence, не новое подтверждение всех пользовательских
правил скругления; ORACLE_REQUIRED группового правила сохраняется.

После актуализации перенесённого source anchor полный unit 435/435 PASS.
Повтор на текущем checkpoint 06.10 — 435/435 PASS (8.6 s), typecheck/lint PASS.
