import type { Metadata } from "next";
import "../../admin/admin.css";
import AdminTheme from "../../admin/ui/AdminTheme";

export const metadata: Metadata = { title: "Staff invitation · Kali", robots: { index: false, follow: false } };

export default function StaffInviteLayout({ children }: { children: React.ReactNode }) {
  return <><AdminTheme />{children}</>;
}
