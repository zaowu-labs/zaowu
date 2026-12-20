import type { AIAskResponse, AIAskRequest } from './contracts.js';
import { ZaoWuError, createContentOperationSubjects, readBoundedFile } from '@zaowu-labs/core';
import { assertAIRequestActive } from './transport.js';
import { DEFAULT_MAX_INPUT_CHARACTERS, assertAIStdinText } from './stdin.js';
import path from 'node:path';

const createCombinedPrompt = (
  prompt: string,
  filePath: string | undefined,
  fileContent: string | undefined,
  stdinText: string | undefined
): string =>
  [
    prompt,
    fileContent?.trim() ? `Input file: ${filePath}\n${fileContent}` : undefined,
    stdinText === undefined ? undefined : `Standard input:\n${stdinText}`,
  ]
    .filter((part): part is string => Boolean(part?.trim()))
    .join('\n\n');

const createInput = (
  prompt: string,
  filePath: string | undefined,
  fileContent: string | undefined,
  stdinText: string | undefined,
  combinedPrompt: string,
  maxInputCharacters: number
): AIAskResponse['input'] => {
  if (stdinText !== undefined) {
    return {
      source: prompt ? 'prompt+stdin' : 'stdin',
      promptCharacters: prompt.length,
      stdinCharacters: stdinText.length,
      combinedCharacters: combinedPrompt.length,
      maxInputCharacters,
    };
  }
  if (prompt && filePath) {
    return {
      source: 'prompt+file',
      promptCharacters: prompt.length,
      filePath,
      fileCharacters: fileContent?.length ?? 0,
      combinedCharacters: combinedPrompt.length,
      maxInputCharacters,
    };
  }

  if (filePath) {
    return {
      source: 'file',
      promptCharacters: 0,
      filePath,
      fileCharacters: fileContent?.length ?? 0,
      combinedCharacters: combinedPrompt.length,
      maxInputCharacters,
    };
  }

  return {
    source: 'prompt',
    promptCharacters: prompt.length,
    combinedCharacters: combinedPrompt.length,
    maxInputCharacters,
  };
};

export const assertPromptInput = (prompt: string, hasContext: boolean): void => {
  if (!prompt && !hasContext) {
    throw new ZaoWuError({
      code: 'AI_PROMPT_REQUIRED',
      message: 'AI prompt is required.',
      why: '`zw ai ask` needs a prompt, a readable `--file`, or piped text with `--stdin`.',
      fix: 'Pass an instruction, use `--file README.md`, or pipe text into `zw ai ask --stdin`.',
    });
  }
};

const assertInputSize = (combinedPrompt: string, maxInputCharacters: number): void => {
  assertPromptInput(combinedPrompt, false);

  if (combinedPrompt.length > maxInputCharacters) {
    throw new ZaoWuError({
      code: 'AI_INPUT_TOO_LARGE',
      message: 'AI input is too large.',
      why: `The combined prompt is ${combinedPrompt.length} characters, above the limit of ${maxInputCharacters}.`,
      fix: 'Use a shorter prompt or pass a smaller excerpt as input.',
    });
  }
};

export const prepareAIInput = async (
  request: AIAskRequest
): Promise<{
  prompt: string;
  combinedPrompt: string;
  input: AIAskResponse['input'];
}> => {
  assertAIRequestActive(request.signal);
  const prompt = request.prompt.trim();
  const { stdinText, filePath } = request;
  const maxInputCharacters = request.maxInputCharacters ?? DEFAULT_MAX_INPUT_CHARACTERS;

  if (
    !Number.isInteger(maxInputCharacters) ||
    maxInputCharacters <= 0 ||
    maxInputCharacters > DEFAULT_MAX_INPUT_CHARACTERS
  ) {
    throw new ZaoWuError({
      code: 'AI_INPUT_TOO_LARGE',
      message: 'AI input limit is invalid.',
      why: 'The input limit must be a positive integer no greater than 200,000 characters.',
      fix: 'Use the default limit or a smaller positive character limit.',
    });
  }
  assertPromptInput(prompt, Boolean(filePath) || stdinText !== undefined);
  if (stdinText !== undefined) {
    if (filePath)
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'AI input sources conflict.',
        why: 'A file and standard input both supply the additional context.',
        fix: 'Choose either the file or standard input.',
      });
    assertAIStdinText(stdinText);
  }

  const fileContent = filePath ? await readPromptFile(filePath, maxInputCharacters * 4) : undefined;
  const combinedPrompt = createCombinedPrompt(prompt, filePath, fileContent, stdinText);

  assertInputSize(combinedPrompt, maxInputCharacters);
  const actualSubjects = createContentOperationSubjects(combinedPrompt);
  if (
    request.expectedContentSubjects &&
    (request.expectedContentSubjects.length !== actualSubjects.length ||
      request.expectedContentSubjects.some((value, index) => value !== actualSubjects[index]))
  )
    throw new ZaoWuError({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'AI input changed after plan verification.',
      why: 'The input no longer matches the content authorized by the operation plan. No provider request was sent.',
      fix: 'Run the preview again and confirm its new fingerprint.',
    });

  return {
    prompt,
    combinedPrompt,
    input: createInput(
      prompt,
      filePath,
      fileContent,
      stdinText,
      combinedPrompt,
      maxInputCharacters
    ),
  };
};

/**
 * Content subjects (sha256 + length) for the exact combined prompt that would be
 * sent to the provider, including any file or standard input. Folding these into
 * an operation plan binds the confirmation fingerprint to the network payload,
 * so a prompt or file changed between preview and confirm invalidates the plan
 * instead of silently sending different content.
 */
export const resolveAIRequestContentSubjects = async (request: AIAskRequest): Promise<string[]> => {
  const prepared = await prepareAIInput(request);

  return createContentOperationSubjects(prepared.combinedPrompt);
};

const readPromptFile = async (filePath: string, maxBytes: number): Promise<string> => {
  const invalidText = () =>
    new ZaoWuError({
      code: 'AI_INPUT_FILE_READ_FAILED',
      message: 'AI input must be readable UTF-8 text.',
      why: 'Binary documents and invalid UTF-8 cannot be sent as extracted text through --file.',
      fix: 'Convert PDF/DOCX with zw doc convert to a fresh text or Markdown output, inspect it, then pass that output to --file. Export spreadsheets as reviewed CSV.',
    });
  if (
    ['.pdf', '.docx', '.xlsx', '.zip', '.png', '.jpg', '.jpeg', '.gif'].includes(
      path.extname(filePath).toLowerCase()
    )
  )
    throw invalidText();
  const buffer = await readBoundedFile(filePath, maxBytes, {
    failed: {
      code: 'AI_INPUT_FILE_READ_FAILED',
      message: 'Could not read AI input file.',
      why: `ZaoWu could not read \`${filePath}\` as a regular file.`,
      fix: 'Check the path and file permissions, then run the command again.',
    },
    tooLarge: {
      code: 'AI_INPUT_TOO_LARGE',
      message: 'AI input file is too large.',
      why: `The file exceeds ${maxBytes} bytes.`,
      fix: 'Use a smaller UTF-8 text file or split the input.',
    },
  });
  if (buffer.includes(0)) throw invalidText();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw invalidText();
  }
};
