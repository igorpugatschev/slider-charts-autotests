# 28812: внедрённые шрифты Р‑7

Пользователь 06.10.2026 подтвердил обязательность функционала в Р‑7.
Полный EOT FontAwesome 4.7.0 помещён в PPTX с embeddedFontLst/regular/relation,
embedTrueTypeFonts=1 и saveSubsetFonts=0. Размер и flags проверяются; TTF
загружается независимым FontFace.load без добавления в document.fonts/Windows.
Контрольный системный список не содержит FontAwesome.

Пять техник: EP нет/полный/duplicate/broken EOT; домен XML/bytes×host font list×bar;
BVA 0/1/2 entries; positive полный font/старый список; negative повреждённый
font/дубликат. Runtime valid XML: 2 PASS, 2 FAIL, full и duplicate не дают
семейство в списке редактора (260 fonts). Source R7FontService и SelectFontFamily
подтверждают, что этот список используется UI. Применение/table/restart и
несколько различных styles/families остаются NOT_RUN. Product verdict FAIL,
не полный coverage verdict. BUG-R7-FONT-001 подробно записан в control-plane.
Ранний run с дублированным XML-атрибутом исключён из product evidence.

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/embedded-font-release.spec.ts --workers=1
```

[Fixture и лицензия шрифта](../../data/common/fonts/README.md).
