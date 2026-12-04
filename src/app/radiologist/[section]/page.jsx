'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const RadiologistDashboardPage = dynamic(() => import('@/views/radiologist/RadiologistPages').then((m) => m.RadiologistDashboardPage), { loading });
const RadiologistQueuePage = dynamic(() => import('@/views/radiologist/RadiologistPages').then((m) => m.RadiologistQueuePage), { loading });
const DicomViewerPage = dynamic(() => import('@/views/radiologist/RadiologistPages').then((m) => m.DicomViewerPage), { loading });
const ReportEditorPage = dynamic(() => import('@/views/radiologist/RadiologistPages').then((m) => m.ReportEditorPage), { loading });
const RadiologistReportsListPage = dynamic(() => import('@/views/radiologist/RadiologistPages').then((m) => m.RadiologistReportsListPage), { loading });

export default function RadiologistSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <RadiologistDashboardPage />;
      case 'assigned':
        return <RadiologistQueuePage mode="assigned" />;
      case 'images-ready':
        return <RadiologistQueuePage mode="ready" />;
      case 'dicom-viewer':
        return <DicomViewerPage />;
      case 'downloads':
        return <RadiologistQueuePage mode="downloads" />;
      case 'queue':
        return <RadiologistQueuePage mode="queue" />;
      case 'report-editor':
        return <ReportEditorPage />;
      case 'draft-reports':
        return <RadiologistReportsListPage mode="draft" />;
      case 'finalized-reports':
        return <RadiologistReportsListPage mode="finalized" />;
      case 'history':
        return <RadiologistReportsListPage mode="history" />;
      default:
        return <RadiologistDashboardPage />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Radiologist']}>
      <Layout>
        <Suspense fallback={<SectionSkeleton />}>{renderSection()}</Suspense>
      </Layout>
    </ProtectedRoute>
  );
}
