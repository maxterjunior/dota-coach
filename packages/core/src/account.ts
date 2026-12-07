/**
 * Utilidades de cuenta de Steam / OpenDota.
 *
 * OpenDota usa el "account ID" de 32 bits (el número de opendota.com/players/<id>).
 * Steam muestra a veces el SteamID64 (7656119…). La relación es:
 *   account_id = steamid64 − 76561197960265728
 */
const STEAM64_BASE = 76561197960265728n;

/**
 * Acepta el account ID, un SteamID64 o una URL de OpenDota / Dotabuff / STRATZ y
 * devuelve el account ID de 32 bits, o null si no se reconoce.
 */
export function parseAccountId(input: string): number | null {
  const digits = input.trim().match(/(\d{5,20})(?!.*\d{5,})/)?.[1];
  if (!digits) return null;
  const n = BigInt(digits);
  if (n >= STEAM64_BASE) return Number(n - STEAM64_BASE);
  if (n > 0n && n < 2n ** 32n) return Number(n);
  return null;
}

const MEDALS = ["Heraldo", "Guardián", "Cruzado", "Arconte", "Leyenda", "Ancestro", "Divino", "Inmortal"];

/** "rank_tier" de OpenDota (p. ej. 54) → "Leyenda 4". */
export function rankName(rankTier?: number | null, leaderboardRank?: number | null): string | null {
  if (!rankTier) return null;
  const medal = MEDALS[Math.floor(rankTier / 10) - 1];
  if (!medal) return null;
  if (medal === "Inmortal") return leaderboardRank ? `Inmortal #${leaderboardRank}` : "Inmortal";
  const stars = rankTier % 10;
  return stars ? `${medal} ${stars}` : medal;
}
