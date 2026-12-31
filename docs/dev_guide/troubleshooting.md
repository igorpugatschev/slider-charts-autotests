# Troubleshooting

## Push в GitLab зависает

### Симптомы

`git push origin main` не возвращает результат до timeout.

### Возможные причины

- credential helper ожидает интерактивное действие;
- недоступен GitLab/VPN;
- сетевой доступ блокируется средой;
- remote требует обновления учетных данных.

### Действия

- Проверить `git status --short --branch`.
- Проверить remote `git remote -v`.
- Повторить push из интерактивного PowerShell пользователя.
- Не создавать новые коммиты поверх неотправленных без понимания состояния remote.

## Нет Windows+Office runner

### Симптомы

Desktop/Office тесты помечены `SKIP`.

### Решение

Создать disposable Windows runner/VM с Office, WebView2 runtime и rollback стратегией.

## CI inventory job остается manual

### Симптомы

В GitLab pipeline job `inventory` не стартует автоматически.

### Причина

Inventory и guard проверки читают соседние product repositories:

- `slider-charts-core`;
- `slider-charts-ms-office`.

Обычный Node runner видит только checkout `charts-autotests`, поэтому автоматический запуск `qa:inventory` и `qa:guard` без подготовки product repositories даст инфраструктурный fail вместо полезного сигнала.

### Решение

Запускать `inventory` вручную только на runner, где product repositories заранее обновлены в ожидаемые пути, либо добавить отдельный утвержденный GitLab workflow для checkout/update этих репозиториев без вывода секретов в логи.

## Product repositories лежат не в стандартных путях

### Симптомы

`qa:inventory`, `qa:guard` или contract tests не находят `slider-charts-core` и `slider-charts-ms-office`.

### Решение

Задать переменные окружения без секретных значений:

```powershell
$env:SLIDER_CHARTS_CORE_PATH = "D:\work\slider-charts-core"
$env:SLIDER_CHARTS_MS_OFFICE_PATH = "D:\work\slider-charts-ms-office"
```

По умолчанию фреймворк использует `C:\work\slider\slider-charts-core` и `C:\work\slider\slider-charts-ms-office`.

## Editor target не запускается без env

### Симптомы

`npm run dev-lib` или другой target требует `.env.local`/private token.

### Решение

Не читать secret files. Описать имена нужных переменных в env docs и согласовать test-safe values.

## Product repo стал dirty после теста

### Симптомы

`git status --short` в `slider-charts-*` показывает изменения.

### Решение

Остановить прогон, сохранить evidence, не делать reset без явного разрешения. Исправить тест так, чтобы все generated artifacts писались в `charts-autotests` или temp dir.

## Console error в UI тесте

### Симптомы

Playwright тест проходит по DOM assertion, но console/pageerror содержит ошибку.

### Решение

Считать тест failed, если ошибка не внесена в expected allowlist с привязкой к known issue.
