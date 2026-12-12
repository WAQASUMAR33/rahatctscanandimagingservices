'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const TechnicianWorkflowPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianWorkflowPage), { loading });
const TechnicianDicomStudiesPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianDicomStudiesPage), { loading });
const TechnicianCompletedReportsPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianCompletedReportsPage), { loading });

export default function TechnicianSectionPage() {
  const params = useParams();
  const section = params?.section || 'new-patients';

  const renderSection = () => {
    switch (section) {
      case 'new-patients':
        return <TechnicianWorkflowPage mode="new" />;
      case 'dicom-studies':
        return <TechnicianDicomStudiesPage mode="studies" />;
      case 'completed-reports':
        return <TechnicianCompletedReportsPage />;
      default:
        return <TechnicianWorkflowPage mode="new" />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Technician']}>
      <Layout>{renderSection()}</Layout>
    </ProtectedRoute>
  );
}
