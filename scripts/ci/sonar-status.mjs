import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const statusContext = 'SonarCloud Analysis';

function statusOwner(url) {
  const match =
    /^(https?:\/\/.+\/actions\/runs\/[1-9]\d*)\/attempts\/([1-9]\d*)$/.exec(
      url || '',
    );
  return match && { runUrl: match[1], attempt: BigInt(match[2]) };
}

function matches(pr, run, repository) {
  return (
    pr.state === 'open' &&
    pr.base?.repo?.full_name === repository &&
    pr.head?.sha === run.head_sha &&
    pr.head?.ref === run.head_branch &&
    pr.head?.repo?.full_name === run.head_repository.full_name
  );
}

/** Only GitHub API metadata can associate a privileged report with a PR head. */
export async function resolvePullRequest(api, repository, run) {
  assert(/^[\w.-]+\/[\w.-]+$/.test(repository), 'Invalid repository');
  assert(
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(run.head_sha),
    'Invalid source SHA',
  );
  assert(
    run.head_branch && run.head_repository?.full_name,
    'Missing source metadata',
  );
  const owner = run.head_repository.full_name.split('/')[0];
  const found = [];
  // One branch can have PRs targeting different bases. Do not guess between them.
  for (let page = 1; ; page++) {
    assert(page <= 10, 'Too many PR candidates');
    const query = new URLSearchParams({
      state: 'open',
      head: `${owner}:${run.head_branch}`,
      per_page: '100',
      page: String(page),
    });
    const prs = await api(`/repos/${repository}/pulls?${query}`);
    found.push(...prs.filter(pr => matches(pr, run, repository)));
    if (prs.length < 100) break;
  }
  assert(found.length <= 1, 'Ambiguous PR for source run');
  return found[0];
}

export async function reportStatus({
  api,
  repository,
  run,
  targetUrl,
  phase,
  result,
}) {
  assert(['pending', 'complete'].includes(phase), 'Invalid reporting phase');
  if (
    run.event !== 'pull_request' ||
    run.conclusion !== 'success' ||
    run.head_branch?.startsWith('patchback/backports/')
  )
    return false;
  const pr = await resolvePullRequest(api, repository, run);
  // A newer commit or a closed PR must not receive this run's result.
  if (!pr) return false;
  let state = 'pending';
  let description = 'Awaiting sonarcloud-analysis approval or analysis';
  if (phase === 'complete') {
    let previous;
    for (let page = 1; ; page++) {
      const { statuses } = await api(
        `/repos/${repository}/commits/${run.head_sha}/status?per_page=100&page=${page}`,
      );
      previous = statuses.find(s => s.context === statusContext);
      if (previous || statuses.length < 100) break;
    }
    const owner = statusOwner(previous?.target_url);
    const current = statusOwner(targetUrl);
    // Failed-job reruns retain the successful pending job, so its status can
    // belong to an earlier attempt. Only this run may finish it, never an older
    // attempt overwriting a newer attempt's pending status or result.
    if (
      !owner ||
      !current ||
      owner.runUrl !== current.runUrl ||
      owner.attempt > current.attempt
    )
      return false;
    state = result === 'success' ? 'success' : 'failure';
    description =
      result === 'success'
        ? 'SonarCloud analysis and quality gate passed'
        : `SonarCloud analysis ${result || 'did not complete'}`;
  }
  await api(`/repos/${repository}/statuses/${run.head_sha}`, {
    method: 'POST',
    body: { context: statusContext, state, description, target_url: targetUrl },
  });
  return true;
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const targetUrl = `${process.env.GITHUB_SERVER_URL}/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}/attempts/${process.env.GITHUB_RUN_ATTEMPT}`;
  const api = async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(`${process.env.GITHUB_API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.GH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body && JSON.stringify(body),
    });
    assert(response.ok, `GitHub API ${method} failed: ${response.status}`);
    return response.json();
  };
  const phase = process.argv[2];
  const reported = await reportStatus({
    api,
    repository,
    run: event.workflow_run,
    targetUrl,
    phase,
    result: process.env.SONAR_RESULT,
  });
  if (phase === 'pending')
    appendFileSync(process.env.GITHUB_OUTPUT, `eligible=${reported}\n`);
  console.log(
    reported
      ? `Sonar ${phase} status reported on the PR head`
      : 'No current matching PR status to update',
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
