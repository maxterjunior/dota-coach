/** Errores propios, con mensajes en español pensados para mostrarse al usuario. */

export class DotaCoachError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** La API falló y no hay nada en caché para responder. */
export class DataUnavailableError extends DotaCoachError {}

/** No se encontró un héroe con ese nombre o alias. */
export class HeroNotFoundError extends DotaCoachError {
  constructor(
    public readonly query: string,
    public readonly suggestions: string[],
  ) {
    super(
      `No reconozco el héroe "${query}".` +
        (suggestions.length ? ` ¿Quisiste decir: ${suggestions.join(", ")}?` : ""),
    );
  }
}

export class HttpError extends DotaCoachError {
  constructor(
    public readonly status: number,
    public readonly url: string,
  ) {
    super(`HTTP ${status} al pedir ${url}`);
  }
}
