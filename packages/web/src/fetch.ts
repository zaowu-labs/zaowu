import type { WebResponseLike, WebFetcher, WebFetchResult } from './contracts.js';
import { MIMEType } from 'node:util';
import {
  assertWebUrl,
  normalizeTimeoutMs,
  requestWebTarget,
  normalizeMaxBodyLength,
  normalizeMaxResponseBytes,
  WebRequestTimeoutError,
  withTimeout,
  webRequestFailedError,
} from './request.js';

/**
 * Text decoder honoring the response `Content-Type` charset. Unknown or
 * missing charsets fall back to UTF-8 so decoding never fails outright.
 */
const createResponseTextDecoder = (response: WebResponseLike): InstanceType<typeof TextDecoder> => {
  let contentType: string | undefined;

  response.headers?.forEach((value, key) => {
    if (key.toLowerCase() === 'content-type') {
      contentType = value;
    }
  });

  if (contentType) {
    try {
      const charset = new MIMEType(contentType).params.get('charset');
      if (charset) return new TextDecoder(charset.replace(/^'(.+)'$/, '$1'));
    } catch {
      // Invalid media type or unsupported charset label.
    }
  }

  return new TextDecoder();
};

export const fetchWebTarget = async (
  url: string,
  options: {
    yes?: boolean;
    fetcher?: WebFetcher;
    maxBodyLength?: number;
    maxResponseBytes?: number;
    timeoutMs?: number;
  } = {}
): Promise<WebFetchResult> => {
  const normalizedUrl = assertWebUrl(url);
  const timeoutMs = normalizeTimeoutMs(options.timeoutMs);

  if (!options.yes) {
    return {
      schemaVersion: 1,
      status: 'preview',
      url: normalizedUrl,
    };
  }

  const request = await requestWebTarget(normalizedUrl, 'GET', options.fetcher, timeoutMs);
  const response = request.response;
  const maxBodyLength = normalizeMaxBodyLength(options.maxBodyLength);
  const maxResponseBytes = normalizeMaxResponseBytes(options.maxResponseBytes);
  let body: string;
  let bodyLength: number;
  let bodyLengthExact = true;
  let responseBytesRead: number;
  let reader: ReturnType<NonNullable<WebResponseLike['body']>['getReader']> | undefined;

  try {
    if (response.body) {
      reader = response.body.getReader();
      const decoder = createResponseTextDecoder(response);
      const bodyDeadline = request.deadline;
      let preview = '';
      let observedCharacters = 0;
      let observedBytes = 0;

      while (true) {
        const remainingMs = bodyDeadline - Date.now();

        if (remainingMs <= 0) {
          throw new WebRequestTimeoutError(timeoutMs);
        }

        const chunk = await withTimeout(reader.read(), remainingMs);

        if (chunk.done) {
          const finalText = decoder.decode();
          observedCharacters += finalText.length;
          preview += finalText.slice(0, Math.max(0, maxBodyLength - preview.length));
          break;
        }

        const value = chunk.value ?? new Uint8Array();
        const remainingBytes = maxResponseBytes - observedBytes;
        const accepted = value.subarray(0, Math.max(0, remainingBytes));
        observedBytes += accepted.byteLength;
        const text = decoder.decode(accepted, { stream: true });
        observedCharacters += text.length;
        preview += text.slice(0, Math.max(0, maxBodyLength - preview.length));

        if (accepted.byteLength < value.byteLength || observedBytes >= maxResponseBytes) {
          bodyLengthExact = false;
          // The following bytes might complete a character. Flush only at true EOF.
          break;
        }
      }

      body = preview;
      bodyLength = observedCharacters;
      responseBytesRead = observedBytes;
    } else {
      const remainingMs = request.deadline - Date.now();
      if (remainingMs <= 0) throw new WebRequestTimeoutError(timeoutMs);
      const fullBody = await withTimeout(response.text(), remainingMs);
      body = fullBody.slice(0, maxBodyLength);
      bodyLength = fullBody.length;
      responseBytesRead = Buffer.byteLength(fullBody, 'utf8');
    }
  } catch (error) {
    request.abort();

    const bodyFix =
      'Try `zw web inspect <url> --yes` first, then retry fetch or inspect the server response outside ZaoWu.';

    if (error instanceof WebRequestTimeoutError) {
      throw webRequestFailedError(
        `ZaoWu received a response from \`${normalizedUrl}\`, but the response body was not readable within ${error.timeoutMs}ms.`,
        bodyFix
      );
    }

    throw webRequestFailedError(
      `ZaoWu received a response from \`${normalizedUrl}\`, but could not read the response body.`,
      bodyFix
    );
  } finally {
    request.abort();
    try {
      void Promise.resolve(reader?.cancel?.()).catch(() => {});
    } catch {
      /* Cleanup must not mask the result. */
    }
    try {
      reader?.releaseLock?.();
    } catch {
      /* A pending custom reader may reject release. */
    }
  }

  const bodyTruncated = !bodyLengthExact || bodyLength > maxBodyLength;
  // Character limits are measured in UTF-16 units. Keep complete code points
  // when a display boundary falls between a supplementary character's surrogates.
  if (bodyTruncated && /[\ud800-\udbff]$/u.test(body)) body = body.slice(0, -1);

  return {
    schemaVersion: 1,
    status: 'ok',
    url: normalizedUrl,
    statusCode: response.status,
    statusText: response.statusText,
    body,
    bodyLength,
    bodyLengthExact,
    bodyTruncated,
    maxBodyLength,
    responseBytesRead,
    maxResponseBytes,
  };
};
