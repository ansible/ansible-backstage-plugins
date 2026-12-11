/** Returns true if the value is a valid HTTP or HTTPS URL. */
export function isValidUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Builds a Backstage-safe entity name from parts, truncated to 63 chars. */
export function entityName(parts: string[]): string {
  const raw = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-');
  return raw.length <= 63 ? raw : raw.slice(0, 63);
}
