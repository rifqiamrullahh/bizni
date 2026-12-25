import { createPublicKey, verify } from "node:crypto";
export interface LicenseStatus { installation:string; holder:string|null; commercial:boolean }
export function licenseHolder(raw:string,installation:string,issuer:string) {
 const file=JSON.parse(raw);
 if(!issuer||typeof file.payload!=="string"||typeof file.signature!=="string")throw Error("Format lisensi salah.");
 const key=createPublicKey({key:Buffer.from(issuer,"base64"),format:"der",type:"spki"});
 if(key.asymmetricKeyType!=="ed25519"||!verify(null,Buffer.from(file.payload),key,Buffer.from(file.signature,"base64")))throw Error("Tanda tangan lisensi tidak valid.");
 const data=JSON.parse(file.payload);
 if(data.product!=="bizni-desktop-lifetime-v1"||data.installation!==installation||typeof data.holder!=="string"||!data.holder.trim()||data.holder.length>100)
  throw Error("Lisensi tidak sesuai dengan instalasi ini.");
 return data.holder as string;
}
