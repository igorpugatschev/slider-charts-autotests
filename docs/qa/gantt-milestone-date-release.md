# 28304: дата вехи Ганта

Контракт карточки: hide/show через меню маркера, hide через меню даты;
новая веха наследует настройки последней изменённой. Fixtures подготовлены
публичным API, действия выполняются native CDP mouse/ESC по фактическому DOM.
Oracle: скрытие меняет только видимость даты; соседняя веха и дата не меняются;
defaults применяются новой вехе; OLE/PPTX сохраняют состояние после restart.

EP видимая/скрытая и два меню; домен route×1/2 milestones×defaults×restart;
BVA 0 действий/1/2 вехи; positive hide/show/inheritance/persistence;
negative ESC без выбора сохраняет состояние, соседняя веха не изменяется.
Первый run 4/4 PASS. Cursor creation/color-rule side fixes не покрыты этим API
fixture и остаются отдельным residual charter. Полный task verdict ещё открыт.

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/gantt-milestone-date-release.spec.ts --workers=1
```
