import type { LoggerService } from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import type { Collection } from '@ansible/content-model';
import { Agent, fetch } from 'undici';
import {
  PAHHelperContext,
  sanitizePAHLimit,
  validateAndFilterRepositories,
  appendCollectionsFromPage,
  fetchCollectionsPage,
  extractNextUrl,
} from './pahHelpers';

export interface PAHService {
  syncCollectionsByRepositories(
    repositories: string[],
    limit?: number,
    signal?: AbortSignal,
  ): Promise<Collection[]>;
}

/** Content-owned PAH transport; preserves the existing ansible.rhaap settings. */
export class PAHClient implements PAHService {
  private readonly ansibleConfig: {
    rhaap: { baseUrl?: string; token?: string; checkSSL: boolean };
  };
  private readonly proxyAgent: Agent;
  private readonly logger: LoggerService;
  // Keep the existing log identifier during this ownership-only migration.
  private readonly pluginLogName = 'backstage-rhaap-common';

  constructor(options: { rootConfig: Config; logger: LoggerService }) {
    this.ansibleConfig = {
      rhaap: {
        baseUrl: options.rootConfig.getOptionalString('ansible.rhaap.baseUrl'),
        token: options.rootConfig.getOptionalString('ansible.rhaap.token'),
        checkSSL:
          options.rootConfig.getOptionalBoolean('ansible.rhaap.checkSSL') ??
          true,
      },
    };
    this.logger = options.logger;
    this.proxyAgent = new Agent({
      connect: { rejectUnauthorized: this.ansibleConfig.rhaap.checkSSL },
    });
  }

  private getBaseUrl() {
    const baseUrl = this.ansibleConfig.rhaap.baseUrl ?? '';
    let end = baseUrl.length;
    while (end > 0 && baseUrl[end - 1] === '/') {
      end -= 1;
    }
    return baseUrl.slice(0, end);
  }

  public async executeGetRequest(
    endPoint: string,
    token: string | null,
    fullUrl?: string,
  ): Promise<any> {
    const path = (fullUrl || endPoint).replace(/^\/+/, '');
    const url = `${this.getBaseUrl()}/${path}`;

    this.logger.info(`[${this.pluginLogName}]: Executing GET request to AAP.`);
    const response = await fetch(url, {
      method: 'GET',
      dispatcher: this.proxyAgent,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    }).catch(() => {
      throw new Error('Failed to send GET request.');
    });
    if (response.ok) return response;

    this.logger.error(
      `[${this.pluginLogName}]: GET request failed with status ${response.status}.`,
    );
    const message =
      response.status === 403
        ? 'Insufficient privileges. Please contact your administrator.'
        : 'Failed to fetch data.';
    throw new Error(message);
  }

  public async isValidPAHRepository(repositoryName: string): Promise<boolean> {
    const endPoint = `api/galaxy/pulp/api/v3/repositories?name=${encodeURIComponent(
      repositoryName,
    )}`;
    const token = this.ansibleConfig.rhaap?.token ?? null;
    const response = await this.executeGetRequest(endPoint, token);
    const data = await response.json();
    if (data.results.length > 0) {
      return true;
    }
    return false;
  }

  public async syncCollectionsByRepositories(
    repositories: string[],
    limit: number = 100,
    signal?: AbortSignal,
  ): Promise<Collection[]> {
    const collections: Collection[] = [];
    const token = this.ansibleConfig.rhaap?.token ?? null;

    const context: PAHHelperContext = {
      logger: this.logger,
      pluginLogName: this.pluginLogName,
      executeGetRequest: this.executeGetRequest.bind(this),
      isValidPAHRepository: this.isValidPAHRepository.bind(this),
    };

    if (repositories.length === 0) {
      this.logger.info(
        `[${this.pluginLogName}]: No repositories provided. Returning empty collection list.`,
      );
      return collections;
    }

    const sanitizedLimit = sanitizePAHLimit(limit, context);
    const validationResult = await validateAndFilterRepositories(
      repositories,
      context,
    );

    if (!validationResult) {
      return collections;
    }

    const { validRepos, urlSearchParams } = validationResult;
    urlSearchParams.set('limit', sanitizedLimit.toString());

    const firstPage = `/api/galaxy/v3/plugin/ansible/search/collection-versions/?${urlSearchParams.toString()}`;

    const appendPage = async (url: string): Promise<void> => {
      if (signal?.aborted) {
        this.logger.info(
          `[${this.pluginLogName}]: Sync aborted, stopping pagination after ${collections.length} collections`,
        );
        throw new Error(
          `Sync aborted, stopping pagination after ${collections.length} collections`,
        );
      }

      const pageResult = await fetchCollectionsPage(url, token, context);

      if (!pageResult) {
        return;
      }

      await appendCollectionsFromPage(
        pageResult.collectionsData,
        collections,
        token,
        context,
      );
      const nextUrl = extractNextUrl(pageResult.collectionsData);
      if (nextUrl) {
        await appendPage(nextUrl);
      }
    };
    await appendPage(firstPage);

    this.logger.info(
      `[${this.pluginLogName}]: Successfully retrieved ${collections.length} collections from ${validRepos.length} repositories.`,
    );

    return collections;
  }
}
