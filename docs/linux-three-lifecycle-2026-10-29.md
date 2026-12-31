# Lifecycle Р‑7 в трёх Linux-средах —29.10.2026

Цель — проверить запуск собственного пустого PPTX, подключение CDP именно
к этому документу и адресную очистку после успеха и намеренной ошибки тела.
Полный продуктовый регресс, установка пакетов и обновление Р‑7/плагина
в этот блок не входят. Ошибка startup не считается проверенной body-error.

| Среда | Установленный Р‑7 / Diagram | Проверенный маршрут | Success | Body-error | Очистка |
|---|---|---|---|---|---|
| Debian12, `sd-debian12` | `2026.3.1-3617~stretch` / `12.0.0` | Обычный project private-DBus lifecycle | PASS | PASS | PASS |
| ALT11/p11, `sd-alt11` | `2026.3.1-3617.p8.x86_64` / `12.0.0-1` | `OWNED_HOST_CDP_LIFECYCLE_ONLY` | PASS | PASS | PASS |
| RED OS8.0.3, `sd-redos8` | `2026.3.1-3617.el8.x86_64` / `12.0.0-1` | `OWNED_HOST_CDP_LIFECYCLE_ONLY` | NOT_RUN | NOT_RUN | PASS |

ALT фактически11, а не первоначально планировавшаяся10.4. Все три среды —
WSL2, UID1000, kernel `5.15.167.4-microsoft-standard-WSL2`, Node22.14.0.
У сред общий network namespace: native работы с CDP8080 выполнялись по очереди.
Xvfb использовал собственные display:131/:132/:133; чужие lock/socket не удалялись.

## Что подтверждено

Debian: оба сценария обычного `qa:r7:linux:lifecycle` выполнены через
project launcher с отдельной DBus-сессией и XDG runtime. Ошибка тела возникла
после проверки собственного документа и сохранилась после cleanup. Проверены
отсутствие owned PID, свободный CDP, завершение собственного Xvfb и очистка
private bus/AT-SPI scope/runtime. Внешняя длительность38.803с — один прогон,
не оценка ускорения. Четыре own AT-SPI проверки дали NOT_OBSERVED.

ALT: полный public route остановился до запуска Р‑7: `dbus-run-session`
не смог создать socket в `/run/dbus/users`. Также отсутствуют Git/Python3/xdpyinfo.
Глобальные каталоги и службы не изменялись. Отдельный проектный diagnostic
доказал два более узких сценария: собственный editor реально запущен,
CDP указывает на точные `own-success.pptx` и `own-body-error.pptx`, `doctype`
равен `presentation`; intentional error выброшена только после этих проверок.
Оба owned процесса и Xvfb завершены, CDP освобождён. Прежний общий CEF/Xvfb
сбой на этом свежем ALT запуске не воспроизведён. Этот PASS не распространяется
на private DBus, notice/OS UI readiness и весь public профиль: они NOT_RUN.

RED OS: собственный editor запущен на собственном Xvfb, но `/json`
не ответил за20с. Проверка success не достигла собственного CDP; следующий
body-error обоснованно не запускался. Вердикт — TEST_ENV_GAP, оба case NOT_RUN,
cleanup собственного Р‑7/Xvfb/CDP — PASS. Ранее сохранённый diagnostic также
не получил CDP; в его логе есть `libEGL ... /dev/dri/card0: Permission denied`.
Это наблюдение, а не доказанная причина отсутствия CDP. Чистый package check
нашёл уже существующие product requires `liberation-narrow-fonts` и
`libgstlibav.so()(64bit)`; причинная связь со startup не доказана.
Отсутствуют Git/dbus-run-session/xdpyinfo. Права устройств, пакеты и службы
не менялись. Это не доказанный баг Slider Diagram.

Ни в одном из этих запусков не выполнено реальное нажатие OK регистрации
или «Пропустить эту версию»: ACK/SKIP — NOT_RUN/NOT_OBSERVED. Разрешение
пользователя не подменяет наблюдение диалога. Узкий ALT/REDOS diagnostic
не использует notice helper и не нажимает неизвестные окна.

## Повторяемые команды

Обычный Debian маршрут из отдельного Linux checkout:

```sh
SLIDER_R7_LINUX_EXECUTABLE=/opt/r7-office/desktopeditors/DesktopEditors \
SLIDER_R7_LINUX_DISPLAY=:131 SLIDER_R7_LINUX_DEBUG_PORT=8080 \
npm run qa:r7:linux:lifecycle
```

Ограниченный диагностический маршрут ALT/REDOS, без квалификации DBus/notice:

```sh
SLIDER_R7_LINUX_EXECUTABLE=/opt/r7-office/desktopeditors/DesktopEditors \
SLIDER_R7_LINUX_DISPLAY=:132 SLIDER_R7_LINUX_DEBUG_PORT=8080 \
npx tsx scripts/linux/diagnose-host-startup.ts --allow-native
# Для RED OS отдельный свободный display :133; общий порт требует очередности.
```

Скрипт требует явный `--allow-native`, Linux и non-root. Он переиспользует
общие application lock/family lease и существующие owned-session/Xvfb helpers.
Коды завершения:0 — два PASS и успешная очистка;2 — GAP при успешной очистке;
1 — cleanup failure. Сценарии зависимы и выполняются последовательно;
если первый не достиг CDP, второй не выдаётся за выполненный.

Фактическая qualification использовала mounted Windows source/JS dependencies
и отдельный существующий guest loader tsx4.22.4, ws8.21.1. Это не clean Linux
`npm ci`; в обычном применении нужны отдельные Linux checkout/node_modules.
Windows node_modules из гостя не изменялись. Native Mac здесь NOT_RUN.

## Evidence и проверки фреймворка

Общий корень: `artifacts/linux-three-lifecycle-20261029/`.

- `context-gate.json`: Graphify ensure READY, source SHA
  `b7bf178e77c7276a74b8012d272e92fe19974d99`, dirty, content fingerprint;
  MCP недоступен (`tool-unavailable`), scoped source fallback выполнен до правок.
- `sd-debian12/lifecycle-5405a525-44b8-409e-a230-cf76d3b85b6b/qualification.json`:
  public2/2 PASS, source HEAD/dirty-state и семь SHA256; рядом command/launch receipt.
- `sd-alt11/startup-diagnostic-03f97bd9-539b-43e8-92b6-3ee220d4ad18/diagnostic.json`:
  limited2/2 PASS, точные PID/identity и ожидаемая ошибка.
- `sd-redos8/startup-diagnostic-5bdabd5c-baab-43ec-933a-6a9d09ca4a61/diagnostic.json`:
  fresh limited TEST_ENV_GAP, CDP startup NOT_RUN, cleanup PASS.
- `alt-dependency-plan-20261029.json`, `redos-dependency-plan-20261029.json`:
  read-only dry-run планы. Установок/скачиваний/refresh/изменений продукта —0.
- `final-summary.json`: версии, ссылки на raw receipts, source hashes,
  postflight и два Windows CLI negative controls без запуска native hosts.

Windows framework checks после добавления diagnostic: `npm run typecheck`
и scoped ESLint — PASS. Native-guard controls:2/2 PASS (без флага и с флагом
на Windows — отказ до native). Crapper:9 функций, maxCC14; dryer:0 candidates.
Первоначальные main21/editor18 разделены по допуску, CDP oracle и cleanup;
изменение не меняет алгоритм. После выделения функций окончательный CLI
повторён без source edits на ALT и REDOS: SHA256
`51b39bf6ec0b17f74a45244415b9193e65f18ffe4905e2d969568d16b49aecaa`
совпал до/после обоих запусков. ALT: actual exit0,2/2 PASS,16.930с; REDOS:
actual exit2, TEST_ENV_GAP/2 NOT_RUN,47.107с. Own cleanup и отдельный postflight
обоих запусков — PASS, процессов/8080 не осталось. Точные argv, длительности,
stdout/stderr/exit codes и primary receipts:
`final-cli-a50b78e6-0453-454e-b181-179488ee98ce/summary.json`. Старые receipts
сохранены как history в `final-summary.json` и в прежних каталогах.
Это один ограниченный прогон на среду, не сравнение скорости.
Сценарный unit coverage нового CLI отдельно
не измерялся; полный framework regression ведёт основной исполнитель.

Очистка Linux здесь — SIGTERM с проверкой `/proc` identity и при необходимости
SIGKILL, а не штатный Quit и не доказательство завершения всего дерева процессов.
В выполненных успешных случаях хватило TERM. После cleanup в raw receipts
не осталось собственных R‑7/Xvfb/CDP. Отдельный postflight транспорта хранится
в summary и не меняет границы native receipts.

## Следующие шаги

1. Согласовать отдельную подготовку ALT/REDOS по сохранённым dry-run планам;
   не применять широкий REDOS Git-план автоматически (RPM/SELinux/OpenSSH).
2. Для REDOS отдельно устранить подтверждённые зависимости среды и исследовать
   CDP/EGL с собственным editor. Не выдавать возможную причину за установленную.
3. После подготовки повторить обычный private-DBus public lifecycle на ALT/REDOS,
   отдельно квалифицировать реальные OK/SKIP при появлении известных окон.
4. Выполнить clean Linux checkout/npm ci и затем продуктовый регресс;
   текущие lifecycle PASS не заменяют его.
