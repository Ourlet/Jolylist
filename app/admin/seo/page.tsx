import type { Metadata } from "next";
import { AdminSeoDashboardClient } from "@/components/AdminSeoDashboardClient";

export const metadata: Metadata = {
  title: "Cockpit SEO & Agents — Jolylist",
  description:
    "Suivi de l'escouade d'agents SEO/GEO (Antigravity + n8n), backlog éditorial et santé des guides Jolylist.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminSeoPage() {
  return <AdminSeoDashboardClient />;
}
