import { ButtonLink } from '@backstage/ui';

export function EEHeaderActions(): JSX.Element {
  return (
    <ButtonLink
      variant="primary"
      href="/create/templates?filters%5Bkind%5D=template&filters%5Btags%5D=execution-environment"
    >
      Create
    </ButtonLink>
  );
}
