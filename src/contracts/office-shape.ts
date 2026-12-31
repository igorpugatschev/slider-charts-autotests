import { z } from "zod";

const officeToPxCoefficient = 2 + 2 / 3;

export const MinimalOfficeShapeSchema = z.object({
  ShapeName: z.string(),
  ParentIndex: z.number().int().positive().optional()
});

export const OfficeShapeSchema = MinimalOfficeShapeSchema.extend({
  Width: z.number().positive(),
  Height: z.number().positive(),
  Background: z.string(),
  Theme: z.record(z.string(), z.string()),
  Left: z.number().optional(),
  Top: z.number().optional(),
  ReassignId: z.boolean().optional()
});

export type MinimalOfficeShape = z.infer<typeof MinimalOfficeShapeSchema>;
export type OfficeShape = z.infer<typeof OfficeShapeSchema>;

export function officeToPx(value: number): number {
  return value * officeToPxCoefficient;
}

export function pxToOffice(value: number): number {
  return value / officeToPxCoefficient;
}
