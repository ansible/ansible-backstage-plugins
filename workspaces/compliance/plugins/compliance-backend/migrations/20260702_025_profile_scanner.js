'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.up = up;
exports.down = down;

async function up(knex) {
  await knex.schema.alterTable('compliance_profile_registry', table => {
    table.string('scanner').notNullable().defaultTo('openscap');
    table.string('scanner_api_endpoint').notNullable().defaultTo('');
  });
}

async function down(knex) {
  await knex.schema.alterTable('compliance_profile_registry', table => {
    table.dropColumn('scanner');
    table.dropColumn('scanner_api_endpoint');
  });
}
