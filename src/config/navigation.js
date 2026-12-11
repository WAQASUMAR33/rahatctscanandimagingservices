'use client';

import DashboardIcon from '@mui/icons-material/Dashboard';
import PeopleIcon from '@mui/icons-material/People';
import BiotechIcon from '@mui/icons-material/Biotech';
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import EngineeringIcon from '@mui/icons-material/Engineering';
import MedicalInformationIcon from '@mui/icons-material/MedicalInformation';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import RouterIcon from '@mui/icons-material/Router';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DescriptionIcon from '@mui/icons-material/Description';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import InsightsIcon from '@mui/icons-material/Insights';
import BrandingWatermarkIcon from '@mui/icons-material/BrandingWatermark';
import SettingsIcon from '@mui/icons-material/Settings';
import HistoryIcon from '@mui/icons-material/History';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import PrintIcon from '@mui/icons-material/Print';
import InventoryIcon from '@mui/icons-material/Inventory';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import ScannerIcon from '@mui/icons-material/Scanner';
import VerifiedIcon from '@mui/icons-material/Verified';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import VisibilityIcon from '@mui/icons-material/Visibility';
import DownloadIcon from '@mui/icons-material/Download';
import QueueIcon from '@mui/icons-material/Queue';
import EditNoteIcon from '@mui/icons-material/EditNote';
import DraftsIcon from '@mui/icons-material/Drafts';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import FactCheckIcon from '@mui/icons-material/FactCheck';

export const ROLE_NAVIGATION = {
  Admin: [
    { label: 'Dashboard', path: '/admin/dashboard', icon: DashboardIcon },
    { label: 'Patient Management', path: '/admin/patients', icon: PeopleIcon },
    { label: 'Test Management', path: '/admin/tests', icon: BiotechIcon },
    { label: 'User Management', path: '/admin/users', icon: ManageAccountsIcon },
    { label: 'Reception Management', path: '/admin/reception', icon: SupportAgentIcon },
    { label: 'Technologist Management', path: '/admin/technicians', icon: EngineeringIcon },
    { label: 'Radiologist Management', path: '/admin/radiologists', icon: MedicalInformationIcon },
    { label: 'Referred Doctors', path: '/admin/referred-doctors', icon: LocalHospitalIcon },
    { label: 'DICOM Management', path: '/admin/dicom', icon: RouterIcon },
    { label: 'Image Management', path: '/admin/images', icon: PhotoLibraryIcon },
    { label: 'Google Drive Management', path: '/admin/google-drive', icon: CloudUploadIcon },
    { label: 'Reports', path: '/admin/reports', icon: DescriptionIcon },
    { label: 'Financial Management', path: '/admin/financials', icon: AccountBalanceWalletIcon },
    { label: 'Analytics', path: '/admin/analytics', icon: InsightsIcon },
    { label: 'Branding & Receipts', path: '/admin/branding', icon: BrandingWatermarkIcon },
    { label: 'Settings', path: '/admin/settings', icon: SettingsIcon },
    { label: 'Activity Logs', path: '/admin/activity-logs', icon: HistoryIcon },
  ],
  Receptionist: [
    { label: 'Dashboard', path: '/reception/dashboard', icon: DashboardIcon },
    { label: 'Register Patient', path: '/reception/register', icon: PersonAddIcon },
    { label: 'Patient List', path: '/reception/patients', icon: PeopleIcon },
    { label: 'Test Selection', path: '/reception/tests', icon: BiotechIcon },
    { label: 'Patient Receipts', path: '/reception/receipts', icon: ReceiptLongIcon },
    { label: 'Pending Reports', path: '/reception/pending-reports', icon: PendingActionsIcon },
    { label: 'Ready Reports', path: '/reception/ready-reports', icon: TaskAltIcon },
    { label: 'Report Printing', path: '/reception/print-reports', icon: PrintIcon },
    { label: 'Report Collection', path: '/reception/collection', icon: InventoryIcon },
  ],
  Technician: [
    { label: 'Dashboard', path: '/technician/dashboard', icon: DashboardIcon },
    { label: 'New Patient List', path: '/technician/new-patients', icon: PeopleIcon },
    { label: 'Assigned Patients', path: '/technician/assigned', icon: AssignmentIndIcon },
    { label: 'Pending Scans', path: '/technician/pending-scans', icon: PendingActionsIcon },
    { label: 'Scan Processing', path: '/technician/scan-processing', icon: ScannerIcon },
    { label: 'DICOM Studies', path: '/technician/dicom-studies', icon: RouterIcon },
    { label: 'Image Verification', path: '/technician/image-verification', icon: VerifiedIcon },
    { label: 'Completed Reports', path: '/technician/completed-reports', icon: TaskAltIcon },
    { label: 'ZIP Archive Management', path: '/technician/zip-archives', icon: FolderZipIcon },
    { label: 'Google Drive Uploads', path: '/technician/drive-uploads', icon: CloudUploadIcon },
    { label: 'Upload History', path: '/technician/upload-history', icon: HistoryIcon },
  ],
  Radiologist: [
    { label: 'Dashboard', path: '/radiologist/dashboard', icon: DashboardIcon },
    { label: 'Assigned Patients', path: '/radiologist/assigned', icon: AssignmentIndIcon },
    { label: 'Images Ready', path: '/radiologist/images-ready', icon: PhotoLibraryIcon },
    { label: 'DICOM Viewer', path: '/radiologist/dicom-viewer', icon: VisibilityIcon },
    { label: 'Image Downloads', path: '/radiologist/downloads', icon: DownloadIcon },
    { label: 'Reporting Queue', path: '/radiologist/queue', icon: QueueIcon },
    { label: 'Report Editor', path: '/radiologist/report-editor', icon: EditNoteIcon },
    { label: 'Draft Reports', path: '/radiologist/draft-reports', icon: DraftsIcon },
    { label: 'Finalized Reports', path: '/radiologist/finalized-reports', icon: CheckCircleOutlineIcon },
    { label: 'Report History', path: '/radiologist/history', icon: FactCheckIcon },
  ],
  Doctor: [
    { label: 'Dashboard', path: '/doctor/dashboard', icon: DashboardIcon },
    { label: 'My Referred Patients', path: '/doctor/patients', icon: PeopleIcon },
    { label: 'Patient Test Reports', path: '/doctor/reports', icon: DescriptionIcon },
  ],
};
