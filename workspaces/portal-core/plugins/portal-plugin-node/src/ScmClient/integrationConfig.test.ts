/**
 * @jest-environment node
 */
import { ConfigReader } from '@backstage/config';
import {
  getGitLabIntegrationForHost,
  getGitHubIntegrationForHost,
  isGitHubHostAllowedForProxy,
  isGitLabHostAllowedForProxy,
  isSafeHostname,
} from './integrationConfig';

describe('SCM integration config', () => {
  describe('isSafeHostname', () => {
    it('returns true for gitlab.com', () => {
      expect(isSafeHostname('gitlab.com')).toBe(true);
    });
    it('returns true for single-label hostnames', () => {
      expect(isSafeHostname('localhost')).toBe(true);
    });
    it('returns true for hostnames with hyphens and subdomains', () => {
      expect(isSafeHostname('gitlab.enterprise.com')).toBe(true);
      expect(isSafeHostname('my-gitlab.example.com')).toBe(true);
    });
    it('returns false for empty string', () => {
      expect(isSafeHostname('')).toBe(false);
    });
    it('returns false when host contains path or scheme', () => {
      expect(isSafeHostname('https://evil.com')).toBe(false);
      expect(isSafeHostname('gitlab.com/path')).toBe(false);
      expect(isSafeHostname('gitlab.com/')).toBe(false);
    });
    it('returns false when host contains credentials or @', () => {
      expect(isSafeHostname('user@gitlab.com')).toBe(false);
      expect(isSafeHostname('gitlab.com@evil.com')).toBe(false);
    });
    it('returns false for non-string or too long', () => {
      expect(isSafeHostname(123 as unknown as string)).toBe(false);
      expect(isSafeHostname('a'.repeat(254))).toBe(false);
    });
  });

  describe('getGitLabIntegrationForHost', () => {
    it('returns empty object when no integrations configured', () => {
      const config = new ConfigReader({});
      const result = getGitLabIntegrationForHost(config, 'gitlab.com');
      expect(result).toEqual({});
    });

    it('returns empty object when integrations array is empty', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.com');
      expect(result).toEqual({});
    });

    it('returns token for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.com',
              token: 'test-token',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.com');
      expect(result).toEqual({ token: 'test-token', apiBaseUrl: undefined });
    });

    it('returns token and apiBaseUrl for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.example.com',
              token: 'my-token',
              apiBaseUrl: 'https://gitlab.example.com/api/v4/',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.example.com');
      expect(result).toEqual({
        token: 'my-token',
        apiBaseUrl: 'https://gitlab.example.com/api/v4',
      });
    });

    it('strips trailing slash from apiBaseUrl', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.com',
              token: 'token',
              apiBaseUrl: 'https://gitlab.com/api/v4/',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.com');
      expect(result.apiBaseUrl).toBe('https://gitlab.com/api/v4');
    });

    it('defaults host to gitlab.com when not specified', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              token: 'default-token',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.com');
      expect(result).toEqual({ token: 'default-token', apiBaseUrl: undefined });
    });

    it('returns empty object when host does not match', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.example.com',
              token: 'token',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.other.com');
      expect(result).toEqual({});
    });

    it('finds correct host among multiple integrations', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.com',
              token: 'public-token',
            },
            {
              host: 'gitlab.internal.com',
              token: 'internal-token',
            },
          ],
        },
      });
      const result = getGitLabIntegrationForHost(config, 'gitlab.internal.com');
      expect(result).toEqual({
        token: 'internal-token',
        apiBaseUrl: undefined,
      });
    });
  });

  describe('isGitHubHostAllowedForProxy', () => {
    it('allows github.com when integrations.github is missing', () => {
      const config = new ConfigReader({});
      expect(isGitHubHostAllowedForProxy(config, 'github.com')).toBe(true);
    });

    it('allows github.com when integrations.github is empty', () => {
      const config = new ConfigReader({ integrations: { github: [] } });
      expect(isGitHubHostAllowedForProxy(config, 'github.com')).toBe(true);
    });

    it('rejects other hosts when integrations.github is missing', () => {
      const config = new ConfigReader({});
      expect(isGitHubHostAllowedForProxy(config, 'git.example.com')).toBe(
        false,
      );
    });

    it('allows a host that appears in integrations.github', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'git.enterprise.com', token: 't' }],
        },
      });
      expect(isGitHubHostAllowedForProxy(config, 'git.enterprise.com')).toBe(
        true,
      );
    });

    it('matches default host github.com for an entry without host key', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ token: 't' }],
        },
      });
      expect(isGitHubHostAllowedForProxy(config, 'github.com')).toBe(true);
    });
  });

  describe('isGitLabHostAllowedForProxy', () => {
    it('allows gitlab.com when integrations.gitlab is missing', () => {
      const config = new ConfigReader({});
      expect(isGitLabHostAllowedForProxy(config, 'gitlab.com')).toBe(true);
    });

    it('rejects other hosts when integrations.gitlab is missing', () => {
      const config = new ConfigReader({});
      expect(isGitLabHostAllowedForProxy(config, 'gitlab.internal.com')).toBe(
        false,
      );
    });

    it('allows a host that appears in integrations.gitlab', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [{ host: 'gitlab.internal.com', token: 't' }],
        },
      });
      expect(isGitLabHostAllowedForProxy(config, 'gitlab.internal.com')).toBe(
        true,
      );
    });
  });

  describe('getGitHubIntegrationForHost', () => {
    it('returns empty object when no integrations configured', () => {
      const config = new ConfigReader({});
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({});
    });

    it('returns empty object when integrations array is empty', () => {
      const config = new ConfigReader({ integrations: { github: [] } });
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({});
    });

    it('returns token for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'gh-token' }],
        },
      });
      const result = getGitHubIntegrationForHost(config, 'github.com');
      expect(result).toEqual({ token: 'gh-token', apiBaseUrl: undefined });
    });

    it('returns token and apiBaseUrl for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.enterprise.com',
              token: 'ghe-token',
              apiBaseUrl: 'https://github.enterprise.com/api/v3/',
            },
          ],
        },
      });
      const result = getGitHubIntegrationForHost(
        config,
        'github.enterprise.com',
      );
      expect(result).toEqual({
        token: 'ghe-token',
        apiBaseUrl: 'https://github.enterprise.com/api/v3',
      });
    });

    it('strips trailing slash from apiBaseUrl', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.com',
              token: 't',
              apiBaseUrl: 'https://api.github.com/',
            },
          ],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'github.com').apiBaseUrl).toBe(
        'https://api.github.com',
      );
    });

    it('defaults host to github.com when not specified in config', () => {
      const config = new ConfigReader({
        integrations: { github: [{ token: 'default-token' }] },
      });
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({
        token: 'default-token',
        apiBaseUrl: undefined,
      });
    });

    it('returns empty object when host does not match', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'token' }],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'other.com')).toEqual({});
    });

    it('finds correct host among multiple integrations', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            { host: 'github.com', token: 'public-token' },
            { host: 'ghe.corp.com', token: 'corp-token' },
          ],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'ghe.corp.com')).toEqual({
        token: 'corp-token',
        apiBaseUrl: undefined,
      });
    });
  });
});
