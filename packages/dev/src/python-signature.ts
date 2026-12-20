// The parser supplies names and binding modes only. No value, annotation
// or default expression is evaluated or copied into a diagnostic.
export interface Parameter {
  name: string;
  mode: 'positional' | 'both' | 'keyword' | 'args' | 'kwargs';
  required: boolean;
}
// Positional count and keys are lower bounds. Unpacking expressions are
// opaque. They can contribute extra positions or any additional keys.
export interface CallShape {
  positional: number;
  keywords: string[];
  openPositional?: true;
  openKeywords?: true;
  possibleDuplicate?: true;
}

export function signature(params: Parameter[]) {
  const keywords = new Map<string, { index?: number; required: boolean }>();
  let positional = 0,
    positionalOnly = 0,
    required = 0,
    requiredOnly = 0,
    requiredNamed = 0;
  for (const { name, mode, required: needed } of params) {
    if (mode === 'keyword') {
      keywords.set(name, { required: needed });
      if (needed) requiredNamed++;
    }
    if (mode === 'both' || mode === 'positional') {
      if (mode === 'both') keywords.set(name, { index: positional, required: needed });
      else {
        positionalOnly++;
        if (needed) requiredOnly++;
      }
      positional++;
      if (needed) required++;
    }
  }
  return {
    positional,
    positionalOnly,
    required,
    requiredOnly,
    requiredNamed,
    keywords,
    variadic: params.some((p) => p.mode === 'args'),
    extra: params.some((p) => p.mode === 'kwargs'),
  };
}

export function bind(sig: ReturnType<typeof signature>, call: CallShape) {
  const { positional: minimum, openPositional, openKeywords } = call;
  if (!sig.variadic && minimum > sig.positional) return 'too-many-positional';

  // A keyword binding to position i imposes an upper bound of i positional
  // arguments (zero based). Required positional parameters form a prefix.
  let ceiling = Infinity,
    named = 0,
    supplied = 0;
  const seen = new Set<string>();
  for (const name of call.keywords) {
    const p = sig.keywords.get(name);
    if (seen.has(name) || (p?.index !== undefined && p.index < minimum)) return 'multiple-values';
    seen.add(name);
    if (!p) {
      if (!sig.extra) return 'unexpected-keyword';
    } else if (p.index === undefined) {
      if (p.required) named++;
    } else {
      ceiling = Math.min(ceiling, p.index);
      if (p.required) supplied++;
    }
  }

  // Without an open mapping, the remaining required positions must fit
  // before the first explicit keyword. A mapping cannot fill a '/' slot.
  const needed = openKeywords ? sig.requiredOnly : sig.required - supplied;
  if (
    (!openKeywords && named < sig.requiredNamed) ||
    needed > ceiling ||
    (!openPositional && needed > minimum)
  )
    return 'missing-argument';

  // Some expansion works. To guarantee success, the empty expansion must
  // work too, and larger expansions can neither overflow nor bind twice.
  if (named < sig.requiredNamed || minimum + supplied < sig.required) return 'unknown';
  if (openPositional && (!sig.variadic || ceiling !== Infinity)) return 'unknown';
  if (openKeywords) {
    const occupied = Math.min(openPositional ? Infinity : minimum, sig.positional);
    if (!sig.extra || call.possibleDuplicate || occupied > sig.positionalOnly) return 'unknown';
  }
}
