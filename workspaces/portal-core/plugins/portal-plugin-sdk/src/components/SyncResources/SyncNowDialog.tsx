import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  ButtonIcon,
  Checkbox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiBox3Line,
  RiFolderLine,
  RiGithubLine,
  RiGitlabLine,
  RiStackLine,
} from '@remixicon/react';

const nodeIcons = {
  hub: RiStackLine,
  github: RiGithubLine,
  gitlab: RiGitlabLine,
  host: RiBox3Line,
  repository: RiFolderLine,
};

type SyncNodeIcon = keyof typeof nodeIcons;

export interface SyncNowDialogOption {
  value: string;
  /** Distinguishes selectable copies of a target shown in multiple groups. */
  selectionKey?: string;
  label: string;
  lastSyncTime: string | null;
  icon?: SyncNodeIcon;
  inProgress?: boolean;
  unavailable?: boolean;
}

export interface SyncGroup {
  value: string;
  label: string;
  description?: string;
  icon?: SyncNodeIcon;
  children: readonly SyncNode[];
  unavailableReason?: string;
}

export type SyncNode = SyncGroup | SyncNowDialogOption;

export interface SyncNowDialogProps {
  open: boolean;
  pending?: boolean;
  selection?: { values: string[]; change: (values: string[]) => void };
  messages?: readonly string[];
  groups: readonly SyncGroup[];
  onCancel: () => void;
  onConfirm: (selectedOptions: string[]) => void;
}

function selectableLeaves(node: SyncNode): SyncNowDialogOption[] {
  return 'children' in node
    ? node.children.flatMap(selectableLeaves)
    : node.inProgress || node.unavailable
      ? []
      : [node];
}

interface Selection {
  selected: readonly string[];
  pending: boolean;
  change: (values: string[], checked: boolean) => void;
}

function SyncOption({
  node,
  selection,
  section = false,
}: {
  node: SyncNode;
  selection: Selection;
  section?: boolean;
}) {
  const group = 'children' in node ? node : undefined;
  const Icon = node.icon && nodeIcons[node.icon];
  const values = selectableLeaves(node).map(
    leaf => leaf.selectionKey ?? leaf.value,
  );
  const selectedCount = values.filter(value =>
    selection.selected.includes(value),
  ).length;
  const [expanded, setExpanded] = useState(!section || selectedCount > 0);
  const checked = values.length > 0 && selectedCount === values.length;

  return (
    <Flex direction="column" gap="1">
      <Flex align="center" gap="1">
        <Box width="32px" minWidth="32px">
          {group && group.children.length > 0 ? (
            <ButtonIcon
              size="small"
              variant="tertiary"
              icon={expanded ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${node.label}`}
              aria-expanded={expanded}
              onPress={() => setExpanded(!expanded)}
            />
          ) : null}
        </Box>
        <Checkbox
          isDisabled={selection.pending || values.length === 0}
          isSelected={checked}
          isIndeterminate={selectedCount > 0 && !checked}
          onChange={next => {
            selection.change(values, next);
            if (next && group) setExpanded(true);
          }}
        >
          <Text as="span" weight={section ? 'bold' : 'regular'}>
            {Icon && (
              <Box as="span" mr="1" display="inline">
                <Icon size={16} aria-hidden />
              </Box>
            )}
            {node.label}
          </Text>
        </Checkbox>
      </Flex>
      {group ? (
        <Box pl="5">
          {group.description && (
            <Text as="p" color="secondary" variant="body-small">
              {group.description}
            </Text>
          )}
          {group.unavailableReason && (
            <Text as="p" color="secondary" variant="body-small">
              {group.unavailableReason}
            </Text>
          )}
          {expanded &&
            group.children.map(child => (
              <SyncOption
                key={child.value}
                node={child}
                selection={selection}
              />
            ))}
        </Box>
      ) : null}
    </Flex>
  );
}

export function SyncNowDialog({
  open,
  groups,
  pending = false,
  selection: controlled,
  messages = [],
  onCancel,
  onConfirm,
}: Readonly<SyncNowDialogProps>) {
  const [internal, setInternal] = useState<string[]>([]);
  const selected = controlled?.values ?? internal;
  const setSelected = controlled?.change ?? setInternal;
  const targets = new Map(
    groups
      .flatMap(selectableLeaves)
      .map(leaf => [leaf.selectionKey ?? leaf.value, leaf.value]),
  );
  const values = [...targets.keys()];
  const active = selected.filter(value => targets.has(value));

  useEffect(() => {
    if (!open) setInternal([]);
  }, [open]);

  const selection: Selection = {
    selected: active,
    pending,
    change: (changed, checked) =>
      setSelected(
        checked
          ? [...new Set([...selected, ...changed])]
          : selected.filter(value => !changed.includes(value)),
      ),
  };

  return (
    <Dialog
      isOpen={open}
      onOpenChange={next => {
        if (!next && !pending) onCancel();
      }}
      width="min(760px, calc(100vw - 32px))"
    >
      <DialogHeader>Sync Resources</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          <Text color="secondary">
            Select the portal areas and sources to refresh.
          </Text>
          {groups.map(group => (
            <Box key={group.value} bg="neutral" p="3">
              <SyncOption node={group} selection={selection} section />
            </Box>
          ))}
          {messages.length > 0 && (
            <Flex direction="column" gap="1" role="status">
              {messages.map(message => (
                <Text key={message}>{message}</Text>
              ))}
            </Flex>
          )}
          <Text color="secondary" variant="body-small">
            Available sync targets depend on your permissions and configured
            sources.
          </Text>
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Flex align="center" justify="between" style={{ width: '100%' }}>
          <Checkbox
            isDisabled={pending || values.length === 0}
            isSelected={values.length > 0 && active.length === values.length}
            isIndeterminate={active.length > 0 && active.length < values.length}
            onChange={checked => setSelected(checked ? values : [])}
          >
            Select all
          </Checkbox>
          <Flex gap="2">
            <Button variant="secondary" isDisabled={pending} onPress={onCancel}>
              Cancel
            </Button>
            <Button
              isPending={pending}
              isDisabled={pending || active.length === 0}
              onPress={() =>
                onConfirm([...new Set(active.map(key => targets.get(key)!))])
              }
            >
              Start sync
            </Button>
          </Flex>
        </Flex>
      </DialogFooter>
    </Dialog>
  );
}
