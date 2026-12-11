export interface ComplianceFailureExplanation {
  summary: string;
  detail: string;
}

/**
 * Map raw Controller / portal / Ansible failure text to a short user-facing
 * summary. The full raw text is always returned as `detail` when present.
 */
export function explainComplianceFailure(
  rawText: string | null | undefined,
): ComplianceFailureExplanation {
  const detail = (rawText ?? '').trim();
  if (!detail) {
    return {
      summary: 'The compliance scan did not complete successfully.',
      detail: '',
    };
  }

  const lower = detail.toLowerCase();

  if (lower.includes('permission denied') && lower.includes('publickey')) {
    return {
      summary:
        'A machine credential was rejected by a target host (public key authentication failed).',
      detail,
    };
  }

  if (
    (lower.includes('job template') ||
      lower.includes('job_templates') ||
      lower.includes('workflow job template')) &&
    (lower.includes('403') ||
      lower.includes('forbidden') ||
      lower.includes('execute'))
  ) {
    return {
      summary:
        'The launching user lacks Execute permission on the required job template.',
      detail,
    };
  }

  if (
    lower.includes('inventory') &&
    (lower.includes('403') || lower.includes('forbidden'))
  ) {
    return {
      summary:
        'The launching user lacks Use permission on the selected inventory.',
      detail,
    };
  }

  const unreachableHost =
    detail.match(/Host\s+(\S+)\s+unreachable/i)?.[1] ??
    detail.match(/unreachable[:\s]+(\S+)/i)?.[1] ??
    detail.match(/runner_on_unreachable.*?(\S+)/i)?.[1];
  if (lower.includes('unreachable') && unreachableHost) {
    return {
      summary: `Host ${unreachableHost} was unreachable during the scan.`,
      detail,
    };
  }

  if (
    /all \d+ post requests?.+failed/i.test(detail) &&
    (lower.includes('connection') ||
      lower.includes('unreachable') ||
      lower.includes('econnrefused') ||
      lower.includes('connection-error'))
  ) {
    const urlMatch = detail.match(/https?:\/\/[^\s'")\]]+/i);
    const urlHint = urlMatch ? ` (${urlMatch[0]})` : '';
    return {
      summary: `The execution node could not reach the compliance portal URL${urlHint}.`,
      detail,
    };
  }

  if (
    /all \d+ post requests?.+failed/i.test(detail) &&
    (/\b401\b/.test(detail) || /\b403\b/.test(detail))
  ) {
    return {
      summary:
        'The compliance portal rejected findings ingest (HTTP 401 or 403).',
      detail,
    };
  }

  if (
    /zero findings/i.test(detail) ||
    /stored zero/i.test(detail) ||
    /posted nothing/i.test(detail)
  ) {
    return {
      summary: 'The scan finished and the portal stored zero findings.',
      detail,
    };
  }

  if (/all \d+ post requests?.+failed/i.test(detail)) {
    return {
      summary: 'Findings were not stored. Every portal ingest request failed.',
      detail,
    };
  }

  return {
    summary: 'The compliance scan did not complete successfully.',
    detail,
  };
}
