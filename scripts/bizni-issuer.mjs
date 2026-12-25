// Run on the seller's offline computer with Node.js 22+. Never ship the private key.
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [command,folder,installation,holder]=process.argv.slice(2);
if (!folder) throw Error("Pilih folder kunci di luar proyek.");
const secret=join(folder,"bizni-issuer.private.pem"),pub=join(folder,"bizni-issuer.public.txt");
if(command==="init"){
 const keys=generateKeyPairSync("ed25519");
 writeFileSync(secret,keys.privateKey.export({format:"pem",type:"pkcs8"}),{flag:"wx",mode:0o600});
 writeFileSync(pub,keys.publicKey.export({format:"der",type:"spki"}).toString("base64"),{flag:"wx"});
 console.log("Simpan kunci privat di komputer penerbit. Untuk build gunakan",pub);
}else if(command==="issue"&&/^[0-9a-f-]{36}$/.test(installation)&&holder?.trim()&&holder.length<=100){
 const payload=JSON.stringify({product:"bizni-desktop-lifetime-v1",installation,holder:holder.trim()});
 const signature=sign(null,Buffer.from(payload),readFileSync(secret)).toString("base64");
 const path=join(folder,installation+".bizni-license");
 writeFileSync(path,JSON.stringify({payload,signature}),{flag:"wx"});console.log(path);
}else throw Error("Gunakan init FOLDER atau issue FOLDER ID_INSTALASI NAMA_TOKO.");
