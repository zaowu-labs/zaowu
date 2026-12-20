import { ZaoWuError } from '@zaowu-labs/core';
import type { WebFetcher, WebRequestContext } from './contracts.js';

const DEFAULT_MAX_BODY_LENGTH = 4000;
const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

export class WebRequestTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super('Web request timed out.');
  }
}

const WEB_REQUEST_RETRY_FIX =
  'Check the URL, network connection, DNS, TLS, and proxy settings, then run the command again.';

export const webRequestFailedError = (
  why: string,
  fix: string = WEB_REQUEST_RETRY_FIX
): ZaoWuError =>
  new ZaoWuError({
    code: 'WEB_REQUEST_FAILED',
    message: 'Web request failed.',
    why,
    fix,
  });

const normalizeNumericOption = (
  value: number | undefined,
  fallback: number,
  options: { allowZero?: boolean } = {}
): number =>
  Number.isFinite(value) && value !== undefined && (options.allowZero ? value >= 0 : value > 0)
    ? Math.floor(value)
    : fallback;

export const normalizeMaxBodyLength = (value: number | undefined): number =>
  normalizeNumericOption(value, DEFAULT_MAX_BODY_LENGTH, { allowZero: true });

export const normalizeTimeoutMs = (value: number | undefined): number =>
  normalizeNumericOption(value, DEFAULT_REQUEST_TIMEOUT_MS);

export const normalizeMaxResponseBytes = (value: number | undefined): number =>
  normalizeNumericOption(value, DEFAULT_MAX_RESPONSE_BYTES);

export const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      reject(new WebRequestTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
};

const webUrlInvalidError = (): ZaoWuError =>
  new ZaoWuError({
    code: 'WEB_URL_INVALID',
    message: 'Web URL is invalid.',
    why: '`zw web` accepts http or https URLs without embedded usernames/passwords.',
    fix: 'Run a command like `zw web inspect https://example.com --yes`.',
  });

export const assertWebUrl = (url: string): string => {
  let targetUrl = url.trim();

  if (!/^[a-z0-9+.-]+:\/\//i.test(targetUrl)) {
    if (targetUrl.includes('.') || targetUrl.includes(':')) {
      targetUrl = `https://${targetUrl}`;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw webUrlInvalidError();
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw webUrlInvalidError();
  }

  return parsed.toString();
};

const getFetcher = (fetcher?: WebFetcher): WebFetcher => {
  if (fetcher) {
    return fetcher;
  }

  if (typeof globalThis.fetch !== 'function') {
    throw new ZaoWuError({
      code: 'WEB_FETCH_UNAVAILABLE',
      message: 'Web fetch is unavailable in this runtime.',
      why: 'The current Node.js runtime does not expose `fetch`.',
      fix: 'Use Node.js 20.19.0 or newer.',
    });
  }

  return globalThis.fetch as unknown as WebFetcher;
};

export const requestWebTarget = async (
  url: string,
  method: string,
  fetcher: WebFetcher | undefined,
  timeoutMs: number
): Promise<WebRequestContext> => {
  const controller = new AbortController();
  const deadline = Date.now() + timeoutMs;

  try {
    const response = await withTimeout(
      getFetcher(fetcher)(url, { method, signal: controller.signal, redirect: 'manual' }),
      timeoutMs
    );

    return {
      response,
      deadline,
      abort() {
        controller.abort();
      },
    };
  } catch (error) {
    controller.abort();
    if (error instanceof ZaoWuError) {
      throw error;
    }

    if (error instanceof WebRequestTimeoutError) {
      controller.abort();

      throw webRequestFailedError(
        `ZaoWu tried to send a ${method} request to \`${url}\`, but it did not complete within ${error.timeoutMs}ms.`
      );
    }

    throw webRequestFailedError(
      `ZaoWu tried to send a ${method} request to \`${url}\`, but the request failed before a usable response was available.`
    );
  }
};
