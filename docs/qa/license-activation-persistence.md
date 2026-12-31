# Source-derived модель сохранения ENTERPRISE-активации

## Test basis

- SliderDiagram/R7 Presentations/Windows, «Гистограмма с накоплением»;
- `slider-charts-core` commit
  `efcc782178fbb90de094c9acf5e1edd657532248`;
- runtime evidence текущего payload:
  `artifacts/bar-license-session-activation-1787628537936.json`;
- подтверждённый пользовательский контракт: один принятый однодневный ключ
  должен сохранять ENTERPRISE до конца дня и использоваться для всей сессии.

## Алгоритм и зависимости

```text
UI activation
  → DemoLoginService.getUserInfo(credentialsType=key)
  → ServerKeyLoginService.getUserInfo(credentials)
  → /api/activation_key
  → setSavedUserInfo + setCredentials + setCredentialsType(key)
  → registry storage
  → новый процесс Р-7
  → DemoLoginService.getUserInfo(saved credentials type)
  → ServerKeyLoginService.getSavedUserInfo
  → ENTERPRISE до expiration date
```

Source evidence:

- `src/r7-specific/services/serverKeyLoginService.ts::getUserInfo` сохраняет
  разрешённый `UserInfo`, credentials и тип `key`;
- `src/r7-specific/services/loginServiceBase.ts::setSavedUserInfo` пишет
  `slider_userInfo` в storage;
- `src/r7-specific/services/demoLoginService.ts::getUserInfo` при следующем
  запуске выбирает сохранённый credentials type и только при отсутствии
  пригодного user info выполняет fallback в FREE;
- `src/r7-specific/plugins/main/plugin.ts::Asc.plugin.init` выполняет login
  до загрузки редактора диаграммы.

## Risk/state model

Главный риск — успешная серверная активация остаётся только внутрипроцессной.
Минимальный значимый переход:

```text
FREE → activate accepted → ENTERPRISE/no watermark
     → save → full process restart
     → ENTERPRISE/no watermark
```

Соседние классы:

- `invalid-key` остаётся FREE и не создаёт частично активированное состояние;
- неистёкшая принятая лицензия после restart остаётся ENTERPRISE;
- истёкшая лицензия после естественной временной границы становится FREE.

## Test design и oracle

Применены карточки `K-KULIKOV-STATE-SEQUENCE`,
`K-KANER-ERROR-RECOVERY`, `K-KANER-REPRODUCIBLE-DEFECT`,
`K-KANER-ORACLE-INDEPENDENT`, `K-TANG-E2E-USER-RESULT` и
`K-KHORIKOV-TEST-ISOLATION`; conflicts отсутствуют.

Primary layer — Windows E2E: риск пересекает серверную активацию, plugin
storage, завершение процесса и новый WebView. Независимый oracle — видимая
роль аккаунта и отсутствие FREE watermark в новом процессе в тот же день.
Storage keys и source branches используются только как supporting evidence.

Атомарное правило `BAR-A135` требует `runtime`, `persistence`, `restart` и
`role`. Ранние наблюдения 24.08.2026 не доказывали продуктовый дефект: global
license lock не исключал внешний процесс, а тест закрывал Р‑7 до подтверждения
записи PPTX. 25.08.2026 изолированный E2E с нулевым pre-launch census доказал
`FREE → activation → ENTERPRISE/no watermark → save OLE/PPTX → full restart →
ENTERPRISE/no watermark`. Видимое состояние диаграммы является primary oracle;
`slider_userInfo=Business` сохранён только как supporting evidence. Все четыре
obligations переведены в `PASS`.

Invalidated evidence: `artifacts/bar-license-session-activation-1787558527426.json`;
ключ и request payload в evidence отсутствуют.

С 24.08.2026 следующий ретест защищён двумя независимыми preconditions:

- `holdR7ApplicationRunLock` сериализует все сессии, запускаемые через
  `R7Application`, а не только лицензионные wrappers;
- `WindowsProcessBackend.runningR7Processes()` до запуска проверяет реальные
  `DesktopEditors.exe`/`editors.exe` PID и завершает тест с
  `R7_PROCESS_CONFLICT`, не закрывая чужой процесс и не расходуя ключ.

Проверка debug-port сохраняется как дополнительный seam. Для валидного evidence
нужны одновременно: нулевой process census до запуска, application lock на
всём переходе, подтверждённый FREE baseline и отсутствие постороннего PID.
Минимальный Windows launch smoke после изменения: `1/1 PASS`, cleanup — `0`
процессов, stale application lock отсутствует.
