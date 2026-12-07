import type { HttpClient } from "./http";
import type { ConstAbility, ConstHero, ConstItem } from "./types";

/**
 * Constantes del juego desde el repo odota/dotaconstants (carpeta build/).
 * Se descargan de GitHub raw, así no gastan cuota de OpenDota.
 */
export const DOTACONSTANTS_BASE = "https://raw.githubusercontent.com/odota/dotaconstants/master/build";

export class ConstantsClient {
  constructor(
    private readonly http: HttpClient,
    private readonly base = DOTACONSTANTS_BASE,
  ) {}

  private get<T>(file: string) {
    return this.http.getJson<T>(`${this.base}/${file}.json`);
  }

  heroes() {
    return this.get<Record<string, ConstHero>>("heroes");
  }
  items() {
    return this.get<Record<string, ConstItem>>("items");
  }
  /** id numérico → clave del ítem ("1" → "blink"). */
  itemIds() {
    return this.get<Record<string, string>>("item_ids");
  }
  abilities() {
    return this.get<Record<string, ConstAbility>>("abilities");
  }
  /** id numérico → clave de habilidad. */
  abilityIds() {
    return this.get<Record<string, string>>("ability_ids");
  }
  heroAbilities() {
    return this.get<Record<string, { abilities: string[] }>>("hero_abilities");
  }
}
