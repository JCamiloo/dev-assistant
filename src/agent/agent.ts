import Anthropic from '@anthropic-ai/sdk';
import { AGENT_SYSTEM_PROMPT } from './system-prompt.js';
import { AgentResponse } from '../types.js';
import { ALL_TOOLS_DEFINITIONS, executeAnyTool } from './tool-registry.js';
import { client } from '../llm/anthropic-client.js';
import { config } from '../config.js';

const MAX_TOOL_CALLS = 8;

export class DevAssistantAgent {
  private messages: Anthropic.Messages.MessageParam[] = [];
  private totalInputTokens: number = 0;
  private totalOutputTokens: number = 0;
  private turns: number = 0;
  private toolCallsLastTurn: number = 0;

  constructor(private readonly systemPrompt: string = AGENT_SYSTEM_PROMPT) {}

  async chat(
    userMessage: string,
    onChunk?: (fragment: string) => void,
  ): Promise<AgentResponse> {
    this.turns++;
    this.toolCallsLastTurn = 0;
    const toolsUsed: string[] = [];
    let inputTokenThisTurn = 0;
    let outputTokenThisTurn = 0;

    this.messages.push({ role: 'user', content: userMessage });
    console.log(`\nAgent processing turn ${this.turns}...`);
    const sdkTools = ALL_TOOLS_DEFINITIONS as Anthropic.Messages.Tool[];

    while (this.toolCallsLastTurn < MAX_TOOL_CALLS) {
      const response = await client.messages.create({
        model: config.anthropicModel,
        max_tokens: 4096,
        system: this.systemPrompt,
        tools: sdkTools,
        messages: this.messages,
      });

      inputTokenThisTurn += response.usage.input_tokens;
      outputTokenThisTurn += response.usage.output_tokens;
      this.totalInputTokens += response.usage.input_tokens;
      this.totalOutputTokens += response.usage.output_tokens;

      if (response.stop_reason === 'end_turn') {
        const finalText = response.content
          .filter(
            (block): block is Anthropic.Messages.TextBlock =>
              block.type === 'text',
          )
          .map((block) => block.text)
          .join('\n');

        if (onChunk) {
          const stream = await client.messages.stream({
            model: config.anthropicModel,
            max_tokens: 4096,
            system: this.systemPrompt,
            tools: sdkTools,
            messages: this.messages,
          });

          let streamedText = '';

          for await (const event of stream) {
            if (
              event.type === 'content_block_delta' &&
              event.delta.type === 'text_delta'
            ) {
              onChunk(event.delta.text);
              streamedText += event.delta.text;
            }
          }

          this.messages.push({
            role: 'assistant',
            content: streamedText,
          });

          console.log('Final response generated\n');

          return {
            text: streamedText || finalText,
            toolsUsed,
            inputTokens: inputTokenThisTurn,
            outputTokens: outputTokenThisTurn,
          };
        } else {
          this.messages.push({
            role: 'assistant',
            content: finalText,
          });

          console.log('Final response generated\n');

          return {
            text: finalText,
            toolsUsed,
            inputTokens: inputTokenThisTurn,
            outputTokens: outputTokenThisTurn,
          };
        }
      }

      if (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(
          (block): block is Anthropic.Messages.ToolUseBlock =>
            block.type === 'tool_use',
        );

        if (this.toolCallsLastTurn + toolUseBlocks.length > MAX_TOOL_CALLS) {
          console.warn(
            `Limit of ${MAX_TOOL_CALLS} tool calls reached this turn`,
          );
          const limitMessage =
            `I have reached the limit of ${MAX_TOOL_CALLS} tool calls per turn. ` +
            `To complete this task, try dividing it into more specific questions.`;

          this.messages.push({
            role: 'assistant',
            content: limitMessage,
          });

          return {
            text: limitMessage,
            toolsUsed,
            inputTokens: inputTokenThisTurn,
            outputTokens: outputTokenThisTurn,
          };
        }

        this.messages.push({
          role: 'assistant',
          content: response.content,
        });

        const results = await Promise.all(
          toolUseBlocks.map(async (block) => {
            this.toolCallsLastTurn++;
            const toolNum = this.toolCallsLastTurn;

            console.log(
              `Executing tool: ${block.name} (${JSON.stringify(block.input)} [${toolNum}/${MAX_TOOL_CALLS}])`,
            );

            const toolOutput = await executeAnyTool(
              block.name,
              block.input as Record<string, unknown>,
            );

            console.log(`Tool completed: ${block.name}`);
            toolsUsed.push(block.name);

            return toolOutput;
          }),
        );

        const toolResultContent: Anthropic.Messages.ToolResultBlockParam[] =
          toolUseBlocks.map((block, i) => ({
            type: 'tool_result',
            tool_use_id: block.id,
            content: results[i] ?? 'Error: empty result',
          }));

        this.messages.push({
          role: 'user',
          content: toolResultContent,
        });

        continue;
      }

      console.warn(
        `Unexpected stop reason: ${response.stop_reason ?? 'unkown'}`,
      );

      const unexpectedText = response.content
        .filter(
          (block): block is Anthropic.Messages.TextBlock =>
            block.type === 'text',
        )
        .map((block) => block.text)
        .join('');

      const unexpectedMessage =
        unexpectedText ||
        `Session ended: ${response.stop_reason ?? 'unkown reason'}`;

      this.messages.push({ role: 'assistant', content: unexpectedMessage });

      return {
        text: unexpectedMessage,
        toolsUsed,
        inputTokens: inputTokenThisTurn,
        outputTokens: outputTokenThisTurn,
      };
    }

    console.warn(`Limit of ${MAX_TOOL_CALLS} tool calls reached this turn`);
    const limitMessage =
      `I have reached the limit of ${MAX_TOOL_CALLS} tool calls per turn. ` +
      `To complete this task, try dividing it into more specific questions.`;

    this.messages.push({
      role: 'assistant',
      content: limitMessage,
    });

    return {
      text: limitMessage,
      toolsUsed,
      inputTokens: inputTokenThisTurn,
      outputTokens: outputTokenThisTurn,
    };
  }

  clearHistory(): void {
    this.messages = [];
    this.turns = 0;
    this.toolCallsLastTurn = 0;
    console.log('Agent history cleared');
  }

  getStats() {
    return {
      inputTokens: this.totalInputTokens,
      outputTokens: this.totalOutputTokens,
      turns: this.turns,
      toolCallsLastTurn: this.toolCallsLastTurn,
    };
  }
}
