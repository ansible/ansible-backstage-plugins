/**
 * @jest-environment node
 *
 * plugin.ts reads ansible.compliance.ingestServiceToken and passes it into
 * createRouter. Router tests call createRouter directly, so they never
 * execute that wiring.
 */
import type { AddressInfo } from 'node:net';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { complianceBackendPlugin } from './plugin';

const TEST_INGEST_SERVICE_TOKEN = 'test-ingest-service-token';

const teardown: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(teardown.splice(0).map(close => close()));
});

function complianceConfig(ingestServiceToken?: string) {
  return {
    ansible: {
      compliance: {
        enabled: true,
        ...(ingestServiceToken === undefined ? {} : { ingestServiceToken }),
      },
      rhaap: {
        baseUrl: 'http://127.0.0.1:9',
        token: 'dummy',
        checkSSL: false,
      },
    },
  };
}

async function startCompliance(ingestServiceToken?: string) {
  const backend = await startTestBackend({
    features: [
      complianceBackendPlugin,
      mockServices.rootConfig.factory({
        data: complianceConfig(ingestServiceToken),
      }),
    ],
  });
  teardown.push(() => backend.stop());
  const address = backend.server.address() as AddressInfo | null;
  if (!address || typeof address === 'string') {
    throw new Error('test backend is not listening');
  }
  return `http://127.0.0.1:${address.port}`;
}

async function postIngest(
  baseUrl: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: { error?: string } }> {
  const response = await fetch(`${baseUrl}/api/compliance/findings/ingest`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: '{}',
  });
  const body = (await response.json()) as { error?: string };
  return { status: response.status, body };
}

describe('ingest service token wiring', () => {
  it('rejects a missing bearer when a token is configured', async () => {
    const baseUrl = await startCompliance(TEST_INGEST_SERVICE_TOKEN);
    const result = await postIngest(baseUrl);

    expect(result.status).toBe(401);
    expect(result.body.error).toBe('Invalid or missing ingest service token');
  });

  it('accepts the configured bearer and then validates the body', async () => {
    const baseUrl = await startCompliance(TEST_INGEST_SERVICE_TOKEN);
    const result = await postIngest(baseUrl, {
      authorization: `Bearer ${TEST_INGEST_SERVICE_TOKEN}`,
    });

    expect(result.status).toBe(400);
    expect(result.body.error).toBe(
      'scanId (string) and findings (array) are required',
    );
  });

  it('rejects ingest when the service token is not configured', async () => {
    const baseUrl = await startCompliance();
    const result = await postIngest(baseUrl, {
      authorization: `Bearer ${TEST_INGEST_SERVICE_TOKEN}`,
    });

    expect(result.status).toBe(401);
    expect(result.body.error).toBe('Ingest service token is not configured');
  });
});
