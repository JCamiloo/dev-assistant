import * as readline from "readline";
import { DOCUMENTATION_ASSISTANT_PROMPT } from "../llm/prompts.js";
import { Conversation } from "./conversation.js";
import { TOOL_DEFINITIONS } from "../tools/definitions.js";
import { processDirectory } from "../rag/chunker.js";
import { generateEmbeddings } from "../rag/embeddings.js";
import { VectorStore } from "../rag/vector-store.js";
import { config } from "../config.js";
import { resetStore, retrieveContext } from "../rag/retriever.js";
import { askWithRAG } from "../rag/rag-chain.js";

async function ingestDocs(docsPath: string): Promise<void> {
  console.log(`\nIniciando ingestión desde: ${docsPath}`);

  const chunks = await processDirectory(docsPath);

  if (chunks.length === 0) {
    console.log("No .md files found in the directory.");
    return;
  }

  console.log(`Generating embeddings for ${chunks.length} chunks...`);
  const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

  const store = new VectorStore(config.dbPath);
  store.clear();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const embedding = embeddings[i];
    if (chunk && embedding) store.insert(chunk, embedding);
  }

  console.log(`${store.size} chunks stored in ${config.dbPath}`);
  store.close();
  resetStore();
  console.log("Vector store updated — ready for searches\n");
}

export async function startCLI(): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const conversation = new Conversation(DOCUMENTATION_ASSISTANT_PROMPT);

  console.log("");
  console.log("💬 Ask your question and press Enter.");
  console.log(
    `   I have access to ${TOOL_DEFINITIONS.length} tools: ${TOOL_DEFINITIONS.map((t) => t.name).join(", ")}`,
  );
  console.log("   Commands: /ingest [path], /clear, /stats, /tools, /exit");
  console.log("");

  const promptUser = () => {
    rl.question("You: ", async (input) => {
      const userInput = input.trim();

      if (!userInput) {
        promptUser();
        return;
      }

      if (userInput === "/stats") {
        const stats = conversation.getStats();
        console.log(`\n📊 Conversation statistics:`);
        console.log(`   • Turns: ${stats.turns}`);
        console.log(`   • Accumulated input tokens: ${stats.inputTokens}`);
        console.log(`   • Accumulated output tokens: ${stats.outputTokens}`);
        console.log(
          `   • Estimated tokens in current context: ${conversation.estimateCurrentTokens()}\n`,
        );
        promptUser();
        return;
      }

      if (userInput === "/clear") {
        conversation.clear();
        promptUser();
        return;
      }

      if (userInput === "/exit") {
        const stats = conversation.getStats();
        console.log(`\n👋 Ending conversation. Final statistics:`);
        console.log(`   • Turns: ${stats.turns}`);
        console.log(`   • Accumulated input tokens: ${stats.inputTokens}`);
        console.log(`   • Accumulated output tokens: ${stats.outputTokens}`);
        rl.close();
        return;
      }

      if (userInput === "/tools") {
        console.log(`\n Available tools (${TOOL_DEFINITIONS.length}):`);
        for (const tool of TOOL_DEFINITIONS) {
          const params = Object.keys(tool.input_schema.properties).join(", ");
          console.log(`   • ${tool.name}(${params})`);
          console.log(`     ${tool.description.split(".")[0]}.`);
        }
        console.log("");
        promptUser();
        return;
      }

      if (userInput.startsWith("/ingest")) {
        const inputParts = userInput.split(" ");
        const docsDirectory = inputParts[1] ?? config.docsPath;

        try {
          await ingestDocs(docsDirectory);
        } catch (error) {
          const err = error as Error;
          console.log(`\nIngestion error: ${err.message}`);
        }

        console.log("");
        promptUser();
        return;
      }

      try {
        conversation.addUserMessage(userInput);
        const chunks = await retrieveContext(userInput);
        if (chunks.length == 0) {
          const message =
            "There's no documentation available in the vector store.\n" +
            "Use the /ingest command.";

          console.log(message);
        }
        const response = await askWithRAG(userInput, (outputChunk) => {
          process.stdout.write(outputChunk);
        });

        process.stdout.write(`\nClaude: ${response}\n\n`);
        conversation.addAssistantMessage(response);
      } catch (error) {
        console.error(`Error adding user message: ${(error as Error).message}`);
      }
      promptUser();
    });
  };
  promptUser();
}
