import { streamClaudeWithCallback } from "../llm/streaming.js";
import type { RetrievedChunk } from "../types.js";
import { retrieveContext } from "./retriever.js";

const RAG_SYSTEM_PROMPT = `You are DevAssistant, a technical documentation assistant.
Your job is to answer questions based SOLELY on the documentation provided as context.
Important rules:
1. If the information is in the context: answer by citing the source (file name and section).
2. If the information is NOT in the context: clearly state, "I do not have that information in the available documentation."
3. Never invent technical data, versions, endpoints, or configurations.
4. Use Markdown to format your response (code, lists, headings).
5. Be concise and direct—developers prefer specific answers.`;

function formatContext(chunks: RetrievedChunk[]): string {
  return chunks
    .map(
      (chunk) =>
        `[Source: ${chunk.metadata.source} | Section: ${chunk.metadata.heading}]\n${chunk.content}`,
    )
    .join("\n\n---\n\n");
}

export async function askWithRAG(
  question: string,
  onChunk?: (chunk: string) => void,
): Promise<string> {
  const chunks = await retrieveContext(question);
  if (chunks.length == 0) {
    const message =
      "There's no documentation available in the vector store.\n" +
      "Use the /ingest command.";
    onChunk?.(message);

    return message;
  }

  const sources = [
    ...new Set(
      chunks.map(
        (chunk) => `${chunk.metadata.source} ${chunk.metadata.heading}`,
      ),
    ),
  ];

  console.log(`\nContext recovered from: `);

  for (const source of sources) {
    console.log(`-> ${source}`);
  }

  const formattedContext = formatContext(chunks);
  const augmentedPrompt = `
    Context recovered from documentation: 
    ----
    ${formattedContext}
    ----
    Based SOLELY on the preceding context, answer the following question.
    If the information is not in the context, clearly state that you do not have that information.
    Cite the source (file name and section) whenever possible.
    Question: ${question}
  `;

  const callback = onChunk ?? (() => undefined);
  const response = await streamClaudeWithCallback(
    augmentedPrompt,
    callback,
    RAG_SYSTEM_PROMPT,
  );

  return response;
}
