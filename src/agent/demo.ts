import { DevAssistantAgent } from './agent.js';

function logSeparator(): void {
  console.log('\n' + '═'.repeat(60) + '\n');
}

function printScenarioDetails(
  scenarioNumber: number,
  title: string,
  description: string,
): void {
  console.log(`SCENARIO ${scenarioNumber}: ${title}`);
  console.log(`   ${description}`);
  console.log('');
}

function printStats(devAssistant: DevAssistantAgent): void {
  const stats = devAssistant.getStats();
  console.log(
    `\nStats: ${stats.inputTokens} input tokens | ` +
      `${stats.outputTokens} output tokens | ` +
      `Tools used: ${stats.toolCallsLastTurn}`,
  );
}

async function pauseExecution(ms: number = 800): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

// === Demonstration scenarios ===

/**
 * Scenario 1: Code exploration
 * Demonstrates how the agent uses read_file or search_code to inspect the codebase.
 */
async function exploreCode(
  devAssistantAgent: DevAssistantAgent,
): Promise<void> {
  printScenarioDetails(
    1,
    'Code exploration',
    'The agent reads a project file to answer questions about its exports',
  );

  const question =
    'Which functions and values does the src/rag/retriever.ts file export?';
  console.log(`User: ${question}\n`);
  console.log('DevAssistant: ');

  const response = await devAssistantAgent.chat(question, (fragment) => {
    process.stdout.write(fragment);
  });

  process.stdout.write('\n');

  if (response.toolsUsed.length > 0) {
    console.log(`\n🔧 Tools used: ${response.toolsUsed.join(', ')}`);
  }

  printStats(devAssistantAgent);
}

/**
 * Scenario 2: Documentation search (RAG as a tool)
 * Demonstrates search_docs. If no docs are available, the agent indicates this gracefully.
 */
async function searchDocumentation(
  devAssistantAgent: DevAssistantAgent,
): Promise<void> {
  printScenarioDetails(
    2,
    'Documentation search',
    'The agent uses search_docs to find information in ingested docs',
  );

  const question =
    'How are API requests authenticated according to the documentation?';
  console.log(`User: ${question}\n`);
  console.log('DevAssistant: ');

  const response = await devAssistantAgent.chat(question, (fragment) => {
    process.stdout.write(fragment);
  });

  process.stdout.write('\n');

  if (response.toolsUsed.length > 0) {
    console.log(`\nTools used: ${response.toolsUsed.join(', ')}`);
  } else {
    console.log(
      '\nTip: Run npm run ingest to load documentation and test search_docs',
    );
  }

  printStats(devAssistantAgent);
}

/**
 * Scenario 3: Multi-tool task
 * Demonstrates that the agent can chain multiple tools in a single response.
 */
async function executeMultiToolTask(
  devAssistantAgent: DevAssistantAgent,
): Promise<void> {
  printScenarioDetails(
    3,
    'Multi-tool task',
    'The agent chains list_files + read_file to complete a task',
  );

  const question =
    'List the files in src/agent and then read the contents of the agent system prompt.';
  console.log(`User: ${question}\n`);
  console.log('DevAssistant: ');

  const chatResponse = await devAssistantAgent.chat(question, (fragment) => {
    process.stdout.write(fragment);
  });

  process.stdout.write('\n');

  if (chatResponse.toolsUsed.length > 0) {
    console.log(`\n🔧 Tools used: ${chatResponse.toolsUsed.join(', ')}`);
  }

  printStats(devAssistantAgent);
}

/**
 * Scenario 4: Create an issue
 * Demonstrates create_issue — a tool with a real side effect (writes to disk).
 */
async function registerBugIssue(
  devAssistantAgent: DevAssistantAgent,
): Promise<void> {
  printScenarioDetails(
    4,
    'Create an issue',
    'The agent uses create_issue to record a task in ./issues/',
  );

  const question =
    'Create a bug issue: the vector store fails silently when ' +
    'DB_PATH points to a directory that does not exist. It should throw a clear error ' +
    'instead of creating the database in an unexpected location. ' +
    'Labels: bug, rag. Priority: high.';
  console.log(`User: ${question}\n`);
  console.log('DevAssistant: ');

  const response = await devAssistantAgent.chat(question, (fragment) => {
    process.stdout.write(fragment);
  });

  process.stdout.write('\n');

  if (response.toolsUsed.length > 0) {
    console.log(`\n🔧 Tools used: ${response.toolsUsed.join(', ')}`);
  }

  printStats(devAssistantAgent);
}

// === Main function ===

async function runDemo(): Promise<void> {
  console.log('');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║           DevAssistant — Automated Demo                    ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log('This demo runs 4 scenarios to demonstrate the capabilities');
  console.log('of DevAssistantAgent without requiring user input.');

  const devAssistant = new DevAssistantAgent();

  // Scenario 1
  logSeparator();
  await exploreCode(devAssistant);
  devAssistant.clearHistory();
  await pauseExecution();

  // Scenario 2
  logSeparator();
  await searchDocumentation(devAssistant);
  devAssistant.clearHistory();
  await pauseExecution();

  // Scenario 3
  logSeparator();
  await executeMultiToolTask(devAssistant);
  devAssistant.clearHistory();
  await pauseExecution();

  // Scenario 4
  logSeparator();
  await registerBugIssue(devAssistant);
  devAssistant.clearHistory();
  await pauseExecution();

  // Final summary
  logSeparator();
  console.log('Demo completed successfully');
  console.log('');
  console.log('Next steps:');
  console.log('  npm run dev       — Test the agent interactively');
  console.log('  npm run ingest    — Load documentation to use search_docs');
  console.log('  ls ./issues/      — Review the issue created in scenario 4');
  console.log('');
}

// Entry point
runDemo().catch((error: Error) => {
  console.error('Error in demo:', error.message);
  process.exit(1);
});
