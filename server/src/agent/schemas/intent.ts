import { z } from "zod";

export const intentSchema = z.object({
  intent: z.enum(["knowledge_search", "small_talk"]),
});
