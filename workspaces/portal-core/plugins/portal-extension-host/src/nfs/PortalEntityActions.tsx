import { useState } from 'react';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type {
  EntityActionDescriptor,
  EntityDetailTabDescriptor,
  EntityOverviewCardDescriptor,
  EntityContributionContext,
} from '@ansible/portal-extension-api/alpha';
import { PortalContributionAction } from './PortalContributionAction';
import {
  useEligibleContributions,
  type EntitlementCheck,
} from './useEligibleContributions';
import { PortalEntityTabContent } from './PortalEntityTabs';
import { PortalEntityOverviewCards } from './PortalEntityOverviewCards';
import { ErrorBoundary } from '../ErrorBoundary';
import { ContributionWrapper } from '../ContributionWrapper';

export { PortalOperationAction } from './PortalOperationAction';
const EMPTY_CARDS: readonly EntityOverviewCardDescriptor[] = [];
/** One host lifecycle evaluates both the operation action and its destination. */
export function PortalEntitySurface({
  tabs,
  actions,
  cards = EMPTY_CARDS,
  context,
  checkEntitlement,
  onSubjectRemoved,
}: Readonly<{
  tabs: readonly EntityDetailTabDescriptor[];
  actions: readonly EntityActionDescriptor[];
  cards?: readonly EntityOverviewCardDescriptor[];
  context: EntityContributionContext;
  checkEntitlement?: EntitlementCheck;
  onSubjectRemoved?: () => void;
}>) {
  const eligibleTabs = useEligibleContributions(
    tabs,
    context,
    checkEntitlement,
  );
  const eligibleActions = useEligibleContributions(
    actions,
    context,
    checkEntitlement,
  );
  const [selectedId, setSelectedId] = useState<string>();
  const eligibleCards = useEligibleContributions(
    cards,
    context,
    checkEntitlement,
  );
  const [resultsRevision, setResultsRevision] = useState(0);
  const showResults = (id: string) => {
    setSelectedId(id);
    // Refresh even when the destination is already selected, to discover the accepted job.
    setResultsRevision(revision => revision + 1);
  };
  const subjectKey = stringifyEntityRef(context.entity);
  return (
    <>
      <fieldset
        aria-label="Entity actions"
        style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
      >
        {eligibleActions?.map(action => (
          <ErrorBoundary
            key={`${subjectKey}:${action.entryPointId}`}
            contributionId={action.entryPointId}
          >
            <ContributionWrapper>
              <PortalContributionAction
                action={action}
                context={context}
                eligibleTabs={eligibleTabs}
                onSelect={showResults}
                onSubjectRemoved={onSubjectRemoved}
              />
            </ContributionWrapper>
          </ErrorBoundary>
        ))}
      </fieldset>
      <PortalEntityOverviewCards
        key={`cards:${subjectKey}:${resultsRevision}`}
        eligibleCards={eligibleCards}
        eligibleTabs={eligibleTabs}
        context={context}
        onSelect={setSelectedId}
      />
      <PortalEntityTabContent
        key={`${subjectKey}:${resultsRevision}`}
        eligible={eligibleTabs}
        context={context}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
    </>
  );
}
