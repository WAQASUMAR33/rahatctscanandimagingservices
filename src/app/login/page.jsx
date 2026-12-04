'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from '@mui/material';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockIcon from '@mui/icons-material/Lock';
import PersonIcon from '@mui/icons-material/Person';
import { useAuth, getRoleHomePath } from '@/context/AuthContext';

const DEMO_ACCOUNTS = [
  { role: 'Admin', username: 'admin', pass: 'Admin@123' },
  { role: 'Receptionist', username: 'reception', pass: 'Staff@123' },
  { role: 'Technician', username: 'technician', pass: 'Staff@123' },
  { role: 'Radiologist', username: 'radiologist', pass: 'Staff@123' },
  { role: 'Doctor', username: 'doctor', pass: 'Staff@123' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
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
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #07364a 0%, #0b4f6c 55%, #0d9488 100%)',
        p: 2,
      }}
    >
      <Card sx={{ maxWidth: 460, width: '100%', borderRadius: 3, boxShadow: '0 20px 50px rgba(0,0,0,0.28)' }}>
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Box
              sx={{
                display: 'inline-flex',
                p: 1.5,
                borderRadius: 3,
                bgcolor: 'rgba(11, 79, 108, 0.1)',
                color: 'primary.main',
                mb: 1.5,
              }}
            >
              <LocalHospitalIcon sx={{ fontSize: 40 }} />
            </Box>
            <Typography variant="h5" fontWeight={700} color="primary.dark">
              Rahat City Scan Center
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Diagnostic Imaging, Hitachi CT DICOM &amp; Radiology Portal
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 2.5 }}>{error}</Alert>}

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
                  <InputAdornment position="start"><PersonIcon fontSize="small" color="action" /></InputAdornment>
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
                  <InputAdornment position="start"><LockIcon fontSize="small" color="action" /></InputAdornment>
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

            <Button fullWidth type="submit" variant="contained" size="large" disabled={loading} sx={{ py: 1.3 }}>
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </Box>

          <Divider sx={{ my: 3 }}>
            <Typography variant="caption" color="text.secondary">Quick Demo Sign-In (Click to Fill)</Typography>
          </Divider>

          <Grid container spacing={1}>
            {DEMO_ACCOUNTS.map((acc) => (
              <Grid key={acc.role} size={{ xs: 6 }}>
                <Chip
                  label={`${acc.role}: ${acc.username}`}
                  variant="outlined"
                  size="small"
                  onClick={() => { setUsername(acc.username); setPassword(acc.pass); setError(''); }}
                  sx={{ width: '100%', cursor: 'pointer', justifyContent: 'flex-start' }}
                />
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>
    </Box>
  );
}
