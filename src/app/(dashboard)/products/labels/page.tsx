import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePageContext } from "@/lib/auth/context";
import { LabelPrinter } from "@/features/barcode/label-printer";

export const metadata: Metadata = { title: "Cetak label barcode" };

export default async function LabelsPage() {
  await requirePageContext("products.view");
  return (
    <Suspense>
      <LabelPrinter />
    </Suspense>
  );
}
