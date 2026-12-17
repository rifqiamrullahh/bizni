interface BizniAppStatus {
  version: string;
  database: "starting" | "ready" | "error";
  mode: "standalone-local";
}

declare global {
  interface Window {
    bizni: {
      getStatus(): Promise<BizniAppStatus>;
    };
  }
}

const title = document.querySelector<HTMLElement>("#status-title");
const detail = document.querySelector<HTMLElement>("#status-detail");
const dot = document.querySelector<HTMLElement>("#status-dot");
const version = document.querySelector<HTMLElement>("#version");

async function renderStatus(): Promise<void> {
  try {
    const status = await window.bizni.getStatus();
    if (version) version.textContent = `Versi ${status.version} · Mode lokal/offline`;
    if (status.database === "ready") {
      if (title) title.textContent = "Database lokal aktif";
      if (detail) detail.textContent = "SQLite berhasil dibuka dan seluruh migrasi telah diperiksa.";
      dot?.classList.add("ready");
    } else {
      if (title) title.textContent = "Database belum siap";
      if (detail) detail.textContent = "Periksa log aplikasi sebelum melanjutkan.";
      dot?.classList.add("error");
    }
  } catch {
    if (title) title.textContent = "Tidak dapat membaca status aplikasi";
    if (detail) detail.textContent = "Jembatan komunikasi aplikasi gagal diinisialisasi.";
    dot?.classList.add("error");
  }
}

void renderStatus();