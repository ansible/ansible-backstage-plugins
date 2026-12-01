/**
 * Version details returned for a collection from a configured content source.
 * This serializable contract is shared by content authoring and catalog UIs.
 */
export type SourceVersionDetail = {
  source?: string;
  ref: string;
  version: string | null;
  label: string;
  name?: string;
};

/** Collection catalog response shared by content authoring and catalog UIs. */
export type Collections = {
  name: string;
  id?: number;
  versions?: SourceVersionDetail[];
  sources?: string[];
  sourceVersions?: Record<string, string[]>;
};
