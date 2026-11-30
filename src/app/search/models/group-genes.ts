// A matching identifier groups the display only. Each source owns its own record.
export function groupGenes(hits: { name: string; source: string }[]) {
  const groups = new Map<string, Set<string>>();
  for (const { name, source } of hits) {
    if (!groups.has(name)) groups.set(name, new Set());
    groups.get(name).add(source);
  }
  return Array.from(groups, ([name, sources]) => ({
    name,
    sources: [...sources].sort(),
  })).sort((a, b) => a.name.localeCompare(b.name));
}
