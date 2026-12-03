import portal from '@ansible/portal-core/alpha';
import navigation from '@ansible/portal-core/app-nav';
import * as hostAdapters from '@ansible/portal-extension-host/alpha';
import rhdh from '@ansible/portal-rhdh/alpha';
import auth from '@ansible/aap-app-auth/alpha';
import { rhAapAuthApiRef } from '@ansible/aap-app-auth';
import scaffolder from '@ansible/portal-scaffolder-module';

// Hosts may also construct the validation module through the SDK factory.
export const scaffolderFactory = hostAdapters.createPortalScaffolderModule();
export const frontend = [portal, navigation, scaffolder, rhdh, auth];
export const authApi = rhAapAuthApiRef;

export const adapters = hostAdapters;
