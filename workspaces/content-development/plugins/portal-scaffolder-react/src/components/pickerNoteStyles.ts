import { createStyles, type Theme } from '@material-ui/core/styles';

export function pickerNoteStyles(theme: Theme, color: string) {
  return createStyles({
    noteBox: {
      display: 'flex',
      alignItems: 'flex-start',
      padding: theme.spacing(1.5),
      border: `2px solid ${color}`,
      borderRadius: theme.shape.borderRadius,
      backgroundColor: theme.palette.background.paper,
      marginTop: theme.spacing(2),
    },
    noteIcon: {
      color,
      marginRight: theme.spacing(1),
      marginTop: theme.spacing(0.25),
      fontSize: '1.2rem',
    },
    noteText: {
      color: theme.palette.text.primary,
      fontSize: '0.875rem',
      lineHeight: 1.5,
    },
  });
}
