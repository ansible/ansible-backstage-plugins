import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  NotFoundErrorPage,
  Progress,
  useApi,
} from '@backstage/frontend-plugin-api';
import { useNativeTemplateRoute } from '@ansible/portal-extension-api/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Alert, Button, Container, Flex, Text } from '@backstage/ui';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/lib/useAsync';
import { nativeTemplateRouteRef } from '../../routes';

export function ControllerTemplatePicker() {
  const catalog = useApi(catalogApiRef);
  const wizardRoute = useNativeTemplateRoute(nativeTemplateRouteRef);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const name = search.get('eeName')?.trim();
  const image = search.get('eeImage')?.trim();
  const registry = search.get('eeRegistry')?.trim();
  const repository = search.get('eeRepository')?.trim();
  const canSelect = Boolean(wizardRoute && name && image);
  const templates = useAsync(async () => {
    if (!canSelect) return [];
    const { items } = await catalog.getEntities({
      filter: { kind: 'template', 'metadata.tags': 'use-in-controller' },
    });
    return items;
  }, [catalog, canSelect]);

  if (!wizardRoute || !name || !image) return <NotFoundErrorPage />;
  if (templates.loading) return <Progress />;
  if (templates.error)
    return (
      <Alert status="danger" title="Could not load Controller templates" />
    );

  return (
    <Container>
      <Flex direction="column" gap="3" align="start">
        <Text>{image}</Text>
        {templates.value?.length ? (
          templates.value.map(entity => {
            const ref = stringifyEntityRef(entity);
            const { namespace, name: templateName } = parseEntityRef(ref);
            return (
              <Button
                key={ref}
                onPress={() =>
                  navigate(
                    {
                      pathname: wizardRoute({ namespace, templateName }),
                      search: new URLSearchParams({
                        formData: JSON.stringify({ name, image }),
                      }).toString(),
                    },
                    {
                      state:
                        registry && repository
                          ? { controllerRepository: { registry, repository } }
                          : undefined,
                    },
                  )
                }
              >
                {entity.metadata.title ?? templateName}
              </Button>
            );
          })
        ) : (
          <Text>No Controller templates are available.</Text>
        )}
      </Flex>
    </Container>
  );
}
