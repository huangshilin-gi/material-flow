import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chunkDocuments } from "../rag/chunker.js";
import { loadDocumentsFromDirectory } from "../rag/documentLoader.js";
import { setAllChunks } from "../rag/hybridRetriever.js";
import { initVectorStore, resetKnowledgeTable } from "../rag/vectorStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDocsDir = path.resolve(__dirname, "../data");

type IngestOptions = {
  reset?: boolean;
};

// 存储data 文档 ，嵌入向量
export async function ingestDocuments(
  directory = defaultDocsDir,
  options: IngestOptions = {},
) {
  const rawDocs = await loadDocumentsFromDirectory(directory);
  const chunks = await chunkDocuments(rawDocs);

  if (options.reset) {
    await resetKnowledgeTable();
  }

  await initVectorStore(chunks);
  setAllChunks(chunks);

  return {
    documents: rawDocs.length,
    chunks: chunks.length,
    directory,
    reset: options.reset === true,
  };
}

function parseIngestArgs(args: string[]): {
  directory: string;
  options: IngestOptions;
} {
  const reset = args.includes("--reset");
  const directoryArg = args.find((arg) => !arg.startsWith("--"));

  return {
    directory: directoryArg ? path.resolve(directoryArg) : defaultDocsDir,
    options: { reset },
  };
}

function isDirectExecution(): boolean {
  const entrypoint = process.argv[1];
  return Boolean(
    entrypoint && import.meta.url === pathToFileURL(entrypoint).href,
  );
}

if (isDirectExecution()) {
  const { directory, options } = parseIngestArgs(process.argv.slice(2));

  ingestDocuments(directory, options)
    .then((result) => {
      const mode = result.reset ? "reset and ingested" : "ingested";
      console.log(
        `Successfully ${mode} ${result.documents} documents into ${result.chunks} chunks from ${result.directory}`,
      );
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
