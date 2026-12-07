import { DotaCoachError, HttpError, hostOf, NetworkError } from "../errors";

/**
 * Cliente HTTP con:
 *  - límite de ritmo (una petición cada `minIntervalMs`, en cola), para no pasar el
 *    límite gratuito de OpenDota (60/min y ~3000/día sin API key);
 *  - reintentos con backoff exponencial + jitter ante errores de red, 429 y 5xx;
 *  - respeto de la cabecera Retry-After;
 *  - timeout por petición.
 *
 * Recibe `fetch` como parámetro para no depender de Node ni del navegador.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
  fetch: FetchLike;
  /** Espacio mínimo entre peticiones (ms). */
  minIntervalMs?: number;
  /** Reintentos después del primer intento. */
  retries?: number;
  /** Retardo base del backoff (ms): base, 2·base, 4·base... */
  baseDelayMs?: number;
  timeoutMs?: number;
  /** Para tests: función de espera. */
  sleep?: (ms: number) => Promise<void>;
}

interface RequestOptions {
  method: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class HttpClient {
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;
  private readonly o: Required<HttpClientOptions>;

  constructor(options: HttpClientOptions) {
    this.o = {
      minIntervalMs: 1100,
      retries: 3,
      baseDelayMs: 1000,
      timeoutMs: 20_000,
      sleep: defaultSleep,
      ...options,
    };
  }

  /** GET que devuelve JSON. Las peticiones se ejecutan en serie respetando el ritmo. */
  getJson<T>(url: string): Promise<T> {
    const run = () => this.withRetries<T>(url, { method: "GET" });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /**
   * POST que devuelve JSON. Sin cuerpo lo usa OpenDota para pedir el parseo de una partida;
   * con cuerpo JSON y cabeceras, las consultas GraphQL de STRATZ.
   */
  postJson<T>(url: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const init: RequestOptions = { method: "POST", headers };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "content-type": "application/json", ...headers };
    }
    const run = () => this.withRetries<T>(url, init);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async withRetries<T>(url: string, init: RequestOptions): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.o.retries; attempt++) {
      const wait = this.lastRequestAt + this.o.minIntervalMs - Date.now();
      if (wait > 0) await this.o.sleep(wait);
      this.lastRequestAt = Date.now();

      try {
        const res = await this.fetchWithTimeout(url, init);
        if (res.ok) return (await res.json()) as T;
        lastError = new HttpError(res.status, url);
        // 4xx distintos de 429 no se arreglan reintentando.
        if (res.status !== 429 && res.status < 500) throw lastError;
        const retryAfter = Number(res.headers.get("retry-after"));
        if (attempt < this.o.retries) {
          await this.o.sleep(
            Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.backoff(attempt),
          );
        }
      } catch (err) {
        if (err instanceof HttpError && err.status !== 429 && err.status < 500) throw err;
        // Fallo de red (fetch rechazado o tiempo agotado): mensaje claro y sin la URL.
        lastError =
          err instanceof HttpError
            ? err
            : err instanceof SyntaxError
              ? new DotaCoachError(`${hostOf(url)} devolvió una respuesta que no se pudo leer`)
              : new NetworkError(hostOf(url), err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
        if (attempt < this.o.retries) await this.o.sleep(this.backoff(attempt));
      }
    }
    throw lastError;
  }

  private backoff(attempt: number): number {
    const exp = this.o.baseDelayMs * 2 ** attempt;
    return exp + Math.random() * exp * 0.3;
  }

  private async fetchWithTimeout(url: string, init: RequestOptions): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.o.timeoutMs);
    try {
      return await this.o.fetch(url, {
        method: init.method,
        body: init.body,
        signal: ctrl.signal,
        headers: { accept: "application/json", ...init.headers },
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
