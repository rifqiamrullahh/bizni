export {};

interface BizniAppVersion {
  version: string;
  platform: string;
}
interface BizniDatabaseStatus {
  ready: boolean;
  schemaVersion: number;
}

declare global {
  interface Window {
    bizni: {
      getVersion(): Promise<BizniAppVersion>;
      getDatabaseStatus(): Promise<BizniDatabaseStatus>;
    };
  }
}

const title = document.querySelector<HTMLElement>("#status-title");
const detail = document.querySelector<HTMLElement>("#status-detail");
const dot = document.querySelector<HTMLElement>("#status-dot");
const version = document.querySelector<HTMLElement>("#version");

async function renderStatus(): Promise<void> {
  try {
    const [appVersion, database] = await Promise.all([
      window.bizni.getVersion(),
      window.bizni.getDatabaseStatus(),
    ]);
    if (version) version.textContent = `Versi ${appVersion.version} · ${appVersion.platform}`;
    if (database.ready) {
      if (title) title.textContent = "Database lokal aktif";
      if (detail) detail.textContent = `SQLite siap · skema versi ${database.schemaVersion} · data tersimpan di perangkat ini.`;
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
