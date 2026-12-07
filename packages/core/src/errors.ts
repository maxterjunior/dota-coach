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

/** Servidor de una URL ("api.opendota.com"), para los mensajes: nunca la URL entera (puede llevar la API key). */
export function hostOf(url: string): string {
  try {
    return new URL(url, "http://localhost").host;
  } catch {
    return "el servidor";
  }
}

/** URL sin query ni fragmento (la query puede llevar la API key). */
function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0]!;
}

/** El servidor respondió con un código de error. */
export class HttpError extends DotaCoachError {
  /** URL sin query (sin la API key). */
  public readonly url: string;
  constructor(
    public readonly status: number,
    url: string,
  ) {
    const host = hostOf(url);
    super(
      status === 429
        ? `${host} alcanzó su límite de peticiones (HTTP 429); espera un minuto o agrega tu API key en Ajustes`
        : status === 401 || status === 403
          ? `${host} rechazó la petición (HTTP ${status}); revisa que la API key o el token de Ajustes sean válidos`
          : status >= 500
            ? `${host} tiene problemas o está caído (HTTP ${status})`
            : `${host} respondió con un error (HTTP ${status})`,
    );
    this.url = withoutQuery(url);
  }
}

/** No hubo respuesta: sin internet, un firewall que corta la conexión o el servidor no respondió a tiempo. */
export class NetworkError extends DotaCoachError {
  constructor(
    public readonly host: string,
    public readonly timeout: boolean,
  ) {
    super(
      timeout
        ? `${host} no respondió a tiempo`
        : `no hay conexión con ${host} (sin internet, o un firewall o proxy bloquea la conexión)`,
    );
  }
}
