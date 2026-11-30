/**
 * Re-exported from @ansible/aap-common after package extraction.
 * This file is a backward-compatibility shim — new consumers should
 * import directly from @ansible/aap-common.
 */
export type {
  Organization,
  Inventory,
  Credential,
  Project,
  ExecutionEnvironment,
  JobTemplate,
  CleanUp,
  LaunchJobTemplate,
  UseCase,
  AAPTemplate,
  DevSpaces,
  AutomationHub,
  ShowCaseLocation,
  CreatorService,
  FeedbackConfig,
  RHAAPConfig,
  CatalogConfig,
  AnsibleConfig,
  CreatedTemplate,
  ParsedTemplate,
  BackstageAAPShowcase,
  TokenResponse,
  PaginatedResponse,
  User,
  Users,
  Team,
  RoleAssignment,
  RoleAssignments,
  SummaryField,
  RoleAssignmentResponse,
} from '@ansible/aap-common';

/** @deprecated Collection discovery response types belong to the content owner. */
export type {
  SourceVersionDetail,
  Collections,
} from '@ansible/content-development-common';
