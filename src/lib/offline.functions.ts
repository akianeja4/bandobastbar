import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { eventSchema } from "./offline-model";
export const prepareDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      password: z.string().min(12).max(200),
      pin: z
        .string()
        .regex(/^\d{4}$/)
        .optional(),
      publicKey: z.record(z.string(), z.unknown()),
    }),
  )
  .handler(async ({ context, data }) => {
    const { prepare } = await import("./offline.server");
    return prepare(context.supabase, context.userId, data);
  });
export const syncDeviceEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(eventSchema)
  .handler(async ({ context, data }) => {
    const { sync } = await import("./offline.server");
    return sync(context.supabase, context.userId, data);
  });
export const readSyncConflicts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ offset: z.number().int().min(0).default(0) }))
  .handler(async ({ context, data }) => {
    const { conflicts } = await import("./offline.server");
    return conflicts(context.supabase, context.userId, data.offset);
  });
export const reviewSyncConflicts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      ids: z.array(z.string().uuid()).min(1).max(200),
      password: z.string().min(12).max(200),
    }),
  )
  .handler(async ({ context, data }) => {
    const { review } = await import("./offline.server");
    return review(context.supabase, context.userId, data);
  });
export const offlineHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ leaseId: z.string().uuid().optional() }))
  .handler(async ({ context, data }) => {
    const { deviceAccess } = await import("./offline.server");
    return deviceAccess(context.supabase, context.userId, data.leaseId);
  });
