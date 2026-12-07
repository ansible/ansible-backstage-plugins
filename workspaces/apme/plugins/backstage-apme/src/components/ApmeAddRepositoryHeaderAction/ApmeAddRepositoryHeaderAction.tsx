/*
 * Copyright Red Hat
 *
 * ADR-010: Git Repositories page header action — contributed by APME guest plugin only.
 */

import AddIcon from '@material-ui/icons/Add';
import { LinkButton } from '@backstage/core-components';

/** Default Scaffolder URL for legacy hosts without native route bindings. */
export const APME_REGISTER_GIT_REPOSITORY_TEMPLATE_PATH =
  '/create/templates/default/apme-register-git-repository';

export const ApmeAddRepositoryHeaderAction = () => {
  return (
    <LinkButton
      variant="contained"
      color="primary"
      to={APME_REGISTER_GIT_REPOSITORY_TEMPLATE_PATH}
      startIcon={<AddIcon />}
    >
      Add repository
    </LinkButton>
  );
};
