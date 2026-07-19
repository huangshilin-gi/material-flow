import "dotenv/config";
import { tool } from "@langchain/core/tools";
import { z } from "zod";

const SearchResultSchema = z.object({
  title: z.string().trim().min(1),
  link: z.string().default(""),
  snippet: z.string().default(""),
});

type SearchResult = z.infer<typeof SearchResultSchema>;

const SerpOrganicResultSchema = z.object({
  title: z.string().optional(),
  link: z.string().optional(),
  snippet: z.string().optional(),
});

const SerpApiResponseSchema = z.object({
  organic_results: z.array(SerpOrganicResultSchema).optional(),
  answer_box: z
    .object({
      title: z.string().optional(),
      link: z.string().optional(),
      snippet: z.string().optional(),
      answer: z.string().optional(),
    })
    .optional(),
});

const SearchResultsSchema = z.array(SearchResultSchema);

const SearchToolInputSchema = z.object({
  query: z.string().trim().min(1).describe("需要搜索的关键词"),
  limit: z.number().int().min(1).max(5).default(3).describe("返回搜索结果数量"),
});

const SERP_API_ENDPOINT = "https://serpapi.com/search.json";

export async function searchWeb(
  query: string,
  limit = 3,
): Promise<SearchResult[]> {
  const apiKey = process.env.SERPAPI_API_KEY ?? process.env.SERP_API_KEY;

  if (!apiKey) {
    return [];
  }

  try {
    const url = new URL(SERP_API_ENDPOINT);
    url.searchParams.set("engine", "google");
    url.searchParams.set("q", query);
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("hl", "zh-cn");
    url.searchParams.set("gl", "cn");
    url.searchParams.set("num", String(limit));

    const response = await fetch(url);

    if (!response.ok) {
      return [];
    }

    const data = SerpApiResponseSchema.parse(await response.json());
    const results: SearchResult[] = [];

    if (data.answer_box) {
      results.push({
        title: data.answer_box.title ?? "精选答案",
        link: data.answer_box.link ?? "",
        snippet: data.answer_box.snippet ?? data.answer_box.answer ?? "",
      });
    }

    for (const item of data.organic_results ?? []) {
      if (!item.title && !item.snippet) {
        continue;
      }

      results.push({
        title: item.title ?? "未命名结果",
        link: item.link ?? "",
        snippet: item.snippet ?? "",
      });
    }

    return SearchResultsSchema.parse(results.slice(0, limit));
  } catch {
    return [];
  }
}

export const searchTool = tool(
  async ({ query, limit }) => {
    return searchWeb(query, limit);
  },
  {
    name: "serp_search",
    description:
      "使用 SerpAPI 搜索互联网资料，为用户提问提供可靠的外部参考信息。",
    schema: SearchToolInputSchema,
  },
);

export function parseSearchToolResult(result: unknown): SearchResult[] {
  if (typeof result === "string") {
    return SearchResultsSchema.parse(JSON.parse(result));
  }

  return SearchResultsSchema.parse(result);
}

export function formatSearchResults(results: SearchResult[] = []): string {
  const parsedResults = SearchResultsSchema.parse(results);

  if (parsedResults.length === 0) {
    return "暂无外部搜索资料。";
  }

  return parsedResults
    .map((result, index) => {
      const link = result.link ? `\n链接：${result.link}` : "";
      return `${index + 1}. ${result.title}\n摘要：${result.snippet}${link}`;
    })
    .join("\n\n");
}
