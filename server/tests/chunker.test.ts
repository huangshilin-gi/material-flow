import { Document } from "@langchain/core/documents";

import { describe, expect, test } from "vitest";

import { chunkDocuments } from "../src/rag/chunker.js";

describe("chunkDocuments", () => {
  test("chunking should not split a step list", async () => {
    const rawDoc = new Document({
      pageContent: "1. 第一步\n2. 第二步\n3. 第三步\n",

      metadata: { source: "test" },
    });

    const chunks = await chunkDocuments([rawDoc]);

    expect(chunks).toHaveLength(1);

    expect(chunks[0]?.pageContent).toContain("1. 第一步");

    expect(chunks[0]?.pageContent).toContain("3. 第三步");
  });
});
