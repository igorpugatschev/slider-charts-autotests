import { z } from "zod";

export const RpcCommandNameSchema = z.enum(["getAll", "updateAll", "checkAll", "update", "editPath"]);

export const RpcCommandSchema = z.object({
  cmd: RpcCommandNameSchema,
  id: z.string(),
  data: z.unknown().optional()
});

export const RpcResponseSchema = z.object({
  id: z.string(),
  data: z.unknown().optional(),
  error: z.unknown().optional()
});

export type RpcCommand = z.infer<typeof RpcCommandSchema>;
export type RpcResponse = z.infer<typeof RpcResponseSchema>;
