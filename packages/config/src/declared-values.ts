export interface ConfigSection {
  section: string;
  entries: readonly { key: string; yamlKey: string }[];
}

export const declaredValueIssues = (
  source: Record<string, unknown>,
  layout: readonly ConfigSection[],
  repairKey?: string
): string[] => {
  const issues: string[] = [];
  for (const { section, entries } of layout) {
    if (!Object.hasOwn(source, section)) continue;
    const values = source[section];
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
      issues.push(section + ' must be a mapping of configuration keys.');
      continue;
    }
    for (const { key, yamlKey } of entries) {
      if (key === repairKey || !Object.hasOwn(values, yamlKey)) continue;
      const value = (values as Record<string, unknown>)[yamlKey];
      if (key === 'ai.provider' && value === null) continue;
      if (key === 'defaults.output') {
        if (value !== 'human' && value !== 'json') issues.push(key + ' must be human or json.');
      } else if (typeof value !== 'string' || !value.trim()) {
        issues.push(
          key + ' must be a nonempty string' + (key === 'ai.provider' ? ' or null.' : '.')
        );
      }
    }
  }
  return issues;
};
