# AGENTS.md

## Local rules (checkout-only)

If an `AGENTS.md.local` file exists beside this file, read it before starting
any work — it holds rules specific to this checkout (for example, a feature
branch's operating constraints). It is gitignored and never committed. If it
is absent, there is nothing more to do.

This file provides guidance to AI coding agents working with code in this repository.

## Project Overview

Ansible plugins for Red Hat Developer Hub (RHDH) / Backstage. A monorepo of plugins that integrate Ansible Automation Platform (AAP) capabilities into the Backstage developer portal — catalog browsing, job template launching, self-service automation, and scaffolder actions.

## Development Commands

### Setup

```bash
./install-deps          # Install all dependencies (run first); includes pre-commit CLI for git hooks
```

### Build & Run

```bash
yarn start              # Start dev server (frontend :3000, backend :7007)
yarn build              # TypeScript compile + build all packages
yarn build:all          # Build all packages via backstage-cli
yarn build:backend      # Build backend only
```

### Testing

```bash
yarn test                                              # Run all tests (no watch)
yarn test:watch                                        # Run tests in watch mode
yarn test:all                                          # Run all tests with coverage
yarn workspace @ansible/plugin-backstage-rhaap test    # Test a single plugin
yarn test:e2e                                          # Run Playwright e2e tests
```

### Code Quality

```bash
yarn lint               # Lint changes since origin/main
yarn lint:all           # Lint everything
yarn tsc                # TypeScript type check (full repo)
yarn tsc:full           # Full TypeScript check (no skipLibCheck)
yarn fix                # Auto-fix lint issues
yarn prettier:check     # Check formatting

# Fast feedback — single file or package (use while iterating)
npx eslint --fix workspaces/<workspace>/plugins/<plugin>/src/path/to/File.tsx   # run from repo root; resolves the plugin's own .eslintrc.js
npx prettier --write workspaces/<workspace>/plugins/<plugin>/src/path/to/File.tsx
yarn workspace <package> test path/to/File.test.tsx --watch=false
yarn workspace <package> lint                # package-scoped lint (backstage-cli package lint)
npx tsc --noEmit -p workspaces/<workspace>/plugins/<plugin>   # package-scoped type check; faster than yarn tsc
# Note: `yarn workspace <package> exec <bin>` does NOT put node_modules/.bin on PATH in this
# repo (Yarn 4, nodeLinker: node-modules) — prefer `npx <bin>` or the package.json scripts above.
```

## Architecture

### Plugin Map

This branch organizes plugins into workspaces by ownership: `aap`, `content-development`, `content-management`, `compliance`, and `portal-core`.

| Directory                                                                              | Package Name                                                    | Role                                                                          | Type            |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------- |
| `workspaces/aap/plugins/backstage-rhaap-common`                                        | `@ansible/backstage-rhaap-common`                               | Shared AAP client, types, interfaces, permissions                             | Common library  |
| `workspaces/aap/plugins/backstage-rhaap`                                               | `@ansible/plugin-backstage-rhaap`                               | Ansible sidebar & frontend pages                                              | Frontend plugin |
| `workspaces/content-development/plugins/content-development`                           | `@ansible/plugin-content-development`                           | Native EE authoring fields and build workflows                                | Frontend plugin |
| `workspaces/content-management/plugins/automation-content`                             | `@ansible/plugin-automation-content`                            | EE, collection, and repository catalog pages                                  | Frontend plugin |
| `workspaces/aap/plugins/catalog-backend-module-rhaap`                                  | `@ansible/backstage-plugin-catalog-backend-module-rhaap`        | Entity providers that sync AAP resources into catalog                         | Backend module  |
| `workspaces/aap/plugins/scaffolder-backend-module-aap`                                 | `@ansible/plugin-scaffolder-backend-module-aap`                 | AAP scaffolder actions, filters, and Controller autocomplete                  | Backend module  |
| `workspaces/content-development/plugins/scaffolder-backend-module-content-development` | `@ansible/plugin-scaffolder-backend-module-content-development` | Creator actions, EE lifecycle, collection autocomplete, and EE build dispatch | Backend module  |
| `workspaces/content-management/plugins/catalog-backend-module-content`                 | `@ansible/backstage-plugin-catalog-backend-module-content`      | PAH, Git, and EE catalog providers                                            | Backend module  |
| `workspaces/content-development/plugins/content-development-common`                    | `@ansible/content-development-common`                           | Creator SCM client and Scaffolder-facing EE lifecycle service                 | Common library  |
| `workspaces/aap/plugins/auth-backend-module-rhaap-provider`                            | `@ansible/backstage-plugin-auth-backend-module-rhaap-provider`  | AAP OAuth authentication                                                      | Backend module  |
| `workspaces/portal-core/plugins/portal-core`                                           | `@ansible/portal-core`                                          | Native frontend host and configurable navigation                              | Frontend plugin |
| `workspaces/portal-core/plugins/portal-plugin-sdk`                                     | `@ansible/portal-plugin-sdk`                                    | Reusable frontend components, context, and utilities                          | Frontend SDK    |

### Core Service Pattern

The `ansibleServiceRef` (in `aap-node/src/`) is a Backstage service reference that provides `IAAPService` — an interface for the `AAPClient`. Backend modules depend on this service ref to interact with AAP. The `AAPClient` (in `aap-node/src/AAPClient/AAPClient.ts`) handles all HTTP communication with AAP (job templates, projects, inventories, organizations, users, execution environments, collections).

### Dependency Flow

```text
backstage-rhaap-common (shared: AAPClient, types, permissions)
    ├── catalog-backend-module-rhaap (uses ansibleServiceRef)
    ├── scaffolder-backend-module-aap (uses ansibleServiceRef)
    └── scaffolder-backend-module-content-development (creator and EE lifecycle actions, EE build dispatch)
    └── auth-backend-module-rhaap-provider (uses AAPClient directly)

portal-plugin-node (generic backend SDK contracts)
    ├── catalog-backend-module-content (PAH, Git, and EE catalog providers)
    └── scaffolder-backend-module-content-development (resolves EE provider by host config)

Frontend plugins (backstage-rhaap, self-service) communicate with backend
via Backstage proxy/API routes, not directly with AAP.
```

### Backend Module Registration

Backend modules follow the Backstage `createBackendModule` pattern and are registered in `packages/backend/src/index.ts` via `backend.add(import(...))`. Each module uses `reg.registerInit()` with dependency injection for logger, config, scheduler, etc.

### Catalog Entity Providers

The AAP catalog module (`catalog-backend-module-rhaap`) registers AAP providers; the content-management catalog module registers PAH, Git, and EE providers:

- **AAPEntityProvider** — syncs AAP organizations, teams, users
- **AAPJobTemplateProvider** — syncs job templates as catalog entities
- **PAHCollectionProvider** — syncs Private Automation Hub collections
- **AnsibleGitContentsProvider** — syncs git-based Ansible content

Providers use `fromConfig()` static factory methods and run on a scheduler.

### Scaffolder Actions

AAP actions are located in `workspaces/aap/plugins/scaffolder-backend-module-aap/src/actions/`; creator and EE actions are located in `workspaces/content-development/plugins/scaffolder-backend-module-content-development/src/actions/`.

- AAP actions: `aapCreateProject.ts`, `aapCreateJobTemplate.ts`, `aapLaunchJobTemplate.ts`, `aapCreateEEEnv.ts`, `aapCleanUp.ts`
- Creator actions: `ansible.ts`, `ansibleContentCreate.ts`, `createEEDefinition.ts`, `prepareForPublish.ts`

- `ansible.ts` — main scaffolder action
- `aapCreateProject.ts`, `aapCreateJobTemplate.ts`, `aapLaunchJobTemplate.ts`, `aapCreateEEEnv.ts`, `aapCleanUp.ts` — AAP resource management
- `ansibleContentCreate.ts` — Ansible content creation
- `createEEDefinition.ts` — EE definition generation
- `prepareForPublish.ts` — pre-publish preparation

Native Scaffolder fields are contributed by the AAP automation module, Content Development, and Content Management.

### Permissions (RBAC)

Permissions are defined in `backstage-rhaap-common/src/permissions.ts`:

- `ansible.execution-environments.view`
- `ansible.git-repositories.view`
- `ansible.collections.view`

Registered via `permissionsRegistry.addPermissions()` in the catalog module. Frontend sidebar items use conditional rendering based on these permissions.

### Frontend Plugin Structure

- **backstage-rhaap**: Registers the `ansible` plugin with `createPlugin`, provides `AnsiblePage` routable extension at `/ansible`
- **self-service**: Registers the `self-service` plugin, provides multiple routable extensions (`SelfServicePage`, `EEPage`, `CollectionsPage`, `GitRepositoriesPage`) and permission-gated sidebar items

### Configuration

- `app-config.yaml` — main config (AAP connection under `aap:` key with `baseUrl`, `token`, `checkSSL`)
- `app-config.local.yaml` — local overrides (gitignored)
- `app-config.production.yaml` — production config
- Plugin config schemas defined in `config.d.ts` files within each plugin

### Dynamic Plugin Support

Plugins support deployment as dynamic plugins in RHDH. Each plugin has a `dist-dynamic/` build and `export-dynamic` script. Dynamic entry points are in `src/dynamic/index.ts`.

## Key Conventions

- Node.js 20 or 22, Yarn 4 (via Corepack), TypeScript ~5.8, Backstage ^0.33.1
- Tests co-located with source files (`.test.ts` / `.test.tsx`), mock data in `mock/` directories
- Uses `msw` for API mocking in tests, `supertest` for backend route testing
- Pre-commit hooks (`.pre-commit-config.yaml`): `./install-deps` installs the pre-commit CLI; Husky runs `pre-commit` on commit (ESLint, Prettier, gitleaks, and file checks)
- AI commit attribution: use `Assisted-by: <tool>` or `Generated by <tool>` (no email required) — `Co-authored-by` for AI tools is rejected by the `commit-msg` hook
- Workspace references use `workspace:^` in package.json
- Import boundaries enforced by ESLint (`workspaces/eslint-config/eslint-architecture.js`): frontend plugins must not import backend modules or AAP/SCM clients from the common barrel; backend modules must not import frontend plugins; `backstage-rhaap-common` must not import other plugins

## Guidelines for AI Agents

- When working with any external library, look up the latest syntax and usage rather than relying on potentially outdated training data. Do not skip or replace a library because of errors — diagnose the root cause first. This applies doubly when the user has explicitly asked to use a specific library; if they wanted a different library they would have asked for one.
- Always run linting after making major changes to catch syntax errors, incorrect method usage, or corrupted files.
- Organise code into separate files wherever appropriate. Follow best practices for variable naming, modularity, function complexity, file sizes, and commenting.
- Optimise code for readability — code is read more often than it is written.
- Never produce "dummy" or placeholder implementations. Implement the actual functionality.
- When starting a new task, first understand the current architecture, identify files to modify, and formulate a plan. Think through architectural aspects, edge cases, and the best approach. Get the plan approved before writing code.
- Ask clarifying questions rather than making incorrect assumptions about requirements.
- Do not carry out large refactors unless explicitly instructed to do so.
- If encountering repeated issues, investigate the root cause instead of trying random fixes or switching libraries.
- When doing UI & UX work, ensure designs are aesthetically pleasing, easy to use, and follow UI/UX best practices. Pay attention to interaction patterns and micro-interactions.
- When a task is very large in scope or too vague, break it down into smaller subtasks first. If that still leaves too many open questions, ask the user to help scope the work.
