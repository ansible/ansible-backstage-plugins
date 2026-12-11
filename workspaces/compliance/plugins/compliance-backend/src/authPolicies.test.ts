import { complianceUnauthenticatedAuthPolicies } from './authPolicies';

describe('compliance auth policies', () => {
  it('leaves only health and the ingest routes unauthenticated', () => {
    expect(complianceUnauthenticatedAuthPolicies()).toEqual([
      { path: '/health', allow: 'unauthenticated' },
      { path: '/findings/ingest', allow: 'unauthenticated' },
      { path: '/scans/:scanId/artifacts', allow: 'unauthenticated' },
    ]);
  });
});
