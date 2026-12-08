'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockIcon from '@mui/icons-material/Lock';
import PersonIcon from '@mui/icons-material/Person';
import BiotechIcon from '@mui/icons-material/Biotech';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useAuth, getRoleHomePath } from '@/context/AuthContext';
import { useBranding } from '@/context/BrandingContext';

const DEMO_ACCOUNTS = [
  { role: 'Admin', username: 'admin', pass: 'Admin@123', color: '#0b5574', bg: '#ecfeff' },
  { role: 'Receptionist', username: 'reception', pass: 'Staff@123', color: '#0f766e', bg: '#f0fdfa' },
  { role: 'Technician', username: 'technician', pass: 'Staff@123', color: '#0369a1', bg: '#f0f9ff' },
  { role: 'Radiologist', username: 'radiologist', pass: 'Staff@123', color: '#15803d', bg: '#ecfdf5' },
  { role: 'Doctor', username: 'doctor', pass: 'Staff@123', color: '#b45309', bg: '#fffbeb' },
];

const HIGHLIGHTS = [
  {
    icon: <BiotechIcon sx={{ fontSize: 20, color: '#5eead4' }} />,
    title: 'Hitachi CT DICOM & 15-Day Cloud Retention',
    desc: 'Automated study matching, verification, ZIP archiving, and sliding-window storage management.',
  },
  {
    icon: <ReceiptLongIcon sx={{ fontSize: 20, color: '#5eead4' }} />,
    title: 'Multi-Test Billing & Branded Slips',
    desc: 'Filterable multi-test selection, live financial summaries, and dynamic hospital-branded slips.',
  },
  {
    icon: <VerifiedUserIcon sx={{ fontSize: 20, color: '#5eead4' }} />,
    title: 'Strict Role-Based Clinical Portals',
    desc: 'Dedicated workspaces for Admin, Reception, CT Technician, Radiologist, and Referring Doctors.',
  },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { branding } = useBranding();
  const router = useRouter();
  const hospitalName = branding?.hospital_name || 'Rahat CT Scan & Imaging Services';
  const tagline = branding?.tagline || 'Diagnostic Imaging & Radiology Suite';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedInUser = await login(username, password);
      router.replace(getRoleHomePath(loggedInUser.role));
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to sign in. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        background: 'linear-gradient(135deg, #051e2c 0%, #0b4661 52%, #0d7a77 100%)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Subtle decorative radial glow accents */}
      <Box
        sx={{
          position: 'absolute',
          top: -120,
          left: -120,
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(45, 212, 191, 0.22) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />
      <Box
        sx={{
          position: 'absolute',
          bottom: -140,
          right: -100,
          width: 460,
          height: 460,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.18) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      <Grid container sx={{ flex: 1, zIndex: 1 }}>
        {/* Left Clinical Brand Showcase (Desktop) */}
        <Grid
          size={{ xs: 12, md: 6, lg: 7 }}
          sx={{
            display: { xs: 'none', md: 'flex' },
            flexDirection: 'column',
            justifyContent: 'center',
            px: { md: 6, lg: 10 },
            py: 6,
            color: '#ffffff',
          }}
        >
          <Box sx={{ maxWidth: 540 }}>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 3 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(45, 212, 191, 0.18)',
                  border: '1px solid rgba(94, 234, 212, 0.4)',
                  boxShadow: '0 8px 24px rgba(13, 148, 136, 0.3)',
                }}
              >
                {branding?.logo_url ? (
                  <Box
                    component="img"
                    src={branding.logo_url}
                    alt={hospitalName}
                    sx={{ width: 38, height: 38, objectFit: 'contain' }}
                  />
                ) : (
                  <LocalHospitalIcon sx={{ fontSize: 28, color: '#5eead4' }} />
                )}
              </Box>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#ffffff', lineHeight: 1.2 }}>
                  {hospitalName}
                </Typography>
                <Typography variant="caption" sx={{ color: 'rgba(153, 246, 228, 0.85)', fontWeight: 600 }}>
                  {tagline}
                </Typography>
              </Box>
            </Stack>

            <Typography variant="h3" sx={{ fontWeight: 800, color: '#ffffff', lineHeight: 1.15, mb: 2 }}>
              Modern CT Imaging, Reporting &amp; Patient Care.
            </Typography>
            <Typography variant="body1" sx={{ color: 'rgba(226, 232, 240, 0.85)', mb: 4.5, lineHeight: 1.65 }}>
              Streamlined clinical workflows from patient registration and multi-test billing to Hitachi CT DICOM
              review, radiology reporting, and referring physician access.
            </Typography>

            <Stack spacing={2.2}>
              {HIGHLIGHTS.map((h) => (
                <Box
                  key={h.title}
                  sx={{
                    display: 'flex',
                    gap: 1.8,
                    p: 2,
                    borderRadius: 0,
                    bgcolor: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    backdropFilter: 'blur(8px)',
                  }}
                >
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 0,
                      bgcolor: 'rgba(45, 212, 191, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {h.icon}
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" sx={{ color: '#ffffff', fontWeight: 700 }}>
                      {h.title}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(203, 213, 225, 0.85)', display: 'block', mt: 0.3, lineHeight: 1.45 }}>
                      {h.desc}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Stack>
          </Box>
        </Grid>

        {/* Right Sign-In Panel */}
        <Grid
          size={{ xs: 12, md: 6, lg: 5 }}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            p: { xs: 2, sm: 4 },
          }}
        >
          <Card
            className="rcsc-page-enter"
            sx={{
              maxWidth: 460,
              width: '100%',
              borderRadius: 0,
              bgcolor: 'rgba(255, 255, 255, 0.97)',
              boxShadow: '0 24px 64px rgba(5, 30, 44, 0.35)',
              border: '1px solid rgba(255, 255, 255, 0.5)',
            }}
          >
            <CardContent sx={{ p: { xs: 3, sm: 4.2 } }}>
              <Box sx={{ textAlign: 'center', mb: 3 }}>
                <Box
                  sx={{
                    display: 'inline-flex',
                    p: 1.5,
                    borderRadius: 0,
                    background: 'linear-gradient(135deg, rgba(11, 85, 116, 0.12) 0%, rgba(13, 148, 136, 0.14) 100%)',
                    color: 'primary.main',
                    mb: 1.5,
                  }}
                >
                  {branding?.logo_url ? (
                    <Box
                      component="img"
                      src={branding.logo_url}
                      alt={hospitalName}
                      sx={{ height: 42, maxWidth: 120, objectFit: 'contain' }}
                    />
                  ) : (
                    <LocalHospitalIcon sx={{ fontSize: 36 }} />
                  )}
                </Box>
                <Typography variant="h5" fontWeight={800} color="primary.dark">
                  Welcome Back
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                  Sign in to {hospitalName} Portal
                </Typography>
              </Box>

              {error && (
                <Alert severity="error" sx={{ mb: 2.5 }}>
                  {error}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit}>
                <TextField
                  fullWidth
                  label="Username or Email"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus
                  sx={{ mb: 2 }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <PersonIcon fontSize="small" color="action" />
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  sx={{ mb: 3 }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockIcon fontSize="small" color="action" />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPass(!showPass)} edge="end" size="small">
                          {showPass ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />

                <Button
                  fullWidth
                  type="submit"
                  variant="contained"
                  size="large"
                  endIcon={!loading ? <ArrowForwardIcon /> : undefined}
                  disabled={loading}
                  sx={{ py: 1.35, fontSize: '0.96rem' }}
                >
                  {loading ? 'Signing in...' : 'Sign In to Portal'}
                </Button>
              </Box>

              <Divider sx={{ my: 3 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  Quick Demo Sign-In (Click Role)
                </Typography>
              </Divider>

              <Grid container spacing={1}>
                {DEMO_ACCOUNTS.map((acc) => {
                  const selected = username === acc.username;
                  return (
                    <Grid key={acc.role} size={{ xs: 6 }}>
                      <Box
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword(acc.pass);
                          setError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            setUsername(acc.username);
                            setPassword(acc.pass);
                            setError('');
                          }
                        }}
                        sx={{
                          px: 1.4,
                          py: 0.9,
                          borderRadius: 0,
                          cursor: 'pointer',
                          bgcolor: selected ? acc.bg : '#f8fafc',
                          border: '1px solid',
                          borderColor: selected ? acc.color : 'rgba(15, 23, 42, 0.1)',
                          transition: 'all 160ms ease',
                          '&:hover': {
                            bgcolor: acc.bg,
                            borderColor: acc.color,
                            transform: 'translateY(-1px)',
                          },
                        }}
                      >
                        <Typography variant="caption" fontWeight={700} sx={{ color: acc.color, display: 'block', lineHeight: 1.2 }}>
                          {acc.role}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                          @{acc.username}
                        </Typography>
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
