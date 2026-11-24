/**
 * Record which scanner a compliance profile launches, and the API endpoint
 * used when that scanner is not OpenSCAP.
 *
 * IMPORTANT: When modifying this file, also update the compiled JS copy
 * at ../../migrations/20260702_025_profile_scanner.js (used by dist-dynamic).
 */
import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('compliance_profile_registry', table => {
    table.string('scanner').notNullable().defaultTo('openscap');
    table.string('scanner_api_endpoint').notNullable().defaultTo('');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('compliance_profile_registry', table => {
    table.dropColumn('scanner');
    table.dropColumn('scanner_api_endpoint');
  });
}
