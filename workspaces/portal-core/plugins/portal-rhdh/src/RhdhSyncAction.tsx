import { Fragment, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  portalSyncContributorsApiRef,
  type PortalSyncContributorProps,
  type PortalSyncOutcome,
  type PortalSyncSection,
} from '@ansible/portal-extension-api/unified-sync';
import {
  SyncNowButton,
  SyncNowDialog,
  type SyncNode,
  type SyncGroup,
  type SyncNowLastSyncTime,
  type SyncNowDialogOption,
} from '@ansible/portal-plugin-sdk/sync-resources';

type Outcome = 'pending' | PortalSyncOutcome;

export function RhdhSyncAction() {
  const { contributors } = useApi(portalSyncContributorsApiRef);
  return <SyncContributors contributors={contributors} sections={[]} />;
}

// Scope IDs by registration slot, including slots that currently return no
// section. A shared Git target still has one operation within its plugin.
function scopedSection(
  section: PortalSyncSection,
  slot: number,
): PortalSyncSection {
  const prefix = `${slot}:`;
  const scopeGroup = (group: SyncGroup): SyncGroup => ({
    ...group,
    value: prefix + group.value,
    children: group.children.map(node =>
      'children' in node
        ? scopeGroup(node)
        : {
            ...node,
            value: prefix + node.value,
            selectionKey: prefix + (node.selectionKey ?? node.value),
          },
    ),
  });
  return {
    ...section,
    groups: section.groups.map(scopeGroup),
    start: (ids, report) =>
      section.start(
        ids.map(id => id.slice(prefix.length)),
        (id, outcome, detail) => report(prefix + id, outcome, detail),
      ),
  };
}

/** Contributors use their own hooks and pass through the remaining sections. */
function SyncContributors({
  contributors,
  sections,
  slot = 0,
}: Readonly<{
  slot?: number;
  contributors: readonly ComponentType<PortalSyncContributorProps>[];
  sections: PortalSyncSection[];
}>) {
  const [Contributor, ...remaining] = contributors;
  if (!Contributor) return <SyncResources sections={sections} />;

  return (
    <Contributor>
      {section => (
        <SyncContributors
          contributors={remaining}
          slot={slot + 1}
          sections={
            section ? [...sections, scopedSection(section, slot)] : sections
          }
        />
      )}
    </Contributor>
  );
}

function sourceRows(
  nodes: readonly SyncNode[],
  batch: ReadonlyMap<string, Outcome>,
  path: string[] = [],
): SyncNowLastSyncTime[] {
  return nodes.flatMap(node => {
    const label = [...path, node.label];
    return 'children' in node
      ? sourceRows(node.children, batch, label)
      : [
          {
            id: node.selectionKey ?? node.value,
            label: label.join(' · '),
            time: node.lastSyncTime,
            inProgress: node.inProgress || batch.get(node.value) === 'pending',
          },
        ];
  });
}

function selectableTargets(nodes: readonly SyncNode[]): SyncNowDialogOption[] {
  return nodes.flatMap(node => {
    if ('children' in node) return selectableTargets(node.children);
    return node.unavailable || node.inProgress ? [] : [node];
  });
}

function SyncResources({
  sections,
}: Readonly<{ sections: PortalSyncSection[] }>) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [waitingInDialog, setWaitingInDialog] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [batch, setBatch] = useState(new Map<string, Outcome>());
  const submitting = useRef(false);
  const groups = sections.flatMap(section => section.groups);
  if (!groups.length) return null;

  // Git sources can appear in two trees but have one operation identifier.
  const owners = new Map<string, PortalSyncSection>();
  const retrySelection: string[] = [];
  for (const section of sections) {
    for (const target of selectableTargets(section.groups)) {
      owners.set(target.value, section);
      if (batch.get(target.value) === 'retryable-failure')
        retrySelection.push(target.selectionKey ?? target.value);
    }
  }
  const visibleBatch = [...batch].filter(([id]) =>
    groups.some(group => hasTarget(group, id)),
  );
  const finished = visibleBatch.filter(
    ([, outcome]) => outcome !== 'pending',
  ).length;
  const running = visibleBatch.some(([, outcome]) => outcome === 'pending');
  const refresh = () => {
    void Promise.allSettled(sections.map(section => section.refresh()));
  };

  async function start(selectedIds: string[]) {
    if (submitting.current) return;
    const bySection = new Map<PortalSyncSection, string[]>();
    const targets = new Map<string, Outcome>();
    for (const id of selectedIds) {
      const owner = owners.get(id);
      if (!owner || targets.has(id)) continue;
      const list = bySection.get(owner) ?? [];
      list.push(id);
      bySection.set(owner, list);
      targets.set(id, 'pending');
    }
    if (!targets.size) return;
    const keepOpen =
      bySection.size === 1 &&
      Boolean(bySection.keys().next().value?.keepOpenOnRetry);
    const results = new Map(targets);
    const details: string[] = [];
    submitting.current = true;
    setBatch(targets);
    setMessages([]);
    setWaitingInDialog(keepOpen);
    if (!keepOpen) setOpen(false);

    const report = (
      id: string,
      outcome: PortalSyncOutcome,
      detail?: string,
    ) => {
      if (results.get(id) !== 'pending') return;
      results.set(id, outcome);
      if (detail) details.push(detail);
      setBatch(current => new Map(current).set(id, outcome));
    };
    try {
      await Promise.allSettled(
        [...bySection].map(async ([section, ids]) => {
          try {
            await section.start(ids, report);
          } finally {
            ids.forEach(id => report(id, 'attention'));
          }
        }),
      );
    } finally {
      if (keepOpen) {
        const retry = selectableTargets(groups)
          .filter(target => results.get(target.value) === 'retryable-failure')
          .map(target => target.selectionKey ?? target.value);
        setSelected(retry);
        setMessages(details);
        setWaitingInDialog(false);
        if (!retry.length) setOpen(false);
      }
      submitting.current = false;
    }
  }

  return (
    <Fragment>
      <SyncNowButton
        onClick={() => {
          refresh();
          setSelected(retrySelection);
          setMessages([]);
          setOpen(true);
        }}
        onStatusOpen={refresh}
        loading={running || sections.some(section => section.busy)}
        statusGroups={groups.map(group => ({
          id: group.value,
          label: group.label,
          rows: sourceRows(group.children, batch),
          unavailableReason: group.unavailableReason,
        }))}
        progress={
          visibleBatch.length
            ? {
                total: visibleBatch.length,
                finished,
                attention: visibleBatch.filter(
                  ([, outcome]) =>
                    outcome === 'attention' || outcome === 'retryable-failure',
                ).length,
              }
            : undefined
        }
      />
      <SyncNowDialog
        open={open}
        groups={groups}
        selection={{ values: selected, change: setSelected }}
        pending={running || waitingInDialog}
        messages={messages}
        onCancel={() => setOpen(false)}
        onConfirm={ids => void start(ids)}
      />
    </Fragment>
  );
}

function hasTarget(node: SyncNode, id: string): boolean {
  return 'children' in node
    ? node.children.some(child => hasTarget(child, id))
    : node.value === id;
}
