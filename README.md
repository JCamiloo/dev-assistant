# DevAssistant

> Intelligent technical documentation agent with RAG, Function Calling, and the Claude API.

DevAssistant is a conversational CLI that combines **Retrieval Augmented Generation (RAG)** with an **autonomous agent** powered by Anthropic's Claude. It uses **OpenAI `text-embedding-3-small`** to generate embeddings for the RAG pipeline and **Claude (Anthropic)** as the LLM for the conversational agent. It lets you load technical documentation into a vector database and answer questions about it with precise source citations, as well as explore and search code autonomously through tools.

---

## Features

- **RAG over Markdown documentation** — indexes `.md` files in a local vector store (SQLite + sqlite-vec) and answers with exact source citations.
- **Autonomous agent** — agentic loop with up to 8 tool calls per turn: lists files, reads code, and searches for patterns in the codebase.
- **Response streaming** — real-time output directly in the terminal.
- **Security guardrails** — prompt-injection detection (English and Spanish), input sanitization, and configurable rate limiting.
- **Cost calculator** — estimates the USD cost of each session based on the model and consumed tokens.
- **OpenAI embeddings** — the RAG pipeline uses OpenAI's `text-embedding-3-small` for indexing and vector-similarity search. The conversational agent exclusively uses Claude (Anthropic).

---

## Table of Contents

- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [Available Commands](#available-commands)
- [Architecture](#architecture)
- [Project Structure](#project-structure)

---

## Prerequisites

| Tool                        | Minimum Version |
| --------------------------- | --------------- |
| Node.js                     | 18+             |
| npm                         | 9+              |
| Anthropic API key           | —               |
| OpenAI API key (embeddings) | —               |

---

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/DevTalles-corp/node-dev-assistant
cd dev-assistant

# 2. Install dependencies
npm install
```

---

## Configuration

Copy the environment-variable template and add your credentials:

```bash
cp .env.template .env
```

Edit `.env` with your values:

```env
# API keys
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...

# LLM provider: anthropic | openai
MODEL_PROVIDER=anthropic

# Models
ANTHROPIC_MODEL=claude-sonnet-4-6
OPENAI_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small

# RAG
DOCS_PATH=./docs/sample-project   # directory containing your .md files
DB_PATH=./data/vectors.db         # vector-store path
RAG_TOP_K=5                       # chunks to retrieve per search
```

> **Note:** Never commit the `.env` file. It is included in `.gitignore`.

---

## Usage

### Agent Mode (Recommended)

Start the interactive CLI with the complete agent:

```bash
npm run dev
# or
npm start
```

### Documentation Ingestion

Index your project's Markdown files to enable RAG:

```bash
npm run ingest
# or from the CLI:
/ingest ./docs/my-project
```

### Agent Demo

Run the demonstration flow without the interactive interface:

```bash
npm run demo
```

### Code Reviewer

Run the code-review exercise:

```bash
npm run review
```

---

## Available Commands

Inside the interactive CLI, you can use these commands:

| Command          | Description                                                                             |
| ---------------- | --------------------------------------------------------------------------------------- |
| `/ingest [path]` | Indexes `.md` files in the specified directory (defaults to `DOCS_PATH`).               |
| `/stats`         | Shows consumed tokens, turns, and estimated session cost.                              |
| `/tools`         | Lists the tools available to the agent, along with their signatures and descriptions.  |
| `/clear`         | Resets the agent's conversation history.                                               |
| `/exit`          | Ends the session and shows the final summary.                                           |

Any other text is sent directly to the agent.

---

## Architecture

```
User (CLI)
     │
     ▼
┌─────────────┐    guardrails     ┌──────────────────────┐
│   cli.ts    │ ────────────────► │  security/guardrails  │
│  (input)    │                   │  • Prompt injection   │
└─────────────┘                   │  • Rate limiting      │
     │                            │  • Sanitization       │
     ▼                            └──────────────────────┘
┌─────────────────┐
│ DevAssistantAgent│   agentic loop (max 8 tool calls/turn)
│   agent.ts       │◄────────────────────────────────────┐
└─────────────────┘                                      │
     │  streaming                                        │
     ▼                                              tool results
┌──────────────────┐     tool_use     ┌─────────────────┐
│  Claude API      │ ───────────────► │  Tool Executor  │
│  (Anthropic SDK) │                  │  • list_files   │
└──────────────────┘                  │  • read_file    │
                                      │  • search_code  │
                                      └─────────────────┘

RAG Pipeline (/ingest mode + direct query)
  Markdown files → Chunker → Embeddings (OpenAI text-embedding-3-small) → Vector Store (SQLite)
                                                                                │
  User question → Embeddings (OpenAI text-embedding-3-small) → Retriever ──────┘
                                                                    │
                                               Context → Claude (Anthropic) → Answer with sources
```

### RAG Flow

1. **Ingestion:** `.md` files are split into chunks by headings (`chunker.ts`), embeddings are generated with **OpenAI `text-embedding-3-small`**, and the results are stored in SQLite with `sqlite-vec`.
2. **Query:** the user's question is also embedded with **OpenAI `text-embedding-3-small`**, the `TOP_K` most similar chunks are retrieved, and an augmented prompt is built for **Claude (Anthropic)** to answer with source citations.

### Agent Flow

1. The user sends a message; the guardrails validate and sanitize it.
2. The agent calls Claude with the defined tools.
3. If Claude responds with `tool_use`, the executor invokes the tool and returns the result.
4. The loop repeats until `end_turn` or the limit of 8 tool calls is reached.

---

## Project Structure

```
dev-assistant/
├── src/
│   ├── index.ts                  # Entry point
│   ├── config.ts                 # Configuration from environment variables
│   ├── types.ts                  # Shared TypeScript types
│   ├── agent/
│   │   ├── agent.ts              # DevAssistantAgent — agentic loop
│   │   ├── demo.ts               # Demonstration script
│   │   ├── system-prompt.ts      # Agent system prompt
│   │   └── tool-registry.ts      # Registry of all tools
│   ├── chat/
│   │   ├── cli.ts                # Interactive CLI
│   │   └── conversation.ts       # Conversation-history management
│   ├── llm/
│   │   ├── anthropic-client.ts   # Anthropic SDK client
│   │   ├── prompts.ts            # Reusable prompts
│   │   └── streaming.ts          # Streaming helpers
│   ├── rag/
│   │   ├── chunker.ts            # Document chunking
│   │   ├── embeddings.ts         # Embedding generation (OpenAI)
│   │   ├── ingest.ts             # Standalone ingestion script
│   │   ├── rag-chain.ts          # Complete RAG chain
│   │   ├── retriever.ts          # Vector-similarity search
│   │   └── vector-store.ts       # SQLite + sqlite-vec CRUD operations
│   ├── security/
│   │   ├── guardrails.ts         # Prompt injection, rate limiting, sanitization
│   │   └── examples.ts           # Examples of blocked patterns
│   ├── tools/
│   │   ├── definitions.ts        # JSON schemas for the tools
│   │   ├── executor.ts           # Tool execution
│   │   └── agent-loop.ts         # Standalone agentic loop
│   ├── exercises/
│   │   └── code-reviewer.ts      # Exercise: code review with Claude
│   └── utils/
│       └── cost-calculator.ts    # USD cost estimation by model
├── docs/
│   └── sample-project/           # Example documentation for RAG
│       ├── README.md
│       ├── api-reference.md
│       └── getting-started.md
├── data/
│   └── vectors.db                # Vector store (generated at runtime)
├── .env.template                 # Environment-variable template
├── package.json
└── tsconfig.json
```
