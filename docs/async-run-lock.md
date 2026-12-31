# Асинхронная блокировка запуска Р-7

Общий модуль `src/r7/license-run-lock.ts` используется Windows и Mac adapters,
а также 11 лицензионными/регрессионными runners. Все filesystem операции
переведены на `node:fs/promises`. Контракт:

```ts
const release = await holdR7ApplicationRunLock(artifactRoot, "owned-session");
try {
  await runOwnedSession();
} finally {
  await release();
}
// Для ограниченной операции:
await withLicenseRunLock(artifactRoot, "owned-license", async () => {
  await runOwnedLicenseChecks();
});
```

`withLicenseRunLock` ждёт завершения callback до освобождения. Acquire возвращает
Promise release-функции, release идемпотентен и тоже возвращает Promise.
Callers Windows/Mac ожидают оба действия; ошибка async release включается в
Windows cleanup errors. В runners вместо async cleanup в process.exit
используется try/finally; exitCode сохраняет результат до завершения IO.
Существующие spawnSync/прочие IO вне lock-модуля этим изменением не мигрировались.

## Инварианты и конкуренция

- Атомарный mkdir `<lock>.mutation` защищает read/check/unlink/create/write.
  Конкурирующий acquire завершается conflict до пользовательской операции.
- Основной файл создаётся через open wx и содержит PID, label, startedAt и UUID token.
  Живой PID (включая EPERM) блокирует запуск. Только ESRCH доказывает stale PID.
- Валидный старый lock без token совместим при проверке владельца; stale можно
  заменить. Пустой/повреждённый lock не удаляется автоматически.
- Release сравнивает PID и token; подмена владельца вызывает OWNER_CHANGED.
  Старый повторный release возвращает прежний Promise и не удаляет новый lock.
- License и application locks независимы. Это локальная защита процессов,
  а не замена SharedKeyLedger между Windows/Mac компьютерами.
- При занятости mutation guard release ждёт до примерно одной секунды;
  acquire отказывает сразу. Ошибки доступа/неожиданные ошибки PID не маскируются.

Если процесс погиб внутри mutation section, `.mutation` может остаться.
Новый запуск fail-closed. Не удалять каталог по одному возрасту файла:
оператор должен проверить отсутствие владельца и активных запусков в этом
artifactRoot. Автоматическая очистка неизвестного guard не реализована.
Не запускать старый и новый lock-протокол одновременно в одном artifactRoot.

## Проверка без GUI

```sh
npx playwright test --project=unit tests/unit/r7/license-run-lock.spec.ts tests/unit/r7/run-lock-callers.spec.ts
npm run test:unit
npm run typecheck
```

Независимые контроли: Promise callback остаётся pending — второй acquire
отказан; resolve/reject освобождают lock; 16 конкурентов дают одного владельца;
6 отдельных Node процессов удерживают lock до разрешения родителя (для обоих
типов lock); завершённый child оставляет stale lock и следующий захват успешен.
Повреждённые файлы, token mismatch, повторный release, независимость двух locks
и оставшийся mutation guard проверяются отдельно. AST guard проверяет await
у всех 13 production direct callers и отсутствие exit-hook cleanup.

Настоящая файловая/межпроцессная проверка выполнена на Mac. Windows adapter
проверяется unit с подменёнными backend/discovery/CDP, без Windows/Office GUI.
Нативный Windows filesystem run на этом Mac NOT_RUN; эти же тесты переносимы
для запуска Windows-писателем. Лицензии и приложения не изменяются.

## Research gate 20.10.2026

FW9543506 / CP9db63d3: fetch и чтение новых Windows commits/status, clean FF.
Windows eab56d2 CF async TS сохранён. SocratiCode green4071chunks, watcher active,
incremental completed; graph445/1041, indexed SHA UNKNOWN. Conceptual search
нашёл lock и его unit; impact:14 прямых файлов,155 на глубине2. Точные callers
подтверждены rg и TypeScript AST. Product algorithms/payload не менялись:
product symbols/flow NOT_APPLICABLE; IO→exclusive owner→callback→release —
проверяемый framework contract. Ни Windows PASS, ни Mac unit PASS не заменяют
продуктовую приёмку. Mac GUI/установка остаются на паузе.

Карта: полученные три CF portable nodes сгруппированы с Office modules,
все evidence/entrypoints/tests/flows сохранены;20 первичных узлов.

## Итог проверок

792/792 unit PASS (11.4s), TypeScript typecheck и scoped ESLint PASS.
Первый полный запуск:791PASS/1FAIL из-за EPIPE в тестовом harness, который
писал в stdin завершённых проигравших. Исправлено: release отправляется
только единственному приобретшему lock child. Строгие assertions сохранены.
Повтор полного набора прошёл. GUI/установка не запускались.
