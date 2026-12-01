import knex, { Knex } from 'knex';
import { scopeComplianceKnex } from './organizationScope';

describe('scopeComplianceKnex', () => {
  let db: Knex;
  let organizationId: string;

  beforeEach(async () => {
    organizationId = 'org-a';
    db = knex({
      client: 'better-sqlite3',
      connection: ':memory:',
      useNullAsDefault: true,
    });
    await db.schema.createTable('compliance_scans', table => {
      table.string('id').primary();
      table.string('organization_id').notNullable();
      table.string('profile_id').notNullable();
    });
    await db.schema.createTable('other_notes', table => {
      table.string('id').primary();
      table.string('note').notNullable();
    });
    await db.schema.createTable('compliance_knex_migrations', table => {
      table.increments('id');
      table.string('name').notNullable();
    });
  });

  afterEach(async () => {
    await db.destroy();
  });

  function scoped(): Knex {
    return scopeComplianceKnex(db, () => organizationId);
  }

  it('filters selects and stamps inserts with the organization at query time', async () => {
    const scopedDb = scoped();
    await scopedDb('compliance_scans').insert([
      { id: 's1', profile_id: 'p', organization_id: 'forged' },
      { id: 's2', profile_id: 'p' },
    ]);

    organizationId = 'org-b';
    await scopedDb('compliance_scans').insert({ id: 's3', profile_id: 'p' });

    organizationId = 'org-a';
    expect(
      await scopedDb('compliance_scans').select('id', 'organization_id'),
    ).toEqual([
      { id: 's1', organization_id: 'org-a' },
      { id: 's2', organization_id: 'org-a' },
    ]);

    organizationId = 'org-b';
    expect(
      await scopedDb('compliance_scans as scans').select('scans.id'),
    ).toEqual([{ id: 's3' }]);
  });

  it('leaves unrelated tables, migrations, and object table refs unscoped', async () => {
    const scopedDb = scoped();
    await scopedDb('other_notes').insert({ id: 'n1', note: 'keep' });
    await scopedDb('compliance_knex_migrations').insert({ name: '001' });

    expect(await scopedDb('other_notes').select('id', 'note')).toEqual([
      { id: 'n1', note: 'keep' },
    ]);
    expect(await scopedDb('compliance_knex_migrations').select('name')).toEqual(
      [{ name: '001' }],
    );

    const sql = scopedDb({ compliance_scans: 'cs' } as never)
      .select('id')
      .toSQL();
    expect(sql.sql).not.toContain('organization_id');
    expect(await scopedDb.schema.hasTable('compliance_scans')).toBe(true);
  });

  it('stamps rows inserted inside a transaction callback', async () => {
    const scopedDb = scoped();
    await scopedDb.transaction(async trx => {
      await trx('compliance_scans').insert({ id: 's1', profile_id: 'p' });
    });
    await scopedDb.transaction({}, async trx => {
      await trx('compliance_scans').insert({ id: 's2', profile_id: 'p' });
    });

    expect(
      await db('compliance_scans').select('id', 'organization_id'),
    ).toEqual([
      { id: 's1', organization_id: 'org-a' },
      { id: 's2', organization_id: 'org-a' },
    ]);
  });

  it('returns the underlying transaction when no callback is given', async () => {
    const trx = await scoped().transaction();
    await trx('other_notes').insert({ id: 'n1', note: 'keep' });
    await trx.commit();

    expect(await db('other_notes').first()).toMatchObject({
      id: 'n1',
      note: 'keep',
    });
  });

  it('leaves a non-object insert value unchanged', async () => {
    await expect(
      scoped()('compliance_scans').insert(1 as never),
    ).rejects.toBeDefined();
  });
});
