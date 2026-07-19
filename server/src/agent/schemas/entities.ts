import { z } from "zod";

export const entitiesSchema = z.object({
  lawName: z.string().optional(),
  article: z.string().optional(),
  caseType: z.string().optional(),
  jurisdiction: z.string().optional(),
  docType: z.string().optional(),
  domain: z.string().optional(),
  language: z.string().optional(),
});
