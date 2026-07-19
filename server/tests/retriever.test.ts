import { beforeAll, describe, expect, test } from "vitest";
import { hybridSearch } from "../src/rag/hybridRetriever.js";
import { setupTestDatabase } from "./setup.js";

describe("hybridSearch", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  }, 60_000);

  test("returns relevant chunks for labor dispute documents", async () => {
    const docs = await hybridSearch("试用期辞退经济补偿", {
      source: "labor_contract.md",
    });

    expect(
      docs.some((doc) => doc.pageContent.includes("不符合录用条件")),
    ).toBeTruthy();
  }, 60_000);

  test("returns consumer refund rules", async () => {
    const docs = await hybridSearch("网购七天无理由退货例外");

    expect(
      docs.some((doc) => doc.pageContent.includes("定作商品")),
    ).toBeTruthy();
  }, 60_000);
});
