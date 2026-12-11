import { sanitizeAapName } from './nameFormatting';
import { resolveTeamEntityNames } from './resolveTeamEntityNames';

const organization = {
  organization: { id: 1, name: 'Default' },
  teams: [{ id: 7, name: 'Default' }],
};

describe('resolveTeamEntityNames', () => {
  it('keeps non-colliding legacy names', () => {
    expect(
      resolveTeamEntityNames(
        [{ ...organization, teams: [{ id: 7, name: 'Platform' }] }],
        false,
        ['Default'],
      ),
    ).toEqual(new Map([[7, 'platform']]));
  });

  it('keeps a collision reference bound to the same team across additions and renames', () => {
    const before = resolveTeamEntityNames([organization], false, ['Default']);
    const added = {
      ...organization,
      teams: [
        ...organization.teams,
        { id: 8, name: 'AAP Team 7' },
        { id: 9, name: 'Other' },
      ],
    };
    const renamed = {
      ...added,
      teams: added.teams.map(team =>
        team.id === 9 ? { ...team, name: 'aap.team-7' } : team,
      ),
    };
    for (const inventory of [added, renamed]) {
      const names = resolveTeamEntityNames([inventory], false, ['Default']);
      expect(names.get(7)).toBe(before.get(7));
      expect(names.get(8)).not.toBe(before.get(7));
      expect(names.get(9)).not.toBe(before.get(7));
    }
    expect(before.get(7)).toBe('aap.team-7');
    expect(sanitizeAapName('aap.team-7')).not.toBe(before.get(7));
  });

  it('resolves a cross-publisher collision without requiring the other publisher inventory', () => {
    const publisher = {
      ...organization,
      teams: [{ id: 7, name: 'Engineering' }],
    };
    const otherPublisher = {
      organization: { id: 2, name: 'Engineering' },
      teams: [],
    };
    const scope = ['Default', 'Engineering'];
    expect(resolveTeamEntityNames([publisher], false, scope).get(7)).toBe(
      'aap.team-7',
    );
    expect(resolveTeamEntityNames([publisher], false, scope)).toEqual(
      resolveTeamEntityNames([publisher, otherPublisher], false, scope),
    );
  });

  it('does not change ID-based identities or require legacy-compatible names in ID mode', () => {
    expect(
      resolveTeamEntityNames(
        [{ ...organization, organization: { id: 1, name: '!!!' } }],
        true,
        ['!!!'],
      ),
    ).toEqual(new Map([[7, 'aap-team-7']]));
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'rejects an invalid ID for a colliding team: %s',
    id => {
      expect(() =>
        resolveTeamEntityNames(
          [{ ...organization, teams: [{ id, name: 'Default' }] }],
          false,
          ['Default'],
        ),
      ).toThrow('stable positive numeric ID');
    },
  );
});
