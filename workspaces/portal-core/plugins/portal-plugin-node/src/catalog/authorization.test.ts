/**
 * @jest-environment node
 */
import type { Request, Response } from 'express';
import {
  checkRequireSuperuser,
  createPermissionCheckMiddleware,
  createRequireSuperuserMiddleware,
  type RequireSuperuserDeps,
} from './authorization';

import { AuthorizeResult } from '@backstage/plugin-permission-common';

describe('catalog permission middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('createPermissionCheckMiddleware', () => {
    let mockHttpAuth: any;
    let mockPermissions: any;
    let deps: any;

    beforeEach(() => {
      mockHttpAuth = {
        credentials: jest
          .fn()
          .mockResolvedValue({ principal: { type: 'user' } }),
      };
      mockPermissions = {
        authorize: jest.fn().mockResolvedValue([]),
        authorizeConditional: jest.fn().mockResolvedValue([]),
      };
      deps = { httpAuth: mockHttpAuth, permissions: mockPermissions };
    });

    function makeMockReqRes() {
      const req = { headers: {} } as any;
      const res = {
        locals: {},
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as any;
      const next = jest.fn();
      return { req, res, next };
    }

    it('attaches credentials and permission results to response.locals', async () => {
      const basicPerm = {
        type: 'basic' as const,
        name: 'test.view',
        attributes: {},
      };
      mockPermissions.authorize.mockResolvedValue([
        { result: AuthorizeResult.ALLOW },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [basicPerm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(res.locals.credentials).toEqual({ principal: { type: 'user' } });
      expect(res.locals.permissions).toEqual({ 'test.view': true });
      expect(next).toHaveBeenCalledWith();
    });

    it('maps DENY to false for basic permissions', async () => {
      const perm = {
        type: 'basic' as const,
        name: 'test.view',
        attributes: {},
      };
      mockPermissions.authorize.mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [perm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(res.locals.permissions).toEqual({ 'test.view': false });
      expect(next).toHaveBeenCalled();
    });

    it('handles resource permissions via authorizeConditional', async () => {
      const resourcePerm = {
        type: 'resource' as const,
        name: 'catalog.entity.read',
        attributes: {},
        resourceType: 'catalog-entity',
      };
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.CONDITIONAL },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [resourcePerm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(res.locals.permissions).toEqual({ 'catalog.entity.read': true });
      expect(next).toHaveBeenCalled();
    });

    it('maps DENY to false for resource permissions', async () => {
      const resourcePerm = {
        type: 'resource' as const,
        name: 'catalog.entity.read',
        attributes: {},
        resourceType: 'catalog-entity',
      };
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [resourcePerm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(res.locals.permissions).toEqual({ 'catalog.entity.read': false });
    });

    it('handles mixed basic and resource permissions', async () => {
      const basicPerm = {
        type: 'basic' as const,
        name: 'ee.view',
        attributes: {},
      };
      const resourcePerm = {
        type: 'resource' as const,
        name: 'catalog.entity.read',
        attributes: {},
        resourceType: 'catalog-entity',
      };
      mockPermissions.authorize.mockResolvedValue([
        { result: AuthorizeResult.ALLOW },
      ]);
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.CONDITIONAL },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [
        basicPerm,
        resourcePerm,
      ]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(res.locals.permissions).toEqual({
        'ee.view': true,
        'catalog.entity.read': true,
      });
    });

    it('skips authorize call when no basic permissions', async () => {
      const resourcePerm = {
        type: 'resource' as const,
        name: 'catalog.entity.read',
        attributes: {},
        resourceType: 'catalog-entity',
      };
      mockPermissions.authorizeConditional.mockResolvedValue([
        { result: AuthorizeResult.ALLOW },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [resourcePerm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(mockPermissions.authorize).not.toHaveBeenCalled();
      expect(mockPermissions.authorizeConditional).toHaveBeenCalled();
    });

    it('skips authorizeConditional call when no resource permissions', async () => {
      const basicPerm = {
        type: 'basic' as const,
        name: 'ee.view',
        attributes: {},
      };
      mockPermissions.authorize.mockResolvedValue([
        { result: AuthorizeResult.ALLOW },
      ]);

      const middleware = createPermissionCheckMiddleware(deps, [basicPerm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(mockPermissions.authorizeConditional).not.toHaveBeenCalled();
    });

    it('calls next(err) when httpAuth.credentials throws', async () => {
      const perm = { type: 'basic' as const, name: 'ee.view', attributes: {} };
      const error = new Error('auth failed');
      mockHttpAuth.credentials.mockRejectedValue(error);

      const middleware = createPermissionCheckMiddleware(deps, [perm]);
      const { req, res, next } = makeMockReqRes();
      await middleware(req, res, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('checkRequireSuperuser', () => {
    function setup(
      annotations: Record<string, string>,
      principal: { type: 'user' } | { type: 'service'; subject: string } = {
        type: 'user',
      },
    ) {
      const deps = {
        superuserAnnotation: 'portal.example/is_superuser',
        httpAuth: {
          credentials: jest.fn().mockResolvedValue({ principal }),
        },
        userInfo: {
          getUserInfo: jest
            .fn()
            .mockResolvedValue({ userEntityRef: 'user:default/alice' }),
        },
        auth: {
          isPrincipal: jest.fn(
            (credentials, type) => credentials.principal.type === type,
          ),
          getPluginRequestToken: jest
            .fn()
            .mockResolvedValue({ token: 'test-token' }),
        },
        catalogClient: {
          getEntityByRef: jest.fn().mockResolvedValue({
            metadata: { annotations },
          }),
        },
        logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
      } as unknown as RequireSuperuserDeps;
      const req = {} as Request;
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as unknown as Response;
      return { deps, req, res };
    }

    describe('service principals', () => {
      const service = { type: 'service', subject: 'external:ci:sync' } as const;

      it.each([
        { reason: 'missing', subjects: undefined },
        { reason: 'empty', subjects: [] },
        {
          reason: 'missing the exact subject',
          subjects: ['external:ci:sync-other'],
        },
      ])('denies sync when the allowlist is $reason', async ({ subjects }) => {
        const { deps, req, res } = setup({}, service);
        deps.allowedExternalAccessSubjects = subjects;

        expect(await checkRequireSuperuser(deps)(req, res)).toBe(false);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({
          error:
            'Forbidden: external access subject not allowed for this endpoint',
        });
        expect(deps.userInfo.getUserInfo).not.toHaveBeenCalled();
        expect(deps.catalogClient.getEntityByRef).not.toHaveBeenCalled();
      });

      it('allows sync when the exact service subject is listed', async () => {
        const { deps, req, res } = setup({}, service);
        deps.allowedExternalAccessSubjects = [
          'external:other',
          service.subject,
        ];

        expect(await checkRequireSuperuser(deps)(req, res)).toBe(true);
        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).not.toHaveBeenCalled();
        expect(deps.userInfo.getUserInfo).not.toHaveBeenCalled();
        expect(deps.catalogClient.getEntityByRef).not.toHaveBeenCalled();
      });
    });

    it('accepts the configured superuser annotation when the AAP annotation is false', async () => {
      const { deps, req, res } = setup({
        'portal.example/is_superuser': 'true',
        'aap.platform/is_superuser': 'false',
      });

      expect(await checkRequireSuperuser(deps)(req, res)).toBe(true);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('rejects the AAP superuser annotation when the configured annotation is false', async () => {
      const { deps, req, res } = setup({
        'portal.example/is_superuser': 'false',
        'aap.platform/is_superuser': 'true',
      });

      expect(await checkRequireSuperuser(deps)(req, res)).toBe(false);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Forbidden: superuser access required',
      });
    });

    it('does not continue the request after rejecting a non-superuser', async () => {
      const { deps, req, res } = setup({
        'portal.example/is_superuser': 'false',
        'aap.platform/is_superuser': 'true',
      });
      const next = jest.fn();

      await createRequireSuperuserMiddleware(deps)(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Forbidden: superuser access required',
      });
      expect(next).not.toHaveBeenCalled();
    });
  });
});
