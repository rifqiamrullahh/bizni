import { z } from "zod";

export const inviteSchema = z
  .object({
    email: z.email("Email tidak valid").trim().toLowerCase(),
    roleId: z.uuid("Pilih role"),
    allBranches: z.boolean(),
    branchIds: z.array(z.uuid()).max(100),
  })
  .refine((v) => v.allBranches || v.branchIds.length > 0, { path: ["branchIds"], message: "Pilih minimal satu cabang" });
export type InviteInput = z.infer<typeof inviteSchema>;

export const memberAccessSchema = z
  .object({
    roleId: z.uuid(),
    status: z.enum(["active", "disabled"]),
    allBranches: z.boolean(),
    branchIds: z.array(z.uuid()).max(100),
  })
  .refine((v) => v.allBranches || v.branchIds.length > 0, { path: ["branchIds"], message: "Pilih minimal satu cabang" });
export type MemberAccessInput = z.infer<typeof memberAccessSchema>;
