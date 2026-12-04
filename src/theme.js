'use client';

import { createTheme, responsiveFontSizes } from '@mui/material/styles';

const headingFont = 'var(--font-jakarta), "Plus Jakarta Sans", var(--font-inter), "Inter", sans-serif';
const bodyFont = 'var(--font-inter), "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

let theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#0b5574',
      light: '#0e7490',
      dark: '#07364a',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#0d9488',
      light: '#2dd4bf',
      dark: '#0f766e',
      contrastText: '#ffffff',
    },
    background: {
      default: '#f1f5f9',
      paper: '#ffffff',
    },
    text: {
      primary: '#0f172a',
      secondary: '#475569',
    },
    success: { main: '#15803d', light: '#dcfce7', dark: '#166534' },
    warning: { main: '#b45309', light: '#fef3c7', dark: '#92400e' },
    error: { main: '#dc2626', light: '#fee2e2', dark: '#991b1b' },
    info: { main: '#0284c7', light: '#e0f2fe', dark: '#075985' },
    divider: 'rgba(15, 23, 42, 0.08)',
  },
  typography: {
    fontFamily: bodyFont,
    h3: { fontFamily: headingFont, fontWeight: 800, letterSpacing: '-0.03em' },
    h4: { fontFamily: headingFont, fontWeight: 800, letterSpacing: '-0.025em' },
    h5: { fontFamily: headingFont, fontWeight: 700, letterSpacing: '-0.02em' },
    h6: { fontFamily: headingFont, fontWeight: 700, letterSpacing: '-0.01em' },
    subtitle1: { fontFamily: headingFont, fontWeight: 600 },
    subtitle2: { fontFamily: headingFont, fontWeight: 700 },
    button: { fontFamily: headingFont, textTransform: 'none', fontWeight: 600, letterSpacing: '0.005em' },
  },
  shape: {
    borderRadius: 0,
  },
  shadows: [
    'none',
    '0 1px 2px rgba(15, 23, 42, 0.04)',
    '0 2px 6px rgba(15, 23, 42, 0.05)',
    '0 4px 12px rgba(15, 23, 42, 0.06)',
    '0 6px 18px rgba(15, 23, 42, 0.07)',
    '0 10px 24px rgba(15, 23, 42, 0.08)',
    '0 12px 28px rgba(15, 23, 42, 0.09)',
    '0 14px 32px rgba(15, 23, 42, 0.10)',
    '0 18px 38px rgba(15, 23, 42, 0.11)',
    ...Array(16).fill('0 20px 44px rgba(15, 23, 42, 0.14)'),
  ],
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: '#f1f5f9',
          backgroundImage:
            'radial-gradient(at 0% 0%, rgba(14, 116, 144, 0.05) 0px, transparent 50%), radial-gradient(at 100% 0%, rgba(13, 148, 136, 0.05) 0px, transparent 45%)',
          backgroundAttachment: 'fixed',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 0,
          border: '1px solid rgba(15, 23, 42, 0.085)',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04), 0 1px 2px rgba(15, 23, 42, 0.03)',
          overflow: 'hidden',
          transition: 'box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1), border-color 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 0,
        },
        rounded: {
          borderRadius: 0,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        backdrop: {
          backdropFilter: 'blur(6px)',
          backgroundColor: 'rgba(15, 23, 42, 0.45)',
        },
        paper: {
          borderRadius: 0,
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.22)',
          border: '1px solid rgba(255, 255, 255, 0.6)',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontFamily: headingFont,
          fontWeight: 700,
          fontSize: '1.12rem',
          padding: '18px 24px',
        },
      },
    },
    MuiTableContainer: {
      styleOverrides: {
        root: {
          width: '100%',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          borderRadius: 0,
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          '& .MuiTableCell-head': {
            backgroundColor: '#f8fafc',
            fontFamily: headingFont,
            fontWeight: 700,
            fontSize: '0.73rem',
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            color: '#475569',
            borderBottom: '1px solid #e2e8f0',
            whiteSpace: 'nowrap',
            paddingTop: 12,
            paddingBottom: 12,
          },
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 140ms ease',
          '&.MuiTableRow-hover:hover': {
            backgroundColor: 'rgba(14, 116, 144, 0.045)',
          },
          '&:last-child td': {
            borderBottom: 0,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          verticalAlign: 'middle',
          borderColor: 'rgba(15, 23, 42, 0.065)',
          paddingTop: 11,
          paddingBottom: 11,
        },
      },
    },
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: {
          borderRadius: 0,
          whiteSpace: 'nowrap',
          paddingInline: 16,
          transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background-color 160ms ease',
          '&:active': {
            transform: 'scale(0.985)',
          },
        },
        containedPrimary: {
          background: 'linear-gradient(135deg, #0b5574 0%, #0e7490 100%)',
          boxShadow: '0 4px 12px rgba(11, 85, 116, 0.22)',
          '&:hover': {
            background: 'linear-gradient(135deg, #07364a 0%, #0b5574 100%)',
            boxShadow: '0 6px 18px rgba(11, 85, 116, 0.32)',
            transform: 'translateY(-1px)',
          },
        },
        containedSecondary: {
          background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)',
          boxShadow: '0 4px 12px rgba(13, 148, 136, 0.22)',
          '&:hover': {
            background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
            boxShadow: '0 6px 18px rgba(13, 148, 136, 0.3)',
            transform: 'translateY(-1px)',
          },
        },
        containedSuccess: {
          background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
          boxShadow: '0 4px 12px rgba(21, 128, 61, 0.2)',
          '&:hover': {
            background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
            transform: 'translateY(-1px)',
          },
        },
        outlined: {
          borderColor: 'rgba(15, 23, 42, 0.16)',
          '&:hover': {
            borderColor: '#0b5574',
            backgroundColor: 'rgba(11, 85, 116, 0.04)',
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 0,
          backgroundColor: '#fcfdfe',
          transition: 'box-shadow 160ms ease, border-color 160ms ease, background-color 160ms ease',
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: '#64748b',
          },
          '&.Mui-focused': {
            backgroundColor: '#ffffff',
            boxShadow: '0 0 0 3px rgba(13, 148, 136, 0.14)',
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          height: 3,
          borderRadius: 0,
          background: 'linear-gradient(90deg, #0b5574 0%, #0d9488 100%)',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          fontFamily: headingFont,
          fontWeight: 600,
          minHeight: 48,
          borderRadius: 0,
          transition: 'background-color 160ms ease, color 160ms ease',
          '&:hover': {
            backgroundColor: 'rgba(11, 85, 116, 0.04)',
          },
          '&.Mui-selected': {
            color: '#0b5574',
            fontWeight: 700,
          },
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 0,
          border: '1px solid rgba(15, 23, 42, 0.06)',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
          borderRadius: 0,
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: {
          borderRadius: 0,
        },
        bar: {
          borderRadius: 0,
        },
      },
    },
    MuiTablePagination: {
      styleOverrides: {
        toolbar: {
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          gap: 4,
        },
      },
    },
  },
});

theme = responsiveFontSizes(theme);

export default theme;
