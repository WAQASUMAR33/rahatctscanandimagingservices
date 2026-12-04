'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AppBar,
  Avatar,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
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
import { useAuth } from '@/context/AuthContext';
import { ROLE_NAVIGATION } from '@/config/navigation';

const DRAWER_WIDTH_EXPANDED = 260;
const DRAWER_WIDTH_COLLAPSED = 72;

const ROLE_COLORS = {
  Admin: 'primary',
  Receptionist: 'secondary',
  Technician: 'info',
  Radiologist: 'success',
  Doctor: 'warning',
};

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('rcsc_sidebar_collapsed');
      if (saved === 'true') setCollapsed(true);
    } catch {
      // ignore storage access issues
    }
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

  // On mobile slide-out drawer, always show full labels
  const isCompact = !isMobile && collapsed;
  const activeDrawerWidth = isCompact ? DRAWER_WIDTH_COLLAPSED : DRAWER_WIDTH_EXPANDED;

  const navItems = ROLE_NAVIGATION[user?.role] || [];

  const handleLogout = async () => {
    setAnchorEl(null);
    await logout();
    router.replace('/login');
  };

  const widthTransition = theme.transitions.create(['width', 'margin'], {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.enteringScreen,
  });

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflowX: 'hidden' }}>
      <Box
        sx={{
          px: isCompact ? 1.2 : 2,
          py: 1.8,
          minHeight: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCompact ? 'center' : 'space-between',
          gap: 1,
          background: 'linear-gradient(135deg, #0b4f6c 0%, #07364a 100%)',
          color: '#fff',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
          <LocalHospitalIcon sx={{ fontSize: 28, color: '#2dd4bf', flexShrink: 0 }} />
          {!isCompact && (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap sx={{ lineHeight: 1.2, fontWeight: 700, color: '#fff' }}>
                Rahat City Scan
              </Typography>
              <Typography variant="caption" noWrap sx={{ color: 'rgba(255,255,255,0.78)', display: 'block' }}>
                Hitachi CT Imaging Suite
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
              sx={{ color: 'rgba(255,255,255,0.85)', '&:hover': { bgcolor: 'rgba(255,255,255,0.12)' } }}
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {!isCompact ? (
        <Box sx={{ px: 2, py: 1.1, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 700 }}>
            {user?.role} Portal
          </Typography>
        </Box>
      ) : (
        <Box
          sx={{
            py: 0.8,
            bgcolor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <Tooltip title="Expand sidebar" placement="right">
            <IconButton size="small" onClick={toggleCollapsed} aria-label="Expand sidebar" color="primary">
              <ChevronRightIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      )}

      <List sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: isCompact ? 1 : 1.2, py: 1 }}>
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
                borderRadius: 2,
                mb: 0.4,
                py: 0.9,
                px: isCompact ? 1 : 1.5,
                justifyContent: isCompact ? 'center' : 'flex-start',
                '&.Mui-selected': {
                  bgcolor: 'rgba(11, 79, 108, 0.1)',
                  color: 'primary.main',
                  '& .MuiListItemIcon-root': { color: 'primary.main' },
                  '&:hover': { bgcolor: 'rgba(11, 79, 108, 0.15)' },
                },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: isCompact ? 0 : 34,
                  justifyContent: 'center',
                  color: 'text.secondary',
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

      <Divider />
      <Box sx={{ p: isCompact ? 1.2 : 1.8, bgcolor: '#f8fafc', textAlign: isCompact ? 'center' : 'left' }}>
        {isCompact ? (
          <Tooltip title={`${user?.full_name || ''} (${user?.user_id || ''})`} placement="right">
            <Avatar sx={{ bgcolor: 'primary.main', width: 32, height: 32, fontSize: '0.8rem', mx: 'auto' }}>
              {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </Avatar>
          </Tooltip>
        ) : (
          <>
            <Typography variant="caption" color="text.secondary" noWrap display="block">
              Signed in as <strong>{user?.username}</strong>
            </Typography>
            <Typography variant="caption" color="text.secondary">
              ID: {user?.user_id}
            </Typography>
          </>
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
          borderBottom: '1px solid #e2e8f0',
          bgcolor: '#ffffff',
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between', gap: 1, minHeight: { xs: 56, sm: 64 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 }, minWidth: 0 }}>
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
                >
                  {collapsed ? <MenuIcon /> : <MenuOpenIcon />}
                </IconButton>
              </Tooltip>
            )}
            <Typography
              variant="subtitle1"
              noWrap
              sx={{ color: 'text.primary', fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.05rem' } }}
            >
              Rahat City Scan Center
            </Typography>
            <Chip
              label={isMobile ? user?.role : `${user?.role} Dashboard`}
              size="small"
              color={ROLE_COLORS[user?.role] || 'default'}
              variant="outlined"
              sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexShrink: 0 }}>
            <Box sx={{ textAlign: 'right', display: { xs: 'none', md: 'block' } }}>
              <Typography variant="body2" fontWeight={600} noWrap>
                {user?.full_name}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap display="block">
                {user?.email}
              </Typography>
            </Box>
            <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small" aria-label="Account menu">
              <Avatar sx={{ bgcolor: 'primary.main', width: 34, height: 34, fontSize: '0.88rem' }}>
                {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </Avatar>
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={() => setAnchorEl(null)}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
            >
              <MenuItem disabled>
                <Typography variant="caption">
                  {user?.full_name} ({user?.role})
                </Typography>
              </MenuItem>
              <Divider />
              <MenuItem onClick={handleLogout}>
                <ListItemIcon>
                  <LogoutIcon fontSize="small" color="error" />
                </ListItemIcon>
                Logout
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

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
              borderRight: '1px solid #e2e8f0',
              overflowX: 'hidden',
              transition: widthTransition,
            },
          }}
        >
          {drawerContent}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          width: { xs: '100%', md: `calc(100% - ${activeDrawerWidth}px)` },
          transition: widthTransition,
          mt: { xs: '56px', sm: '64px' },
          p: { xs: 1.5, sm: 2.5, md: 3 },
        }}
      >
        <Box sx={{ maxWidth: 1600, mx: 'auto', width: '100%' }}>{children}</Box>
      </Box>
    </Box>
  );
}
