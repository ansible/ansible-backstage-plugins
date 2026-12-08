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
