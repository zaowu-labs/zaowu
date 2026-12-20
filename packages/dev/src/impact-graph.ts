type Edges = Map<string, Set<string>>;
type Graph = { dependencies: Edges; incomplete: Set<string> };

export function reverseDependencies(dependencies: Edges) {
  const reverse: Edges = new Map();
  for (const [file, imports] of dependencies) {
    for (const dependency of imports) {
      if (!reverse.has(dependency)) reverse.set(dependency, new Set());
      reverse.get(dependency)!.add(file);
    }
  }
  return reverse;
}

export function reachable(edges: Edges, roots: Iterable<string>) {
  const reached = new Set(roots);
  for (const file of reached) {
    for (const next of edges.get(file) ?? []) reached.add(next);
  }
  return reached;
}

// A changed file cannot be its own caller. The first traversal may leave
// that one file uncounted in a cycle. After two distinct origins have
// passed a node, every downstream file has a non-self origin.
function collect(
  graph: Graph,
  changed: Set<string>,
  current: Map<string, string>,
  callers: Set<string>
) {
  const reverse = reverseDependencies(graph.dependencies);
  const origin = new Map<string, string | null>();
  for (const root of changed) {
    const pending = new Set([root]);
    for (const file of pending) {
      const previous = origin.get(file);
      if (previous === null) continue;
      origin.set(file, previous === undefined ? root : null);
      if (file !== root && current.has(file)) callers.add(file);
      for (const next of reverse.get(file) ?? []) pending.add(next);
    }
  }
  return reachable(reverse, graph.incomplete);
}

export function callerGraph(
  prior: Graph,
  current: Graph,
  changed: Set<string>,
  after: Map<string, string>
) {
  const callers = new Set<string>();
  const previouslyLimited = collect(prior, changed, after, callers);
  const limited = collect(current, changed, after, callers);

  // Only materialize paths for visible diagnostics. Never stitch together
  // imports that belonged to different revisions.
  function sourcesFor(file: string) {
    const sources = new Set<string>();
    for (const graph of [prior, current]) {
      for (const path of reachable(graph.dependencies, [file])) {
        if (path !== file && changed.has(path)) sources.add(path);
      }
    }
    return sources.size ? [...sources].sort() : [file];
  }
  return { callers, previouslyLimited, limited, sourcesFor };
}
