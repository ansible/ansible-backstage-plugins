import { resolveTeamEntityNames } from './resolveTeamEntityNames';

describe('resolveTeamEntityNames', () => {
  it('keeps non-colliding legacy team names', () => {
    expect(
      resolveTeamEntityNames(
        [
          {
            organization: { id: 1, name: 'Default' },
            teams: [{ id: 7, name: 'Platform' }],
          },
        ],
        false,
      ),
    ).toEqual(new Map([[7, 'platform']]));
  });

  it('separates teams from any organization in the same legacy namespace', () => {
    const organizations = [
      {
        organization: { id: 1, name: 'Default' },
        teams: [{ id: 7, name: 'Engineering' }],
      },
      {
        organization: { id: 2, name: 'Engineering' },
        teams: [{ id: 8, name: 'Default' }],
      },
    ];
    expect(resolveTeamEntityNames(organizations, false)).toEqual(
      new Map([
        [7, 'aap-team-7'],
        [8, 'aap-team-8'],
      ]),
    );
  });

  it('reserves existing team names before allocating a collision fallback', () => {
    const organization = {
      organization: { id: 1, name: 'Default' },
      teams: [
        { id: 7, name: 'Default' },
        { id: 8, name: 'AAP Team 7' },
      ],
    };
    expect(resolveTeamEntityNames([organization], false)).toEqual(
      new Map([
        [7, 'aap-team-7-2'],
        [8, 'aap-team-7'],
      ]),
    );
    expect(
      resolveTeamEntityNames(
        [{ ...organization, teams: [...organization.teams].reverse() }],
        false,
      ),
    ).toEqual(resolveTeamEntityNames([organization], false));
  });

  it('retains existing ID-based identities and handles duplicate source rows', () => {
    const organization = {
      organization: { id: 1, name: 'Default' },
      teams: [{ id: 7, name: 'Default' }],
    };
    expect(resolveTeamEntityNames([organization, organization], true)).toEqual(
      new Map([[7, 'aap-team-7']]),
    );
  });
});
