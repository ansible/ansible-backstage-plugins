import { useState, type ReactNode, type ComponentProps } from 'react';
import {
  Button,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
} from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';
import ArrowDropDownIcon from '@material-ui/icons/ArrowDropDown';
import DeleteIcon from '@material-ui/icons/Delete';
import EditIcon from '@material-ui/icons/Edit';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import { NativeEntityActionItems } from '@ansible/portal-extension-host/alpha';
import { ANNOTATION_EDIT_URL, type Entity } from '@backstage/catalog-model';
import { UnregisterEntityDialog } from '../../UnregisterEntityDialog';
import { safeEEDefinitionUrl } from './helpers';
import { focusFirstAction, handleActionMenuKeyDown } from './actionMenuFocus';

const useStyles = makeStyles(theme => ({
  button: { textTransform: 'none', fontWeight: 600 },
  deleteItem: { color: theme.palette.error.main },
  paper: {
    borderRadius: 12,
    boxShadow: '0px 8px 20px rgba(0,0,0,0.1)',
    minWidth: 200,
  },
}));

export function DefinitionActionsMenu({
  entity,
  native,
  children,
  onRemoved,
}: Readonly<{
  entity: Entity;
  native?:
    | ComponentProps<typeof NativeEntityActionItems>['contributions']
    | null;
  children?: (close: () => void) => ReactNode;
  onRemoved: () => void;
}>) {
  const classes = useStyles();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const close = () => setAnchor(null);
  const downloadable =
    entity.metadata.annotations?.['ansible.io/download-experience']
      ?.toLowerCase()
      .trim() === 'true';
  const edit = safeEEDefinitionUrl(
    entity.metadata.annotations?.[ANNOTATION_EDIT_URL] ?? '',
    entity.metadata.name,
  );
  const source = safeEEDefinitionUrl(
    entity.metadata.annotations?.['backstage.io/source-location'] ?? '',
    entity.metadata.name,
  );
  const openUrl = (url: string | null) => {
    close();
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };
  return (
    <>
      <Button
        variant="contained"
        color="primary"
        className={classes.button}
        endIcon={<ArrowDropDownIcon />}
        onClick={event => setAnchor(event.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-controls={anchor ? 'ee-definition-actions' : undefined}
      >
        Actions
      </Button>
      <Menu
        id="ee-definition-actions"
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        getContentAnchorEl={null}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        classes={{ paper: classes.paper }}
        disableAutoFocusItem
        TransitionProps={{ onEntered: focusFirstAction }}
        MenuListProps={{ onKeyDownCapture: handleActionMenuKeyDown }}
      >
        {native && (
          <NativeEntityActionItems
            contributions={native}
            onClose={close}
            onSubjectRemoved={onRemoved}
          />
        )}
        {!downloadable && [
          <MenuItem key="edit" disabled={!edit} onClick={() => openUrl(edit)}>
            <ListItemIcon style={{ minWidth: 36 }}>
              <EditIcon fontSize="small" />
            </ListItemIcon>
            <Typography variant="body2">Edit definition</Typography>
          </MenuItem>,
          <MenuItem
            key="source"
            disabled={!source}
            onClick={() => openUrl(source)}
          >
            <ListItemIcon style={{ minWidth: 36 }}>
              <OpenInNewIcon fontSize="small" />
            </ListItemIcon>
            <Typography variant="body2">View in source</Typography>
          </MenuItem>,
        ]}
        <MenuItem
          className={classes.deleteItem}
          onClick={() => {
            close();
            setConfirmRemoval(true);
          }}
        >
          <ListItemIcon style={{ minWidth: 36 }} className={classes.deleteItem}>
            <DeleteIcon fontSize="small" />
          </ListItemIcon>
          <Typography variant="body2">Delete</Typography>
        </MenuItem>
        {children?.(close)}
      </Menu>
      <UnregisterEntityDialog
        open={confirmRemoval}
        entity={entity}
        onClose={() => setConfirmRemoval(false)}
        onConfirm={() => {
          setConfirmRemoval(false);
          onRemoved();
        }}
      />
    </>
  );
}
