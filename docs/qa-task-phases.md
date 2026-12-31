# CLI фаз и сводка платформ

Команда только читает состояние, не запускает продукт и не меняет lifecycle:

```sh
node --import tsx scripts/qa/task-phase.ts status --state state.json --platforms platforms.json
```

`state.json` и необязательная матрица читаются через fs/promises с await.
Ошибка чтения или JSON даёт exit2 и STATE_UNREADABLE в stderr. Разрешённая
фаза даёт exit0, отказ фазы — exit2. `status` при успешном чтении даёт exit0:
это успех команды чтения, а не релизный PASS; итог находится в platforms.verdict.

Приоритет агрегирования: FAIL → BLOCKED → PASS полного измеренного набора →
NOT_RUN без измерений → SCOPED частичного результата. `blocked` перечисляет
platform×host и сохраняется даже при итоговом FAIL. NOT_RUN/SCOPED не дают PASS.
Независимые запуски CLI не имеют общего изменяемого состояния.

Проверка без GUI: `playwright test tests/unit/qa-task-phase.spec.ts --project=unit`.
Тесты CLI используют async subprocess-helper и собственные временные данные.
Typed async guards и запрет блокирующего IO защищают CLI и его тесты;
negative controls проверяют настоящие ESLint rules, а не наличие строки в config.
