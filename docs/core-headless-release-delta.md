# Headless-проверки дельты core

```sh
npm run test:core:headless
```

Node22.22.0; source checkout задаётся существующим SLIDER_CHARTS_CORE_PATH
или sibling slider-charts-core. Нет установки продукта, окна браузера, GUI,
Excel или Р-7. Полный npm install/build core не требуется. Test-зависимость
lodash-es4.17.21 закреплена в framework lock и используется реальными source
mergeOptions/mergeManyOptions; это не проверка dependencies релизного bundle.

Сценарии TypeScript async исполняются двумя workers. CLI создаёт уникальный
artifacts/core-headless/<UUID>: JSON-отчёт, console.log и per-test attachments.
Receipt фиксирует root/SHA/dirty и SHA256 шести исходных файлов. До завершения
загрузки повторно проверяются source bytes и HEAD. Отсутствие source/символа
или изменение во время чтения — ошибка, не молчаливый SKIP.

## Что исполняется

- Точная вложенная getColor из CustomAnnotationsMenus, source fill-функции:
  общий и тематический цвет, alpha0/40/100, explicit override, частичный fill,
  пустое значение/сброс и отсутствие мутации модели. Отрисовка пикселей не проверена.
- getAnnotationsStyle/applyAnnotationsScheme и source merge/default methods:
  solid/gradient, общий шрифт/цвет, explicit theme override, изменение общего
  стиля и сброс override, отсутствие изменения вертикальной линии при другом type.
  Canvas, размер текста, instance-level renderer override и persistence NOT_RUN.
- Полные source RPCClient/RPCServer: холодный/тёплый запуск, пустой/непустой
  ответ, сохранность shouldHaveLinks, повторный ready без повторного update,
  независимые книги. BroadcastChannel настоящий Node; один случай запускает
  настоящий поздний Node Worker. ChartsUpdateService заменён fixture-сервисом,
  px2office недоступен: native чтение Excel/сохранение не исполняются.

Сложный editor entrypoint и импорт его зависимостей не запускаются: TS AST
выбирает точные именованные функции, TypeScript удаляет типы, VM исполняет
фрагменты с явными зависимостями. Это source-unit, а не полный editor/browser
integration. Реальный Worker отдельно классифицирован component-integration.
Это не security sandbox для неизвестного пакета; source feed должен быть доверен
и просмотрен перед запуском. Не направлять CLI на произвольный сторонний код.

Отрицательные контроли меняют только строку в памяти: прежний fallback accent3,
пропуск verticalLine, отсутствие rpc.ready. Они должны нарушать независимые
literal-ожидания. Оригинальные файлы продукта не изменяются. Эти узкие контроли
не заменяют полный mutation testing.

## Классификация и границы

Product/source-execution, component core-release-delta, host editor,
Windows/macOS applicability; runtime на Windows квалифицируется отдельно.
Registry — configs/test-architecture-other.json, физические тесты —
product-tests/unit/shared/source-core/release-delta.spec.ts, compat entry —
tests/source-core/release-delta.spec.ts. `npm run test:architecture:inventory`
проверяет полную collection; новые тесты не заменяют frozen baseline.

Source receipt явно UNBOUND: PASS не подтверждает установку, пакет12.0.2,
WKWebView, Office Account, окно/loader Excel, API сохранения, renderer или
Mac readiness надстройки. Installer blocker остаётся открытым. Async guards
защищают source-harness, CLI и физические specs.
