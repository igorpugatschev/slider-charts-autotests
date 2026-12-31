# Владение CDP port при TCP State0 — 08.10.2026

В этой Windows CIM State2 может обозначать unowned TIME_WAIT connection.
Исключается только PID0+exact local port+оба loopback+nonzero peer port;
PID0/remote0 и прочие invalid server endpoints остаются UNKNOWN. Основание
и независимый IP Helper proof записаны в control-plane research.

При CDP_NOT_READY error содержит ограниченную probe диагностику reason/
elapsedMs/bytes/status/completion flags, Browser≤80 и четыре response headers.
Полный response body и произвольные error messages не печатаются. Эта
диагностика не меняет правила владения портом.

После уже выполненного CDP connect late owner probe допускает только typed
CDP_NOT_READY с точным совпадением ранее подтверждённых PID/executable в этом
launch. Changed PID/path или общий diagnostic error не заменяют owner.
Cleanup также не выбирает чужой changed PID. Глобального owner cache нет.

Релизный native family запуск остановился до проверки продукта: после
launcher порт8080 отвечал direct localhost `/json/version` Chrome109, но
`Get-NetTCPConnection -State Listen` не находил State2. Основной подтвердил
точный собственный тестовый window title, PID8000/editor executable,
отсутствие процессов Р‑7 до запуска. Query без State вернул local127.0.0.1:
8080, remote0.0.0.0:0, PID8000 и raw CIM State0. Read-only native IP Helper
`GetExtendedTcpTable(AF_INET=2,TCP_TABLE_OWNER_PID_ALL=5)` независимо вернул
те же port/PID/State0; netstat не показал listener. State0 не переименован
в LISTENING. Причина неизвестного state в текущей Windows среде UNKNOWN.

Основной разрешил bounded route: authoritative kernel/CIM port→PID, затем
executable lookup; только unique loopback server endpoint с remote wildcard
port0. Для State0 и Р‑7 дополнительно требуется direct node:http CDP version
response200 Chrome/Chromium, до1500ms и65536characters. HTTP никогда не
вычисляет PID и не заменяет ownership. Чужой executable возвращается caller,
чтобы существующий foreign-owner guard отклонил занятый порт. Неизвестный
executable, неоднозначность, malformed metadata или отсутствие live CDP
возвращают явную PORT_OWNER_UNKNOWN, а не свободный порт.
Только подтверждённый Р‑7 owner с ещё неготовым HTTP CDP выдаёт типизированный
`PortOwnerCdpNotReady` с reason CDP_NOT_READY. Startup wait повторяет только
эту причину в пределах существующего deadline. До launcher она по-прежнему
блокирует занятой порт; metadata/foreign/ambiguous ошибки не повторяются.
При timeout cleanup может завершить подтверждённый собственный Р‑7 PID из
этой причины вместе с launcher; attach к неподтверждённому CDP не выполняется.

Для штатного State2 live CDP probe не нужен. Established и другие известные
не-server states не выбираются владельцем listener. При CIM error используется
read-only netstat exact local TCP LISTENING port/unique PID; неоднозначный
listener тоже UNKNOWN. При cleanup ошибка повторного owner lookup не маскирует
исходную startup ошибку и не пропускает завершение собственного launcher.
Неизвестный чужой PID при этом не завершается. Preexisting Р‑7 checks,
application lock и owned-PID isolation сохранены.

## Проверка framework

Agent-facing research хранится в control-plane:
`docs/slider-diagram-autotests/r7-port-owner-state-research.md`.
Этот документ — локальный framework runbook для диагностики и unit команд.

Изолированные tests покрывают exact local/foreign port, IPv4/IPv6 duplicate
PID, ambiguous PID, malformed endpoint/PID, State0 valid/live vs unknown
executable/no-CDP/non-loopback, established state, foreign process guard,
startup cleanup error preservation. Native GUI validation пока NOT_RUN.
Targeted unit:20/20 PASS, включая реальный localhost mock HTTP probe,
CDP_NOT_READY→ready и timeout/no-attach/owned-only cleanup.

Команда: `npx playwright test --project=unit tests/unit/r7/r7-application.spec.ts`.
Затем `npm run typecheck` и
`npx eslint src/r7/windows/r7-application.ts tests/unit/r7/r7-application.spec.ts`.
Значения credentials и исходный CDP body не сохраняются.
