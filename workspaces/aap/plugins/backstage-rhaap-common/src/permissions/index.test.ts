import {
  templatesViewPermission,
  historyViewPermission,
  ansiblePermissions,
} from './index';

describe('AAP permission compatibility exports', () => {
  it('re-exports the AAP-owned templates and history permissions', () => {
    expect(templatesViewPermission).toEqual({
      type: 'basic',
      name: 'ansible.templates.view',
      attributes: {},
    });
    expect(historyViewPermission).toEqual({
      type: 'basic',
      name: 'ansible.history.view',
      attributes: {},
    });
  });

  it('registers only the permissions owned by AAP', () => {
    expect(ansiblePermissions).toEqual([
      templatesViewPermission,
      historyViewPermission,
    ]);
  });
});
