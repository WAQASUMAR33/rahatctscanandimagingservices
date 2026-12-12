import { redirect } from 'next/navigation';

export default function TechnicianIndexPage() {
  redirect('/technician/new-patients');
}
