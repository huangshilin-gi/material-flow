import { z } from "zod";
import { createChatModel } from "../agent/utils/model.js";
import { env } from "../config/env.js";
import { createMetadataExtractionSystemPrompt } from "../prompts/p_rag.js";
import type { KnowledgeMetadata } from "./types.js";

const filterSchema = z.object({
  country: z.string().optional().default(""),
  carrier: z.string().optional().default(""),
  docType: z.string().optional().default(""),
  domain: z.string().optional().default(""),
});

const model = createChatModel(0);

export async function extractMetadataFilter(
  query: string,
): Promise<Partial<KnowledgeMetadata>> {
  try {
    const response = await model.invoke([
      ["system", createMetadataExtractionSystemPrompt(env.KNOWLEDGE_DOMAIN)],
      ["human", query],
    ]);

    const content = Array.isArray(response.content)
      ? response.content.map(String).join("\n")
      : String(response.content);
    const jsonText = content.replace(/```json|```/g, "").trim();
    const parsed = filterSchema.parse(JSON.parse(jsonText));

    return removeEmptyValues(parsed);
  } catch {
    return heuristicExtractMetadataFilter(query);
  }
}

function heuristicExtractMetadataFilter(
  query: string,
): Partial<KnowledgeMetadata> {
  const lower = query.toLowerCase();
  const filter: Partial<KnowledgeMetadata> = {};

  if (/中国|china/.test(lower)) filter.country = "China";
  if (/德国|germany/.test(lower)) filter.country = "Germany";
  if (/美国|usa|united states|\bus\b/.test(lower))
    filter.country = "United States";
  if (/英国|uk|united kingdom/.test(lower)) filter.country = "United Kingdom";
  if (/日本|japan/.test(lower)) filter.country = "Japan";

  if (/dhl/i.test(query)) filter.carrier = "DHL";
  if (/fedex/i.test(query)) filter.carrier = "FedEx";
  if (/ups/i.test(query)) filter.carrier = "UPS";

  if (/清关|报关|customs|clearance/i.test(query)) filter.docType = "customs";
  if (/退运|退货|return|rma/i.test(query)) filter.docType = "return";
  if (/谁负责|分配|规则|assignment|rule/i.test(query)) filter.docType = "rule";
  if (/常见问题|faq/i.test(query)) filter.docType = "faq";

  return filter;
}

function removeEmptyValues(
  input: Record<string, string>,
): Partial<KnowledgeMetadata> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value.trim() !== ""),
  );
}
