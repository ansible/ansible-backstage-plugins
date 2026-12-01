/**
 * Partition compliance rows by portal organization (ADR-041).
 *
 * Existing rows are stamped with 'default'. A deployment whose real
 * organization id is different sets ansible.compliance.legacyOrganizationId
 * and the plugin rewrites those rows once at startup.
 *
 * IMPORTANT: When modifying this file, also update the compiled JS copy
 * at ../../migrations/20260703_026_organization_id.js (used by dist-dynamic).
 */
import { Knex } from 'knex';

const TABLES = [
  'compliance_scans',
  'compliance_findings',
  'compliance_scan_artifacts',
  'compliance_profile_registry',
  'compliance_remediation_profiles',
  'compliance_remediation_executions',
  'compliance_baseline_targets',
  'compliance_posture_snapshots',
];

export async function up(knex: Knex): Promise<void> {
  for (const name of TABLES) {
    if (!(await knex.schema.hasTable(name))) continue;
    if (await knex.schema.hasColumn(name, 'organization_id')) continue;
    await knex.schema.alterTable(name, table => {
      table.string('organization_id').notNullable().defaultTo('default');
      table.index(['organization_id'], `${name}_org_idx`);
    });
  }

  if (await knex.schema.hasTable('compliance_profile_registry')) {
    await knex.schema.alterTable('compliance_profile_registry', table => {
      table.dropUnique(['profile_slug']);
      table.unique(['organization_id', 'profile_slug']);
    });
  }

  if (!(await knex.schema.hasTable('compliance_rule_metadata'))) return;
  if (
    await knex.schema.hasColumn('compliance_rule_metadata', 'organization_id')
  ) {
    return;
  }

  await knex.schema.createTable('compliance_rule_metadata_org', table => {
    table.string('organization_id').notNullable().defaultTo('default');
    table.string('rule_id').notNullable();
    table.string('stig_id').notNullable().defaultTo('');
    table.text('title').notNullable().defaultTo('');
    table.text('description').notNullable().defaultTo('');
    table.text('check_text').notNullable().defaultTo('');
    table.text('fix_text').notNullable().defaultTo('');
    table.string('category').notNullable().defaultTo('');
    table.string('disruption').notNullable().defaultTo('medium');
    table.string('scanner').notNullable().defaultTo('');
    table.string('aap_impact').notNullable().defaultTo('safe');
    table.text('aap_impact_reason').notNullable().defaultTo('');
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    table.primary(['organization_id', 'rule_id']);
    table.index(['organization_id'], 'compliance_rule_metadata_org_idx');
  });

  await knex.raw(`
    INSERT INTO compliance_rule_metadata_org (
      organization_id, rule_id, stig_id, title, description, check_text,
      fix_text, category, disruption, scanner, aap_impact, aap_impact_reason,
      updated_at
    )
    SELECT
      'default', rule_id, stig_id, title, description, check_text,
      fix_text, category, disruption, scanner, aap_impact, aap_impact_reason,
      updated_at
    FROM compliance_rule_metadata
  `);

  await knex.schema.dropTable('compliance_rule_metadata');
  await knex.schema.renameTable(
    'compliance_rule_metadata_org',
    'compliance_rule_metadata',
  );
}

export async function down(knex: Knex): Promise<void> {
  if (await knex.schema.hasTable('compliance_profile_registry')) {
    await knex.schema.alterTable('compliance_profile_registry', table => {
      table.dropUnique(['organization_id', 'profile_slug']);
      table.unique(['profile_slug']);
    });
  }

  for (const name of TABLES) {
    if (!(await knex.schema.hasTable(name))) continue;
    if (!(await knex.schema.hasColumn(name, 'organization_id'))) continue;
    await knex.schema.alterTable(name, table => {
      table.dropIndex(['organization_id'], `${name}_org_idx`);
      table.dropColumn('organization_id');
    });
  }
}
