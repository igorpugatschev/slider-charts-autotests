# Надёжность CLI · macOS, 24.12.2026

В [регрессе 23 декабря](full-regression-2026-12-23-macos.md) шесть проверок
CLI падали в общей серии и проходили отдельно. Воспроизведение из корня
charts-autotests на Node 22, база `0833f24` и текущая правка:

```sh
NO_COLOR=1 FORCE_COLOR=1 node_modules/.bin/playwright test tests/unit/number-format-cohort-consumer.spec.ts tests/unit/payload/payload-capture-cli.spec.ts --project=unit --repeat-each=2 --reporter=line
```

Двух повторов достаточно для проверки воспроизводимости конфликта переменных.
До: 12 ошибок из 22, 4,0 с. После: 22 из 22 прошли, 7,6 с. При ошибке
сценарий прекращался раньше, время серий не служит оценкой производительности.
Node дописывал в stderr предупреждение о приоритете FORCE_COLOR над NO_COLOR.
В двух тестовых модулях исключили FORCE_COLOR из окружения дочернего CLI.
Сам раннер по-прежнему может вывести предупреждение. Проверки точного текста
ошибок и отсутствия утечек, код CLI и общий транспорт не менялись.

Параллельно с повтором после правки проверили отдельным запуском:

```sh
node_modules/.bin/playwright test tests/unit/async-subprocess.spec.ts tests/unit/resource-lifecycle.spec.ts tests/unit/framework/mac-scenario-isolation.spec.ts tests/unit/r7/macos-native-save-write-barrier.spec.ts --project=unit --reporter=line
```

48 из 48 за 8,3 с. Проверены ожидание записи до границы срока, timeout,
завершение дочернего процесса, сохранение исходной ошибки вместе с ошибками
очистки, запрет следующей операции при неподтверждённом освобождении ресурса.
Менять ожидания для устранения конфликта переменных не требовалось.
Ожидание общих ресурсов отдельно не измеряли. Уровень framework; реальные
хосты и сборки продукта, Windows и Linux — NOT_RUN.
