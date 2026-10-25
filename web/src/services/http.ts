export type TokenProvider = () => Promise<string | null>;

export class ApiError extends Error {
  readonly status: number;
  readonly details: unknown;
  readonly isNetworkError: boolean;

  constructor(message: string, options?: { status?: number; details?: unknown; isNetworkError?: boolean }) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status ?? 0;
    this.details = options?.details;
    this.isNetworkError = options?.isNetworkError ?? false;
  }
}

function getMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const candidate = payload as Record<string, unknown>;
    if (typeof candidate.error === 'string' && candidate.error.trim()) return candidate.error;
    if (typeof candidate.message === 'string' && candidate.message.trim()) return candidate.message;
  }
  return fallback;
}

export class ApiClient {
  private reads = new Map<string, Promise<unknown>>();
  invalidateReads() { this.reads.clear(); }
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: TokenProvider
  ) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const writing = (init.method ?? 'GET') !== 'GET';
    if (writing) this.reads.clear();
    try { return await this.execute<T>(path, init, token); }
    finally { if (writing) this.reads.clear(); }
  }

  private async execute<T>(path: string, init: RequestInit, token: string | null): Promise<T> {
    const isFormData = init.body instanceof FormData;
    const headers = new Headers(init.headers);
    if (!isFormData && init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    } catch (error) {
      throw new ApiError('Não foi possível conectar ao servidor do Love JT.', {
        details: error,
        isNetworkError: true
      });
    }

    const text = response.status === 204 ? '' : await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new ApiError('O servidor retornou uma resposta inválida.', {
            status: response.status,
            details: text
          });
        }
      }
    }

    if (!response.ok) {
      const fallback = response.status >= 500
        ? 'O servidor não conseguiu concluir esta ação. Tente novamente em instantes.'
        : `Erro ${response.status} ao acessar o servidor.`;
      throw new ApiError(import.meta.env.PROD && response.status >= 500 ? fallback : getMessage(payload, fallback), {
        status: response.status,
        details: payload
      });
    }

    return payload as T;
  }

  async get<T>(path: string): Promise<T> {
    const token = await this.getToken();
    // Only identical concurrent JSON GETs, for this exact credential/context.
    // The key never leaves memory; no completed-response cache or write retry.
    const key = JSON.stringify([path, token]);
    const pending = this.reads.get(key);
    if (pending) return pending as Promise<T>;
    const request = this.execute<T>(path, { method: 'GET' }, token).finally(() => {
      if (this.reads.get(key) === request) this.reads.delete(key);
    });
    this.reads.set(key, request);
    return request;
  }

  async streamEvents(
    path: string,
    options: { signal: AbortSignal; onEvent: (eventName: string) => void }
  ) {
    const token = await this.getToken();
    const headers = new Headers({ Accept: 'text/event-stream' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { headers, signal: options.signal });
    } catch (error) {
      if (options.signal.aborted) return;
      throw new ApiError('Não foi possível conectar ao servidor do Love JT.', {
        details: error,
        isNetworkError: true
      });
    }
    if (!response.ok || !response.body) {
      throw new ApiError('Não foi possível acompanhar atualizações da Agenda.', {
        status: response.status
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (!options.signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = `${buffer}${decoder.decode(value, { stream: true })}`.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const eventLine = block.split('\n').find((line) => line.startsWith('event:'));
        if (eventLine) options.onEvent(eventLine.slice(6).trim());
        boundary = buffer.indexOf('\n\n');
      }
    }
  }

  async getBlob(path: string) {
    const token = await this.getToken();
    const headers = new Headers({ Accept: 'image/*' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { headers });
    } catch (error) {
      throw new ApiError('Não foi possível carregar a imagem para exportação.', {
        details: error,
        isNetworkError: true,
      });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const fallback = 'Não foi possível carregar a imagem para exportação.';
      throw new ApiError(import.meta.env.PROD && response.status >= 500 ? fallback : getMessage(payload, fallback), {
        status: response.status,
        details: payload,
      });
    }
    const contentType = response.headers.get('Content-Type') ?? '';
    if (!contentType.toLowerCase().startsWith('image/')) {
      throw new ApiError('O recurso de exportação não é uma imagem válida.', {
        status: response.status,
        details: { contentType },
      });
    }
    const blob = await response.blob();
    if (!blob.size) {
      throw new ApiError('O recurso de exportação está vazio.', { status: response.status });
    }
    if (!blob.type.startsWith('image/')) {
      throw new ApiError('O recurso de exportação não é uma imagem válida.', {
        status: response.status,
        details: { contentType: blob.type },
      });
    }
    return blob;
  }

  post<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }

  put<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'PUT',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }

  patch<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }

  delete<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'DELETE',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }
}

export interface ApiEnvelope<T> {
  data: T;
}
