type SourceVersionDetail = {
  source?: string;
  ref: string;
  version: string | null;
  label: string;
};

export type VersionOption = {
  name: string;
  version?: string | null;
  label?: string;
};

type CachedCollection = {
  versions?: unknown[];
  sourceVersions?: Record<string, string[]>;
};

function isSourceVersionDetail(v: unknown): v is SourceVersionDetail {
  return (
    typeof v === 'object' &&
    v !== null &&
    'ref' in v &&
    'label' in v &&
    'version' in v
  );
}

/** Resolve cached source-specific versions, or request an API fallback. */
export function getCachedVersionOptions(
  collection: CachedCollection | undefined,
  sourceId: string,
): VersionOption[] | undefined {
  const rawVersions: unknown[] = collection?.versions ?? [];
  const details = rawVersions.filter(isSourceVersionDetail);
  const hasPerSourceMetadata = details.some(
    (d: SourceVersionDetail) =>
      typeof d.source === 'string' && d.source.length > 0,
  );
  const detailsForSource = hasPerSourceMetadata
    ? details.filter((d: SourceVersionDetail) => d.source === sourceId)
    : details;
  const stringsOnly = rawVersions.filter(
    (v: unknown): v is string => typeof v === 'string',
  );
  const stringsForSource: string[] | undefined =
    collection?.sourceVersions?.[sourceId];

  if (stringsForSource?.length && detailsForSource.length) {
    const byVersion = new Map<string, SourceVersionDetail[]>();
    for (const d of detailsForSource) {
      const key = d.version ?? '';
      const list = byVersion.get(key) ?? [];
      list.push(d);
      byVersion.set(key, list);
    }
    const detailKey = (d: SourceVersionDetail) =>
      [d.ref, d.version ?? '', d.label].join('\x1e');
    const usedDetailKeys = new Set<string>();
    const merged = stringsForSource.flatMap((v: string) => {
      const matches = byVersion.get(v);
      if (matches?.length) {
        return matches.map((d: SourceVersionDetail) => {
          usedDetailKeys.add(detailKey(d));
          return {
            name: d.label,
            version: d.version,
          };
        });
      }
      return [{ name: v, version: v }];
    });
    const extras = detailsForSource
      .filter(d => !usedDetailKeys.has(detailKey(d)))
      .map(d => ({ name: d.label, version: d.version }));
    return [...merged, ...extras];
  } else if (stringsForSource?.length) {
    const sourceVersions = stringsForSource;
    return sourceVersions.map((version: string) => ({
      name: version,
      version,
    }));
  } else if (detailsForSource.length) {
    return detailsForSource.map((d: SourceVersionDetail) => ({
      name: d.label,
      version: d.version,
    }));
  } else if (stringsOnly.length) {
    return stringsOnly.map((v: string) => ({ name: v, version: v }));
  }
  return undefined;
}
