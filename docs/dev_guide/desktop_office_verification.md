# Проверка Desktop/Office слоя

## Назначение

Этот документ описывает будущий Windows-only слой проверки PowerPoint/Excel add-ins. До появления runner он является manual/automation design spec.

## Текущее состояние автоматизации

Desktop/Office слой подключен как controlled skip:

```powershell
npm run test:desktop
```

По умолчанию тесты пропускаются с причиной:

```text
SKIP(reason: SLIDER_OFFICE_RUNNER_ENABLED is not true; Windows/Office runner is not confirmed)
```

Для включения слоя runner должен явно задать:

```powershell
$env:SLIDER_OFFICE_RUNNER_ENABLED = "true"
```

До выбора driver включать переменную нельзя: тест специально падает после снятия skip, чтобы не создать ложный PASS.

## Требования к стенду

- Windows 11.
- Microsoft Office PowerPoint и Excel.
- WebView2 Runtime.
- .NET Framework 4.8.
- Установленная сборка Slider Diagram add-in.
- Возможность чистой установки/удаления или rollback snapshot.

## Кандидаты driver

| Driver | Первое применение | Ограничение |
|---|---|---|
| COM automation | launch/open/save smoke через Office object model | не покрывает Ribbon/WebView2 UI полностью |
| FlaUI | Windows UI automation для окон Office/WebView2 | нужны стабильные selectors/window handles |
| WinAppDriver | UI automation стандартного Windows runner | тяжелее setup и сопровождение |
| PowerShell/.NET harness | build/launch smoke и process control | ограниченное UI покрытие |

Выбор driver оформляется отдельным ADR после подтверждения доступного Windows/Office runner.

## Smoke сценарии

### DO-001: PowerPoint add-in visible

- Открыть PowerPoint.
- Проверить, что add-in загружен и не показывает startup error.
- Artifact: screenshot ribbon/add-in state, Office version.

### DO-002: Open chart editor

- Создать пустой slide.
- Вызвать chart editor.
- Проверить WebView2 window loaded.
- Artifact: screenshot, host/editor logs.

### DO-003: Save minimal chart

- Вставить минимальный chart.
- Проверить, что на slide появился shape/image/data.
- Artifact: screenshot before/after, saved presentation fixture.

### DO-004: Excel linked data

- Создать workbook с deterministic range.
- Создать chart из range.
- Изменить range и обновить chart.
- Проверить статус и image/data update.

## Cleanup

- Закрыть Office processes.
- Удалить временные pptx/xlsx.
- Проверить, что product source repos не изменились.
- Для installer tests выполнить rollback/uninstall.
