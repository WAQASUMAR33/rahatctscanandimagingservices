'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import SectionSkeleton from '@/components/SectionSkeleton';

const loading = () => <SectionSkeleton />;

const AdminDashboardPage = dynamic(() => import('@/views/admin/AdminDashboardPage'), { loading });
const TestManagementPage = dynamic(() => import('@/views/admin/TestManagementPage'), { loading });
const UserManagementPage = dynamic(() => import('@/views/admin/UserManagementPage'), { loading });
const DicomManagementPage = dynamic(() => import('@/views/admin/DicomManagementPage'), { loading });
const ReferredDoctorsPage = dynamic(() => import('@/views/admin/ReferredDoctorsPage'), { loading });
const BrandingManagementPage = dynamic(() => import('@/views/admin/BrandingManagementPage'), { loading });
const AdminFinancialsPage = dynamic(() => import('@/views/admin/AdminOperationsPages').then((m) => m.AdminFinancialsPage), { loading });
const AdminAnalyticsPage = dynamic(() => import('@/views/admin/AdminOperationsPages').then((m) => m.AdminAnalyticsPage), { loading });
const AdminActivityLogsPage = dynamic(() => import('@/views/admin/AdminOperationsPages').then((m) => m.AdminActivityLogsPage), { loading });
const AdminSettingsPage = dynamic(() => import('@/views/admin/AdminOperationsPages').then((m) => m.AdminSettingsPage), { loading });
const AdminStaffOversightPage = dynamic(() => import('@/views/admin/AdminOperationsPages').then((m) => m.AdminStaffOversightPage), { loading });
const PatientListPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.PatientListPage), { loading });
const ReceptionReportsPage = dynamic(() => import('@/views/reception/ReceptionPages').then((m) => m.ReceptionReportsPage), { loading });
const TechnicianDicomStudiesPage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianDicomStudiesPage), { loading });
const TechnicianArchivesDrivePage = dynamic(() => import('@/views/technician/TechnicianPages').then((m) => m.TechnicianArchivesDrivePage), { loading });

export default function AdminSectionPage() {
  const params = useParams();
  const section = params?.section || 'dashboard';

  const renderSection = () => {
    switch (section) {
      case 'dashboard':
        return <AdminDashboardPage />;
      case 'patients':
        return <PatientListPage />;
      case 'tests':
        return <TestManagementPage />;
      case 'users':
        return <UserManagementPage />;
      case 'reception':
        return (
          <AdminStaffOversightPage
            roleName="Receptionist"
            title="Reception Management"
            subtitle="Oversight of front-desk staff, registrations, and patient intake"
          />
        );
      case 'technicians':
        return (
          <AdminStaffOversightPage
            roleName="Technician"
            title="Technologist Management"
            subtitle="Oversight of CT scan technologists and imaging workflow queues"
          />
        );
      case 'radiologists':
        return (
          <AdminStaffOversightPage
            roleName="Radiologist"
            title="Radiologist Management"
            subtitle="Oversight of consultant radiologists and reporting turnaround"
          />
        );
      case 'referred-doctors':
        return <ReferredDoctorsPage />;
      case 'dicom':
        return <DicomManagementPage />;
      case 'images':
        return <TechnicianDicomStudiesPage mode="studies" />;
      case 'google-drive':
        return <TechnicianArchivesDrivePage mode="admin-drive" />;
      case 'reports':
        return <ReceptionReportsPage mode="admin" />;
      case 'financials':
        return <AdminFinancialsPage />;
      case 'analytics':
        return <AdminAnalyticsPage />;
      case 'branding':
        return <BrandingManagementPage />;
      case 'settings':
        return <AdminSettingsPage />;
      case 'activity-logs':
        return <AdminActivityLogsPage />;
      default:
        return <AdminDashboardPage />;
    }
  };

  return (
    <ProtectedRoute allowedRoles={['Admin']}>
      <Layout>{renderSection()}</Layout>
    </ProtectedRoute>
  );
}
