import type { Register } from "./_shared";
import { registerAnalyzeDraft } from "./analyzeDraft";
import { registerGetHeroStats } from "./getHeroStats";
import { registerGetMatchups } from "./getMatchups";
import { registerGetPatchInfo } from "./getPatchInfo";
import { registerRecommendPick } from "./recommendPick";
import { registerRefreshData } from "./refreshData";
import { registerReviewMatch } from "./reviewMatch";
import { registerSuggestBuild } from "./suggestBuild";

export const allTools: Register[] = [
  registerGetPatchInfo,
  registerGetHeroStats,
  registerGetMatchups,
  registerRecommendPick,
  registerAnalyzeDraft,
  registerSuggestBuild,
  registerReviewMatch,
  registerRefreshData,
];
