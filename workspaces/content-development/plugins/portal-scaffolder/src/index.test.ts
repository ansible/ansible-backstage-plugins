import * as portalScaffolder from './index';
import { ScmSelectorFieldExtension } from './components/Scaffolder/ScmSelector/extensions';

describe('portal-scaffolder root exports', () => {
  it('preserves ScmSelectorFieldExtension for legacy consumers', () => {
    expect(portalScaffolder).toHaveProperty(
      'ScmSelectorFieldExtension',
      ScmSelectorFieldExtension,
    );
  });
});
