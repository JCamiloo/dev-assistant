import * as readline from 'readline';
import { processDirectory } from '../rag/chunker.js';
import { generateEmbeddings } from '../rag/embeddings.js';
import { VectorStore } from '../rag/vector-store.js';
import { config } from '../config.js';
import { resetStore } from '../rag/retriever.js';
import { DevAssistantAgent } from '../agent/agent.js';
import { ALL_TOOLS_DEFINITIONS } from '../agent/tool-registry.js';
import { checkGuardrails, createRateLimiter } from '../security/guardrails.js';
import { calculateCost } from '../utils/cost-calculator.js';

async function ingestDocs(docsPath: string): Promise<void> {
  console.log(`\nStarting ingestion from: ${docsPath}`);

  const chunks = await processDirectory(docsPath);

  if (chunks.length === 0) {
    console.log('No .md files found in the directory.');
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
  console.log('Vector store updated — ready for searches\n');
}

export async function startCLI(): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const devAssistantAgent = new DevAssistantAgent();
  const rateLimiter = createRateLimiter();

  console.log('╔════════════════════════════════════════╗');
  console.log('║         DevAssistant v1.0              ║');
  console.log('║    Documentation and Code Agent       ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log('💬 Type your question and press Enter.');
  console.log('💡 Tip: use /ingest to load documentation');
  console.log('   Commands: /ingest [path],');
  console.log('             /clear, /stats, /tools, /exit');
  console.log('');

  const promptUser = () => {
    rl.question('You: ', async (input) => {
      const userInput = input.trim();

      if (!userInput) {
        promptUser();
        return;
      }

      if (userInput === '/stats') {
        const stats = devAssistantAgent.getStats();
        const sessionCost = calculateCost({
          inputTokens: stats.inputTokens,
          outputTokens: stats.outputTokens,
          model: config.anthropicModel,
        });

        console.log(`\n📊 Conversation statistics:`);
        console.log(`   • Turns: ${stats.turns}`);
        console.log(`   • Accumulated input tokens: ${stats.inputTokens}`);
        console.log(`   • Accumulated output tokens: ${stats.outputTokens}`);
        console.log(`   • Estimated session cost: ${sessionCost.formatted}`);
        console.log(
          `   • Tool calls in last turn: ${stats.toolCallsLastTurn}\n`,
        );
        promptUser();
        return;
      }

      if (userInput === '/clear') {
        devAssistantAgent.clearHistory();
        promptUser();
        return;
      }

      if (userInput === '/exit') {
        const stats = devAssistantAgent.getStats();
        const sessionCost = calculateCost({
          inputTokens: stats.inputTokens,
          outputTokens: stats.outputTokens,
          model: config.anthropicModel,
        });

        console.log(`\n👋 Ending conversation. Final statistics:`);
        console.log(`   • Turns: ${stats.turns}`);
        console.log(`   • Accumulated input tokens: ${stats.inputTokens}`);
        console.log(`   • Accumulated output tokens: ${stats.outputTokens}`);
        console.log(`   • Estimated session cost: ${sessionCost.formatted}`);

        rl.close();
        return;
      }

      if (userInput === '/tools') {
        console.log(`\n Available tools (${ALL_TOOLS_DEFINITIONS.length}):`);
        for (const tool of ALL_TOOLS_DEFINITIONS) {
          const params = Object.keys(tool.input_schema.properties).join(', ');
          console.log(`   • ${tool.name}(${params})`);
          console.log(`     ${tool.description.split('.')[0]}.`);
        }
        console.log('');
        promptUser();
        return;
      }

      if (userInput.startsWith('/ingest')) {
        const inputParts = userInput.split(' ');
        const docsDirectory = inputParts[1] ?? config.docsPath;

        try {
          await ingestDocs(docsDirectory);
        } catch (error) {
          const err = error as Error;
          console.log(`\nIngestion error: ${err.message}`);
        }

        console.log('');
        promptUser();
        return;
      }

      try {
        const guardrail = checkGuardrails(userInput, rateLimiter);
        if (!guardrail.safe) {
          console.log(`\n${guardrail.reason}`);
          promptUser();
          return;
        }

        const secureText = guardrail.sanitized;
        process.stdout.write(`\nDevAssistantAgent: `);
        const response = await devAssistantAgent.chat(
          secureText,
          (fragment) => {
            process.stdout.write(fragment);
          },
        );

        process.stdout.write(`\n`);
        if (response.toolsUsed.length > 0) {
          const uniqueTools = [new Set(response.toolsUsed)];
          console.log(`\nTools used: ${uniqueTools}`);
        }
        console.log('');
      } catch (error) {
        console.error(`Error adding user message: ${(error as Error).message}`);
      }
      promptUser();
    });
  };
  promptUser();
}
