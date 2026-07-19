import { entityExtractionSystemPrompt } from "../prompts/index.js";
import { entitiesSchema } from "../schemas/entities.js";
import type { LegalEntities, LegalState } from "../state.js";
import { createChatModel } from "../utils/model.js";

function extractArticle(query: string): string | undefined {
  return query.match(/第[一二三四五六七八九十百千万\d]+条/)?.[0];
}

function normalizeEntities(entities: LegalEntities): LegalEntities {
  return Object.fromEntries(
    Object.entries(entities).filter(([, value]) => value !== undefined && value !== ""),
  ) as LegalEntities;
}

export async function extractEntities(state: LegalState): Promise<Partial<LegalState>> {
  const article = extractArticle(state.query);

  try {
    const model = createChatModel(0).withStructuredOutput(entitiesSchema);

    const result = await model.invoke([
      ["system", entityExtractionSystemPrompt],
      ["human", state.query],
    ]);

    const entities = normalizeEntities({ ...result, article: result.article ?? article });
    const filter = normalizeEntities({
      lawName: entities.lawName,
      caseType: entities.caseType,
      jurisdiction: entities.jurisdiction,
      docType: entities.docType,
      domain: entities.domain,
      language: entities.language,
    });

    return {
      entities,
      filter: { ...state.filter, ...filter },
      steps: [...state.steps, "extractEntities: llm"],
    };
  } catch {
    const entities = normalizeEntities({ article });
    return {
      entities,
      filter: state.filter,
      steps: [...state.steps, "extractEntities: fallback"],
    };
  }
}
