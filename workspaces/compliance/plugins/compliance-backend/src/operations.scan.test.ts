import { handleScanLaunch } from './operations';
import type { ComplianceDatabase } from './database/ComplianceDatabase';
import type { ComplianceService } from './service/ComplianceService';

describe('handleScanLaunch scanner fields', () => {
  const logger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };

  function deps(profile: Record<string, unknown> | null) {
    const database = {
      getProfile: jest.fn().mockResolvedValue(profile),
      createScan: jest.fn().mockResolvedValue({ id: 'scan-1' }),
      storeIngestToken: jest.fn().mockResolvedValue(undefined),
      updateScanWorkflowJobId: jest.fn().mockResolvedValue(undefined),
    };
    const service = {
      launchScan: jest.fn().mockResolvedValue({
        scanId: 'scan-1',
        workflowJobId: 7,
        status: 'pending',
      }),
    };
    return { database, service };
  }

  it('keeps a non-OpenSCAP endpoint from the request or the saved profile', async () => {
    const fromRequest = deps({
      version: '1',
      scanner: 'openscap',
      scannerApiEndpoint: '',
    });
    await handleScanLaunch(
      {
        profileId: 'supply',
        inventoryId: 1,
        scanner: 'syft-grype',
        scannerApiEndpoint: 'https://scanner.example.com/api',
      },
      {
        database: fromRequest.database as unknown as ComplianceDatabase,
        service: fromRequest.service as unknown as ComplianceService,
        logger: logger as never,
      },
    );

    expect(fromRequest.database.createScan).toHaveBeenCalledWith(
      expect.objectContaining({ scanner: 'syft-grype' }),
    );
    expect(fromRequest.service.launchScan).toHaveBeenCalledWith(
      expect.objectContaining({
        scanner: 'syft-grype',
        scannerApiEndpoint: 'https://scanner.example.com/api',
      }),
      undefined,
      'scan-1',
      expect.any(String),
    );

    const fromProfile = deps({
      version: '1',
      scanner: 'ocsf',
      scannerApiEndpoint: 'https://profile.example.com/api',
    });
    await handleScanLaunch(
      { profileId: 'supply', inventoryId: 1 },
      {
        database: fromProfile.database as unknown as ComplianceDatabase,
        service: fromProfile.service as unknown as ComplianceService,
        logger: logger as never,
      },
    );

    expect(fromProfile.service.launchScan).toHaveBeenCalledWith(
      expect.objectContaining({
        scanner: 'ocsf',
        scannerApiEndpoint: 'https://profile.example.com/api',
      }),
      undefined,
      'scan-1',
      expect.any(String),
    );
  });

  it('clears the endpoint and stores the OpenSCAP scanner as oscap', async () => {
    const { database, service } = deps({
      version: 'V2R1',
      scanner: 'syft-grype',
      scannerApiEndpoint: 'https://profile.example.com/api',
    });

    await handleScanLaunch(
      {
        profileId: 'rhel9-stig',
        inventoryId: 1,
        scanner: 'openscap',
        scannerApiEndpoint: 'https://ignored.example.com',
      },
      {
        database: database as unknown as ComplianceDatabase,
        service: service as unknown as ComplianceService,
        logger: logger as never,
      },
    );

    expect(database.createScan).toHaveBeenCalledWith(
      expect.objectContaining({ scanner: 'oscap' }),
    );
    expect(service.launchScan).toHaveBeenCalledWith(
      expect.objectContaining({
        scanner: 'openscap',
        scannerApiEndpoint: '',
      }),
      undefined,
      'scan-1',
      expect.any(String),
    );
  });
});
