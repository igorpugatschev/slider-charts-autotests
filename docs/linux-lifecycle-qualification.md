# Квалификация Linux lifecycle

`npm run qa:r7:linux:lifecycle` запускает только два сценария жизненного цикла
на собственных пустых PPTX: успешный body и ожидаемая ошибка body. Создание
диаграмм и продуктовый регресс этой командой не выполняются.

Требуются Linux, Node.js22/npm, собственные зависимости Linux checkout, Git,
Р‑7, Xvfb, xdpyinfo, ss, bash, curl, dbus-run-session, Python3 и libatspi. Раннер исполняется обычным пользователем. Git нужен для HEAD,
dirty-state и ограниченного source receipt; дополнительно сохраняются SHA256
семи файлов сценария, адаптеров и общей политики. Отсутствующие зависимости дают NOT_RUN, а не PASS.

Для Debian при отдельно разрешённой установке **только Git**:

```sh
bash scripts/linux/setup-runner-dependencies.sh --dry-run
sudo bash scripts/linux/setup-runner-dependencies.sh --apply
```

Скрипт допускает новые пакеты только из набора git, git-man, liberror-perl.
Он проверяет apt simulation, скачивает deb через `--download-only` с
`--no-upgrade --no-remove --no-install-recommends`, а затем вызывает
`dpkg --no-triggers --unpack/--configure` только для фактического `Inst` набора:
уже установленный dependency не переустанавливается. Посторонние незавершённые
пакеты не конфигурируются; состояния и версии всех non-Git пакетов до/после,
deb versions и SHA256 сохраняются в evidence. Другой состав dependencies
даёт NOT_RUN. Скрипт не вызывает update, upgrade, product installers или другие
package managers. При уже доступном Git установка пропускается.

При отсутствии сети гостя разрешённый Git-набор можно скачать через другой
обычный терминал с сетью, например на Windows:

```sh
npx tsx scripts/linux/download-git-dependencies.ts --wsl MyDebian --output artifacts/git-download
```

`MyDebian` заменяется существующим именем WSL. Helper читает apt metadata
гостя, скачивает три разрешённых deb только с `https://deb.debian.org/debian/`,
проверяет размер/SHA256, запрещает redirects, foreign package/version/path.
Для apply задаётся `SLIDER_GIT_DEB_DIR` с проверенными deb; его состав обязан
точно совпадать с `Inst` из dry-run. Если dependency уже установлен, его deb
в apply-каталог не включается. Installer повторно сверяет все versions/SHA256
с apt metadata. Эта процедура не меняет сеть гостя или продуктовые пакеты.

Безопасные controls installer (apt/dpkg полностью заменены stubs):

```sh
sudo bash scripts/linux/setup-runner-dependencies.controls.sh
```

Системные пакетные команды в controls не исполняются. Проверяются dry-run,
два новых пакета при уже установленном dependency, отсутствие необязательных
пакетов, foreign plan, неполный набор deb и изменённый hash.

Штатные команды из корня Linux checkout используют проектный launcher:

```sh
npm ci
npm run qa:r7:linux:lifecycle
# Отдельный продуктовый профиль, в этой lifecycle-квалификации не выполнялся:
# npm run test:r7:linux
```

Launcher `scripts/linux/run-with-accessibility.ts` допускает только профили
`lifecycle` и `types`. Он создаёт отдельную DBus-сессию и OS-local
XDG runtime с правами0700, задаёт `QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1`
только дочернему процессу и не переносит унаследованные DBUS/AT_SPI addresses.
После job он проверяет отсутствие или адресно очищает только свои AT-SPI
службы по UID/path/start/runtime/display/private bus и удаляет свой runtime.
Ошибка этой очистки не превращается в PASS; чужие службы не завершаются.

Не следует запускать lifecycle-скрипт напрямую в обход launcher: ранний
такой запуск дал TESTABILITY_GAP, поскольку own приложение не было доступно
в AT-SPI. Пример с явными параметрами стенда:

```sh
SLIDER_R7_LINUX_EXECUTABLE=/usr/bin/r7-office-desktopeditors \
SLIDER_R7_LINUX_DISPLAY=:119 \
SLIDER_R7_LINUX_DEBUG_PORT=8080 \
npm run qa:r7:linux:lifecycle
```

На проверенном Р‑7 2026.3.1-3617 CDP квалифицирован на8080; попытка8189
не получила /json. Поддержка произвольного порта хостом не доказана. В WSL
Windows default8080 и Linux8080 требуют очередности, если listener гостя
проецируется на Windows через localhost forwarding.

Пути evidence переопределяются через `SLIDER_LINUX_WORKSPACE`; общий application
lock использует стабильный `SLIDER_R7_ARTIFACT_ROOT` (по умолчанию
`tmpdir()/slider-diagram-linux/application` своей ОС), а не UUID-каталог прогона
или Windows checkout. Смешанные **Linux** entrypoints должны явно разделять
этот корень. Windows drive/UNC и WSL `/mnt/<drive>/` overrides отклоняются:
PID другой ОС нельзя считать stale. Family lease дополнительно защищает Linux-раннеры и сохраняет
quarantine при cleanup FAIL. Чужие locks и процессы не удаляются.

Раннер требует свободные CDP port и Xvfb display. Он создаёт отдельный Xvfb,
сохраняет его PID и `/proc` identity до любого следующего async шага, а после
сценариев завершает только этот процесс. Неизвестная identity означает cleanup
FAIL; посылать сигнал такому PID запрещено. Уже существующий display не
заимствуется, lock/socket не удаляются. Дистрибутив и службы не выключаются.

Очистка Р‑7 в Linux backend — SIGTERM с ограниченным ожиданием, при необходимости
SIGKILL после повторной проверки exe/start ticks. Это проверка завершения
**owned PID**, а не штатного Quit или всего дерева процессов. Оба режима должны
закрыть CDP и подтвердить отсутствие собственного PID, CDP listener и процессов
Р‑7, видимых текущему backend. Чужой PID не завершается.

Известное предупреждение регистрации читается по общему
`configs/known-ui-notices.json`. Linux adapter проверяет `/proc` PID/exe/start
ticks, display и AT-SPI tree; разрешена только одна соответствующая policy
кнопка. Неизвестные окна не закрываются. AT-SPI недоступен — отдельный
TESTABILITY_GAP; неизвестный исход действия автоматически не повторяется.
Статус notice отделён от квалификации завершения процесса.

`qualification.json` и `xvfb.log` сохраняются в уникальном каталоге evidence.
PASS требует обоих выполненных сценариев и успешной очистки Р‑7 и Xvfb.
Типичные NOT_RUN: другая ОС/root, отсутствующие Git/host/dependencies, чужой
процесс Р‑7, занятый порт или существующий Xvfb lock/socket. Запуск сервера,
создание пустого файла и успешный preflight отдельно не считаются PASS.


## Подтверждённый результат29.10.2026

Обычный проектный private DBus launcher: **2/2 PASS**, success и ожидаемая
ошибка body; cleanup Р‑7, своего Xvfb, DBus/AT-SPI scope и XDG runtime — PASS.
Среда: Debian12/WSL2, ядро5.15.167.4, UID1000, Node22.14.0, Р‑7
2026.3.1-3617, Slider Diagram12.0.0, CDP8080 и собственный display:122.

Evidence (ignored artifacts текущего стенда):

- `artifacts/portable-native-linux-normal-a11y/lifecycle-6a987ba6-26e8-4c6a-94d2-3640b930a851/qualification.json`: оба сценария выполнены,
  PID отсутствуют после cleanup, порт свободен, сохранены HEAD/dirty-state
  и семь SHA256 сценария/адаптеров/политики;
- `artifacts/linux-accessibility/scope-3f1815ac-2e46-413f-bb94-be1c2aaf4a8d.json`:
  child exit0 без truncation/timeout/abort, serviceCleanup=true, runtimeRemoved=true.

Во всех четырёх startup/cleanup проверках прочитано собственное AT-SPI tree,
известное предупреждение **NOT_OBSERVED**. Startup ожидал готовности дерева;
пустой или недоступный transport не выдавался за отсутствие предупреждения.
Реальное нажатие OK регистрации — **NOT_RUN**: предупреждение в этом прогоне
не появилось. Положительные и отрицательные synthetic controls политики не
заменяют эту нативную проверку действия.

Измеренный маршрут использовал исходники и JS dependencies из Windows
checkout через mount и отдельный существующий Linux loader tsx4.22.4;
ws8.21.1, Node22.14.0. Это **не** проверка чистого Linux `npm ci`. В обычном
применении нужен отдельный Linux checkout и его Linux node_modules; нельзя
считать Windows native dependencies пригодными для Linux или выполнять
Linux `npm ci` поверх Windows node_modules. Локальный `CHARTS_TSX_IMPORT`
допускает явный override loader; agent preloads/execArgv не наследуются.

NOT_RUN остаются: чистая установка Linux dependencies, native macOS,
полный Linux продуктовый регресс в этом блоке, штатный Quit и доказательство
завершения всего дерева процессов. PASS относится только к описанному
owned-PID lifecycle; в фактическом прогоне для Р‑7 и Xvfb хватило SIGTERM.

Git bootstrap установлен отдельно: Git/git-man2.39.5 (Debian package
1:2.39.5-0+deb12u3), liberror-perl0.17029-2, без upgrade/removal продукта.
`artifacts/portable-native-linux/git-setup/` содержит проверенные deb metadata,
SHA256, persistent dpkg journal, текущие состояния и Bash stub controls5/5PASS.
Первоначальные полные package snapshots исчезли из guest /tmp и не были
воссозданы; состояния man-db/x11-apps до/после подтверждены stdout установки.
Текущий installer сохраняет snapshots в /var/tmp либо в явный
`SLIDER_GIT_SETUP_EVIDENCE`, поддерживает фактический Inst set и не
конфигурирует посторонние незавершённые пакеты.


## Три Linux-среды: свежая проверка29.10

[Матрица lifecycle Debian12, ALT11 и RED OS8.0.3](linux-three-lifecycle-2026-10-29.md):
Debian public2/2 PASS; ALT11 limited own-host/CDP2/2 PASS, public DBus/notice
NOT_RUN; REDOS own editor запущен, CDP не готов — оба case NOT_RUN,
TEST_ENV_GAP. Во всех завершённых native attempts cleanup собственного scope PASS.
Реальные ACK/SKIP и чистый Linux npm ci не объявляются PASS.
