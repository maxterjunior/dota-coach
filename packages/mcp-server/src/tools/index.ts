import type { Register } from "./_shared";
import { registerAnalyzeDraft } from "./analyzeDraft";
import { registerGetHeroStats } from "./getHeroStats";
import { registerGetMatchups } from "./getMatchups";
import { registerGetPatchInfo } from "./getPatchInfo";
import { registerGetRecentMatches } from "./getRecentMatches";
import { registerRecommendPick } from "./recommendPick";
import { registerRecommendRound } from "./recommendRound";
import { registerRefreshData } from "./refreshData";
import { registerReviewMatch } from "./reviewMatch";
import { registerSuggestBuild } from "./suggestBuild";

export const allTools: Register[] = [
  registerGetPatchInfo,
  registerGetHeroStats,
  registerGetMatchups,
  registerRecommendPick,
  registerRecommendRound,
  registerAnalyzeDraft,
  registerSuggestBuild,
  registerGetRecentMatches,
  registerReviewMatch,
  registerRefreshData,
];
