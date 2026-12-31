# Надёжность проверок Slider Diagram · 24.12.2026

На macOS с Node 22 проверили изменения между `10a70cba` и `5317223`.
Все 2430 прежних ID Playwright сохранились. Добавились 11 проверок фреймворка
и одна проверка редактора. Всего 2442 уникальных ID, ошибок сбора нет.
Это объём коллекции. Фактически в итоговой серии запустили 110 тестов
фреймворка и один сценарий редактора.

| Блок | Подтверждение |
|---|---|
| [Инварианты](test-reliability-invariants.md) | 21 проверка дважды. Обнаружены четыре искажения нормализации модели. |
| [CLI и очистка](test-reliability-cli.md) | Конфликт переменных цвета: 12 ошибок из 22 до изменения, 0 после. Отдельно 48 проверок ожидания и очистки. |
| [Сравнение сборок](test-reliability-builds.md) | Исторические данные 98998 и 99006 сверены отдельно от синтетических отчётов. |
| [Мутации](test-reliability-mutations.md) | Сначала пропустили дубликат в плане. После расширения тестов обнаружены все семь подмен. Текст со старым значением при корректном статусе также отклонён. |
| [Клавиатура](test-reliability-focus.md) | Три повтора и отрицательный контроль. Проверен возврат по Escape. После дополнительного Tab за последней кнопкой наблюдался BODY; циклический обход не подтверждён. |

## Повторение

Распаковать каждую ревизию в отдельный пустой каталог через `git archive <SHA> | tar -xf - -C <каталог>`.
В обоих снимках использовали ссылку на один локальный `node_modules` проекта.
Установку зависимостей с нуля не проверяли. В каждом снимке выполнить
`node_modules/.bin/playwright test --list --reporter=json`, рекурсивно собрать
`suites[].specs[].id` с учётом дочерних `suites`, проверить уникальность,
пустой список ошибок и разность старых ID за вычетом новых.

В `5317223` задать `SLIDER_EDITOR_BUNDLE` по инструкции блока 5 и выполнить:

```sh
NO_COLOR=1 FORCE_COLOR=1 node_modules/.bin/playwright test tests/unit/async-regression-plan.spec.ts tests/unit/number-format-cohort-consumer.spec.ts tests/unit/async-subprocess.spec.ts tests/unit/resource-lifecycle.spec.ts tests/unit/framework/mac-scenario-isolation.spec.ts tests/unit/r7/macos-native-save-write-barrier.spec.ts tests/unit/r7/macos-persistence-model.spec.ts tests/unit/payload/payload-capture-cli.spec.ts --project=unit --reporter=line
node_modules/.bin/playwright test tests/webview/editor-bootstrap.spec.ts -g 'диалог языка' --output=artifacts/focus6 --reporter=line
npm run typecheck
```

Параллельно прошли обе коллекции, 110/110 за 10,4 с, Chromium headless
1/1 за 2,7 с, типизация и ESLint пяти изменённых файлов TypeScript.
Общее время этой группы около 13 с. Ожидание ресурсов отдельно не измеряли.
В рабочем Git-каталоге прошли `npm run data:check`, `npm run qa:guard`
и `npm run qa:quality:changed`. Последний гейт увидел ноль функций:
оценки сложности новых тестов он не даёт. Штатный `mutator` не подключён.
Пять отсутствующих оригиналов из других наборов остаются NOT_RUN.

Полный регресс, Office, Р-7, Windows и Linux не запускались. Зависимость
редактора от конкретного SHA продукта остаётся неизвестной. Проверка в браузере
использует локальный файл поставки и заглушки окружения.
