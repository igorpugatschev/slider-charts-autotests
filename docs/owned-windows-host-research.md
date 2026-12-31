# Research gate: owned lifecycle четырёх Windows hosts

Срез20.10.2026, **runtime NOT_RUN** в этом исследовании. Root отдельно квалифицирует native работу. Требование пользователя: для PowerPoint, Excel, Р7 Презентаций и Р7 Таблиц проверить успешный сценарий и исключение, штатно закрыть собственное приложение; чужие приложения/документы оставить без изменений. Наличие TS реализации и mock unit не означает all4hosts PASS.

## Source basis и SocratiCode

FW base aa3b84c плюс текущие незакоммиченные изменения другого writer. Исследуемые файлы owned-windows-host.ts, resource-lifecycle.ts, owned-host-lease.ts и Sky adapter являются framework, не product source. Core c9cee597 / desktop21ec720 — прежний source feed; payload→source UNKNOWN, lifecycle oracle не выводится из chart алгоритмов.

SocratiCode health Docker/Qdrant/Ollama OK. FW status green2537 chunks, watcher active; incremental2files/2chunks completed2s, graph489files/1146edges. Context search: **NO_CONTEXT_ARTIFACTS**. includeLinked search `owned-windows-host lifecycle normal close cleanup process identity borrowed` нашёл implementation, caller docs, lease и unit. Symbol listing с filePath вернул общий список, поэтому file-local список **NO_SYMBOL**; точный runOwnedWindowsHost найден flow.

Flow runOwnedWindowsHost → validate → running/processes → launch → inspect → assertSame → waitForExit; граф imports resource-lifecycle и callers scripts/run-owned-windows-host.ts, sky-owned-host-ui.ts, unit. Impact неожиданно0callers против3в graph: **INDEX_STALE для текущего WIP**, не нулевой blast radius. Exact чтение уже содержит owned-host-lease import, отсутствующий в graph; не выдавать индекс за окончательный. Runtime UI callbacks и SDK/окно — **DYNAMIC_RUNTIME**. Полные lifecycle изменения ещё пишет другой writer; этот документ не фиксирует неподтверждённую версию как immutable acceptance.

## Подтверждённый exact source contract

- runOwnedWindowsHost принимает host/executable/document/runRoot, требует абсолютные пути и document внутри own runRoot. Имя executable сверяется с host; R7 сейчас принимает r7-office.exe/editors.exe. DesktopEditors wrapper/reparented PID не доказан — при несовпадении TESTABILITY_GAP, не угадывать owner.
- Межпроцессная lease family powerpoint/excel/r7: оба Р7 host делят одну family. Occupied lease fail-closed; cleanup error создаёт quarantine, автоматический stale removal отсутствует.
- До launch running(exact executable) должен быть пуст. Borrowed process не используется и не закрывается. Excel получает /x, PowerPoint /n; фактическое separate-instance поведение требует native квалификации.
- Backend запускает процесс и читает CIM PID/executable/CreationDate. Identity = PID + canonical executable + startedAt, а не PID в одиночку. После запуска bounded5s qualification.
- Перед body Sky assertDocument подтверждает своё окно/документ. Cleanup повторяет identity и assertDocument, затем Sky requestClose с явной save policy и waitForExit (default30s). Нет kill/COM fallback. Исчезнувший own PID означает отсутствие закрываемого ресурса; PID reuse обязан запретить GUI close.
- withResourceLifecycle выполняет все cleanup последовательно, сохраняет body и cleanup ошибки в AggregateError. Единственная ошибка возвращается без подмены. Cleanup timeout — ошибка, не PASS и не основание убить процесс.
- Legacy R7Application/OwnedR7Session использует taskkill PID tree; его исторические PASS не доказывают новый normal-close contract. Новый adapter не должен незаметно наследовать force cleanup.

## Модель состояний и независимые oracle

Состояния: unowned → lease-held → launched-unqualified → owned-qualified → body → closing → process-absent → released. Ошибки переходят в cleanup либо quarantine. Borrowed/preexisting не переходят в owned. Ошибка старта после появления ресурса требует qualification и безопасной очистки; невозможность доказать owner блокирует закрытие и сохраняет error/quarantine.

| Класс/граница | Обязательная проверка | Независимый oracle |
| --- | --- | --- |
| Успех, каждый из4hosts | own document открыт, body выполнен, normal close, PID gone | OS CIM identity + native окно/документ + отсутствие процесса после close |
| body throw, каждый из4hosts | та же штатная очистка, исходная ошибка сохранена | исходный error marker + native close + OS absence |
| body+cleanup throw | обе ошибки доступны, последующие cleanup не пропущены | AggregateError ordered entries, lease quarantine |
| preexisting/borrowed | отказ до body, никаких close/input чужому окну | baseline PID/start/window/document неизменны |
| PID reuse/path/start change | close запрещён | независимый OS tuple не равен lease tuple |
| startup failure | нет ложного owner; own запущенный ресурс не потерян | launcher event + OS snapshot + cleanup evidence/явный gap |
| close timeout | не force kill, не успех | deadline, всё ещё живой same-identity PID, quarantine |
| путь вне runRoot/равен runRoot | отказ до launch | canonical containment + отсутствие новых PID |
| разные документы/Р7doctypes | никакого first-window выбора | native filename/path + doctype + собственный target/SDK ID |

Positive/negative, классы эквивалентности и доменные границы здесь относятся к ownership/state transitions. Для timeout минимум0/малое/нормальное значение и истечение/выход до deadline должны иметь определённый API contract; непроверенные отрицательные/NaN настройки не выдавать за поддержанные. Path case/separators, вложенный own path, sibling с общим prefix и traversal проверять отдельно. Роли лицензии и chart data не менять для lifecycle smoke.

## Выполнение и evidence

Реальные GUI действия — только разрешённый Sky через Node REPL; shell допустим для запуска caller/fixture и read-only OS identity, не для Win32/COM кликов или безусловного закрытия. Каждая native операция квалифицирует точное окно; generic активное окно не oracle. Save prompt обрабатывать по явной политике сценария; не discard неизвестный документ.

Нужна матрица минимум8native runs (4hosts × success/body-error), каждый с own runRoot/document, source SHA, installed host/payload versions, baseline/launch/close OS tuple, Sky window evidence, body outcome, cleanup outcome и final process absence. Отдельно borrowed guard (не портить пользовательский документ), unit PID reuse/startup/timeout и aggregate failures. Не выполнять4GUI одновременно без lease/общего UI arbitration; r7 family сериализована. Parallel preparation/unit/evidence analysis допускается.

Готовые tests/unit/owned-windows-host.spec.ts содержат mock проверки success, body error, aggregate, borrowed, identity change и containment/exit barrier. Они прочитаны, **не запускались этим writer**. Точные команды и результаты native прогонов root добавляет после фактического выполнения; этот документ не подменяет receipts. До них all4success/all4error остаются **NOT_RUN**, а невозможность подтвердить запущенный PID/окно — TESTABILITY_GAP, не product FAIL.

## Delta basis после первой квалификации harness

Уточнения root20.10.2026; новая полная матрица8runs ещё **PENDING/NOT_RUN**
в этом документе, предыдущие попытки не являются product acceptance:

- Фоновая Sky операция в Node REPL без await дала `execution context not found`.
  Это ошибка lifetime исполнительного контекста harness, не ошибка Slider Diagram
  и не доказательство отказа штатного закрытия. Sky вызов должен завершиться
  внутри живого awaited REPL контекста; caller/bridge сохраняют обе ошибки.
- PowerPoint `/n` при квалификации создал пустую презентацию вместо ожидаемого
  own документа. Флаг убран из нового launch basis. Ранее описанный /n —
  историческое наблюдение source, не действующий подтверждённый контракт.
  После запуска обязательны exact own document/window gates, а не просто PID.
- Прямой старт editors.exe ещё не аттестован. Новый R7 launch basis использует
  DesktopEditors launcher с переходом к **непосредственному** child process:
  ParentProcessId должен равняться launcher PID, executable должен быть
  разрешённым R7 binary, creation/start child не ранее launcher start.
  Это дополнительные provenance условия, а не разрешение заимствовать любой
  появившийся editors.exe. Child PID/start/path затем фиксируются в identity;
  неоднозначный/missing child — TESTABILITY_GAP и безопасная ошибка cleanup.

Новый source ещё меняется другим writer, поэтому точные final symbols/lines и
результаты unit/native следует сверить после его завершения. Root квалифицирует
всю8matrix заново; до receipts не переносить прежний mock PASS или частичный
native success на все4hosts и оба исхода.

## Повторный read-only review после HWND guard

На момент чтения assertOwnedWindowMetadata принимает только decimal/hex HWND,
сравнивает BigInt handle и PID/executable/start tuple через assertSame.
Factory после AltF4 допускает лишь конкретную stale-window ошибку
`window is not a usable app window`; реальное завершение всё равно подтверждает
backend.waitForExit. Поэтому stale Sky handle не равен successful process exit;
живой PID обязан дать timeout/quarantine.

Обнаруженный риск harness: exact файл ещё сравнивал CIM CreationDate и
Get-Process StartTime строкой, parseIdentityDate не был найден. Разная точность
или формат одного времени могут дать ложный ownership refusal. Root уведомлён:
нужна канонизация timestamp при сохранении PID/executable/HWND checks и тест
эквивалентных представлений. Это WIP review, не утверждение о final реализации.

R7child выбирается из backend.running(exact executable), immediate parentPID
и start>=launchSnapshot; неоднозначность запрещена. Direct launch допускает
start>=snapshot-100ms после preexisting gate; эту bounded allowance не считать
доказательством чужого adoption или отдельного профиля. Startup/cleanup ownership
при delayed child остаётся отдельным error-path qualification.

prepare-owned-host-qualification.ts создаёт8own cases (4hosts×success/body-error),
manifest явно ограничен OWNED_HOST_SHUTDOWN_ONLY. Root final matrix проверяет
именно normal close/exception cleanup; функциональный релиз, Save/reopen диаграмм,
license state и одновременный4host GUI из неё не следуют. Final native receipts
на момент этого review ещё ожидаются; результаты **PENDING**, файлов реализации
или GUI этим writer не менялись.
