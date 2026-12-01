import * as portalExtensionCommon from './index';

describe('shared portal extension contracts', () => {
  it('does not define feature-owned permission policies', () => {
    expect(portalExtensionCommon).not.toHaveProperty(
      'executionEnvironmentsViewPermission',
    );
    expect(portalExtensionCommon).not.toHaveProperty(
      'executionEnvironmentsBuildPermission',
    );
    expect(portalExtensionCommon).not.toHaveProperty(
      'gitRepositoriesViewPermission',
    );
    expect(portalExtensionCommon).not.toHaveProperty(
      'collectionsViewPermission',
    );
    expect(portalExtensionCommon).not.toHaveProperty('templatesViewPermission');
    expect(portalExtensionCommon).not.toHaveProperty('historyViewPermission');
  });
});
