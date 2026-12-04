'use client';

import React from 'react';
import { Box, Card, CardContent, Grid2 as Grid, Skeleton } from '@mui/material';

export default function SectionSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={260} height={38} sx={{ mb: 0.5 }} />
      <Skeleton variant="text" width={360} height={22} sx={{ mb: 3 }} />
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {[1, 2, 3, 4].map((i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, md: 3 }}>
            <Card>
              <CardContent>
                <Skeleton variant="text" width="55%" height={18} />
                <Skeleton variant="text" width="40%" height={40} sx={{ mt: 1 }} />
                <Skeleton variant="text" width="70%" height={16} />
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
      <Card>
        <CardContent>
          <Skeleton variant="rectangular" height={240} sx={{ borderRadius: 2 }} />
        </CardContent>
      </Card>
    </Box>
  );
}
