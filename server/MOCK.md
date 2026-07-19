



## Mock 数据设计

## 1. 假文档（`mock/documents/`）

模拟真实的 SOP 和规则，数量不用多（5～10 篇即可），但要覆盖典型场景。

**示例：`mock/documents/cleaning_cn.md`**

```
# 中国海关清关流程
## 所需文件
- 商业发票
- 装箱单
- 原产地证明（针对优惠税率）

## 注意事项
包裹价值超过 5000 元人民币需正式报关，请联系客服。
```

**`mock/documents/return_process.md`**

```
# 退运处理标准流程
1. 客户申请退运，需提供订单号和退运原因。
2. 客服审核后生成 RMA 编号。
3. 包裹退回仓库后，质检确认无损，5 个工作日内退款。
```

**`mock/documents/assignment_rules.csv`**（结构化数据，用于测试精确匹配）

```
tracking_number,carrier,agent_name,condition
1Z999AA10123456784,UPS,张三,所有美国进口高价值包裹
DHL1234567890,DHL,李四,德国发中国 VIP 客户
```

### 测试问题集（`mock/queries.json`）

用于自动化评测召回效果。每个问题配一个期望的关键信息片段（ground truth）。

```
[
  {
    "query": "中国清关需要什么文件",
    "expectedChunk": "商业发票、装箱单、原产地证明",
    "relevantDoc": "cleaning_cn.md"
  },
  {
    "query": "客户想退货怎么办",
    "expectedChunk": "退运处理标准流程",
    "relevantDoc": "return_process.md"
  },
  {
    "query": "1Z999AA10123456784 这个包裹谁负责",
    "expectedChunk": "张三",
    "relevantDoc": "assignment_rules.csv"
  }
]
```



## 3. 测试代码示例

### 3.1 单元测试：验证文档切割（`tests/chunker.test.ts`）

```typescript
import { chunkDocuments } from '../src/rag/chunker';
import { Document } from '@langchain/core/documents';

test('chunking should not split a step list', async () => {
  const rawDoc = new Document({
    pageContent: `1. 第一步\n2. 第二步\n3. 第三步\n`,
    metadata: { source: 'test' }
  });
  
  const chunks = await chunkDocuments([rawDoc]);
  // 期望整个步骤列表在一个 chunk 里
  expect(chunks.length).toBe(1);
});
```

### 3.2 召回率评测（`tests/retriever.test.ts`）

编写一个脚本，循环 `queries.json`，调用你的 `retriever.ts` 检索，检查返回的 Top-3 chunk 是否包含 `expectedChunk` 子串。统计命中率

```typescript
import { setupTestDatabase } from "./setup";
import { hybridSearch } from "../src/rag/hybridRetriever";

beforeAll(async () => {
  await setupTestDatabase();
});

test("hybrid search returns relevant chunks", async () => {
  const docs = await hybridSearch("中国清关文件", { country: "China" });
  expect(docs.some(doc => doc.pageContent.includes("商业发票"))).toBeTruthy();
});
```

### 3.3 精确召回率计算脚本（`tests/evaluateRecall.ts`）

```typescript
import { hybridSearch } from '../src/rag/hybridRetriever';
import queries from '../mock/queries.json';

async function evaluateRecall(k: number = 3) {
  let total = queries.length;
  let hits = 0;

  for (const { query, expectedChunk } of queries) {
    const docs = await hybridSearch(query);
    const topK = docs.slice(0, k);
    const isHit = topK.some(doc => doc.pageContent.includes(expectedChunk));
    if (isHit) hits++;
  }

  console.log(`Recall@${k}: ${(hits / total * 100).toFixed(1)}%`);
}

evaluateRecall();
```

3. 4测试初始化脚本（`tests/setup.ts`）

   在每个测试套件前，重置数据库状态，插入 Mock 文档。

   ```typescript
   import { initVectorStore, getVectorStore } from "../src/rag/vectorStore";
   import { chunkDocuments } from "../src/rag/chunker";
   import { setAllChunks } from "../src/rag/hybridRetriever";
   import { Document } from "@langchain/core/documents";
   import fs from "fs";
   import path from "path";
   
   export async function setupTestDatabase() {
     // 读取 Mock 文档
     const mockDir = path.join(__dirname, "../mock/documents");
     const files = fs.readdirSync(mockDir);
     const rawDocs: Document[] = [];
   
     for (const file of files) {
       const content = fs.readFileSync(path.join(mockDir, file), "utf-8");
       rawDocs.push(new Document({
         pageContent: content,
         metadata: { source: file },
       }));
     }
   
     // 切割
     const chunks = await chunkDocuments(rawDocs);
     
     // 初始化 PGVectorStore（会清空原表并插入新数据）
     await initVectorStore(chunks);
     
     // 保存全局 chunks 用于 BM25
     setAllChunks(chunks);
   }
   ```

   

在 `package.json` 中添加脚本：

```json
"scripts": {
  "test": "jest",
  "eval:recall": "ts-node tests/evaluateRecall.ts"
}
```

测试文件结构

```
tests/
    ├── chunker.test.ts          # 文档切割单元测试
    ├── retriever.test.ts        # 检索召回率评测
    └── evaluateRecall.ts        # 召回率计算脚本
    └── setup.ts                 # 初始化测试数据库（创建扩展、表等）
```

