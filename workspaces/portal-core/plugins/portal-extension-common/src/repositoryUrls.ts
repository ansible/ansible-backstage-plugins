export type ScmRepoParts = {
  sourceControl: string;
  repoOwner: string;
  repoName: string;
};

export function joinUrlFragment(
  devSpacesBaseUrl: string,
  hashTarget: string,
): string {
  const base = devSpacesBaseUrl.endsWith('/')
    ? devSpacesBaseUrl
    : `${devSpacesBaseUrl}/`;
  return `${base}#${hashTarget}`;
}

export function parseScmRepoUrl(repoUrl: string): ScmRepoParts | null {
  const normalized = repoUrl
    .replace(/^url:/, '')
    .replace(/\.git$/, '')
    .trim();
  try {
    const absolute = normalized.startsWith('http')
      ? normalized
      : `https://${normalized}`;
    const url = new URL(absolute);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return null;
    }
    return {
      sourceControl: url.host,
      repoOwner: parts[0],
      repoName: parts[1],
    };
  } catch {
    return null;
  }
}
