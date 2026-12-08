/** @jest-environment node */
import { TestDatabases } from '@backstage/backend-test-utils';
import { createTemplateAccessStore } from './templateAccessStore';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

it('preserves the last valid snapshot during refresh and ignores older results after a newer failure', async () => {
  const db = await databases.init('SQLITE_3');
  try {
    const firstReplica = await createTemplateAccessStore(db);
    const secondReplica = await createTemplateAccessStore(db);
    const sessionKey = 'test-session';
    const initial = await firstReplica.begin(sessionKey);
    await firstReplica.complete(sessionKey, initial, [1]);
    const older = await firstReplica.begin(sessionKey);
    const newer = await secondReplica.begin(sessionKey);
    await expect(firstReplica.read(sessionKey)).resolves.toEqual([1]);

    await secondReplica.complete(sessionKey, newer, []);
    await firstReplica.complete(sessionKey, older, [2]);
    await expect(firstReplica.read(sessionKey)).resolves.toEqual([]);
  } finally {
    await db.destroy();
  }
});

it('expires access across replicas and keeps a newly claimed refresh during cleanup', async () => {
  const db = await databases.init('SQLITE_3');
  const clock = jest.spyOn(Date, 'now').mockReturnValue(100_000);
  try {
    const writer = await createTemplateAccessStore(db);
    const reader = await createTemplateAccessStore(db);
    const session = 'active-session';
    const expired = 'expired-session';
    await writer.complete(session, await writer.begin(session), [12]);
    await writer.complete(expired, await writer.begin(expired), [34]);
    clock.mockReturnValue(189_000);
    const refresh = await writer.begin(session);
    clock.mockReturnValue(191_000);
    await expect(reader.read(session)).resolves.toEqual([]);
    await expect(reader.read(expired)).resolves.toEqual([]);

    await reader.deleteExpired();
    await writer.complete(session, refresh, [56]);
    await expect(reader.read(session)).resolves.toEqual([56]);
    await expect(
      db('aap_template_access').where({ session_key: expired }),
    ).resolves.toEqual([]);
  } finally {
    clock.mockRestore();
    await db.destroy();
  }
});
