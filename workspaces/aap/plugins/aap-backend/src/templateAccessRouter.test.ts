/** @jest-environment node */
import type { IAAPService } from '@ansible/aap-node';
import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import express from 'express';
import request from 'supertest';
import { createTemplateAccessRouter } from './templateAccessRouter';
import { createTemplateAccessService } from './templateAccessService';

const path = '/user-job-template-access';
const alice = 'user:default/alice';
const aliceAuthorization = mockCredentials.user.header(alice);

function setup(config = new ConfigReader({})) {
  const auth = mockServices.auth();
  const limitedToken = auth.getLimitedUserToken.bind(auth);
  jest
    .spyOn(auth, 'getLimitedUserToken')
    .mockImplementation(async credentials => {
      const limited = await limitedToken(credentials);
      return {
        ...limited,
        token: credentials.principal.actor?.subject ?? limited.token,
      };
    });
  const profile: Awaited<ReturnType<IAAPService['fetchProfile']>> = {
    provider: 'rhaap',
    id: '12',
    username: 'alice',
    displayName: 'Alice',
  };
  const fetchProfile = jest.fn().mockResolvedValue(profile);
  const getVisibleJobTemplateIds = jest.fn().mockResolvedValue([12]);
  const logger = mockServices.logger.mock();
  const snapshots = new Map<string, number[]>();
  const store = {
    begin: jest.fn().mockResolvedValue('attempt'),
    complete: jest.fn((key: string, _attempt: string, ids: number[]) => {
      snapshots.set(key, ids);
      return Promise.resolve();
    }),
    read: (key: string) => Promise.resolve(snapshots.get(key) ?? []),
    deleteExpired: jest.fn().mockResolvedValue(undefined),
  };
  const templateAccess = createTemplateAccessService({
    ansibleService: { fetchProfile, getVisibleJobTemplateIds },
    auth,
    store,
    config,
    logger,
  });
  const app = express();
  app.use(
    createTemplateAccessRouter({
      templateAccess,
      httpAuth: mockServices.httpAuth({
        defaultCredentials: mockCredentials.none(),
      }),
    }),
  );
  app.use(mockErrorHandler() as unknown as express.ErrorRequestHandler);
  return { app, fetchProfile, getVisibleJobTemplateIds, logger, store };
}

it('publishes and clears access for the exact session, including same-user sessions', async () => {
  const { app, getVisibleJobTemplateIds, store } = setup();
  const sessionHeader = (subject: string) =>
    `Bearer ${mockCredentials.user.token(alice, { actor: { subject } })}`;
  const firstSession = sessionHeader('first-session');
  const secondSession = sessionHeader('second-session');

  await request(app)
    .post(path)
    .set('Authorization', firstSession)
    .set('X-RHAAP-Access-Token', 'controller-token')
    .expect('Cache-Control', 'no-store')
    .expect(204);
  expect(getVisibleJobTemplateIds).toHaveBeenCalledWith('controller-token');
  expect(store.begin).toHaveBeenCalledWith(
    expect.stringMatching(/^controller-templates:[\w-]{43}$/),
  );
  await request(app)
    .get(path)
    .set('Authorization', firstSession)
    .expect('Cache-Control', 'no-store')
    .expect(200, { ids: [12] });
  await request(app)
    .get(path)
    .set('Authorization', secondSession)
    .expect(200, { ids: [] });
  await request(app).post(path).set('Authorization', firstSession).expect(204);
  await request(app)
    .get(path)
    .set('Authorization', firstSession)
    .expect(200, { ids: [] });
  expect(getVisibleJobTemplateIds).toHaveBeenCalledTimes(1);
});

it.each(['bob', ''])(
  'rejects a Controller profile with username %j and clears the snapshot',
  async username => {
    const { app, fetchProfile, getVisibleJobTemplateIds, store } = setup();
    fetchProfile.mockResolvedValueOnce({ id: '34', username });
    await request(app)
      .post(path)
      .set('Authorization', aliceAuthorization)
      .set('X-RHAAP-Access-Token', 'controller-token')
      .expect(401);
    expect(getVisibleJobTemplateIds).not.toHaveBeenCalled();
    expect(store.complete).toHaveBeenCalledWith(
      expect.any(String),
      'attempt',
      [],
    );
  },
);

it('clears previous access and reports a gateway error when Controller lookup fails', async () => {
  const { app, getVisibleJobTemplateIds, logger } = setup();
  const publish = () =>
    request(app)
      .post(path)
      .set('Authorization', aliceAuthorization)
      .set('X-RHAAP-Access-Token', 'controller-token');
  await publish().expect(204);
  getVisibleJobTemplateIds.mockRejectedValueOnce(
    new Error('Controller unavailable'),
  );
  await publish().expect(502, {
    error: 'Unable to refresh Controller template access',
  });
  await request(app)
    .get(path)
    .set('Authorization', aliceAuthorization)
    .expect(200, { ids: [] });
  expect(logger.warn).toHaveBeenCalledTimes(1);
});

it('clears previous access when the Controller lookup times out', async () => {
  const { app, fetchProfile, getVisibleJobTemplateIds } = setup();
  const publish = () =>
    request(app)
      .post(path)
      .set('Authorization', aliceAuthorization)
      .set('X-RHAAP-Access-Token', 'controller-token');
  await publish().expect(204);
  fetchProfile.mockReturnValueOnce(new Promise(() => {}));

  await publish().expect(502);
  const snapshot = await request(app)
    .get(path)
    .set('Authorization', aliceAuthorization)
    .expect(200);
  expect(snapshot.body).toEqual({ ids: [] });
  expect(getVisibleJobTemplateIds).toHaveBeenCalledTimes(1);
}, 12_000);

it('requires user credentials for both publishing and reading access', async () => {
  const { app, store } = setup();
  await request(app).post(path).expect(401);
  await request(app).get(path).expect(401);
  expect(store.begin).not.toHaveBeenCalled();
});

it('binds Controller access to the numeric Catalog identity in multi-org mode', async () => {
  const { app, fetchProfile, getVisibleJobTemplateIds } = setup(
    new ConfigReader({
      catalog: {
        providers: { aap: { development: { multiOrgEnabled: true } } },
      },
    }),
  );
  const publish = (userRef: string) =>
    request(app)
      .post(path)
      .set('Authorization', mockCredentials.user.header(userRef))
      .set('X-RHAAP-Access-Token', 'controller-token');

  await publish('user:default/alice').expect(401);
  await publish('user:default/aap-user-12').expect(204);
  fetchProfile.mockResolvedValueOnce({ username: 'alice' });
  await publish('user:default/aap-user-12').expect(401);
  await request(app)
    .get(path)
    .set(
      'Authorization',
      mockCredentials.user.header('user:default/aap-user-12'),
    )
    .expect(200, { ids: [] });
  expect(getVisibleJobTemplateIds).toHaveBeenCalledTimes(1);
});
