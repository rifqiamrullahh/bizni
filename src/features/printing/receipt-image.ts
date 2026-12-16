import { buildReceiptLines, CHARS_PER_LINE, type ReceiptData, type ReceiptTemplate } from "./receipt";

async function loadLogo(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Gagal membuat gambar nota."));
    }, "image/png");
  });
}

/** Render the receipt to a PNG and open the device's native share sheet. */
export async function shareReceiptImage(
  data: ReceiptData,
  template: ReceiptTemplate,
  logoUrl?: string | null,
): Promise<"shared" | "downloaded"> {
  const width = template.paperWidth === "80" ? 576 : 384;
  const padding = 18;
  const baseFont = 14;
  const lineHeight = 19;
  const lines = buildReceiptLines(data, template);
  const logo = template.showLogo && logoUrl ? await loadLogo(logoUrl) : null;
  const logoHeight = logo ? Math.min(64, (logo.height / logo.width) * (width - padding * 2)) + 10 : 0;
  const contentHeight = lines.reduce((height, line) => {
    if (line.kind === "feed") return height + line.lines * 5;
    if (line.kind === "divider") return height + lineHeight;
    return height + (line.size === "double" ? 30 : lineHeight);
  }, 0);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.ceil(padding * 2 + logoHeight + contentHeight);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Browser tidak mendukung pembuatan gambar nota.");

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#111111";
  context.textBaseline = "top";
  let y = padding;

  if (logo) {
    const maxWidth = width - padding * 2;
    const scale = Math.min(maxWidth / logo.width, 64 / logo.height);
    const imageWidth = logo.width * scale;
    const imageHeight = logo.height * scale;
    context.drawImage(logo, (width - imageWidth) / 2, y, imageWidth, imageHeight);
    y += imageHeight + 10;
  }

  for (const line of lines) {
    if (line.kind === "feed") {
      y += line.lines * 5;
      continue;
    }
    if (line.kind === "divider") {
      context.font = `${baseFont}px "Courier New", monospace`;
      context.textAlign = "left";
      context.fillText(line.char.repeat(CHARS_PER_LINE[template.paperWidth]), padding, y);
      y += lineHeight;
      continue;
    }
    const fontSize = line.size === "double" ? 21 : baseFont;
    context.font = `${line.bold ? "700" : "400"} ${fontSize}px "Courier New", monospace`;
    context.textAlign = line.align;
    const x = line.align === "left" ? padding : line.align === "right" ? width - padding : width / 2;
    context.fillText(line.text, x, y, width - padding * 2);
    y += line.size === "double" ? 30 : lineHeight;
  }

  const blob = await canvasBlob(canvas);
  const safeInvoice = data.invoiceNumber.replace(/[^a-zA-Z0-9-_]/g, "-");
  const file = new File([blob], `nota-${safeInvoice}.png`, { type: "image/png" });

  if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: `Nota ${data.invoiceNumber}` });
    return "shared";
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
  return "downloaded";
}
