import { RhaapOrganizationResolver as legacy } from './rhaapOrganizationResolver';
import { RhaapOrganizationResolver } from '@ansible/aap-node';

it('preserves the legacy organization resolver import', () => {
  expect(legacy).toBe(RhaapOrganizationResolver);
});
