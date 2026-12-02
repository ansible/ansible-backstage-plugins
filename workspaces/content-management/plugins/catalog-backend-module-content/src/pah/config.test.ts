import { ConfigReader } from '@backstage/config';
import { readPahProviderConfigs } from './config';

describe('readPahProviderConfigs', () => {
  it('does not need connection settings when no enabled provider has repositories', () => {
    expect(readPahProviderConfigs(new ConfigReader({}))).toEqual([]);
    expect(
      readPahProviderConfigs(
        new ConfigReader({
          catalog: {
            providers: {
              rhaap: {
                identityOnly: { multiOrgEnabled: false },
                disabled: {
                  sync: {
                    pahCollections: {
                      enabled: false,
                      repositories: [{ name: 'unused' }],
                    },
                  },
                },
              },
            },
          },
        }),
      ),
    ).toEqual([]);
  });

  it('preserves the configured source and uses repository schedules in preference to the provider schedule', () => {
    const configs = readPahProviderConfigs(
      new ConfigReader({
        ansible: {
          rhaap: { baseUrl: 'https://aap.example.com', token: 'test-token' },
        },
        catalog: {
          providers: {
            rhaap: {
              identityOnly: { multiOrgEnabled: false },
              enabled: {
                sync: {
                  pahCollections: {
                    enabled: true,
                    schedule: {
                      frequency: { minutes: 30 },
                      timeout: { minutes: 10 },
                    },
                    repositories: [
                      { name: 'shared' },
                      {
                        name: 'fast',
                        schedule: {
                          frequency: { minutes: 5 },
                          timeout: { minutes: 2 },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      }),
    );

    expect(configs).toEqual([
      {
        id: 'enabled',
        baseUrl: 'https://aap.example.com',
        token: 'test-token',
        checkSSL: true,
        pahRepositories: [
          {
            name: 'shared',
            schedule: { frequency: { minutes: 30 }, timeout: { minutes: 10 } },
          },
          {
            name: 'fast',
            schedule: { frequency: { minutes: 5 }, timeout: { minutes: 2 } },
          },
        ],
      },
    ]);
  });

  it('keeps an explicit TLS setting and leaves an omitted schedule undefined', () => {
    const configs = readPahProviderConfigs(
      new ConfigReader({
        ansible: {
          rhaap: {
            baseUrl: 'https://aap.example.com',
            token: 'test-token',
            checkSSL: false,
          },
        },
        catalog: {
          providers: {
            rhaap: {
              example: {
                sync: { pahCollections: { repositories: [{ name: 'local' }] } },
              },
            },
          },
        },
      }),
    );

    expect(configs[0]).toMatchObject({
      checkSSL: false,
      pahRepositories: [{ name: 'local', schedule: undefined }],
    });
  });
});
