'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AppBar,
  Avatar,
  Box,
  Chip,
  Dialog,
  DialogContent,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LogoutIcon from '@mui/icons-material/Logout';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import SearchIcon from '@mui/icons-material/Search';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useAuth } from '@/context/AuthContext';
import { useBranding } from '@/context/BrandingContext';
import { ROLE_NAVIGATION } from '@/config/navigation';

const DRAWER_WIDTH_EXPANDED = 268;
const DRAWER_WIDTH_COLLAPSED = 76;

const ROLE_ACCENTS = {
  Admin: { bg: 'rgba(14, 116, 144, 0.12)', text: '#0b5574', border: 'rgba(14, 116, 144, 0.25)' },
  Receptionist: { bg: 'rgba(13, 148, 136, 0.12)', text: '#0f766e', border: 'rgba(13, 148, 136, 0.25)' },
  Technician: { bg: 'rgba(2, 132, 199, 0.12)', text: '#0369a1', border: 'rgba(2, 132, 199, 0.25)' },
  Radiologist: { bg: 'rgba(22, 163, 74, 0.12)', text: '#15803d', border: 'rgba(22, 163, 74, 0.25)' },
  Doctor: { bg: 'rgba(217, 119, 6, 0.12)', text: '#b45309', border: 'rgba(217, 119, 6, 0.25)' },
};

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { branding } = useBranding();
  const hospitalName = branding?.hospital_name || 'Rahat CT Scan & Imaging Services';
  const tagline = branding?.tagline || 'Hitachi CT Imaging Suite';
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [nowStr, setNowStr] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('rcsc_sidebar_collapsed');
      if (saved === 'true') setCollapsed(true);
    } catch {
      // ignore storage access issues
    }
  }, []);

  useEffect(() => {
    const updateClock = () => {
      try {
        setNowStr(
          new Intl.DateTimeFormat('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date())
        );
      } catch {
        setNowStr('');
      }
    };
    updateClock();
    const timer = setInterval(updateClock, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
        setQuickQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('rcsc_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const isCompact = !isMobile && collapsed;
  const activeDrawerWidth = isCompact ? DRAWER_WIDTH_COLLAPSED : DRAWER_WIDTH_EXPANDED;
  const navItems = useMemo(() => ROLE_NAVIGATION[user?.role] || [], [user?.role]);
  const activeNav = navItems.find((item) => item.path === pathname);
  const roleAccent = ROLE_ACCENTS[user?.role] || ROLE_ACCENTS.Admin;
  const displayRole = user?.role === 'Technician' ? 'Technologist' : user?.role || '';

  const filteredQuickNav = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter((item) => item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q));
  }, [navItems, quickQuery]);

  const handleLogout = async () => {
    setAnchorEl(null);
    await logout();
    router.replace('/login');
  };

  const handleQuickJump = (targetPath) => {
    setQuickOpen(false);
    setQuickQuery('');
    router.push(targetPath);
  };

  const widthTransition = theme.transitions.create(['width', 'margin'], {
    easing: theme.transitions.easing.easeInOut,
    duration: 240,
  });

  const drawerContent = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowX: 'hidden',
        background: 'linear-gradient(180deg, #062130 0%, #09354a 52%, #072636 100%)',
        color: '#e2e8f0',
      }}
    >
      {/* Brand Header */}
      <Box
        sx={{
          px: isCompact ? 1.2 : 2.2,
          py: 1.8,
          minHeight: 68,
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCompact ? 'center' : 'space-between',
          gap: 1,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.3, minWidth: 0 }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, rgba(45, 212, 191, 0.25) 0%, rgba(14, 116, 144, 0.35) 100%)',
              border: '1px solid rgba(94, 234, 212, 0.35)',
              boxShadow: '0 4px 14px rgba(13, 148, 136, 0.25)',
              flexShrink: 0,
            }}
          >
            {branding?.logo_url ? (
              <Box
                component="img"
                src={branding.logo_url}
                alt={hospitalName}
                sx={{ width: 28, height: 28, objectFit: 'contain' }}
              />
            ) : (
              <LocalHospitalIcon sx={{ fontSize: 22, color: '#5eead4' }} />
            )}
          </Box>
          {!isCompact && (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap sx={{ lineHeight: 1.18, fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em' }}>
                {hospitalName}
              </Typography>
              <Typography variant="caption" noWrap sx={{ color: 'rgba(148, 226, 213, 0.8)', display: 'block', fontSize: '0.7rem' }}>
                {tagline}
              </Typography>
            </Box>
          )}
        </Box>
        {!isMobile && !isCompact && (
          <Tooltip title="Shrink sidebar" placement="right">
            <IconButton
              size="small"
              onClick={toggleCollapsed}
              aria-label="Shrink sidebar"
              sx={{
                color: 'rgba(226, 232, 240, 0.72)',
                bgcolor: 'rgba(255, 255, 255, 0.06)',
                '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.14)', color: '#ffffff' },
              }}
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Portal Badge / Expand Trigger */}
      {!isCompact ? (
        <Box sx={{ px: 2.2, pt: 1.8, pb: 0.8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography
            variant="caption"
            sx={{
              textTransform: 'uppercase',
              fontWeight: 700,
              letterSpacing: '0.09em',
              color: 'rgba(148, 163, 184, 0.85)',
              fontSize: '0.67rem',
            }}
          >
            {displayRole} Portal
          </Typography>
          <Box
            sx={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              bgcolor: '#2dd4bf',
              boxShadow: '0 0 8px #2dd4bf',
            }}
            className="rcsc-pulse-dot"
          />
        </Box>
      ) : (
        <Box sx={{ py: 1, display: 'flex', justifyContent: 'center', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <Tooltip title="Expand sidebar" placement="right">
            <IconButton
              size="small"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              sx={{
                color: '#5eead4',
                bgcolor: 'rgba(45, 212, 191, 0.12)',
                '&:hover': { bgcolor: 'rgba(45, 212, 191, 0.22)' },
              }}
            >
              <ChevronRightIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      )}

      {/* Navigation Links */}
      <List sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: isCompact ? 1.1 : 1.4, py: 0.8 }}>
        {navItems.map((item) => {
          const IconComp = item.icon;
          const active = pathname === item.path;
          const button = (
            <ListItemButton
              key={item.path}
              component={Link}
              href={item.path}
              prefetch
              selected={active}
              onClick={() => {
                if (isMobile) setMobileOpen(false);
              }}
              sx={{
                position: 'relative',
                borderRadius: 0,
                mb: 0.5,
                py: 0.95,
                px: isCompact ? 1 : 1.5,
                justifyContent: isCompact ? 'center' : 'flex-start',
                color: active ? '#ffffff' : 'rgba(226, 232, 240, 0.78)',
                transition: 'all 170ms cubic-bezier(0.22, 1, 0.36, 1)',
                '&:hover': {
                  bgcolor: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  transform: isCompact ? 'none' : 'translateX(2px)',
                },
                '&.Mui-selected': {
                  background: 'linear-gradient(90deg, rgba(45, 212, 191, 0.2) 0%, rgba(14, 116, 144, 0.12) 100%)',
                  color: '#ffffff',
                  boxShadow: 'inset 0 0 0 1px rgba(94, 234, 212, 0.22)',
                  '& .MuiListItemIcon-root': { color: '#5eead4' },
                  '&:hover': {
                    background: 'linear-gradient(90deg, rgba(45, 212, 191, 0.26) 0%, rgba(14, 116, 144, 0.18) 100%)',
                  },
                  '&::before': isCompact
                    ? undefined
                    : {
                        content: '""',
                        position: 'absolute',
                        left: 0,
                        top: '20%',
                        bottom: '20%',
                        width: 3.5,
                        borderRadius: 0,
                        bgcolor: '#2dd4bf',
                        boxShadow: '0 0 10px rgba(45, 212, 191, 0.8)',
                      },
                },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: isCompact ? 0 : 34,
                  justifyContent: 'center',
                  color: active ? '#5eead4' : 'rgba(148, 163, 184, 0.88)',
                  transition: 'color 160ms ease',
                }}
              >
                <IconComp fontSize="small" />
              </ListItemIcon>
              {!isCompact && (
                <ListItemText
                  primary={item.label}
                  primaryTypographyProps={{
                    fontSize: '0.85rem',
                    fontWeight: active ? 700 : 500,
                    noWrap: true,
                  }}
                />
              )}
            </ListItemButton>
          );

          return isCompact ? (
            <Tooltip key={item.path} title={item.label} placement="right" arrow>
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </List>

      {/* Sidebar User Footer */}
      <Box
        sx={{
          p: isCompact ? 1.2 : 1.6,
          m: 1.2,
          borderRadius: 0,
          bgcolor: 'rgba(255, 255, 255, 0.06)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          textAlign: isCompact ? 'center' : 'left',
        }}
      >
        {isCompact ? (
          <Tooltip title={`${user?.full_name || ''} (${user?.user_id || ''})`} placement="right">
            <Avatar
              sx={{
                background: 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
                width: 34,
                height: 34,
                fontSize: '0.85rem',
                fontWeight: 700,
                mx: 'auto',
              }}
            >
              {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </Avatar>
          </Tooltip>
        ) : (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
            <Avatar
              sx={{
                background: 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
                width: 36,
                height: 36,
                fontSize: '0.88rem',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" noWrap display="block" sx={{ color: '#ffffff', fontWeight: 700, fontSize: '0.78rem' }}>
                {user?.full_name || user?.username}
              </Typography>
              <Typography variant="caption" noWrap display="block" sx={{ color: 'rgba(148, 163, 184, 0.85)', fontSize: '0.7rem' }}>
                {user?.user_id} · @{user?.username}
              </Typography>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', width: '100%', bgcolor: 'background.default', overflowX: 'hidden' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${activeDrawerWidth}px)` },
          ml: { md: `${activeDrawerWidth}px` },
          transition: widthTransition,
          borderBottom: '1px solid rgba(15, 23, 42, 0.075)',
          bgcolor: 'rgba(255, 255, 255, 0.84)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between', gap: 1.2, minHeight: { xs: 58, sm: 66 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.4 }, minWidth: 0 }}>
            {isMobile ? (
              <IconButton edge="start" aria-label="Open menu" onClick={() => setMobileOpen(!mobileOpen)}>
                <MenuIcon />
              </IconButton>
            ) : (
              <Tooltip title={collapsed ? 'Expand sidebar' : 'Shrink sidebar'}>
                <IconButton
                  edge="start"
                  aria-label={collapsed ? 'Expand sidebar' : 'Shrink sidebar'}
                  onClick={toggleCollapsed}
                  sx={{ color: 'text.secondary', '&:hover': { bgcolor: 'rgba(11, 85, 116, 0.08)', color: 'primary.main' } }}
                >
                  {collapsed ? <MenuIcon /> : <MenuOpenIcon />}
                </IconButton>
              </Tooltip>
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="subtitle1"
                noWrap
                sx={{ color: 'text.primary', fontWeight: 700, fontSize: { xs: '0.94rem', sm: '1.02rem' }, lineHeight: 1.2 }}
              >
                {activeNav?.label || hospitalName}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: { xs: 'none', sm: 'block' }, fontSize: '0.72rem' }}>
                {hospitalName} {nowStr ? `· ${nowStr}` : ''}
              </Typography>
            </Box>
            <Chip
              label={displayRole}
              size="small"
              sx={{
                display: { xs: 'none', md: 'inline-flex' },
                bgcolor: roleAccent.bg,
                color: roleAccent.text,
                border: `1px solid ${roleAccent.border}`,
                fontWeight: 700,
                fontSize: '0.72rem',
                height: 24,
              }}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexShrink: 0 }}>
            {/* Interactive Quick Jump (Ctrl+K) trigger */}
            <Tooltip title="Quick jump to any page (Ctrl + K)">
              <Box
                onClick={() => { setQuickOpen(true); setQuickQuery(''); }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setQuickOpen(true); setQuickQuery(''); } }}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  px: { xs: 1.1, sm: 1.5 },
                  py: 0.65,
                  borderRadius: 0,
                  bgcolor: 'rgba(15, 23, 42, 0.04)',
                  border: '1px solid rgba(15, 23, 42, 0.09)',
                  color: 'text.secondary',
                  cursor: 'pointer',
                  transition: 'all 160ms ease',
                  '&:hover': {
                    bgcolor: '#ffffff',
                    borderColor: 'primary.main',
                    color: 'primary.main',
                    boxShadow: '0 2px 8px rgba(11, 85, 116, 0.1)',
                  },
                }}
              >
                <SearchIcon sx={{ fontSize: 18 }} />
                <Typography variant="caption" sx={{ display: { xs: 'none', sm: 'block' }, fontWeight: 600 }}>
                  Quick Jump...
                </Typography>
                <Box
                  component="kbd"
                  sx={{
                    display: { xs: 'none', md: 'inline-block' },
                    px: 0.7,
                    py: 0.15,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    borderRadius: 0,
                    bgcolor: '#ffffff',
                    border: '1px solid rgba(15, 23, 42, 0.14)',
                    color: 'text.secondary',
                  }}
                >
                  Ctrl K
                </Box>
              </Box>
            </Tooltip>

            <Box sx={{ textAlign: 'right', display: { xs: 'none', lg: 'block' } }}>
              <Typography variant="body2" fontWeight={700} noWrap sx={{ lineHeight: 1.2 }}>
                {user?.full_name}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap display="block" sx={{ fontSize: '0.72rem' }}>
                {user?.email}
              </Typography>
            </Box>
            <IconButton
              onClick={(e) => setAnchorEl(e.currentTarget)}
              size="small"
              aria-label="Account menu"
              sx={{
                p: 0.3,
                border: '2px solid transparent',
                transition: 'border-color 160ms ease',
                '&:hover': { borderColor: 'rgba(13, 148, 136, 0.45)' },
              }}
            >
              <Avatar
                sx={{
                  background: 'linear-gradient(135deg, #0b5574 0%, #0d9488 100%)',
                  width: 36,
                  height: 36,
                  fontSize: '0.9rem',
                  fontWeight: 700,
                }}
              >
                {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </Avatar>
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={() => setAnchorEl(null)}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              PaperProps={{ sx: { mt: 1, minWidth: 210, borderRadius: 0, boxShadow: '0 12px 32px rgba(15,23,42,0.14)' } }}
            >
              <Box sx={{ px: 2, py: 1.2 }}>
                <Typography variant="subtitle2" fontWeight={700}>{user?.full_name}</Typography>
                <Typography variant="caption" color="text.secondary" display="block">{user?.role} · {user?.user_id}</Typography>
              </Box>
              <Divider />
              <MenuItem onClick={handleLogout} sx={{ py: 1.1, color: 'error.main', fontWeight: 600 }}>
                <ListItemIcon>
                  <LogoutIcon fontSize="small" color="error" />
                </ListItemIcon>
                Sign Out
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

      {/* Navigation Drawer */}
      <Box
        component="nav"
        sx={{
          width: { md: activeDrawerWidth },
          flexShrink: { md: 0 },
          transition: widthTransition,
        }}
      >
        <Drawer
          variant={isMobile ? 'temporary' : 'permanent'}
          open={isMobile ? mobileOpen : true}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            '& .MuiDrawer-paper': {
              width: activeDrawerWidth,
              boxSizing: 'border-box',
              borderRight: 'none',
              boxShadow: '4px 0 24px rgba(6, 33, 48, 0.14)',
              overflowX: 'hidden',
              transition: widthTransition,
            },
          }}
        >
          {drawerContent}
        </Drawer>
      </Box>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          width: { xs: '100%', md: `calc(100% - ${activeDrawerWidth}px)` },
          transition: widthTransition,
          mt: { xs: '58px', sm: '66px' },
          p: { xs: 1.5, sm: 2.5, md: 3.2 },
        }}
      >
        <Box key={pathname} className="rcsc-page-enter" sx={{ maxWidth: 1600, mx: 'auto', width: '100%' }}>
          {children}
        </Box>
      </Box>

      {/* Ctrl+K Quick Jump Command Palette */}
      <Dialog
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 0, overflow: 'hidden' } }}
      >
        <Box sx={{ p: 2, borderBottom: '1px solid rgba(15,23,42,0.08)' }}>
          <TextField
            fullWidth
            autoFocus
            size="small"
            placeholder={`Search ${user?.role || ''} pages...`}
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredQuickNav.length > 0) {
                handleQuickJump(filteredQuickNav[0].path);
              }
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="primary" />
                </InputAdornment>
              ),
            }}
          />
        </Box>
        <DialogContent sx={{ p: 1, maxHeight: 360 }}>
          <List dense disablePadding>
            {filteredQuickNav.map((item) => {
              const IconComp = item.icon;
              const isCurrent = item.path === pathname;
              return (
                <ListItemButton
                  key={item.path}
                  onClick={() => handleQuickJump(item.path)}
                  selected={isCurrent}
                  sx={{
                    borderRadius: 0,
                    mb: 0.4,
                    py: 1,
                    '&:hover .quick-arrow': { opacity: 1, transform: 'translateX(2px)' },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: isCurrent ? 'primary.main' : 'text.secondary' }}>
                    <IconComp fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{ fontWeight: isCurrent ? 700 : 600, fontSize: '0.88rem' }}
                  />
                  <ArrowForwardIcon
                    className="quick-arrow"
                    sx={{ fontSize: 16, opacity: 0.35, transition: 'all 150ms ease', color: 'primary.main' }}
                  />
                </ListItemButton>
              );
            })}
            {filteredQuickNav.length === 0 && (
              <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 3 }}>
                No matching pages found.
              </Typography>
            )}
          </List>
        </DialogContent>
      </Dialog>
    </Box>
  );
}
