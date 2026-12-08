import {
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import type { ComponentType } from 'react';

type RedirectContext = Readonly<{ search: string; state: unknown }>;

export interface LegacyScaffolderRedirectProps {
  readonly templatesPath?: string;
  readonly Redirect: ComponentType<{
    pathname?: string;
    search?: string;
  }>;
}

/** Feature-owned compatibility for bookmarks on the optional legacy page. */
export interface LegacyScaffolderRedirect {
  routes?: ReadonlyArray<{
    path: string;
    component: ComponentType<LegacyScaffolderRedirectProps>;
  }>;
  templates?: Readonly<{
    matches: (search: string) => boolean;
    component: ComponentType<LegacyScaffolderRedirectProps>;
  }>;
  /** Return only the search and state that may travel into the native wizard. */
  wizard?: (context: RedirectContext) => RedirectContext | undefined;
}

export const legacyScaffolderRedirectDataRef =
  createExtensionDataRef<LegacyScaffolderRedirect>().with({
    id: 'ansible.portal.legacy-scaffolder-redirect.v1',
  });

export const LegacyScaffolderRedirectBlueprint = createExtensionBlueprint({
  kind: 'legacy-scaffolder-redirect',
  attachTo: { id: 'page:scaffolder/legacy-self-service', input: 'redirects' },
  output: [legacyScaffolderRedirectDataRef],
  factory(params: LegacyScaffolderRedirect) {
    return [legacyScaffolderRedirectDataRef(params)];
  },
});
