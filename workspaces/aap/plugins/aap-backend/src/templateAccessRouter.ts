import { AAP_TEMPLATE_ACCESS_PATH } from '@ansible/aap-common/constants';
import type { AapTemplateAccessService } from '@ansible/aap-node';
import type { HttpAuthService } from '@backstage/backend-plugin-api';
import Router from 'express-promise-router';

export function createTemplateAccessRouter({
  httpAuth,
  templateAccess,
}: {
  httpAuth: HttpAuthService;
  templateAccess: AapTemplateAccessService;
}) {
  const router = Router();

  router.post(AAP_TEMPLATE_ACCESS_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const credentials = await httpAuth.credentials(req as any, {
      allow: ['user'],
    });
    const result = await templateAccess.refresh(
      credentials,
      req.get('x-rhaap-access-token'),
    );
    if (result === 'unavailable') {
      res
        .status(502)
        .json({ error: 'Unable to refresh Controller template access' });
      return;
    }
    res.status(204).end();
  });

  router.get(AAP_TEMPLATE_ACCESS_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const credentials = await httpAuth.credentials(req as any, {
      allow: ['user'],
    });
    res.json({ ids: await templateAccess.read(credentials) });
  });

  return router;
}
