import type { Metadata } from "next";
import "./admin.css";
import AdminTheme from "./ui/AdminTheme";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s — Kali Admin" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AdminTheme />
      {children}
    </>
  );
}
