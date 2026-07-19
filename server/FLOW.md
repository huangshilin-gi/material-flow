## 整体架构（ RAG 部分）

```
用户问题
  → 查询改写（可选）
  → 元数据提取
  → 混合检索（向量 + 关键词）
  → 重排序
  → 返回 Top-K 文档片段
```

## 1. 依赖安装

```
pnpm add langchain @langchain/community @langchain/openai @langchain/cohere
pnpm add zod pdf-parse faiss-node
```

## 2. 文档切割策略

Markdown 格式的 SOP，或纯文本 FAQ。**语义完整 + 上下文重叠**。召回率

```typescript
// chunker.ts
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { Document } from "@langchain/core/documents";

export async function chunkDocuments(rawDocs: Document[]): Promise<Document[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 600, // 根据嵌入模型 token 上限调整
    chunkOverlap: 100, // 重叠 100 字符，保持上下文连贯
    separators: ["\n## ", "\n### ", "\n\n", "\n", " ", ""], // 优先按标题切割
  });

  const chunks = await splitter.splitDocuments(rawDocs);

  // 为每个 chunk 添加元数据（从源文档继承或自定义）
  chunks.forEach((chunk) => {
    chunk.metadata = {
      ...chunk.metadata,
      // 示例：从文件名或内容提取国家、主题
      country: extractCountry(chunk.pageContent),
      docType: classifyDocType(chunk.pageContent),
    };
  });

  return chunks;
}
```

我使用 `RecursiveCharacterTextSplitter`，`chunkSize` 设为 600，`overlap` 100，分隔符优先按 Markdown 标题切割。这样保证每个 chunk 语义完整，同时重叠部分可以防止关键步骤被切断。

## 3. 向量化与存储

采用 **PostgreSQL + pgvector** 作为向量存储

- **混合查询天然融合**：你可以在一个 SQL 查询中同时完成**向量相似度检索 + 元数据过滤**，不必像 FAISS 那样自己实现两层过滤，还能利用 PostgreSQL 的 B-Tree、GIN 等索引。
- **召回更准更快**：对 `country`、`carrier` 这类字段建索引后，先过滤再向量检索，极大缩小搜索空间，配合 IVFFlat 或 HNSW 索引，提升召回速度。
- **易于测试与演示**：可以用 Docker 一键启动，数据持久化，方便 Mock 数据插入和评测脚本复用。

### 3.1 环境准备（Docker）

创建 `docker-compose.yml`，方便本地测试：

```yaml
version: "3.8"
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: agent
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: logistics_rag
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

### 3.2 向量存储模块（`src/rag/vectorStore.ts`）

```typescript
import { PGVectorStore } from "@langchain/community/vectorstores/pgvector";
import { OpenAIEmbeddings } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { PoolConfig } from "pg";

let vectorStore: PGVectorStore | null = null;

const embeddings = new OpenAIEmbeddings({
  modelName: "text-embedding-3-small",
});

// PostgreSQL 连接配置
const dbConfig = {
  host: process.env.PGHOST || "localhost",
  port: Number(process.env.PGPORT) || 5432,
  user: process.env.PGUSER || "agent",
  password: process.env.PGPASSWORD || "secret",
  database: process.env.PGDATABASE || "logistics_rag",
} as PoolConfig;

// 向量存储配置
const pgvectorConfig = {
  postgresConnectionOptions: dbConfig,
  tableName: "logistics_docs",
  columns: {
    idColumnName: "id",
    vectorColumnName: "embedding",
    contentColumnName: "content",
    metadataColumnName: "metadata",
  },
  // 使用余弦距离，更适合语义相似度
  distanceStrategy: "cosine" as const,
};

export async function initVectorStore(
  chunks: Document[],
): Promise<PGVectorStore> {
  // 第一次初始化时，会创建表（若不存在）并插入文档
  vectorStore = await PGVectorStore.fromDocuments(
    chunks,
    embeddings,
    pgvectorConfig,
  );

  // 可选：创建索引以加速召回
  await vectorStore.ensureIndexInStore(768); // text-embedding-3-small 维度是 1536，这里示例768需修改
  // 实际维度应使用 1536，这里仅示意
  // 正确做法：embedding.dimensions
  await vectorStore.ensureIndexInStore(1536);

  return vectorStore;
}

export function getVectorStore(): PGVectorStore {
  if (!vectorStore) {
    throw new Error(
      "Vector store not initialized. Call initVectorStore first.",
    );
  }
  return vectorStore;
}

// 扩展过滤接口，方便元数据过滤
export interface VectorSearchOptions {
  filter?: Record<string, any>; // 例如 { country: "Germany", docType: "清关流程" }
  k?: number;
}

export async function similaritySearchWithFilter(
  query: string,
  options: VectorSearchOptions = {},
): Promise<Document[]> {
  const store = getVectorStore();
  const { filter, k = 20 } = options;

  // PGVectorStore.similaritySearch 支持直接传 filter 对象
  return store.similaritySearch(query, k, filter);
}
```

**关键点**：

- `distanceStrategy: "cosine"` 使用余弦相似度，适合文本语义。
- `similaritySearch` 的第三个参数 `filter` 会被转换成 SQL 的 `WHERE metadata @> filter`，利用了 PostgreSQL 的 JSONB 查询能力，性能很好。
- `ensureIndexInStore` 创建 HNSW 索引（默认），大幅提升检索速度，面试时可以提这一点。

### 3.3 混合检索适配（`src/rag/hybridRetriever.ts`）

仅需修改向量检索部分，从 `similaritySearchWithFilter` 调用，其余 BM25 融合逻辑不变。

```typescript
import { similaritySearchWithFilter } from "./vectorStore";
import { BM25Retriever } from "langchain/retrievers/bm25";
import { Document } from "@langchain/core/documents";

// 全局 allChunks 用于 BM25，与之前相同
let allChunks: Document[] = [];

export function setAllChunks(chunks: Document[]) {
  allChunks = chunks;
}

export async function hybridSearch(
  query: string,
  metadataFilter?: Record<string, string>,
): Promise<Document[]> {
  // 1. 向量检索 + 元数据过滤
  const vectorResults = await similaritySearchWithFilter(query, {
    filter: metadataFilter,
    k: 20,
  });

  // 2. BM25 关键词检索（基于全部 chunk）
  const bm25Retriever = BM25Retriever.fromDocuments(allChunks, { k: 10 });
  const bm25Results = await bm25Retriever.invoke(query);

  // 3. 简单去重合并（按内容或 ID）
  const merged = mergeAndDeduplicate([...vectorResults, ...bm25Results]);
  return merged;
}

function mergeAndDeduplicate(docs: Document[]): Document[] {
  // 基于 pageContent 去重，实际可更精细
  const seen = new Set<string>();
  return docs.filter((doc) => {
    if (seen.has(doc.pageContent)) return false;
    seen.add(doc.pageContent);
    return true;
  });
}
```

**召回率保证**：pgvector 的过滤是数据库层面的，减少了无效向量距离计算，混合 BM25 后，精确术语和语义变体都能召回。

## 4. 召回优化核心：混合检索 + 重排序

### 4.1 元数据过滤（预过滤）

先让 LLM 抽取查询中的结构化条件（如国家、承运商、文档类型），用于检索时过滤。

```typescript
// metadataExtractor.ts
import { ChatOpenAI } from "@langchain/openai";

const model = new ChatOpenAI({ modelName: "gpt-4o-mini", temperature: 0 });

export async function extractMetadataFilter(
  query: string,
): Promise<Record<string, string>> {
  const prompt = `从用户问题中提取物流相关信息，返回 JSON 格式，字段包括：
- carrier: 快递公司 (DHL, FedEx, UPS, 其他)
- country: 涉及国家（如 Germany, China）
- docType: 文档类型（清关、退运、规则、FAQ）
如果无法提取，字段值为空字符串。
用户问题：${query}`;

  const resp = await model.invoke(prompt);
  return JSON.parse(resp.content as string);
}
```

在检索时使用 `filter` 参数（如果向量库支持），或自行在检索后做过滤。

### 4.2 关键词检索（BM25）

使用 `langchain` 内置的 `BM25Retriever` 来做精确关键词召回。

**注意**：`allChunks` 是从文档切割后保存的全局数组，用于 BM25 索引构建。如果文档量很大，可以将 BM25 索引持久化。

### 4.3 重排序（Reranking）

使用 Cohere Rerank 对粗排结果（Top-20）进行精排，取 Top-3 送 LLM。

```typescript
// reranker.ts
import { CohereRerank } from "@langchain/cohere";

const reranker = new CohereRerank({
  apiKey: process.env.COHERE_API_KEY,
  model: "rerank-english-v3.0",
  topN: 3, // 最终返回最相关的 3 条
});

export async function rerank(docs: Document[], query: string) {
  const compressedDocs = await reranker.compressDocuments(docs, query);
  return compressedDocs; // 自动截取 topN
}
```

## 5. 完整检索工具封装

```typescript
// retriever.ts
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { extractMetadataFilter } from "./metadataExtractor";
import { hybridSearch } from "./hybridRetriever";
import { rerank } from "./reranker";

export const searchKnowledgeBase = tool(
  async ({ query }) => {
    // Step 1: 提取元数据过滤条件
    const filter = await extractMetadataFilter(query);

    // Step 2: 混合检索（向量 + BM25）
    const candidateDocs = await hybridSearch(query, filter);

    // Step 3: 重排序
    const topDocs = await rerank(candidateDocs, query);

    // Step 4: 返回拼接文本
    return topDocs.map((doc) => doc.pageContent).join("\n\n---\n\n");
  },
  {
    name: "search_logistics_knowledge",
    description:
      "查询跨境物流内部知识库，包括操作流程、清关要求、业务员分配规则、FAQ等。",
    schema: z.object({
      query: z.string().describe("检索查询"),
    }),
  },
);
```

## 6. 召回率把控总结

1. **文档切割**
   - 使用标题感知的递归切割，`chunkSize=600`，`overlap=100`，保证操作步骤不被割裂。
2. **元数据预过滤**
   - 用轻量 LLM 提取国家、承运商等结构化信息，检索时先过滤，**极大缩小候选范围**。
3. **混合检索**
   - 向量检索捕捉语义（如“扣关” → “海关扣留”）
   - BM25 关键词检索确保精确术语（如单号、货代公司）不漏网
   - 两者融合后候选量充足（Top-20），召回率大幅提高。
4. **重排序**
   - 通过 Cohere Rerank 对粗排文档再次打分，只保留最相关的 Top-3，**过滤掉噪音**，最终提升答案质量。
5. **特殊场景强化**
   - 业务员分配规则这类结构化信息，优先存数据库精确查询；
   - 复杂规则描述才放入知识库，检索时加元数据 `ruleType=assignment`。

## 7. 项目结构

```
├── package.json
├── tsconfig.json
├── .env                          # API keys
├── langgraph.json                # LangGraph 配置文件（可选，LangGraph Cloud 使用）
├── src/
│   ├── index.ts                  # 入口：启动 Graph 并执行查询
│   ├── agent/
│   │   ├── graph.ts              # 定义 StateGraph、节点、边
│   │   ├── state.ts              # 状态接口 LogisticsState
|   |   ├── schemas/              # 抽离出来的agent schemas约束
│   │   └── nodes/                # 各节点实现（按职责拆分）
│   │       ├── classifyIntent.ts      # 意图分类（查知识/闲聊）
│   │       ├── extractEntities.ts     # 提取关键实体（单号、国家等，为元数据过滤提供参数）
│   │       ├── retrieveKnowledge.ts   # 调用 RAG 工具进行知识检索
│   │       ├── summarize.ts           # 将检索结果封装成自然语言回答
│   │       └── index.ts               # 节点统一导出
│   ├── rag/                      # RAG 核心模块
│   │   ├── chunker.ts            # 文档切割逻辑（RecursiveCharacterTextSplitter）
│   │   ├── vectorStore.ts        # 使用 PGVectorStore
│   │   ├── metadataExtractor.ts  # 元数据提取工具（LLM 抽取 country, carrier 等）
│   │   ├── hybridRetriever.ts    # 混合检索：向量 + BM25
│   │   ├── reranker.ts           # 重排序（Cohere Rerank）
│   │   └── retriever.ts          # 最终封装成 Tool，供节点调用
│   ├── tools/                    # 通用工具目录（可扩展）
│   │   └── knowledgeTool.ts      # 暴露给 LangGraph 节点的知识库搜索工具
│   ├── data/                     # 原始知识文档（Markdown, CSV 等）
│   │   ├── SOP_清关流程.md
│   │   ├── 业务员分配规则.csv
│   │   └── FAQ_常见问题.txt
│   └── utils/                    # 辅助函数（logger, error handler 等）
│       └── logger.ts
├── mock/                        # Mock 数据
│   ├── documents/               # 假文档（用于测试切割和索引）
│   │   ├── cleaning_cn.md
│   │   ├── return_process.md
│   │   └── assignment_rules.csv
│   └── queries.json             # 测试问题集（含期望答案片段）
├──docker-compose.yml              # 本地 PostgreSQL + pgvector 服务
└── README.md                     # 项目说明，含架构图（Mermaid）

```
