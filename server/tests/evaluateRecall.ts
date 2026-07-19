import queries from "../mock/queries.json" with { type: "json" };

import { hybridSearch } from "../src/rag/hybridRetriever.js";
import { initVectorStore } from "../src/rag/vectorStore.js";

type RecallQuery = {
  query: string;

  expectedChunk: string;

  relevantDoc: string;
};

async function evaluateRecall(k = 3): Promise<void> {
  await initVectorStore();

  const recallQueries = queries as RecallQuery[];

  let hits = 0;

  for (const { query, expectedChunk, relevantDoc } of recallQueries) {
    const docs = await hybridSearch(query);

    const topK = docs.slice(0, k);

    const normalizedExpectedChunk = normalizeText(expectedChunk);
    const isHit = topK.some((doc) =>
      normalizeText(doc.pageContent).includes(normalizedExpectedChunk),
    );

    if (isHit) hits += 1;

    console.log(`${isHit ? "PASS" : "FAIL"} ${query} -> ${relevantDoc}`);

    if (!isHit) {
      if (!topK.length) {
        console.log("  No documents returned.");
        continue;
      }

      topK.forEach((doc, index) => {
        console.log(
          `  #${index + 1} source=${String(doc.metadata.source ?? "unknown")} chunk=${String(doc.metadata.chunkIndex ?? "unknown")}`,
        );
        console.log(`     ${previewText(doc.pageContent)}`);
      });
    }
  }

  const recall = recallQueries.length ? (hits / recallQueries.length) * 100 : 0;

  console.log(
    `Recall@${k}: ${recall.toFixed(1)}% (${hits}/${recallQueries.length})`,
  );
}

function normalizeText(value: string): string {
  return value.replaceAll(/\s+/g, "").toLowerCase();
}

function previewText(value: string): string {
  return value.replaceAll(/\s+/g, " ").slice(0, 180);
}

evaluateRecall().catch((error: unknown) => {
  console.error(error);

  process.exitCode = 1;
});
