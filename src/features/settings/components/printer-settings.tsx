"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { checkBridge, getBridgeUrl, getPrintMode, setBridgeUrl, setPrintMode, type PrintMode } from "@/features/printing/print-service";

/** Per-device printer configuration (localStorage) — rendered client-side only. */
export function PrinterSettings() {
  const [bridgeUrl, setBridge] = useState(() => getBridgeUrl() ?? "");
  const [printMode, setMode] = useState<PrintMode>(() => getPrintMode());
  return (
    <Card>
      <CardHeader>
        <CardTitle>Printer di perangkat ini</CardTitle>
        <CardDescription>
          Disimpan per perangkat/browser. Cetak browser bekerja tanpa instalasi; ESC/POS langsung membutuhkan printing bridge (lihat docs/PRINTING.md).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field label="Mode cetak" htmlFor="pm">
          <NativeSelect id="pm" value={printMode} onChange={(ev) => setMode(ev.target.value as PrintMode)}>
            <option value="browser">Browser (dialog cetak)</option>
            <option value="bridge">ESC/POS via printing bridge</option>
          </NativeSelect>
        </Field>
        <Field label="Alamat printing bridge" htmlFor="bu" hint="Contoh: http://127.0.0.1:9632">
          <Input id="bu" value={bridgeUrl} onChange={(ev) => setBridge(ev.target.value)} placeholder="http://127.0.0.1:9632" />
        </Field>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              setBridgeUrl(bridgeUrl.trim() || null);
              setPrintMode(printMode);
              toast.success("Pengaturan printer perangkat disimpan");
            }}
          >
            Simpan
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              setBridgeUrl(bridgeUrl.trim() || null);
              if (await checkBridge()) toast.success("Bridge terhubung");
              else toast.error("Bridge tidak dapat dihubungi");
            }}
          >
            Tes koneksi
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
