# ENTERPRISE runtime evidence — 24.08.2026

Статус: `RUNTIME PASS / VISUAL APPROVED`.

Текущая дневная лицензия была активирована ранее в этот же день. Новый ключ в
этом цикле не читался и не использовался. После внедрения global application
lock и process census выполнено:

- read-only role probe: `ENTERPRISE`, raw role `Business`, activation/deactivation
  не вызывались;
- полный stacked-bar regression deck: `1/1 PASS`, save/reopen выполнены;
- три ENTERPRISE visual-сценария дошли до PNG до и после restart; единственная
  причина FAIL — отсутствующий утверждённый baseline;
- transition `ENTERPRISE → restart → ENTERPRISE → deactivate → FREE → restart
  → FREE`: `1/1 PASS`;
- после cleanup процессов Р-7 и lock-файлов нет.

Шесть PNG сохранены в review-наборе:
`docs/qa/visual-candidates/enterprise/1787560945816/manifest.json`.
25.08.2026 пользователь проекта явно утвердил набор; manifest содержит
`APPROVED`, reviewer и время решения. Все SHA-256 совпали, а шесть изображений
побайтово идентичны соответствующим утверждённым FREE-baseline. Критерий
`visual` правил `BAR-A143..BAR-A145` переведён в `PASS`.

Evidence не содержит ключей, request payload или персональных данных.
