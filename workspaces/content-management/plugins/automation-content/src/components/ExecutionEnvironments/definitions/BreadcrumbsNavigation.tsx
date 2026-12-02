import { Breadcrumbs, Link, Typography } from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';

const useStyles = makeStyles(theme => ({
  breadcrumb: {
    marginBottom: theme.spacing(2),
  },
}));

interface BreadcrumbsNavigationProps {
  templateName: string;
  catalogPath?: string;
  onNavigateToCatalog: () => void;
}

export const BreadcrumbsNavigation: React.FC<BreadcrumbsNavigationProps> = ({
  templateName,
  catalogPath,
  onNavigateToCatalog,
}) => {
  const classes = useStyles();

  return (
    <Breadcrumbs className={classes.breadcrumb}>
      <Link color="inherit" href="#">
        Execution environment definition files
      </Link>
      <Link
        color="inherit"
        href={catalogPath ?? '#'}
        onClick={event => {
          event.preventDefault();
          onNavigateToCatalog();
        }}
      >
        Catalog
      </Link>
      <Typography color="textPrimary">{templateName}</Typography>
    </Breadcrumbs>
  );
};
