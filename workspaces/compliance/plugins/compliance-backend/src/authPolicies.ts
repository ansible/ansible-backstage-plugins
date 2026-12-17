/**
 * Backstage auth policies are path-only (no HTTP method).
 * `/health`, findings ingest, and scan-artifact registration are the
 * only unauthenticated compliance paths. GET artifact routes share the
 * registration path prefix, and those handlers still require a signed-in
 * user. The service bearer token is checked inside the plugin.
 */
export function complianceUnauthenticatedAuthPolicies(): Array<{
  path: string;
  allow: 'unauthenticated';
}> {
  return [
    { path: '/health', allow: 'unauthenticated' },
    { path: '/findings/ingest', allow: 'unauthenticated' },
    { path: '/scans/:scanId/artifacts', allow: 'unauthenticated' },
  ];
}
