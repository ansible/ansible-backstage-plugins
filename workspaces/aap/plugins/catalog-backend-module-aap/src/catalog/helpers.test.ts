/**
 * @jest-environment node
 */
import {
  formatNameSpace,
  getEffectiveNamespace,
  validateNamespace,
} from './helpers';

describe('helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('formatNameSpace', () => {
    it('should format name space with special characters', () => {
      const result = formatNameSpace('test default ++test 123');
      expect(result).toEqual('test-default-test-123');
    });

    it('should convert to lowercase', () => {
      expect(formatNameSpace('Test Namespace')).toEqual('test-namespace');
    });

    it('should remove special characters and convert @ to -at-', () => {
      expect(formatNameSpace('test@namespace#special!')).toEqual(
        'test-at-namespacespecial',
      );
    });

    it('should replace underscores with hyphens', () => {
      expect(formatNameSpace('my_org_name')).toEqual('my-org-name');
    });

    it('should strip non-ASCII characters', () => {
      expect(formatNameSpace('Ünïcödé Tëst')).toEqual('ncd-tst');
    });

    it('should truncate to 63 characters', () => {
      const longName = 'a'.repeat(100);
      expect(formatNameSpace(longName).length).toBeLessThanOrEqual(63);
    });

    it('should throw for special-char-only names with no tokens', () => {
      expect(() => formatNameSpace('!!!')).toThrow(
        'contains no valid characters',
      );
    });

    it('should tokenize @-only names instead of rejecting them', () => {
      expect(formatNameSpace('!!!@@@')).toEqual('at-at-at');
    });

    it('should replace spaces with hyphens', () => {
      expect(formatNameSpace('test namespace')).toEqual('test-namespace');
    });

    it('should throw for empty string', () => {
      expect(() => formatNameSpace('')).toThrow(
        'AAP name must be a non-empty string',
      );
    });

    it('should handle multiple spaces', () => {
      expect(formatNameSpace('test   multiple   spaces')).toEqual(
        'test-multiple-spaces',
      );
    });

    it('should map "Default" to "default" to avoid namespace collision', () => {
      expect(formatNameSpace('Default')).toEqual('default');
    });
  });

  describe('getEffectiveNamespace', () => {
    it('should return default namespace when multi-org is disabled', () => {
      expect(getEffectiveNamespace('Engineering', ['engineering'])).toEqual(
        'default',
      );
    });

    it('should return default namespace for single org named Default', () => {
      expect(getEffectiveNamespace('Default', ['default'])).toEqual('default');
    });

    it('should return id-based namespace when multi-org is enabled', () => {
      const allOrgs = ['engineering', 'platform-ops'];
      expect(
        getEffectiveNamespace('Engineering', allOrgs, {
          multiOrgEnabled: true,
          orgId: 42,
        }),
      ).toEqual('aap-42');
    });
  });

  describe('validateNamespace', () => {
    it('should pass for valid namespaces', () => {
      expect(() =>
        validateNamespace('engineering', 'Engineering'),
      ).not.toThrow();
      expect(() => validateNamespace('default', 'Default')).not.toThrow();
      expect(() => validateNamespace('default', 'Default')).not.toThrow();
      expect(() =>
        validateNamespace('platform-ops', 'Platform Ops'),
      ).not.toThrow();
    });

    it('should throw for empty namespace', () => {
      expect(() => validateNamespace('', 'Empty Org')).toThrow(
        'produces invalid Backstage namespace',
      );
    });

    it('should throw for namespace with invalid characters', () => {
      expect(() => validateNamespace('ORG_NAME', 'ORG_NAME')).toThrow(
        'produces invalid Backstage namespace',
      );
    });

    it('should throw for namespace starting with hyphen', () => {
      expect(() => validateNamespace('-bad-name', '-Bad Name')).toThrow(
        'produces invalid Backstage namespace',
      );
    });
  });
});
