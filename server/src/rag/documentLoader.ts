import { Document } from "@langchain/core/documents";
import mammoth from "mammoth";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { env } from "../config/env.js";
import type { KnowledgeDocument, KnowledgeMetadata } from "./types.js";

const TEXT_EXTENSIONS = new Set([".md", ".markdown", ".txt", ".text", ".csv"]);
const SUPPORTED_EXTENSIONS = new Set([...TEXT_EXTENSIONS, ".docx", ".pdf"]);

export async function loadDocumentsFromDirectory(
  directory: string,
): Promise<KnowledgeDocument[]> {
  // 遇到文件夹会继续递归嵌入
  const files = await listSupportedFiles(directory);
  const docs: KnowledgeDocument[] = [];

  for (const filePath of files) {
    const content = (await loadDocumentContent(filePath)).trim();

    if (!content) {
      continue;
    }

    const metadata = buildMetadata(filePath, directory, content);

    docs.push(
      new Document<KnowledgeMetadata>({
        pageContent: content,
        metadata,
      }),
    );
  }

  return docs;
}

async function loadDocumentContent(filePath: string): Promise<string> {
  const extension = path.extname(filePath).toLowerCase();

  if (TEXT_EXTENSIONS.has(extension)) {
    return readFile(filePath, "utf-8");
  }

  if (extension === ".docx") {
    const { value } = await mammoth.extractRawText({ path: filePath });
    return value;
  }

  if (extension === ".pdf") {
    const buffer = await readFile(filePath);
    const parser = new PDFParse({ data: buffer });

    try {
      const { text } = await parser.getText();
      return text;
    } finally {
      await parser.destroy();
    }
  }

  throw new Error(`Unsupported knowledge document type: ${filePath}`);
}

async function listSupportedFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const result: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await listSupportedFiles(fullPath)));
      continue;
    }

    if (SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      result.push(fullPath);
    }
  }

  return result;
}

function buildMetadata(
  filePath: string,
  rootDirectory: string,
  content: string,
): KnowledgeMetadata {
  const relativeSource = path
    .relative(rootDirectory, filePath)
    .replaceAll("\\", "/");
  const title =
    extractTitle(content) ?? path.basename(filePath, path.extname(filePath));

  return {
    source: relativeSource,
    title,
    domain: env.KNOWLEDGE_DOMAIN,
    language: /[\u4e00-\u9fa5]/.test(content) ? "zh" : "en",
    ...inferMetadata(`${relativeSource}\n${title}\n${content.slice(0, 1200)}`),
  };
}

function extractTitle(content: string): string | undefined {
  return content.match(/^#\s+(.+)$/m)?.[1]?.trim();
}

function inferMetadata(text: string): Partial<KnowledgeMetadata> {
  const lawNameRules: Array<[RegExp, string]> = [
    [/民法典/i, "民法典"],
    [/劳动合同法/i, "劳动合同法"],
    [/消费者权益保护法/i, "消费者权益保护法"],
  ];

  const caseTypeRules: Array<[RegExp, string]> = [
    [/劳动争议|辞退|试用期|经济补偿/i, "劳动争议"],
    [/合同纠纷|违约|违约金/i, "合同纠纷"],
    [/消费者权益|退货|退款|七日无理由/i, "消费者权益"],
    [/婚姻|离婚|抚养/i, "婚姻家庭"],
    [/继承|遗嘱|遗产/i, "继承纠纷"],
  ];

  const domainRules: Array<[RegExp, string]> = [
    [/劳动|辞退|试用期|经济补偿/i, "labor"],
    [/合同|违约|违约金/i, "contract"],
    [/消费者|退货|退款|七日无理由/i, "consumer"],
    [/婚姻|离婚|抚养/i, "marriage"],
    [/继承|遗嘱|遗产/i, "inheritance"],
    [/诉讼|起诉|法院|证据/i, "litigation"],
  ];

  const docTypeRules: Array<[RegExp, string]> = [
    [/法律|法条|法规|民法典|劳动合同法|消费者权益保护法/i, "law"],
    [/案例|判决|裁判/i, "case"],
    [/faq|常见问题|问答/i, "faq"],
    [/流程|起诉|仲裁|process|procedure/i, "process"],
    [/模板|范本|template/i, "template"],
  ];

  return {
    lawName: lawNameRules.find(([regex]) => regex.test(text))?.[1],
    article: text.match(/第[一二三四五六七八九十百千万\d]+条/)?.[0],
    caseType: caseTypeRules.find(([regex]) => regex.test(text))?.[1],
    jurisdiction: /中国大陆|中华人民共和国|国内/.test(text)
      ? "中国大陆"
      : undefined,
    domain: domainRules.find(([regex]) => regex.test(text))?.[1],
    docType: docTypeRules.find(([regex]) => regex.test(text))?.[1],
  };
}
