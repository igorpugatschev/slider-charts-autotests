# Граничные Excel-форматы

Прогон `bar-xlsx-number-format-boundaries` прошёл на текущем плагине.
Проверены Accounting, Fraction, отрицательные значения в скобках,
четырёхсекционный формат с текстовой секцией и смешанная точность. Значения,
вид и форматы сохранились после повторного открытия OLE и полного перезапуска
Р‑7.

Evidence: `artifacts/bar-xlsx-format-boundaries-1790057715645.json`;
`status=passed`, `unsupported=[]`.
