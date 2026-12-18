export const RECENT_WINDOW = 5; // always keep this many trailing raw messages verbatim
export const SUMMARIZE_EVERY = 5; // fold this many more into the summary at each refresh

/** True when the summary should be rolled forward over the uncovered messages. */
export function shouldRefreshSummary(uncoveredCount: number) {
  return uncoveredCount > RECENT_WINDOW + SUMMARIZE_EVERY;
}
