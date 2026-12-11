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
const TechnicianArchivesDrivePage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianArchivesDrivePage), { loading });

export default function TechnicianSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <TechnicianDashboardPage />;
      case 'new-patients':
        return <TechnicianWorkflowPage mode="new" />;
      case 'assigned':
        return <TechnicianWorkflowPage mode="assigned" />;
      case 'pending-scans':
        return <TechnicianWorkflowPage mode="pending" />;
      case 'scan-processing':
        return <TechnicianWorkflowPage mode="all" />;
      case 'dicom-studies':
        return <TechnicianDicomStudiesPage mode="studies" />;
      case 'image-verification':
        return <TechnicianDicomStudiesPage mode="verify" />;
      case 'completed-reports':
        return <TechnicianCompletedReportsPage />;
      case 'zip-archives':
        return <TechnicianArchivesDrivePage mode="archives" />;
      case 'drive-uploads':
        return <TechnicianArchivesDrivePage mode="uploads" />;
      case 'upload-history':
        return <TechnicianArchivesDrivePage mode="history" />;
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
