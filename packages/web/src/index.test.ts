import { WEB_DOMAIN as metadata } from './domain.js';
import { describe, expect, it, vi } from 'vitest';
import { fetchWebTarget, inspectWebTarget, WEB_DOMAIN, type WebFetcher } from './index';

describe('web domain', () => {
  it('declares web workflow commands', () => {
    expect(WEB_DOMAIN.name).toBe('web');
    expect(WEB_DOMAIN).toBe(metadata);
    expect(metadata.capabilities).toMatchObject({
      usesNetwork: true,
      writesFiles: false,
      executesShell: false,
    });
    expect(WEB_DOMAIN.commands.map((command) => command.name)).toEqual(['inspect', 'fetch']);
  });

  it('previews inspection without network access by default', async () => {
    await expect(inspectWebTarget('https://example.com')).resolves.toEqual({
      schemaVersion: 1,
      status: 'preview',
      url: 'https://example.com/',
      headers: {},
    });
  });

  it('prefixes URLs lacking a scheme with https by default', async () => {
    await expect(inspectWebTarget('example.com')).resolves.toEqual({
      schemaVersion: 1,
      status: 'preview',
      url: 'https://example.com/',
      headers: {},
    });
  });

  it('rejects invalid or unsupported URLs before network access', async () => {
    await expect(inspectWebTarget('file:///tmp/report.html', { yes: true })).rejects.toThrow(
      'Web URL is invalid.'
    );
  });

  it('inspects a web target when confirmed', async () => {
    const fetcher: WebFetcher = async () => ({
      status: 200,
      statusText: 'OK',
      headers: {
        forEach(callback) {
          callback('text/html', 'content-type');
        },
      },
      async text() {
        return '';
      },
    });

    await expect(inspectWebTarget('https://example.com', { yes: true, fetcher })).resolves.toEqual({
      schemaVersion: 1,
      status: 'ok',
      url: 'https://example.com/',
      statusCode: 200,
      statusText: 'OK',
      headers: {
        'content-type': 'text/html',
      },
    });
  });

  it('fetches content when confirmed', async () => {
    let requestInit: Parameters<WebFetcher>[1];
    const fetcher: WebFetcher = async (_url, init) => {
      requestInit = init;

      return {
        status: 200,
        statusText: 'OK',
        async text() {
          return 'Hello from the web';
        },
      };
    };

    await expect(
      fetchWebTarget('https://example.com', { yes: true, fetcher })
    ).resolves.toMatchObject({
      status: 'ok',
      body: 'Hello from the web',
      bodyLength: 18,
      bodyTruncated: false,
      maxBodyLength: 4000,
    });
    expect(requestInit?.redirect).toBe('manual');
  });

  it('bounds fetched bodies and reports truncation', async () => {
    const fetcher: WebFetcher = async () => ({
      status: 200,
      statusText: 'OK',
      async text() {
        return 'abcdef';
      },
    });

    await expect(
      fetchWebTarget('https://example.com', { yes: true, fetcher, maxBodyLength: 3 })
    ).resolves.toMatchObject({
      status: 'ok',
      body: 'abc',
      bodyLength: 6,
      bodyLengthExact: true,
      bodyTruncated: true,
      maxBodyLength: 3,
    });
  });

  it('stops streaming responses at the download limit without buffering the full body', async () => {
    let readIndex = 0;
    let cancelled = false;
    let aborted = false;
    const chunks = [new TextEncoder().encode('abc'), new TextEncoder().encode('def')];
    const fetcher: WebFetcher = async (_url, init) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
      });

      return {
        status: 200,
        statusText: 'OK',
        body: {
          getReader() {
            return {
              async read() {
                const value = chunks[readIndex];
                readIndex += 1;
                return value ? { done: false, value } : { done: true };
              },
              async cancel() {
                cancelled = true;
              },
            };
          },
        },
        async text() {
          throw new Error('streaming response should not use text()');
        },
      };
    };

    await expect(
      fetchWebTarget('https://example.com', {
        yes: true,
        fetcher,
        maxBodyLength: 3,
        maxResponseBytes: 4,
      })
    ).resolves.toMatchObject({
      body: 'abc',
      bodyLength: 4,
      bodyLengthExact: false,
      bodyTruncated: true,
      responseBytesRead: 4,
      maxResponseBytes: 4,
    });
    expect(cancelled).toBe(true);
    expect(aborted).toBe(true);
  });

  it('maps network failures to structured web errors', async () => {
    const fetcher: WebFetcher = async () => {
      throw new Error('connection refused');
    };

    await expect(
      inspectWebTarget('https://example.com', { yes: true, fetcher })
    ).rejects.toMatchObject({
      code: 'WEB_REQUEST_FAILED',
      message: 'Web request failed.',
      fix: 'Check the URL, network connection, DNS, TLS, and proxy settings, then run the command again.',
    });
  });

  it('times out confirmed web inspections', async () => {
    const fetcher: WebFetcher = async () => new Promise(() => {});

    await expect(
      inspectWebTarget('https://example.com', { yes: true, fetcher, timeoutMs: 1 })
    ).rejects.toMatchObject({
      code: 'WEB_REQUEST_FAILED',
      message: 'Web request failed.',
      why: 'ZaoWu tried to send a HEAD request to `https://example.com/`, but it did not complete within 1ms.',
    });
  });

  it('maps response body read failures to structured web errors', async () => {
    const fetcher: WebFetcher = async () => ({
      status: 200,
      statusText: 'OK',
      async text() {
        throw new Error('body stream failed');
      },
    });

    await expect(
      fetchWebTarget('https://example.com', { yes: true, fetcher })
    ).rejects.toMatchObject({
      code: 'WEB_REQUEST_FAILED',
      message: 'Web request failed.',
      fix: 'Try `zw web inspect <url> --yes` first, then retry fetch or inspect the server response outside ZaoWu.',
    });
  });

  it('times out response body reads', async () => {
    let aborted = false;
    const fetcher: WebFetcher = async (_url, init) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
      });

      return {
        status: 200,
        statusText: 'OK',
        async text() {
          return new Promise(() => {});
        },
      };
    };

    await expect(
      fetchWebTarget('https://example.com', { yes: true, fetcher, timeoutMs: 1 })
    ).rejects.toMatchObject({
      code: 'WEB_REQUEST_FAILED',
      message: 'Web request failed.',
      why: 'ZaoWu received a response from `https://example.com/`, but the response body was not readable within 1ms.',
    });
    expect(aborted).toBe(true);
  });

  it('decodes streamed bodies using the response charset', async () => {
    // 'café' encoded as latin1: 0x63 0x61 0x66 0xe9. Decoding those bytes as
    // UTF-8 would produce a replacement character instead of 'é'.
    const latin1Bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]);
    let readIndex = 0;
    const fetcher: WebFetcher = async () => ({
      status: 200,
      statusText: 'OK',
      headers: {
        forEach(callback: (value: string, key: string) => void) {
          callback('text/html; charset=iso-8859-1', 'content-type');
        },
      },
      body: {
        getReader() {
          return {
            async read() {
              if (readIndex === 0) {
                readIndex += 1;
                return { done: false as const, value: latin1Bytes };
              }
              return { done: true as const };
            },
            async cancel() {},
          };
        },
      },
      async text() {
        throw new Error('streaming response should not use text()');
      },
    });

    await expect(
      fetchWebTarget('https://example.com', { yes: true, fetcher })
    ).resolves.toMatchObject({
      body: 'café',
      bodyLength: 4,
    });
  });

  it('reads the actual charset parameter even after a quoted note or similarly named parameter', async () => {
    const fetcher: WebFetcher = async () =>
      new Response('中文 🌱', {
        headers: {
          'content-type': 'text/plain; note="charset=latin1"; x-charset=latin1; charset=UTF-8',
        },
      });
    await expect(
      fetchWebTarget('https://example.test/report', { yes: true, fetcher })
    ).resolves.toMatchObject({ body: '中文 🌱', bodyLengthExact: true });
  });

  it('keeps complete Unicode characters at byte and display boundaries', async () => {
    const opts = { yes: true, fetcher: async () => new Response('a🌱b') };
    await expect(
      fetchWebTarget('https://example.test/report', { ...opts, maxBodyLength: 2 })
    ).resolves.toMatchObject({ body: 'a', bodyLength: 4, bodyTruncated: true });
    await expect(
      fetchWebTarget('https://example.test/report', { ...opts, maxResponseBytes: 3 })
    ).resolves.toMatchObject({
      body: 'a',
      bodyLength: 1,
      bodyLengthExact: false,
      responseBytesRead: 3,
    });
    await expect(
      fetchWebTarget('https://example.test/report', { ...opts, maxResponseBytes: 5 })
    ).resolves.toMatchObject({ body: 'a🌱', bodyLength: 3, bodyLengthExact: false });
  });

  it.each([302, 404])('reports the HTTP %i response from the confirmed URL', async (status) => {
    const fetcher = vi.fn(
      async () => new Response('Result', { status, headers: { location: '/next' } })
    );
    await expect(
      fetchWebTarget('https://example.test/page', { yes: true, fetcher })
    ).resolves.toMatchObject({
      url: 'https://example.test/page',
      statusCode: status,
      body: 'Result',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      'https://example.test/page',
      expect.objectContaining({ redirect: 'manual' })
    );
  });
});
