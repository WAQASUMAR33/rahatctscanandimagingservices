'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Box, Button, Card, CardContent, CircularProgress, Typography } from '@mui/material';
import LockPersonIcon from '@mui/icons-material/LockPerson';
import { useAuth, getRoleHomePath } from '@/context/AuthContext';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'background.default',
          p: 3,
        }}
      >
        <Card sx={{ maxWidth: 480, width: '100%', textAlign: 'center', p: 2 }}>
          <CardContent>
            <LockPersonIcon color="error" sx={{ fontSize: 56, mb: 1.5 }} />
            <Typography variant="h5" gutterBottom>
              403 — Access Restricted
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Your account role (<strong>{user.role}</strong>) does not have permission to view this page. This area is
              restricted to authorized staff roles only.
            </Typography>
            <Button variant="contained" onClick={() => router.replace(getRoleHomePath(user.role))}>
              Return to {user.role} Dashboard
            </Button>
          </CardContent>
        </Card>
      </Box>
    );
  }

  return children;
}
