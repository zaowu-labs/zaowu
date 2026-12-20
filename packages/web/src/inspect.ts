import type { WebFetcher, WebInspectResult } from './contracts.js';
import { assertWebUrl, normalizeTimeoutMs, requestWebTarget } from './request.js';

export const inspectWebTarget = async (
  url: string,
  options: { yes?: boolean; fetcher?: WebFetcher; timeoutMs?: number } = {}
): Promise<WebInspectResult> => {
  const normalizedUrl = assertWebUrl(url);
  const timeoutMs = normalizeTimeoutMs(options.timeoutMs);

  if (!options.yes) {
    return {
      schemaVersion: 1,
      status: 'preview',
      url: normalizedUrl,
      headers: {},
    };
  }

  const request = await requestWebTarget(normalizedUrl, 'HEAD', options.fetcher, timeoutMs);
  try {
    const { response } = request;
    const headers: Record<string, string> = {};
    response.headers?.forEach((value, key) => {
      Object.defineProperty(headers, key, { value, enumerable: true, configurable: true });
    });
    return {
      schemaVersion: 1,
      status: 'ok',
      url: normalizedUrl,
      statusCode: response.status,
      statusText: response.statusText,
      headers,
    };
  } finally {
    request.abort();
  }
};
