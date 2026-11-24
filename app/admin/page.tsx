import type { Metadata } from "next";
import { AdminBackofficeClient } from "@/components/AdminBackofficeClient";

export const metadata: Metadata = {
  title: "Back-Office Analytics — CadeauBot",
  description:
    "Revenus des Pass Premium (Radar Prix IA, Pack Fête, Pack Complet), clics affiliés et audit des notifications CadeauBot.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return <AdminBackofficeClient />;
}
