export const MAX_COLLECTION_README_BYTES = 1024 * 1024;

export const COLLECTION_README_MEDIA_TYPES = [
  'text/markdown',
  'text/plain',
  'text/x-rst',
] as const;

export function isCollectionReadmeMediaType(value: string): boolean {
  return (COLLECTION_README_MEDIA_TYPES as readonly string[]).includes(value);
}
