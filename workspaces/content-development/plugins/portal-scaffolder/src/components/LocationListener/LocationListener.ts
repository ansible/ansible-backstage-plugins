import { useEffect } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import { legacyCatalogImportPath } from '../../routes';

/**
 * LocationListener component that redirects users from standard Backstage
 * scaffolder routes to the self-service filtered routes.
 *
 * This is important for security because:
 * - The standard /create endpoint shows ALL templates without AAP permission filtering
 * - The /self-service/catalog endpoint properly filters templates based on user's AAP permissions
 *
 * Redirecting template browsing paths ensures users can only see templates
 * they have access to in Ansible Automation Platform. Native task details stay
 * on the Backstage scaffolder route after launch.
 */
export const LocationListener = () => {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    // Redirect root to self-service catalog
    if (pathname === '/') {
      navigate('/self-service/catalog', { replace: true });
      return undefined;
    }

    // Redirect ALL /create paths to self-service catalog
    // This prevents users from accessing the unfiltered ScaffolderPage
    // which would show all templates regardless of AAP permissions
    if (pathname === '/create') {
      navigate('/self-service/catalog', { replace: true });
      return undefined;
    }

    // Redirect /create/templates/* to self-service equivalents
    // Match paths like /create/templates/default/my-template
    const templateMatch = /^\/create\/templates\/([^/]+)\/([^/]+)$/.exec(
      pathname,
    );
    if (templateMatch) {
      const [, namespace, templateName] = templateMatch;
      navigate(`/self-service/create/templates/${namespace}/${templateName}`, {
        replace: true,
      });
      return undefined;
    }

    // Catch-all for any other /create/* paths - redirect to self-service catalog
    // Native task details are owned by the Backstage scaffolder and must remain
    // at /create/tasks/:taskId after a template is launched.
    const isNativeTaskDetailsRoute = /^\/create\/tasks\/[^/]+$/.test(pathname);
    if (
      (pathname.startsWith('/create/') || pathname.startsWith('/create?')) &&
      !isNativeTaskDetailsRoute
    ) {
      navigate('/self-service/catalog', { replace: true });
      return undefined;
    }

    // Legacy RHDH mounts Catalog Import with only the Catalog permission.
    if (matchPath('/catalog-import', pathname)) {
      navigate(
        { pathname: legacyCatalogImportPath, search, hash },
        {
          replace: true,
        },
      );
      return undefined;
    }

    // Redirect bare /catalog to self-service catalog
    if (pathname === '/catalog') {
      navigate('/self-service/catalog', { replace: true });
      return undefined;
    }

    // Handle /catalog/{namespace}/template/* paths - redirect to self-service catalog details
    const catalogTemplateMatch = /^\/catalog\/([^/]+)\/template\/([^/]+)$/.exec(
      pathname,
    );
    if (catalogTemplateMatch) {
      const [, ns, templateName] = catalogTemplateMatch;
      navigate(`/self-service/catalog/${ns}/${templateName}`, {
        replace: true,
      });
      return undefined;
    }

    // Catch-all for any other /catalog/* paths
    if (pathname.startsWith('/catalog/') || pathname.startsWith('/catalog?')) {
      navigate('/self-service/catalog', { replace: true });
      return undefined;
    }

    return undefined;
  }, [pathname, search, hash, navigate]);

  return null;
};
