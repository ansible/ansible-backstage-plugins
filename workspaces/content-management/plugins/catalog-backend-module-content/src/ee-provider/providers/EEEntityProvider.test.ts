/**
 * @jest-environment node
 */
import { EEEntityProvider } from './EEEntityProvider';
import { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import type { Entity } from '@backstage/catalog-model';
import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import type { EERegistrationLock } from '../EERegistrationLock';
import { createEERegistrationLock } from '../EERegistrationLock';
import type { CatalogEntityMutation } from '@ansible/portal-plugin-node';

const testDatabases = TestDatabases.create({ ids: ['SQLITE_3'] });

describe('EEEntityProvider', () => {
  let provider: EEEntityProvider;
  let mockConnection: EntityProviderConnection;
  let logger: ReturnType<typeof mockServices.logger.mock>;

  beforeEach(() => {
    logger = mockServices.logger.mock();
    provider = new EEEntityProvider(logger);
    mockConnection = {
      applyMutation: jest.fn(),
      refresh: jest.fn(),
    };
  });

  describe('getProviderName', () => {
    it('should return the correct provider name', () => {
      expect(provider.getProviderName()).toEqual('EEEntityProvider');
    });
  });

  describe('connect', () => {
    it('should connect and set the connection', async () => {
      await provider.connect(mockConnection);
      expect(logger.info).toHaveBeenCalledWith('EEEntityProvider connected!');
    });
  });

  describe('catalog entity provider contribution', () => {
    const validEntity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'test-ee', namespace: 'default' },
      spec: { type: 'execution-environment' },
    } as any;

    function initializeLock(
      initialState: 'none' | 'pending' | 'registered' = 'none',
    ) {
      let registrationState = initialState;
      const lockContext = {
        assertLockHeld: jest.fn(),
        beginMutation: jest.fn(async () => {}),
        beginRegistrationMutation: jest.fn(async () => {
          registrationState = 'pending';
        }),
        completeRegistration: jest.fn(async () => {
          registrationState = 'registered';
        }),
        clearRegistration: jest.fn(async () => {
          registrationState = 'none';
        }),
        get registrationState() {
          return registrationState;
        },
      };
      const lock = Object.assign(
        async <T>(
          _entityRef: string,
          operation: (context: typeof lockContext) => Promise<T>,
        ) => operation(lockContext),
        { initialize: async () => {}, isReady: () => true },
      ) as EERegistrationLock;
      provider.initializeRegistrationLock(lock);
      return lockContext;
    }

    it('is ready only after catalog connection and durable lock initialization', async () => {
      expect(provider.isReady()).toBe(false);
      provider.initializeRegistrationLock(
        Object.assign(async () => undefined, {
          initialize: async () => {},
          isReady: () => true,
        }) as EERegistrationLock,
      );
      expect(provider.isReady()).toBe(false);
      await provider.connect(mockConnection);
      expect(provider.isReady()).toBe(true);
    });

    it('holds the durable registration lock while applying an upsert', async () => {
      await provider.connect(mockConnection);
      const lock = initializeLock();

      await provider.withEntityMutation(
        { entityRef: 'component:default/test-ee' },
        async mutation => {
          expect(mutation.registrationState).toBe('none');
          await mutation.upsert(validEntity);
        },
      );

      expect(lock.beginRegistrationMutation).toHaveBeenCalledTimes(1);
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [{ entity: validEntity, locationKey: 'EEEntityProvider' }],
        removed: [],
      });
      expect(lock.completeRegistration).toHaveBeenCalledTimes(1);
    });

    it.each(['removeEntityByUid', 'removeLocationById'] as const)(
      'prevents lock reclamation while %s is pending',
      async deleteOperation => {
        const knex = await testDatabases.init('SQLITE_3');
        const database = { getClient: async () => knex } as any;
        const firstLock = createEERegistrationLock(database);
        const secondLock = createEERegistrationLock(database);
        await Promise.all([firstLock.initialize(), secondLock.initialize()]);

        const firstProvider = new EEEntityProvider(logger);
        firstProvider.initializeRegistrationLock(firstLock);
        await firstProvider.connect(mockConnection);
        const secondProvider = new EEEntityProvider(logger);
        secondProvider.initializeRegistrationLock(secondLock);
        await secondProvider.connect(mockConnection);

        let signalDeletionStarted!: () => void;
        let releaseDeletion!: () => void;
        const deletionStarted = new Promise<void>(resolve => {
          signalDeletionStarted = resolve;
        });
        const deletionGate = new Promise<void>(resolve => {
          releaseDeletion = resolve;
        });
        const catalog = {
          removeEntityByUid: jest.fn(async () => {
            signalDeletionStarted();
            await deletionGate;
          }),
          removeLocationById: jest.fn(async () => {
            signalDeletionStarted();
            await deletionGate;
          }),
        };
        const removeFromCatalog =
          deleteOperation === 'removeEntityByUid'
            ? () => catalog.removeEntityByUid()
            : () => catalog.removeLocationById();
        const entityRef = 'component:default/test-ee';
        const firstOperation = firstProvider.withEntityMutation(
          { entityRef },
          async mutation => {
            await removeFromCatalog();
            await mutation.clearRegistration();
          },
        );
        let secondOperation: Promise<void> | undefined;

        try {
          await deletionStarted;
          const activeLease = await knex('ee_registration_lock_leases')
            .where({ entity_ref: entityRef })
            .first('owner', 'mutation_in_progress');
          expect(Boolean(activeLease?.mutation_in_progress)).toBe(true);

          await knex('ee_registration_lock_leases')
            .where({ entity_ref: entityRef })
            .update({ lease_expires_at: 0 });

          let secondOwnerEntered = false;
          secondOperation = secondProvider.withEntityMutation(
            { entityRef },
            async mutation => {
              secondOwnerEntered = true;
              await mutation.clearRegistration();
            },
          );

          await new Promise(resolve => setTimeout(resolve, 125));
          expect(secondOwnerEntered).toBe(false);
          expect(catalog[deleteOperation]).toHaveBeenCalledTimes(1);

          await knex('ee_registration_lock_leases')
            .where({ entity_ref: entityRef, owner: activeLease.owner })
            .update({ lease_expires_at: Date.now() + 60_000 });
          releaseDeletion();
          await Promise.all([firstOperation, secondOperation]);
          expect(secondOwnerEntered).toBe(true);
        } finally {
          releaseDeletion();
          await Promise.allSettled([
            firstOperation,
            ...(secondOperation ? [secondOperation] : []),
          ]);
          await knex.destroy();
        }
      },
    );

    it('clears only provider bookkeeping when catalog cleanup was done by the consumer', async () => {
      await provider.connect(mockConnection);
      const lock = initializeLock('registered');

      await provider.withEntityMutation(
        { entityRef: 'component:default/test-ee' },
        mutation => mutation.clearRegistration(),
      );

      expect(mockConnection.applyMutation).not.toHaveBeenCalled();
      expect(lock.clearRegistration).toHaveBeenCalledTimes(1);
    });

    it('removes only the locked namespace when entity names match', async () => {
      await provider.connect(mockConnection);
      initializeLock('registered');
      const registrations = new Set([
        'component:team-a/shared-ee',
        'component:team-b/shared-ee',
      ]);
      const applyMutation = mockConnection.applyMutation as jest.Mock;
      applyMutation.mockImplementation(async mutation => {
        for (const removed of mutation.removed) {
          registrations.delete(removed.entityRef);
        }
      });

      await provider.withEntityMutation(
        { entityRef: 'component:team-a/shared-ee' },
        mutation => mutation.remove(),
      );

      expect(registrations).toEqual(new Set(['component:team-b/shared-ee']));
      expect(applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [],
        removed: [
          {
            entityRef: 'component:team-a/shared-ee',
            locationKey: 'EEEntityProvider',
          },
        ],
      });
    });

    it('invalidates the mutation handle after its callback ends', async () => {
      await provider.connect(mockConnection);
      initializeLock();
      let savedMutation!: CatalogEntityMutation;

      await provider.withEntityMutation(
        { entityRef: 'component:default/test-ee' },
        async mutation => {
          savedMutation = mutation;
        },
      );

      expect(() => savedMutation.assertLockHeld()).toThrow(
        'EE catalog entity mutation handle has expired',
      );
    });
  });

  describe('registerExecutionEnvironment', () => {
    const validEntity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: 'test-ee',
        namespace: 'default',
      },
      spec: {
        type: 'execution-environment',
      },
    };

    beforeEach(async () => {
      await provider.connect(mockConnection);
    });

    it('should successfully register a valid execution environment entity', async () => {
      await provider.registerExecutionEnvironment(validEntity);

      expect(logger.info).toHaveBeenCalledWith('Registering entity test-ee');
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [
          {
            entity: validEntity,
            locationKey: 'EEEntityProvider',
          },
        ],
        removed: [],
      });
    });

    it('should throw error when not connected', async () => {
      const unconnectedProvider = new EEEntityProvider(logger);

      await expect(
        unconnectedProvider.registerExecutionEnvironment(validEntity),
      ).rejects.toThrow('EEEntityProvider is not connected yet');
    });

    it('should throw error when metadata.name is missing', async () => {
      const entityWithoutName = {
        ...validEntity,
        metadata: {
          namespace: 'default',
        },
      };

      await expect(
        provider.registerExecutionEnvironment(
          entityWithoutName as unknown as Entity,
        ),
      ).rejects.toThrow(
        'Name [metadata.name] is required for Execution Environment registration',
      );
    });

    it('should throw error when spec.type is missing', async () => {
      const entityWithoutType = {
        ...validEntity,
        spec: {},
      };

      await expect(
        provider.registerExecutionEnvironment(entityWithoutType),
      ).rejects.toThrow(
        'Type [spec.type] must be "execution-environment" for Execution Environment registration',
      );
    });

    it('should throw error when spec.type is not "execution-environment"', async () => {
      const entityWithWrongType = {
        ...validEntity,
        spec: {
          type: 'wrong-type',
        },
      };

      await expect(
        provider.registerExecutionEnvironment(entityWithWrongType),
      ).rejects.toThrow(
        'Type [spec.type] must be "execution-environment" for Execution Environment registration',
      );
    });

    it('should handle entity with null metadata', async () => {
      const entityWithNullMetadata = {
        metadata: null,
        spec: {
          type: 'execution-environment',
        },
      };

      await expect(
        provider.registerExecutionEnvironment(
          entityWithNullMetadata as unknown as Entity,
        ),
      ).rejects.toThrow(
        'Name [metadata.name] is required for Execution Environment registration',
      );
    });

    it('should handle entity with null spec', async () => {
      const entityWithNullSpec = {
        metadata: {
          name: 'test-ee',
        },
        spec: null,
      };

      await expect(
        provider.registerExecutionEnvironment(
          entityWithNullSpec as unknown as Entity,
        ),
      ).rejects.toThrow(
        'Type [spec.type] must be "execution-environment" for Execution Environment registration',
      );
    });
  });

  describe('unregisterExecutionEnvironment', () => {
    beforeEach(async () => {
      await provider.connect(mockConnection);
    });

    it('should successfully unregister an execution environment by entity reference', async () => {
      await provider.unregisterExecutionEnvironment(
        'component:default/test-ee',
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Unregistering entity component:default/test-ee',
      );
      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [],
        removed: [
          {
            entityRef: 'component:default/test-ee',
            locationKey: 'EEEntityProvider',
          },
        ],
      });
    });

    it('should trim whitespace from the entity reference', async () => {
      await provider.unregisterExecutionEnvironment(
        '  component:team-a/my-ee  ',
      );

      expect(mockConnection.applyMutation).toHaveBeenCalledWith({
        type: 'delta',
        added: [],
        removed: [
          {
            entityRef: 'component:team-a/my-ee',
            locationKey: 'EEEntityProvider',
          },
        ],
      });
    });

    it('should throw error when not connected', async () => {
      const unconnectedProvider = new EEEntityProvider(logger);

      await expect(
        unconnectedProvider.unregisterExecutionEnvironment(
          'component:default/test-ee',
        ),
      ).rejects.toThrow('EEEntityProvider is not connected yet');
    });

    it('should throw error when entity reference is empty', async () => {
      await expect(provider.unregisterExecutionEnvironment('')).rejects.toThrow(
        'Entity reference is required for unregistration',
      );
    });

    it('should throw error when entity reference is only whitespace', async () => {
      await expect(
        provider.unregisterExecutionEnvironment('   '),
      ).rejects.toThrow('Entity reference is required for unregistration');
    });
  });
});
