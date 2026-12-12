'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const TechnicianDashboardPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianDashboardPage), { loading });
const TechnicianWorkflowPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianWorkflowPage), { loading });
const TechnicianDicomStudiesPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianDicomStudiesPage), { loading });
const TechnicianCompletedReportsPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianCompletedReportsPage), { loading });

export default function TechnicianSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <TechnicianDashboardPage />;
      case 'new-patients':
        return <TechnicianWorkflowPage mode="new" />;
      case 'scan-processing':
        return <TechnicianWorkflowPage mode="all" />;
      case 'dicom-studies':
        return <TechnicianDicomStudiesPage mode="studies" />;
      case 'completed-reports':
        return <TechnicianCompletedReportsPage />;
      default:
        return <TechnicianDashboardPage />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Technician']}>
      <Layout>{renderSection()}</Layout>
    </ProtectedRoute>
  );
}
