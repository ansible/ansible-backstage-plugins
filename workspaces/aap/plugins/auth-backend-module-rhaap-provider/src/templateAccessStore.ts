import { randomUUID } from 'node:crypto';
import type { DatabaseService } from '@backstage/backend-plugin-api';

type KnexClient = Awaited<ReturnType<DatabaseService['getClient']>>;
const tableName = 'aap_template_access';
const validityMs = 90_000;

export type TemplateAccessStore = Awaited<
  ReturnType<typeof createTemplateAccessStore>
>;

export async function createTemplateAccessStore(db: KnexClient) {
  if (!(await db.schema.hasTable(tableName))) {
    try {
      await db.schema.createTable(tableName, table => {
        table.string('session_key').primary();
        table.string('attempt').notNullable();
        table.text('template_ids').notNullable();
        table.bigInteger('expires_at').notNullable();
        table.bigInteger('updated_at').notNullable().index();
      });
    } catch (error) {
      // Another auth backend replica may have created the table concurrently.
      if (!(await db.schema.hasTable(tableName))) throw error;
    }
  }

  return {
    async begin(key: string): Promise<string> {
      const attempt = randomUUID();
      // Claim the attempt in one database write before starting the Controller
      // lookup. Keep the previous snapshot until it expires or this attempt ends.
      await db(tableName)
        .insert({
          session_key: key,
          attempt,
          template_ids: '[]',
          expires_at: 0,
          updated_at: Date.now(),
        })
        .onConflict('session_key')
        .merge(['attempt', 'updated_at']);
      return attempt;
    },
    async complete(key: string, attempt: string, ids: number[]) {
      const now = Date.now();
      await db(tableName)
        .where({ session_key: key, attempt })
        .update({
          template_ids: JSON.stringify(ids),
          expires_at: now + validityMs,
          updated_at: now,
        });
    },
    async read(key: string): Promise<number[]> {
      const row = await db(tableName)
        .select('template_ids')
        .where({ session_key: key })
        .andWhere('expires_at', '>', Date.now())
        .first();
      return row ? JSON.parse(row.template_ids) : [];
    },
    async deleteExpired() {
      // Keep the row while a newly claimed lookup is running even if its
      // previous snapshot just expired. Controller lookups time out in 7s.
      await db(tableName)
        .where('updated_at', '<', Date.now() - validityMs)
        .delete();
    },
  };
}
