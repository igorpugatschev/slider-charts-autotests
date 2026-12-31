import type { RoundingTarget } from "./column-chart-types.js";

export const ROUNDING_CORNERS = [
  "topLeft", "topRight", "bottomRight", "bottomLeft"
] as const;

export type RoundingCorner = typeof ROUNDING_CORNERS[number];
export type RoundingCornerRadii = Record<RoundingCorner, number>;

export interface RoundingExposedSides {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface RoundingGeometryElement {
  datasetIndex: number;
  elementIndex: number;
  isSystem?: boolean;
  isRoundingEligible?: boolean;
  columnKey?: string;
  width: number;
  height: number;
  cornerRadii: RoundingCornerRadii;
  exposedSides: RoundingExposedSides;
  roundLower?: boolean;
  roundUpper?: boolean;
  horizontal?: boolean;
  reversePixels?: boolean;
  isFirstCategory: boolean;
  isLastCategory: boolean;
}

export interface RoundingColumnLimit {
  columnKey: string;
  sharedMaxRadius: number;
  independentMaxRadius: number;
}

export const ROUNDING_DEPENDENCY_DATA: Array<
  Array<string | number | null>
> = [
  [null, "Верх 4 / низ 20", "Верх 4 / низ 70",
    "Верх 24 / низ 20", "Верх 24 / низ 70"],
  ["Нижний сегмент 1", 10, 35, 10, 35],
  ["Нижний сегмент 2", 10, 35, 10, 35],
  ["Верхний сегмент", 4, 4, 24, 24]
];

export function elementMaxRoundingRadius(
  element: Pick<RoundingGeometryElement, "width" | "height">
): number {
  return Math.min(Math.abs(element.width), Math.abs(element.height)) / 2;
}

export function applicableRoundingCorners(
  element: RoundingGeometryElement,
  target: RoundingTarget
): RoundingCorner[] {
  if (element.isRoundingEligible === false) return [];
  if (target === "element") return [...ROUNDING_CORNERS];
  if (!(element.roundLower || element.roundUpper)) return [];
  if (target === "edge" && !element.isFirstCategory &&
      !element.isLastCategory) return [];

  const corners = new Set<RoundingCorner>();
  const edge = target === "edge";
  const first = element.isFirstCategory;
  const last = element.isLastCategory;
  const reverse = Boolean(element.reversePixels);
  const lowerPhysicalEnd = Boolean(
    (element.roundLower && reverse) || (element.roundUpper && !reverse)
  );
  const upperPhysicalEnd = Boolean(
    (element.roundLower && !reverse) || (element.roundUpper && reverse)
  );

  if (element.horizontal) {
    if (lowerPhysicalEnd) {
      if (!edge || !last) corners.add("topRight");
      if (!edge || !first) corners.add("bottomRight");
    }
    if (upperPhysicalEnd) {
      if (!edge || !last) corners.add("topLeft");
      if (!edge || !first) corners.add("bottomLeft");
    }
  } else {
    if (lowerPhysicalEnd) {
      if (!edge || !first) corners.add("bottomRight");
      if (!edge || !last) corners.add("bottomLeft");
    }
    if (upperPhysicalEnd) {
      if (!edge || !first) corners.add("topRight");
      if (!edge || !last) corners.add("topLeft");
    }
  }
  return ROUNDING_CORNERS.filter(corner => corners.has(corner));
}

export function resolveRoundingColumnLimits(
  geometry: RoundingGeometryElement[],
  target: RoundingTarget
): Map<string, RoundingColumnLimit> {
  const radii = new Map<string, number[]>();
  for (const element of geometry) {
    if (element.isSystem || element.isRoundingEligible === false ||
        !element.columnKey ||
        applicableRoundingCorners(element, target).length === 0) continue;
    const values = radii.get(element.columnKey) ?? [];
    values.push(elementMaxRoundingRadius(element));
    radii.set(element.columnKey, values);
  }
  return new Map([...radii].map(([columnKey, values]) => [columnKey, {
    columnKey,
    sharedMaxRadius: Math.min(...values),
    independentMaxRadius: Math.max(...values)
  }]));
}

export function expectedRoundingGeometry(args: {
  geometry: RoundingGeometryElement[];
  target: RoundingTarget;
  selectedColumnKeys: string[];
  allColumnKeys: string[];
  percent: number;
}): Map<string, RoundingCornerRadii> {
  const limits = resolveRoundingColumnLimits(args.geometry, args.target);
  const selected = new Set(args.selectedColumnKeys);
  const shared = selected.size === new Set(args.allColumnKeys).size &&
    args.allColumnKeys.every(columnKey => selected.has(columnKey));
  const activeLimits = [...selected]
    .map(columnKey => limits.get(columnKey))
    .filter((value): value is RoundingColumnLimit => value !== undefined);
  const referenceRadii = activeLimits.map(limit => shared
    ? limit.sharedMaxRadius : limit.independentMaxRadius);
  const referenceRadius = referenceRadii.length === 0 ? 0 : shared
    ? Math.min(...referenceRadii)
    : Math.max(...referenceRadii);
  const requestedRadius = referenceRadius * clampPercent(args.percent) / 100;
  const result = new Map<string, RoundingCornerRadii>();

  for (const element of args.geometry) {
    const key = elementIdentity(element);
    const radii = emptyCornerRadii();
    if (!element.isSystem && element.isRoundingEligible !== false &&
        element.columnKey &&
        selected.has(element.columnKey)) {
      const columnLimit = limits.get(element.columnKey);
      const columnRadius = shared
        ? requestedRadius
        : Math.min(requestedRadius, columnLimit?.independentMaxRadius ?? 0);
      const actualRadius = Math.min(
        columnRadius,
        elementMaxRoundingRadius(element)
      );
      for (const corner of applicableRoundingCorners(element, args.target)) {
        radii[corner] = actualRadius;
      }
    }
    result.set(key, radii);
  }
  return result;
}

export function effectiveObservedCornerRadii(
  element: RoundingGeometryElement,
  target: RoundingTarget
): RoundingCornerRadii {
  const result = emptyCornerRadii();
  const elementLimit = elementMaxRoundingRadius(element);
  for (const corner of applicableRoundingCorners(element, target)) {
    result[corner] = Math.min(
      Math.max(0, element.cornerRadii[corner]),
      elementLimit
    );
  }
  return result;
}

export function elementIdentity(
  element: Pick<RoundingGeometryElement, "datasetIndex" | "elementIndex">
): string {
  return `${element.datasetIndex}:${element.elementIndex}`;
}

function emptyCornerRadii(): RoundingCornerRadii {
  return { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}
