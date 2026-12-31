import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { commandSchema } from "./register-model";
export const readRegister = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { readTill } = await import("./register.server");
    return readTill(context.supabase, context.userId);
  });
export const registerCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(commandSchema)
  .handler(async ({ context, data }) => {
    const { execute } = await import("./register.server");
    return execute(context.supabase, context.userId, data);
  });
export const manageStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      userId: z.string().uuid(),
      role: z.enum(["admin", "manager", "cashier", "captain", "pending"]),
      pin: z
        .string()
        .regex(/^\d{4}$/)
        .optional(),
      password: z.string().min(12).max(200),
    }),
  )
  .handler(async ({ context, data }) => {
    const { changeStaff } = await import("./register.server");
    return changeStaff(context.supabase, context.userId, {
      userId: data.userId,
      role: data.role,
      password: data.password,
      ...(data.pin ? { pin: data.pin } : {}),
    });
  });
export const readAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ offset: z.number().int().min(0).default(0) }))
  .handler(async ({ context, data }) => {
    const { adminData } = await import("./register.server");
    return adminData(context.supabase, context.userId, data.offset);
  });
export const readSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      offset: z.number().int().min(0).default(0),
      credit: z.boolean().default(false),
      today: z.boolean().default(false),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { salesPage } = await import("./register.server");
    return salesPage(context.supabase, context.userId, data);
  });
export const collectDue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({ id: z.string().min(1).max(100), method: z.enum(["Cash", "UPI"]).default("UPI") }),
  )
  .handler(async ({ context, data }) => {
    const { collect } = await import("./register.server");
    return collect(context.supabase, context.userId, data.id, data.method);
  });
export const readMemberReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { membershipReport } = await import("./register.server");
    return membershipReport(context.supabase, context.userId);
  });
