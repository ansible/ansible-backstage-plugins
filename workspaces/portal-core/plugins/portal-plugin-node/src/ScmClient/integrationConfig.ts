import type { Config } from '@backstage/config';

function getIntegrationForHost(
  config: Config,
  provider: 'github' | 'gitlab',
  host: string,
): { token?: string; apiBaseUrl?: string } {
  const defaultHost = provider === 'github' ? 'github.com' : 'gitlab.com';
  const arr = config.getOptionalConfigArray(`integrations.${provider}`);
  if (!arr?.length) return {};
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? defaultHost;
    if (h !== host) continue;
    const token = c.getOptionalString('token');
    const apiBaseUrl = c.getOptionalString('apiBaseUrl')?.replace(/\/$/, '');
    return { token, apiBaseUrl };
  }
  return {};
}

export function getGitLabIntegrationForHost(
  config: Config,
  host: string,
): { token?: string; apiBaseUrl?: string } {
  return getIntegrationForHost(config, 'gitlab', host);
}

export function getGitHubIntegrationForHost(
  config: Config,
  host: string,
): { token?: string; apiBaseUrl?: string } {
  return getIntegrationForHost(config, 'github', host);
}

export function isGitHubHostAllowedForProxy(
  config: Config,
  host: string,
): boolean {
  if (host === 'github.com') {
    return true;
  }
  const arr = config.getOptionalConfigArray('integrations.github');
  if (!arr?.length) {
    return false;
  }
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? 'github.com';
    if (h === host) {
      return true;
    }
  }
  return false;
}

export function isGitLabHostAllowedForProxy(
  config: Config,
  host: string,
): boolean {
  if (host === 'gitlab.com') {
    return true;
  }
  const arr = config.getOptionalConfigArray('integrations.gitlab');
  if (!arr?.length) {
    return false;
  }
  for (const c of arr) {
    const h = c.getOptionalString('host') ?? 'gitlab.com';
    if (h === host) {
      return true;
    }
  }
  return false;
}

export function isSafeHostname(host: string): boolean {
  if (typeof host !== 'string' || host.length === 0 || host.length > 253) {
    return false;
  }
  return /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(host);
}
