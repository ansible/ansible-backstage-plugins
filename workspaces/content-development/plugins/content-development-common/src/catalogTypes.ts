/** Collection data consumed by Content Development authoring flows. */
export type AuthoringSourceVersion = {
  source?: string;
  ref: string;
  version: string | null;
  label: string;
};

export type AuthoringCollection = {
  name: string;
  versions?: AuthoringSourceVersion[];
  sources?: string[];
  sourceVersions?: Record<string, string[]>;
};
