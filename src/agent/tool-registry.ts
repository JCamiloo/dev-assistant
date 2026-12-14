import * as fs from 'fs/promises';
import * as path from 'path';
import { ToolDefinition } from '../types.js';
import { retrieveContext } from '../rag/retriever.js';
import { TOOL_DEFINITIONS } from '../tools/definitions.js';
import { executeTool } from '../tools/executor.js';

const SEARCH_DOCS_TOOL: ToolDefinition = {
  name: 'search_docs',
  description:
    'Search for information in ingested documentation using semantic search. ' +
    'Use it when the user asks how to use an API, about system concepts, ' +
    'or for any information that might be in the project technical documentation. ' +
    'Requires documents to be loaded with the /ingest command. ' +
    'Returns the most relevant chunks with their source and section.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'The question or topic to search for in the documentation.',
      },
      top_k: {
        type: 'number',
        description: 'Number of chunks to retrieve (default: 5, maximum: 10).',
      },
    },
    required: ['query'],
  },
};
const CREATE_ISSUE_TOOL: ToolDefinition = {
  name: 'create_issue',
  description:
    'Creates an issue or task in the project ./issues/ directory. ' +
    'Use it when the user wants to report a bug, record an improvement, ' +
    'or create a follow-up task. ' +
    'Issues are saved as Markdown files with automatic numbering.',
  input_schema: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Concise issue title.',
      },
      description: {
        type: 'string',
        description: 'Detailed description of the problem or task.',
      },
      labels: {
        type: 'array',
        items: { type: 'string' },
        description:
          "Optional labels (e.g. ['bug', 'enhancement', 'documentation']).",
      },
      priority: {
        type: 'string',
        enum: ['low', 'medium', 'high'],
        description: 'Issue priority (default: medium).',
      },
    },
    required: ['title', 'description'],
  },
};

async function executeSearchDocs(params: {
  query: string;
  topK?: number;
}): Promise<string> {
  try {
    const topK = Math.min(params.topK ?? 5, 10);
    const chunks = await retrieveContext(params.query, topK);

    if (chunks.length === 0) {
      return 'No documents founds for this query, make sure to ingest documentation using the /ingest command';
    }

    const results = chunks
      .map((chunk) => {
        const source = chunk.metadata.source;
        const section = chunk.metadata.heading;
        const score = (chunk.score * 100).toFixed(0);
        return `[SOURCE: ${source} | Section: ${section} | Relevance: ${score}%\n${chunk.content}]`;
      })
      .join('\n\n---\n\n');

    return `Found ${chunks.length} relevant fragments:\n\n${results}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error searching the documentation: ${message}`;
  }
}

async function executeCreateIssue(params: {
  title: string;
  description: string;
  labels?: string[];
  priority?: string;
}): Promise<string> {
  try {
    const issuesDir = './issues';
    await fs.mkdir(issuesDir, { recursive: true });

    const existingFiles = await fs.readdir(issuesDir);
    const existingIssues = existingFiles.filter((file) => file.endsWith('.md'));
    const issueNumber = existingIssues.length + 1;

    const formattedNumber = String(issueNumber).padStart(3, '0');
    const fileName = `issue-${formattedNumber}`;
    const fullPath = path.join(issuesDir, fileName);

    const date = new Date().toISOString().substring(0, 10);
    const labelsStr = params.labels?.join(', ') ?? 'No tags';
    const priority = params.priority ?? 'medium';
    const content = `
      # Issue #${issueNumber}: ${params.title}
      ## Metadata
      - **Date:** ${date}
      - **Priority:** ${priority}
      - **Tags:** ${labelsStr}
      - **State:** open
      ## Description
      ${params.description}
      ---
      *Issue created automatically by DevAssistant*
    `;

    await fs.writeFile(fullPath, content, 'utf-8');
    return `Issue created successfully: ${fullPath}\nTitle: ${params.title}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error creating the issue: ${message}`;
  }
}

export const ALL_TOOLS_DEFINITIONS: ToolDefinition[] = [
  ...TOOL_DEFINITIONS,
  SEARCH_DOCS_TOOL,
  CREATE_ISSUE_TOOL,
];

export async function executeAnyTool(
  name: string,
  params: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case 'list_files':
    case 'read_file':
    case 'search_code':
      return executeTool(name, params);
    case 'search_docs':
      return executeSearchDocs(params as { query: string; topK?: number });
    case 'create_issue':
      return executeCreateIssue(
        params as {
          title: string;
          description: string;
          labels?: string[];
          priority?: string;
        },
      );
    default:
      return `Error: unknown tool ${name}. Available tools: list_files, read_file, search_code, search_docs, create_issue`;
  }
}
