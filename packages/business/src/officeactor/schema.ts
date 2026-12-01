import { z } from "zod"
import { ChatbotXException } from "../errors"

// OfficeActor's login subject: account type plus MongoDB ObjectId, the same
// value OfficeActor's Postiz bridge uses.
export const officeActorSubSchema = z
  .string()
  .regex(/^(creator|business|admin):[a-f0-9]{24}$/)

// OfficeActor chooses the workspace id and stores it before it calls the
// bridge, so a retried call never creates a second workspace. ChatbotX ids are
// bigint snowflakes (17 digits until the 2160s); an 18-digit id never collides
// with one and still fits the column.
export const officeActorWorkspaceIdSchema = z.string().regex(/^[1-9]\d{17}$/)

const nameSchema = z.string().trim().min(1).max(200)

export const officeActorUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  name: nameSchema,
})

export const officeActorWorkspaceBodySchema = z.object({
  name: nameSchema,
  owner: officeActorSubSchema.refine((sub) => sub.startsWith("business:"), {
    message: "The owner must be a business",
  }),
})

export const isOfficeActorAdminSub = (sub: string): boolean =>
  sub.startsWith("admin:")

export const parseOfficeActorInput = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  what: string,
): T => {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new ChatbotXException(`Invalid ${what}`, "invalidRequest", 400)
  }
  return result.data
}
