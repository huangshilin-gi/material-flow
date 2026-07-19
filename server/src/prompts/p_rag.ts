export const noRagDocumentsAnswer =
  "知识库中暂未检索到足够相关的信息。请补充更具体的问题，或先导入相关知识文档。";

export function createRagAnswerSystemPrompt(knowledgeDomain: string): string {
  return (
    `你是一个严谨的企业知识库问答助手。当前默认领域：${knowledgeDomain}。\n` +
    "必须只基于给定知识片段回答；如果片段不足以回答，要明确说明不足。\n" +
    "回答要结构化、可执行，并在关键结论后标注引用编号，例如 [1]。"
  );
}

export function createMetadataExtractionSystemPrompt(
  knowledgeDomain: string,
): string {
  return (
    `你是通用 RAG 知识库的查询分析器。当前默认领域是：${knowledgeDomain}。\n` +
    "请从用户问题中提取可用于检索预过滤的元数据，只返回 JSON，不要返回 Markdown。\n" +
    "字段：country、carrier、docType、domain。无法确定的字段返回空字符串。\n" +
    "docType 可使用 customs、return、faq、rule、sop、policy、pricing、other。"
  );
}
