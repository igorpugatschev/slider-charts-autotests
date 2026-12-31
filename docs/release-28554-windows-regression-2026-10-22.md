# Регрессия релиза 28554 на Windows: payload и слои проверки

22.10.2026. Windows10.0.26220, Node22.22.0, Playwright1.61.0. Р‑7 Office
`Editors-2025.4.1` (`C:\Program Files\R7-Office\Editors-2025.4.1`), установленный
плагин Slider Diagram `12.0.0-rc.3`, MS Office add-in установлен в
`C:\Program Files\Slider\Slider Diagram\Source`.

## Пакеты релиза из карточки 28554

Пакеты прочитаны из сообщений карточки (`1045488` — windows ms, `1045490` —
windows r7); локальные копии в `Downloads` сверены по SHA256.

| Пакет | SHA256 | Локальная копия | Статус |
| --- | --- | --- | --- |
| `SliderDiagram_R7 (1).msi` | `6dd4f92d968ab942bc8331536d083e09f7b325fdcb8e8bfd368dce13d75ce0a3` | `SliderDiagram_R7 (1) (1).msi` — тот же SHA | совпадает с карточкой |
| `Setup_SliderMS_x64 (3).exe` | `caf0df6e8887f63146413f0521c984576e2c1ee2f3cd718f5adb3e1605c217a2` | `Setup_SliderMS_x64 (3).exe` — тот же SHA | совпадает с карточкой |
| `Setup_SliderMS_x86 (3).exe` | `d9f4e6b3abaedf2273531a96876c6578d23f037e94215fbe1eead4b236dd1484` | не копировался | не сверялся |
| `Setup_SliderR7 (4).exe` | `51eb6c1d485dda1d53acc7245e0115ac8247754d037d0b26b5fa17455c7f88af` | локальная копия `Setup_SliderR7 (1).exe` имеет другой SHA | не сверялся |

## Идентичность установленного payload плагина Р‑7

Установлен: `C:\Users\qa\AppData\Local\R7-Office\Editors\data\sdkjs-plugins\{CBDE4269-B6EB-4EDE-82F4-0DC75A77D64E}`.

- версия `12.0.0-rc.3`, 203 файла, digest манифеста
  `4baa4400a264aca8cc9e37ea8f1886c6966f607b35ec94acc2e57e4980a79ece`;
- распаковка официального MSI (`msiexec /a` в отдельный каталог) даёт
  `plugin/` из 203 файлов с тем же digest;
- сравнение установленного payload с распакованным пакетом: **203/203 совпадение,
  missing 0, different 0, extra 0**.

Команда (повторяема):

```powershell
npm run qa:release:payload -- --package <распакованный plugin из MSI> --out artifacts\release-28554\payload.json
```

Скрипт `scripts/release-payload-identity.ts` печатает и сохраняет receipt с
версией, числом файлов, digest манифеста и списками missing/different/extra;
код возврата 1 при расхождении. Ограничение: сравниваются только файлы payload
плагина — сертификаты, служба, лицензия и связь payload→source commit не
аттестуются.

## Framework self-check

- unit: 1189 PASS / 5 SKIP / 0 FAIL (1.5 мин), lint и typecheck — exit 0;
- отдельный дефект verifier'а (ложный `MAC_EVIDENCE_FILE_STALE_OR_FUTURE` на
  Windows) исправлен: Windows пишет mtime по системному таймеру с шагом
  ~15.6 мс, допуск свежести расширен до 1 с одинаково для обеих платформ.

## Native слой Р‑7

Отдельный запуск: `npm test -- --suite product --platform windows --native
--host r7-presentations --layer ui --workers 1` c `SLIDER_R7_RUNNER_ENABLED=true`.

По ходу устранены два блокера harness:

1. Р‑7 при старте восстанавливает прежние несохранённые документы
   (`data\recover\DE_*`), из-за чего в CDP появлялось несколько окон
   презентации и выбор цели становился неоднозначным
   («Найдено несколько окон презентации»). `launchNewPresentation()` теперь
   создаёт пустую презентацию-файл с уникальным именем и открывает её, поэтому
   цель выбирается по имени файла.
2. Р‑7 переподнимает процесс редактора при открытии документа, поэтому владелец
   отладочного порта меняется после подключения CDP. Смена владельца
   принимается только если новый владелец — процесс Р‑7, порождённый нами
   (цепочка `ParentProcessId` до подтверждённого owner или до launcher, глубина
   ≤ 8); чужой процесс отклоняется как раньше.
3. Оставшиеся процессы Р‑7 от прерванных прогонов блокировали запуск
   (`R7_PROCESS_CONFLICT`). Перед прогоном проверяется отсутствие чужих
   процессов; завершённые прогоны закрывают свои процессы.

Итог прогона: **16 PASS / 3 SKIP / 1 известный дефект**, 5.5 мин.

- 16 сценариев слоя ui для host r7-presentations прошли на установленном payload
  12.0.0-rc.3: создание bar, меню стилей, eyedropper (7), миграция/конвертер (2),
  smoke открытия редактора, отказ привязки без открытой таблицы, диагностика роли
  лицензии.
- 1 сценарий — заранее помеченный дефект (bar-formula-language-matrix,
  test.fail(defects.length > 0)): oracle «формулы должны вычисляться и сохраняться»
  не выполнен, то есть известный продуктовый дефект формул воспроизведён; новый
  дефект не обнаружен.
- 3 SKIP (не PASS): bar-license-expiry (нужна ENTERPRISE-лицензия),
  bar-rounded-percent-regression (нужен визуальный baseline старой версии),
  cf-four-host-release (нужна конфигурация четырёх хостов с MS Excel).
- Runner возвращает FAIL: SKIP и помеченный дефект не равны PASS, проверка выполнения
  требует passed для каждого результата.

Первые прогоны до исправлений harness были BLOCKED: PORT_OWNER_UNKNOWN: owner
changed after CDP connect и R7_PROCESS_CONFLICT от оставшихся процессов Р‑7.
Продуктовых дефектов эти блокеры не доказывали.


## MS Office

Установленная MS payload (`C:\Program Files\Slider\Slider Diagram`, 217 файлов,
`server.exe` 20.19.4) **не сверена** с пакетом `Setup_SliderMS_x64 (3).exe`:
EXE-установщик не распаковывается без 7-Zip, а установка меняет машину и
требует отдельного решения. Слой MS Office в этом прогоне — NOT_RUN.
