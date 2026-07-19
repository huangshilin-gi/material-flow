import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { initVectorStore } from "../src/rag/vectorStore.js";

const app = createApp();

initVectorStore()
  .catch((error) => {
    console.warn(
      "Vector store initialization failed. Ingest or database may be unavailable:",
      error instanceof Error ? error.message : error,
    );
  })
  .finally(() => {
    app.listen(env.PORT, () => {
      console.log(
        `RAG knowledge base API listening on http://localhost:${env.PORT}`,
      );
    });
  });
