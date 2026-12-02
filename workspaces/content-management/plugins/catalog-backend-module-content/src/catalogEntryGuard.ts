const key = Symbol.for('@ansible/catalog-module-slice-guard');
const store = globalThis as unknown as Record<symbol, Set<string> | undefined>;
const activeEntries = (store[key] ??= new Set<string>());

export function assertContentCatalogEntryAllowed(
  entry: 'content' | 'content-contributor',
): void {
  const other = entry === 'content' ? 'content-contributor' : 'content';
  if (activeEntries.has(other)) {
    throw new Error(
      '[catalog] Install either the default content module or its contributor entry, not both.',
    );
  }
  activeEntries.add(entry);
}

export function resetContentCatalogEntryGuardForTests(): void {
  activeEntries.clear();
}
