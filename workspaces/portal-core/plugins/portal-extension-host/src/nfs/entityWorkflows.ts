import type { EntityWorkflowDescriptor } from '@ansible/portal-extension-api/alpha';

/** Reject ambiguous IDs instead of allowing registration order to choose a workflow. */
export function collectEntityWorkflows(
  workflows: readonly EntityWorkflowDescriptor[],
) {
  const valid = workflows.filter(
    workflow =>
      typeof workflow.workflowId === 'string' &&
      workflow.workflowId.startsWith(`${workflow.ownerPlugin}.`) &&
      workflow.workflowId.length > workflow.ownerPlugin.length + 1 &&
      workflow.routeRef?.$$type === '@backstage/RouteRef',
  );
  return valid.filter(
    workflow =>
      valid.filter(other => other.workflowId === workflow.workflowId).length ===
      1,
  );
}

/** Accept router-local return paths only, including deployments under a basename. */
export function resolveEntityWorkflowReturnPath(
  value: string | null,
): string | undefined {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    Array.from(value).some(character => {
      const codePoint = character.codePointAt(0) ?? 0;
      return character === '\\' || codePoint <= 32 || codePoint === 127;
    })
  )
    return undefined;
  try {
    const origin = 'https://portal.invalid';
    const url = new URL(value, origin);
    const decoded = decodeURIComponent(url.pathname);
    if (
      decoded.startsWith('//') ||
      Array.from(decoded).some(character => {
        const codePoint = character.codePointAt(0) ?? 0;
        return character === '\\' || codePoint < 32 || codePoint === 127;
      })
    )
      return undefined;
    if (url.origin !== origin || url.pathname.startsWith('//'))
      return undefined;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return undefined;
  }
}
