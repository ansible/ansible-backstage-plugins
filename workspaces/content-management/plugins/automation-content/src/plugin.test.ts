import {
  AutomationContentCollectionsPage,
  AutomationContentGitRepositoriesPage,
  AutomationContentPage,
  automationContentPlugin,
} from './plugin';

describe('automation content legacy plugin', () => {
  it('retains its plugin identity and all three routable pages', () => {
    expect(automationContentPlugin.getId()).toBe('automation-content');
    expect(AutomationContentPage).toBeDefined();
    expect(AutomationContentCollectionsPage).toBeDefined();
    expect(AutomationContentGitRepositoriesPage).toBeDefined();
  });
});
