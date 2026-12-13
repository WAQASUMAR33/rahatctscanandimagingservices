'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const ReceptionDashboardPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.ReceptionDashboardPage), { loading });
const RegisterPatientPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.RegisterPatientPage), { loading });
const PatientListPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.PatientListPage), { loading });
const ActiveTestCatalogPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.ActiveTestCatalogPage), { loading });
const ReceiptsPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.ReceiptsPage), { loading });
const ReceptionReportsPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.ReceptionReportsPage), { loading });

export default function ReceptionSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <ReceptionDashboardPage />;
      case 'register':
        return <RegisterPatientPage />;
      case 'patients':
        return <PatientListPage />;
      case 'tests':
        return <ActiveTestCatalogPage />;
      case 'receipts':
        return <ReceiptsPage />;
      case 'pending-reports':
        return <ReceptionReportsPage mode="pending" />;
      case 'ready-reports':
        return <ReceptionReportsPage mode="ready" />;
      case 'print-reports':
        return <ReceptionReportsPage mode="print" />;
      case 'collection':
        return <ReceptionReportsPage mode="collection" />;
      default:
        return <ReceptionDashboardPage />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Receptionist']}>
      <Layout>
        <Suspense fallback={<SectionSkeleton />}>{renderSection()}</Suspense>
      </Layout>
    </ProtectedRoute>
  );
}
