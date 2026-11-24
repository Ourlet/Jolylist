import { Suspense } from "react";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
import { ParentListDetailClient } from "@/components/ParentListDetailClient";

async function ParentListDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  return <ParentListDetailClient listId={id} />;
}

export default function DashboardListDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-5xl items-center justify-center px-4 py-20 text-sm text-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-forest" />
          Chargement de la liste...
        </div>
      }
    >
      <ParentListDetailLoader params={params} />
    </Suspense>
  );
}
