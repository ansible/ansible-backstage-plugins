import { useState, type ComponentType } from 'react';
import type {
  PortalSyncContributorProps,
  PortalSyncSection,
} from '@ansible/portal-extension-api/unified-sync';
import {
  SyncNowButton,
  SyncNowDialog,
  type SyncNode,
  type SyncNowLastSyncTime,
} from '@ansible/portal-plugin-sdk/sync-resources';
import { TemplatesSyncSection } from './ScaffolderSyncNow';

function rows(nodes: readonly SyncNode[]): SyncNowLastSyncTime[] {
  return nodes.flatMap(node =>
    'children' in node
      ? rows(node.children)
      : [
          {
            label: node.label,
            time: node.lastSyncTime,
            inProgress: node.inProgress,
          },
        ],
  );
}

// Exercise the AAP contribution without installing the RHDH header plugin.
export function TemplatesSyncTestEntry({
  contributor: Contributor = TemplatesSyncSection,
}: Readonly<{ contributor?: ComponentType<PortalSyncContributorProps> }>) {
  return (
    <Contributor>{section => <TestControls section={section} />}</Contributor>
  );
}

function TestControls({ section }: Readonly<{ section?: PortalSyncSection }>) {
  const [open, setOpen] = useState(false);
  if (!section) return null;
  return (
    <>
      <SyncNowButton
        onClick={() => {
          setOpen(true);
          void section.refresh();
        }}
        loading={section.busy}
        statusGroups={section.groups.map(group => ({
          label: group.label,
          rows: rows(group.children),
        }))}
      />
      <SyncNowDialog
        open={open}
        groups={section.groups}
        onCancel={() => setOpen(false)}
        onConfirm={selected => {
          setOpen(false);
          void section.start(selected, () => {});
        }}
      />
    </>
  );
}
