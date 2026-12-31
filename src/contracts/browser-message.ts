import { z } from "zod";

export const BrowserMessageTypeSchema = z.enum([
  "loaded",
  "closingWindow",
  "paste",
  "error",
  "delete",
  "requestSheetFile",
  "requestSheetSelection",
  "requestSheetData",
  "linkChangeResponse",
  "chartStatusResponse",
  "ping",
  "focus",
  "fail",
  "commonStatus.changed",
  "charts.updated",
  "requestFile",
  "openUrl",
  "userInfo",
  "log"
]);

export const BrowserMessageSchema = z.object({
  Id: z.string().optional().nullable(),
  Type: BrowserMessageTypeSchema,
  Data: z.unknown().optional().nullable()
});

export type BrowserMessage = z.infer<typeof BrowserMessageSchema>;
