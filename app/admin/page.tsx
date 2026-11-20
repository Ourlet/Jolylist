import type { Metadata } from "next";
import { AdminBackofficeClient } from "@/components/AdminBackofficeClient";

export const metadata: Metadata = {
  title: "Back-Office Opérateur — CadeauBot",
  description:
    "File d'achats conciergerie, comptabilité interne et réconciliation Stripe de CadeauBot.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return <AdminBackofficeClient />;
}
