import type { ReactNode } from 'react';
import {
  Button,
  Card,
  CardBody,
  Dialog,
  DialogBody,
  DialogHeader,
  DialogTrigger,
  Flex,
  Grid,
  Text,
  ToggleButton,
  useBreakpoint,
} from '@backstage/ui';
import { RiFilter3Line, RiStarFill } from '@remixicon/react';

export function BuiCatalogFilterLayout({
  label,
  filters,
  children,
}: {
  label: string;
  filters: ReactNode;
  children: ReactNode;
}) {
  const desktop = useBreakpoint().up('md');
  const controls = (
    <Flex direction="column" gap="4">
      {filters}
    </Flex>
  );
  return (
    <Grid.Root columns="12" gap="4">
      {desktop && (
        <Grid.Item colSpan="3">
          <aside aria-label={label}>
            <Flex direction="column" gap="3">
              <Text as="h2" variant="title-small">
                Filters
              </Text>
              {controls}
            </Flex>
          </aside>
        </Grid.Item>
      )}
      <Grid.Item colSpan={desktop ? '9' : '12'}>
        <Flex direction="column" gap="3">
          {!desktop && (
            <Flex>
              <DialogTrigger>
                <Button variant="secondary" iconStart={<RiFilter3Line />}>
                  Filters
                </Button>
                <Dialog>
                  <DialogHeader>Filters</DialogHeader>
                  <DialogBody>{controls}</DialogBody>
                </Dialog>
              </DialogTrigger>
            </Flex>
          )}
          {children}
        </Flex>
      </Grid.Item>
    </Grid.Root>
  );
}

export function BuiCatalogUserFilter({
  isStarred,
  starredCount,
  allCount,
  onSelect,
  disableEmpty,
}: {
  isStarred: boolean;
  starredCount?: number | string;
  allCount?: number;
  onSelect: (value: 'all' | 'starred') => void;
  disableEmpty?: boolean;
}) {
  return (
    <Card>
      <CardBody>
        <Flex direction="column" gap="3" role="group" aria-label="Catalog list">
          <Flex direction="column" gap="1">
            <Text weight="bold">Personal</Text>
            <ToggleButton
              iconStart={<RiStarFill />}
              isSelected={isStarred}
              isDisabled={disableEmpty && starredCount === 0}
              onPress={() => onSelect('starred')}
            >
              Starred ({starredCount ?? '–'})
            </ToggleButton>
          </Flex>
          <Flex direction="column" gap="1">
            <Text weight="bold">My Org</Text>
            <ToggleButton
              isSelected={!isStarred}
              isDisabled={disableEmpty && allCount === 0}
              onPress={() => onSelect('all')}
            >
              All ({allCount ?? '–'})
            </ToggleButton>
          </Flex>
        </Flex>
      </CardBody>
    </Card>
  );
}

export const buiFilterOptions = (values: string[]) =>
  [...new Set(values)].map(value => ({ id: value, label: value }));
