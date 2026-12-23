import { Config } from '@backstage/config';
import { trimTrailingSlashes } from '@ansible/backstage-rhaap-common';

export type RhaapProviderConfig = {
  host: string;
  tokenHost: string;
  clientId: string;
  clientSecret: string;
  callbackURL: string;
  checkSSL: boolean;
};

export function readRhaapProviderConfig(
  config: Config,
  baseUrl: string,
): RhaapProviderConfig {
  const env = config.getOptionalString('auth.environment') ?? 'development';
  const providerConfig = config.getConfig(`auth.providers.rhaap.${env}`);

  return resolveRhaapProviderConfig(
    providerConfig,
    `${baseUrl}/api/auth/rhaap/handler/frame`,
  );
}

export function resolveRhaapProviderConfig(
  providerConfig: Config,
  defaultCallbackURL: string,
): RhaapProviderConfig {
  const host = trimTrailingSlashes(providerConfig.getString('host'));
  const tokenHost = providerConfig.getOptionalString('tokenHost') ?? host;
  return {
    host,
    tokenHost: trimTrailingSlashes(tokenHost),
    clientId: providerConfig.getString('clientId'),
    clientSecret: providerConfig.getString('clientSecret'),
    callbackURL:
      providerConfig.getOptionalString('callbackUrl') ?? defaultCallbackURL,
    checkSSL: providerConfig.getOptionalBoolean('checkSSL') ?? true,
  };
}
