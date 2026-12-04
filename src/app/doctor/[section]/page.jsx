'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const DoctorDashboardPage = dynamic(
  () => import('@/views/doctor/DoctorPages').then((m) => m.DoctorDashboardPage),
  { loading }
);
const DoctorPatientsPage = dynamic(
  () => import('@/views/doctor/DoctorPages').then((m) => m.DoctorPatientsPage),
  { loading }
);
const DoctorDicomImagesPage = dynamic(
  () => import('@/views/doctor/DoctorPages').then((m) => m.DoctorDicomImagesPage),
  { loading }
);
const DoctorTestReportsPage = dynamic(
  () => import('@/views/doctor/DoctorPages').then((m) => m.DoctorTestReportsPage),
  { loading }
);

export default function DoctorSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <DoctorDashboardPage />;
      case 'patients':
        return <DoctorPatientsPage />;
      case 'dicom-images':
        return <DoctorDicomImagesPage />;
      case 'reports':
        return <DoctorTestReportsPage />;
      default:
        return <DoctorDashboardPage />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Doctor']}>
      <Layout>
        <Suspense fallback={<SectionSkeleton />}>{renderSection()}</Suspense>
      </Layout>
    </ProtectedRoute>
  );
}
