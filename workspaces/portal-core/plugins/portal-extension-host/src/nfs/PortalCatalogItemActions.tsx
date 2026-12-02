import type {
  CatalogItemActionDescriptor,
  EntityContributionContext,
} from '@ansible/portal-extension-api/alpha';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  useEligibleContributions,
  type EntitlementCheck,
} from './useEligibleContributions';
import { PortalContributionAction } from './PortalContributionAction';
import { ErrorBoundary } from '../ErrorBoundary';
import { ContributionWrapper } from '../ContributionWrapper';

const noFollowOn = () => {};

/** Render catalog-item contributions using the same eligibility and launch contracts as entity actions. */
export function PortalCatalogItemActions({
  actions,
  context,
  checkEntitlement,
  presentation,
  onSubjectRemoved,
}: Readonly<{
  actions: readonly CatalogItemActionDescriptor[];
  context: EntityContributionContext;
  checkEntitlement?: EntitlementCheck;
  presentation?: 'button' | 'menu-item';
  onSubjectRemoved?: () => void;
}>) {
  const eligible = useEligibleContributions(actions, context, checkEntitlement);
  return (
    <fieldset
      style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
      aria-label={`Actions for ${
        context.entity.metadata.title ?? context.entity.metadata.name
      }`}
    >
      {eligible?.map(action => (
        <ErrorBoundary
          key={`${stringifyEntityRef(context.entity)}:${action.entryPointId}`}
          contributionId={action.entryPointId}
        >
          <ContributionWrapper>
            <PortalContributionAction
              action={action}
              context={context}
              onSelect={noFollowOn}
              presentation={presentation}
              onSubjectRemoved={onSubjectRemoved}
            />
          </ContributionWrapper>
        </ErrorBoundary>
      ))}
    </fieldset>
  );
}
