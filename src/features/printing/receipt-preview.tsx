import { cn } from "@/lib/utils/cn";
import { buildReceiptLines, CHARS_PER_LINE, type ReceiptData, type ReceiptTemplate } from "./receipt";

/**
 * Renders the exact same line layout used for ESC/POS, so the preview
 * matches what the thermal printer produces.
 */
export function ReceiptPreview({ data, template, logoUrl, className }: { data: ReceiptData; template: ReceiptTemplate; logoUrl?: string | null; className?: string }) {
  const lines = buildReceiptLines(data, template);
  const width = CHARS_PER_LINE[template.paperWidth];
  return (
    <div className={cn("mx-auto bg-white font-mono text-black", template.paperWidth === "80" ? "receipt-80" : "receipt-58", className)}>
      {template.showLogo && logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="mx-auto mb-1 max-h-14 object-contain grayscale" />
      ) : null}
      {lines.map((line, i) => {
        if (line.kind === "feed") return <div key={i} className="h-4" />;
        if (line.kind === "divider") return <div key={i} className="overflow-hidden whitespace-pre leading-tight">{line.char.repeat(width)}</div>;
        return (
          <div
            key={i}
            className={cn(
              "whitespace-pre leading-tight",
              line.align === "center" && "text-center",
              line.align === "right" && "text-right",
              line.bold && "font-bold",
              line.size === "double" && "text-[1.5em]",
            )}
          >
            {line.text}
          </div>
        );
      })}
    </div>
  );
}
