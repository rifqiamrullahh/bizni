import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {expect,it} from "vitest";
import {licenseHolder} from "./offline-license";
it("issues a perpetual license offline and rejects a different installation or modified holder",()=>{
 const folder=mkdtempSync(join(tmpdir(),"bizni-issuer-"));
 try{
  const id=randomUUID();
  const issue=(...args:string[])=>execFileSync(process.execPath,["scripts/bizni-issuer.mjs",...args]);
  issue("init",folder);issue("issue",folder,id,"Toko Satu");
  const pub=readFileSync(join(folder,"bizni-issuer.public.txt"),"utf8");
  const license=readFileSync(join(folder,id+".bizni-license"),"utf8");
  expect(licenseHolder(license,id,pub)).toBe("Toko Satu");
  expect(()=>licenseHolder(license,randomUUID(),pub)).toThrow();
  expect(()=>licenseHolder(license.replace("Toko Satu","Toko Dua"),id,pub)).toThrow();
  expect(()=>licenseHolder(license,id,"")).toThrow();
 }finally{rmSync(folder,{recursive:true,force:true});}
});
