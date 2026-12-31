export function relativeShares(values: readonly number[]): readonly number[] {
  if (values.length === 0 || values.some(value => !Number.isFinite(value) || value < 0)) {
    throw new Error("Сравнение геометрии требует непустые конечные неотрицательные значения.");
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total === 0) throw new Error("Нулевой стек не имеет определённых относительных долей.");
  return values.map(value => value / total * 100);
}

export function assertSameRelativeGeometry(left: readonly number[], right: readonly number[], tolerance = 1e-9): void {
  const a = relativeShares(left);
  const b = relativeShares(right);
  if (a.length !== b.length || a.some((value, index) => Math.abs(value - b[index]!) > tolerance)) {
    throw new Error("Масштабно эквивалентные stacks должны иметь одинаковые доли.");
  }
}

export function relativePixelShares(lengths: readonly number[]): readonly number[] {
  if (lengths.length === 0 || lengths.some(length => !Number.isFinite(length) || length <= 0)) {
    throw new Error("Геометрия stack должна содержать положительные конечные размеры сегментов.");
  }
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return lengths.map(length => length / total * 100);
}

export function assertRenderedPercentGeometry(
  pixelLengths: readonly number[],
  sourceValues: readonly number[],
  tolerancePercentagePoints = 1
): void {
  const actual = relativePixelShares(pixelLengths);
  const expected = relativeShares(sourceValues);
  if (actual.length !== expected.length || actual.some((value, index) =>
    Math.abs(value - expected[index]!) > tolerancePercentagePoints
  )) {
    throw new Error(
      `Отрисованные доли ${JSON.stringify(actual)} не соответствуют входным ${JSON.stringify(expected)}.`
    );
  }
}

export function assertEquivalentRenderedGeometry(
  leftPixelLengths: readonly number[],
  rightPixelLengths: readonly number[],
  tolerancePercentagePoints = 1
): void {
  const left = relativePixelShares(leftPixelLengths);
  const right = relativePixelShares(rightPixelLengths);
  if (left.length !== right.length || left.some((value, index) =>
    Math.abs(value - right[index]!) > tolerancePercentagePoints
  )) {
    throw new Error(
      `Масштабно эквивалентные данные изменили геометрию: ${JSON.stringify(left)} / ${JSON.stringify(right)}.`
    );
  }
}

export interface SignedPercentSegment {
  sourceDatasetIndex: number | null;
  value: number | null;
  dataBounds: readonly number[] | null;
  pixelLength: number;
  isEmpty: boolean;
}

export function assertSignedPercentSegments(
  segments: readonly SignedPercentSegment[],
  expectedValues: readonly number[],
  tolerance = 1e-9
): void {
  const ordered = [...segments]
    .filter(segment => segment.sourceDatasetIndex !== null)
    .sort((left, right) => left.sourceDatasetIndex! - right.sourceDatasetIndex!);
  if (ordered.length !== expectedValues.length) {
    throw new Error(`Ожидалось ${expectedValues.length} сегмента, получено ${ordered.length}.`);
  }
  for (const [index, expected] of expectedValues.entries()) {
    const actual = ordered[index]!;
    if (actual.value === null || Math.abs(actual.value - expected) > tolerance) {
      throw new Error(`Сегмент ${index + 1}: ожидалось значение ${expected}, получено ${actual.value}.`);
    }
    const bounds = actual.dataBounds;
    if (!bounds || bounds.length !== 2) {
      throw new Error(`Сегмент ${index + 1}: границы столбца недоступны.`);
    }
    const lower = Math.min(bounds[0]!, bounds[1]!);
    const upper = Math.max(bounds[0]!, bounds[1]!);
    if (expected > 0 && !(lower >= -tolerance && upper > tolerance && actual.pixelLength > 0)) {
      throw new Error(`Положительный сегмент ${index + 1} должен располагаться выше нуля.`);
    }
    if (expected < 0 && !(lower < -tolerance && upper <= tolerance && actual.pixelLength > 0)) {
      throw new Error(`Отрицательный сегмент ${index + 1} должен располагаться ниже нуля.`);
    }
    if (expected === 0 && !(Math.abs(lower) <= tolerance && Math.abs(upper) <= tolerance &&
      actual.isEmpty)) {
      throw new Error(`Нулевой сегмент ${index + 1} не должен иметь видимой высоты.`);
    }
  }
}

export function assertPercentStackOrder(
  segments: readonly SignedPercentSegment[],
  expectedValues: readonly number[],
  tolerance = 1e-9
): void {
  const bySource = [...segments]
    .filter(segment => segment.sourceDatasetIndex !== null)
    .sort((left, right) => left.sourceDatasetIndex! - right.sourceDatasetIndex!);
  const boundsFor = (index: number): [number, number] => {
    const bounds = bySource[index]?.dataBounds;
    if (!bounds || bounds.length !== 2) {
      throw new Error(`Сегмент ${index + 1}: границы накопления недоступны.`);
    }
    return [Math.min(...bounds), Math.max(...bounds)];
  };
  const positiveIndexes = expectedValues.flatMap((value, index) => value > 0 ? [index] : []);
  const negativeIndexes = expectedValues.flatMap((value, index) => value < 0 ? [index] : []);
  const zeroIndexes = expectedValues.flatMap((value, index) => value === 0 ? [index] : []);

  let positiveBoundary = expectedValues.filter(value => value > 0)
    .reduce((sum, value) => sum + value, 0);
  for (const index of positiveIndexes) {
    const [lower, upper] = boundsFor(index);
    if (Math.abs(upper - positiveBoundary) > tolerance) {
      throw new Error(`Положительный сегмент ${index + 1} разрывает верхнюю границу стека.`);
    }
    positiveBoundary = lower;
  }
  if (Math.abs(positiveBoundary) > tolerance) {
    throw new Error("Положительная часть стека не заканчивается на нуле.");
  }

  for (const index of zeroIndexes) {
    const [lower, upper] = boundsFor(index);
    if (Math.abs(lower) > tolerance || Math.abs(upper) > tolerance) {
      throw new Error(`Нулевой сегмент ${index + 1} должен находиться на границе нуля.`);
    }
  }

  let negativeBoundary = 0;
  for (const index of negativeIndexes) {
    const [lower, upper] = boundsFor(index);
    if (Math.abs(upper - negativeBoundary) > tolerance) {
      throw new Error(`Отрицательный сегмент ${index + 1} разрывает нижнюю границу стека.`);
    }
    negativeBoundary = lower;
  }
}

export function expectedVisibleNumericIndexes(
  values: readonly (string | number | null)[]
): readonly number[] {
  return values.flatMap((value, index) =>
    typeof value === "number" && Number.isFinite(value) && value !== 0 ? [index] : []
  );
}

export function assertOnlyNumericCellsFormVisibleSegments(
  actualSourceIndexes: readonly number[],
  sourceValues: readonly (string | number | null)[]
): void {
  const expected = expectedVisibleNumericIndexes(sourceValues);
  const actual = [...actualSourceIndexes].sort((left, right) => left - right);
  if (actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) {
    throw new Error(
      `Видимые сегменты ${JSON.stringify(actual)} не соответствуют числовым ячейкам ${JSON.stringify(expected)}.`
    );
  }
}

export function valuesForStatedPercentTotal(
  percentagePoints: readonly number[],
  statedTotal: number
): readonly number[] {
  if (!Number.isFinite(statedTotal) || statedTotal < 0) {
    throw new Error("Значение строки 100%= должно быть конечным неотрицательным числом.");
  }
  if (percentagePoints.some(value => !Number.isFinite(value))) {
    throw new Error("Процентные точки должны быть конечными числами.");
  }
  return percentagePoints.map(value => value * statedTotal / 100);
}

export function assertValuesForStatedPercentTotal(
  actualValues: readonly number[],
  percentagePoints: readonly number[],
  statedTotal: number,
  tolerance = 1e-9
): void {
  const expected = valuesForStatedPercentTotal(percentagePoints, statedTotal);
  if (actualValues.length !== expected.length || actualValues.some((value, index) =>
    Math.abs(value - expected[index]!) > tolerance
  )) {
    throw new Error(
      `При 100%=${statedTotal} ожидались значения ${JSON.stringify(expected)}, получены ${JSON.stringify(actualValues)}.`
    );
  }
}

export function assertVisiblePercentTicks(labels: readonly string[]): void {
  const visible = labels.map(label => label.trim()).filter(Boolean);
  if (visible.length < 2) {
    throw new Error("Для проверки процентной шкалы нужны минимум две видимые подписи.");
  }
  const withoutSuffix = visible.filter(label => !label.endsWith("%"));
  if (withoutSuffix.length > 0) {
    throw new Error(
      `У видимых значений процентной шкалы отсутствует знак %: ${JSON.stringify(withoutSuffix)}.`
    );
  }
}

export function assertPercentGlyphPixels(
  probes: readonly Readonly<{ label: string; foregroundPixels: number; totalPixels: number }>[]
): void {
  if (probes.length < 2) {
    throw new Error("Для проверки внешнего вида нужны минимум два знака %.");
  }
  const invisible = probes.filter(probe =>
    !probe.label.endsWith("%") || probe.totalPixels <= 0 || probe.foregroundPixels < 2
  );
  if (invisible.length > 0) {
    throw new Error(
      `Знак % не подтверждён пикселями в подписях: ${JSON.stringify(invisible)}.`
    );
  }
}

export function assertDefaultPercentAndTotalLabels(state: Readonly<{
  resolvedLabels: readonly Readonly<{
    datasetIndex: number;
    dataIndex: number;
    isSystem: boolean;
    typeId: number | null;
    displayLines: readonly string[];
  }>[];
  visibleLabels: readonly Readonly<{
    datasetIndex: number;
    dataIndex: number;
    text: string;
    visible: boolean;
  }>[];
}>): void {
  const segments = state.resolvedLabels.filter(label => !label.isSystem);
  const totals = state.resolvedLabels.filter(label => label.isSystem);
  if (segments.length < 2 || segments.some(label => label.typeId !== 1)) {
    throw new Error("Подписи сегментов должны использовать процентный тип по умолчанию.");
  }
  if (totals.length !== 1 || totals[0]?.typeId !== 0) {
    throw new Error("Итоговая подпись должна использовать абсолютный тип по умолчанию.");
  }
  const visibleByKey = new Map(state.visibleLabels
    .filter(label => label.visible)
    .map(label => [`${label.datasetIndex}:${label.dataIndex}`, label.text]));
  for (const label of segments) {
    const text = visibleByKey.get(`${label.datasetIndex}:${label.dataIndex}`) ?? "";
    if (!text.includes("%")) {
      throw new Error(`У видимой подписи сегмента отсутствует знак %: ${text}`);
    }
  }
  const total = totals[0]!;
  const totalText = visibleByKey.get(`${total.datasetIndex}:${total.dataIndex}`) ?? "";
  if (!totalText || totalText.includes("%")) {
    throw new Error(`Итоговая подпись должна быть видимым абсолютным значением: ${totalText}`);
  }
}

export function assertPercentDiffArrowLabels(state: Readonly<{
  arrows: readonly Readonly<{
    id: string | null;
    content: readonly string[];
    visible: boolean;
    labelArea: number;
  }>[];
}>): void {
  if (state.arrows.length < 2) {
    throw new Error("Для проверки нужны горизонтальная и вертикальная стрелки сравнения.");
  }
  const invalid = state.arrows.filter(arrow =>
    !arrow.visible || arrow.content.length === 0 ||
    !arrow.content.some(line => line.includes("%")) || arrow.labelArea <= 0
  );
  if (invalid.length > 0) {
    throw new Error(`Процентные подписи стрелок сравнения не отрисованы: ${JSON.stringify(invalid)}.`);
  }
}
