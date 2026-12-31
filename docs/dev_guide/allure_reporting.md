# Репортинг и артефакты

## Текущий baseline

В первой версии фреймворка включены стандартные репортеры Playwright:

- `list` для локального console summary;
- `html` в `playwright-report/`;
- `junit` в `test-results/junit.xml` для GitLab CI.

Команда `npm run qa:env` выводит безопасный environment summary:

- версию Node.js;
- путь и короткий commit hash `slider-charts-core`;
- путь и короткий commit hash `slider-charts-ms-office`.

Команда не читает `.env` и не выводит token/key/secret values.

## Минимальные артефакты

| Слой | Артефакты |
|---|---|
| static/contract | JUnit/console summary, source revision, baseline diff |
| Playwright UI | trace, screenshot on failure, console log, network log при необходимости |
| Desktop Office | screenshot/video, Office version, WebView2 version, build version, logs |
| Installer | install log, uninstall log, filesystem/registry summary, rollback status |

## Allure taxonomy

Allure не подключен в foundation baseline. Его стоит добавлять после появления стабильного multi-layer suite, когда понадобятся categories, вложения и единая история прогонов.

Целевая taxonomy:

- Feature: `Source guard`, `Host/editor contract`, `Editor UI`, `Linked data`, `Desktop Office`, `Installer`.
- Story: scenario group или TC prefix.
- Severity: P0 -> critical, P1 -> high, P2 -> normal, P3 -> minor.

## Что не логировать

- token/key/secret values;
- содержимое `.env`;
- реальные пользовательские документы;
- приватные URL с credentials.

## SKIP формат

`SKIP(reason: <короткая причина>, unblock: <что нужно>)`.

Пример: `SKIP(reason: нет Windows+Office runner, unblock: disposable VM с PowerPoint/Excel и WebView2 runtime)`.
