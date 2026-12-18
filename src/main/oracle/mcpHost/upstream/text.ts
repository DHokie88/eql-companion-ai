// Derived from ArtSabintsev/everquest-legends-mcp v1.13.6 (MIT; see LICENSE).
// Offline subset: data loader replaced with EQO-verified in-memory snapshot.
export function cleanText(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .trim();
}

export function truncateText(text: string, maxCharacters: number): string {
  if (text.length <= maxCharacters) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxCharacters - 1)).trimEnd()}...`;
}
export function scoreText(text: string, query: string): number {
  const lower = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replace(/^"+|"+$/g, ""))
    .filter((term) => term.length > 1)
    .reduce((score, term) => {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const matches = lower.match(new RegExp(escaped, "g"));
      return score + (matches?.length ?? 0);
    }, 0);
}