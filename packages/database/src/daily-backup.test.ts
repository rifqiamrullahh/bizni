import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { DailyBackups } from "./daily-backup";
import { restoreDatabaseFile } from "./restore";

let dir: string, source: string, folder: string, live: DatabaseSync, service: DailyBackups;
const day = (d: number) => new Date(Date.UTC(2026, 11, d, 8));
function value(file: string) {
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    expect(copy.prepare("PRAGMA integrity_check").get()?.integrity_check).toBe("ok");
    return copy.prepare("SELECT n FROM stock").get()?.n;
  } finally { copy.close(); }
}
async function validate(file: string) { expect(value(file)).toBeTypeOf("number"); return 22; }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "bizni-auto-"));
  source = join(dir, "bizni.sqlite");
  folder = join(dir, "Backup");
  live = new DatabaseSync(source);
  live.exec("PRAGMA journal_mode=WAL; CREATE TABLE stock(n INTEGER); INSERT INTO stock VALUES(100)");
  service = new DailyBackups(folder,source,validate);
});
afterEach(async () => {
  if (live.isOpen) live.close();
  await rm(dir, {recursive:true,force:true});
});

it("persists opt-in, snapshots committed WAL only and rolls over at midnight WIB", async () => {
  await service.refresh("tick",day(1));
  expect((await service.status()).count).toBe(0);
  live.exec("BEGIN; UPDATE stock SET n=101");
  await service.refresh("enable",new Date("2026-12-01T16:59:59Z"));
  live.exec("COMMIT");
  expect(value(join(folder,"harian-2026-12-01.bizni-backup"))).toBe(100);
  const restarted = new DailyBackups(folder,source,validate);
  await restarted.refresh("tick",day(1));
  expect(value(join(folder,"harian-2026-12-01.bizni-backup"))).toBe(100);
  await restarted.refresh("tick",new Date("2026-12-01T17:00:00Z"));
  expect(value(join(folder,"harian-2026-12-02.bizni-backup"))).toBe(101);
  await restarted.refresh("disable");
  await service.refresh("tick",day(3));
  expect(await service.status()).toMatchObject({enabled:false,count:2,latest:"2026-12-02"});
});

it("retains seven daily copies, preserving safety and manual backups",async () => {
  await service.beforeRestore();
  await writeFile(join(folder,"manual.bizni-backup"),"keep");
  await service.refresh("enable",day(1));
  for (let i=2;i<=10;i++) await service.refresh("tick",day(i));
  expect(await service.status()).toMatchObject({count:7,safetyCount:1,latest:"2026-12-10"});
  expect(await readFile(join(folder,"manual.bizni-backup"),"utf8")).toBe("keep");
  expect(await readdir(folder)).not.toContain("harian-2026-12-03.bizni-backup");
});
it("does not publish or prune if validation fails and retries successfully",async () => {
  await service.refresh("enable",day(1));
  for (let i=2;i<=7;i++) await service.refresh("tick",day(i));
  const old = await readdir(folder);
  const broken = new DailyBackups(folder,source,async () => { throw Error("bad copy"); });
  await expect(broken.refresh("tick",day(8))).rejects.toThrow("bad copy");
  expect((await broken.status()).warning).toBeTruthy();
  expect(await readdir(folder)).toEqual(old);
  await service.refresh("tick",day(8));
  expect((await service.status()).latest).toBe("2026-12-08");
});
it("skips scheduled writes during restore and rejects overlapping manual work",async () => {
  await service.refresh("enable",day(1));
  await service.exclusive(async () => {
    await service.refresh("tick",day(2));
    await expect(service.refresh("disable")).rejects.toThrow("sedang berjalan");
  });
  expect((await service.status()).count).toBe(1);
});
it("recovers the prior stock from a real safety snapshot after restoring a daily copy",async () => {
  await service.refresh("enable",day(1));
  live.exec("UPDATE stock SET n=195");
  await service.beforeRestore();
  const restore = (path:string) => restoreDatabaseFile(path,source,{
    validate, closeDatabase:()=>live.close(), reopenDatabase:async()=>{ live=new DatabaseSync(source); },
  });
  await restore(join(folder,"harian-2026-12-01.bizni-backup"));
  expect(value(source)).toBe(100);
  const safety = (await readdir(folder)).find(n=>n.startsWith("sebelum-pemulihan-"))!;
  await restore(join(folder,safety));
  expect(value(source)).toBe(195);
});

it("warns on restart if today's backup is damaged and leaves the live database alone", async () => {
  await service.refresh("enable",day(1));
  await writeFile(join(folder,"harian-2026-12-01.bizni-backup"),"invalid");
  const restarted = new DailyBackups(folder,source,validate);
  await expect(restarted.refresh("tick",day(1))).rejects.toThrow();
  expect((await restarted.status()).warning).toBeTruthy();
  expect(value(source)).toBe(100);
});
