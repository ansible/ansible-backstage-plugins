import { Box, Grid, Link, Typography, makeStyles } from '@material-ui/core';
import { ButtonLink } from '@backstage/ui';
import {
  appTreeApiRef,
  coreExtensionData,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { usePageAccess } from '@ansible/portal-extension-host/alpha';
import { templatesRouteRef } from '../../../routes';
import illustration from '../../../../images/ee-illustration.png';

const useStyles = makeStyles(theme => ({
  root: { padding: theme.spacing(5, 2), width: '100%' },
  title: { fontWeight: 300, marginBottom: theme.spacing(3) },
  description: { marginBottom: theme.spacing(3), lineHeight: 1.6 },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(2),
  },
  createButton: {
    // Keep the restored action styled in hosts with a different BUI CSS baseline.
    '&&': {
      backgroundColor: theme.palette.primary.main,
      color: theme.palette.primary.contrastText,
      border: '1px solid transparent',
      borderRadius: 999,
      padding: theme.spacing(1, 3),
      minHeight: 40,
      height: 'auto',
      whiteSpace: 'normal',
      textAlign: 'center',
      textDecoration: 'none',
      '&:hover': {
        backgroundColor: theme.palette.primary.dark,
        color: theme.palette.primary.contrastText,
      },
    },
  },
  image: { width: '100%', maxWidth: 520 },
}));

/** Saved-definition discovery owns its empty state; authoring stays in native Scaffolder. */
export function EEDefinitionsEmptyState() {
  const classes = useStyles();
  const templates = useRouteRef(templatesRouteRef);
  const subPagePath = useApi(appTreeApiRef)
    .getTree()
    .tree.nodes.get('sub-page:scaffolder/templates')
    ?.instance?.getData(coreExtensionData.routePath);
  let templatesPath: string | undefined;
  if (templates && subPagePath !== undefined) {
    const root = templates();
    let end = root.length;
    while (root[end - 1] === '/') end -= 1;
    const base = root.slice(0, end);
    const subpage = subPagePath.replace(/^\/+/, '');
    templatesPath = subpage ? `${base}/${subpage}` : base || '/';
  }
  const access = usePageAccess(['page:scaffolder']);
  return (
    <Grid container spacing={4} alignItems="center" className={classes.root}>
      <Grid item xs={12} md={6}>
        <Typography variant="h3" component="h2" className={classes.title}>
          No Execution Environment definition files, yet
        </Typography>
        <Typography color="textSecondary" className={classes.description}>
          Get started with Execution Environments (EE) to ensure your playbooks
          run the same way, every time. Choose a recommended preset or start
          from scratch for full control. Once your definition is saved, follow
          the guide to build and use your EE image.
        </Typography>
        <Box className={classes.actions}>
          {templatesPath && access.allowed.has('page:scaffolder') && (
            <ButtonLink
              className={classes.createButton}
              variant="primary"
              href={`${templatesPath}?filters%5Bkind%5D=template&filters%5Btags%5D=execution-environment`}
            >
              Create Execution Environment definition file
            </ButtonLink>
          )}
          <Link
            href="https://red.ht/self-service_build_and_use_ee_definition"
            target="_blank"
            rel="noopener noreferrer"
          >
            How to build and use Execution Environments from definition files
          </Link>
        </Box>
      </Grid>
      <Grid item xs={12} md={6}>
        <img src={illustration} alt="" className={classes.image} />
      </Grid>
    </Grid>
  );
}
