import { useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTrigger,
  Flex,
} from '@backstage/ui';

/** Real AAP sync contract; opening/cancelling the dialog never requests a sync. */
export function TemplateSyncAction() {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { isSuperuser, loading } = useIsSuperuser();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState(true);
  const [organizations, setOrganizations] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ error: boolean; message: string }>();

  async function requestSync() {
    if (!isSuperuser || pending || (!templates && !organizations)) return;
    setPending(true);
    setResult(undefined);
    try {
      const baseUrl = await discovery.getBaseUrl('catalog');
      const endpoints = [
        ...(organizations ? ['orgs_users_teams'] : []),
        ...(templates ? ['job_templates'] : []),
      ];
      const outcomes = await Promise.allSettled(
        endpoints.map(async endpoint => {
          const response = await fetchApi.fetch(
            `${baseUrl}/ansible/sync/from-aap/${endpoint}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            },
          );
          if (!response.ok)
            throw new Error(`${endpoint}: HTTP ${response.status}`);
          const body = await response.json();
          if (!['sync_started', 'already_syncing'].includes(body.status)) {
            throw new Error(
              `${endpoint}: the server did not accept the sync request`,
            );
          }
        }),
      );
      const failures = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult =>
          outcome.status === 'rejected',
      );
      setResult(
        failures.length
          ? {
              error: true,
              message: `${outcomes.length - failures.length} of ${
                outcomes.length
              } requests accepted. ${failures
                .map(failure => String(failure.reason))
                .join('; ')}`,
            }
          : {
              error: false,
              message:
                'Sync requests accepted. Processing continues in the background; this does not confirm completion.',
            },
      );
    } catch (error) {
      setResult({ error: true, message: String(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      <Button
        variant="secondary"
        isDisabled={loading || !isSuperuser}
        aria-label="Sync"
      >
        <span aria-hidden="true">↻</span> Sync
      </Button>
      <Dialog>
        <DialogHeader>AAP synchronization options</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <Checkbox
              isSelected={organizations}
              onChange={setOrganizations}
              isDisabled={pending}
            >
              Organizations, Users, and Teams
            </Checkbox>
            <Checkbox
              isSelected={templates}
              onChange={setTemplates}
              isDisabled={pending}
            >
              Job Templates
            </Checkbox>
            {result && (
              <Alert
                status={result.error ? 'danger' : 'info'}
                title={result.error ? 'Sync request issue' : 'Sync requested'}
                description={result.message}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="secondary"
            onPress={() => setOpen(false)}
            isDisabled={pending}
          >
            Cancel
          </Button>
          <Button
            onPress={requestSync}
            isDisabled={pending || (!templates && !organizations)}
          >
            {pending ? 'Requesting…' : 'Start sync'}
          </Button>
        </DialogFooter>
      </Dialog>
    </DialogTrigger>
  );
}
