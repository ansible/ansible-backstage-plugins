/** @jest-environment node */
import { ConfigReader } from '@backstage/config';
import { createAapReadinessCheck } from './readiness';

const configured = {
  ansible: {
    rhaap: { baseUrl: 'https://aap.example.test', token: 'test-service-token' },
  },
};
const identity = { results: [{ id: 1, username: 'service' }] };

it('uses the existing AAP transport with service credentials and cancellation', async () => {
  const service = {
    executeGetRequest: jest
      .fn()
      .mockResolvedValue({ json: async () => identity }),
  };
  const signal = new AbortController().signal;
  await createAapReadinessCheck(new ConfigReader(configured), service).check(
    signal,
  );
  expect(service.executeGetRequest).toHaveBeenCalledWith(
    'api/gateway/v1/me/',
    'test-service-token',
    undefined,
    signal,
  );
});

it.each([
  {},
  { ansible: { rhaap: { baseUrl: 'https://aap.example.test' } } },
  { ansible: { rhaap: { token: 'test-token' } } },
])('rejects missing configuration without making a request', async data => {
  const service = { executeGetRequest: jest.fn() };
  await expect(
    createAapReadinessCheck(new ConfigReader(data), service).check(
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(service.executeGetRequest).not.toHaveBeenCalled();
});

it.each([
  {},
  { results: [] },
  { results: [{ id: 0, username: 'service' }] },
  { results: [{ id: 1 }] },
  null,
])('rejects invalid gateway responses %j', async data => {
  const service = {
    executeGetRequest: jest.fn().mockResolvedValue({ json: async () => data }),
  };
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      new AbortController().signal,
    ),
  ).rejects.toThrow(/Invalid AAP/);
});

it.each(['401', '403', '500', 'DNS error', 'TLS error'])(
  'propagates transport failure %s',
  async message => {
    const error = new Error(message);
    const service = { executeGetRequest: jest.fn().mockRejectedValue(error) };
    await expect(
      createAapReadinessCheck(new ConfigReader(configured), service).check(
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  },
);

it('rejects cancellation before requesting and after response-body reading', async () => {
  const controller = new AbortController();
  const service = {
    executeGetRequest: jest.fn().mockResolvedValue({
      json: async () => {
        controller.abort();
        return identity;
      },
    }),
  };
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      controller.signal,
    ),
  ).rejects.toThrow();
  service.executeGetRequest.mockClear();
  await expect(
    createAapReadinessCheck(new ConfigReader(configured), service).check(
      controller.signal,
    ),
  ).rejects.toThrow();
  expect(service.executeGetRequest).not.toHaveBeenCalled();
});
