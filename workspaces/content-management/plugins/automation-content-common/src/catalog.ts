/** Version details returned for a collection from a configured content source. */
export type SourceVersionDetail = {
  source?: string;
  ref: string;
  version: string | null;
  label: string;
  name?: string;
};

/** Collection catalog response used by Content Management. */
export type Collections = {
  name: string;
  id?: number;
  versions?: SourceVersionDetail[];
  sources?: string[];
  sourceVersions?: Record<string, string[]>;
};
