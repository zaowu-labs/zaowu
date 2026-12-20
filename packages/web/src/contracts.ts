export interface WebResponseLike {
  status: number;
  statusText: string;
  headers?: {
    forEach(callback: (value: string, key: string) => void): void;
  };
  body?: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: Uint8Array }>;
      cancel?(): Promise<void> | void;
      releaseLock?(): void;
    };
  } | null;
  text(): Promise<string>;
}

export type WebFetcher = (
  url: string,
  init?: {
    method?: string;
    signal?: AbortSignal;
    redirect?: 'manual';
  }
) => Promise<WebResponseLike>;

export interface WebInspectResult {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  url: string;
  statusCode?: number;
  statusText?: string;
  headers: Record<string, string>;
}

export interface WebFetchResult {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  url: string;
  statusCode?: number;
  statusText?: string;
  body?: string;
  bodyLength?: number;
  bodyLengthExact?: boolean;
  bodyTruncated?: boolean;
  maxBodyLength?: number;
  responseBytesRead?: number;
  maxResponseBytes?: number;
}

export interface WebRequestContext {
  response: WebResponseLike;
  deadline: number;
  abort(): void;
}
