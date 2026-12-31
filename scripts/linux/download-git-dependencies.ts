import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runSubprocess } from "../../src/config/async-subprocess.js";

const names=["git","git-man","liberror-perl"];
interface GitDeb { package:string;version:string;architecture:string;filename:string;sha256:string;size:number }
export function parseAptGitMetadata(text:string):GitDeb[] {
  const packages=text.trim().split(/\r?\n\r?\n/).map(stanza=>{
    const fields=new Map(stanza.split(/\r?\n/).flatMap(line=>{const match=/^([A-Za-z0-9-]+): (.+)$/.exec(line);return match?[[match[1]!,match[2]!] as const]:[];}));
    return {package:fields.get("Package")??"",version:fields.get("Version")??"",architecture:fields.get("Architecture")??"",filename:fields.get("Filename")??"",sha256:fields.get("SHA256")??"",size:Number(fields.get("Size"))};
  });
  if(packages.length!==3||new Set(packages.map(item=>item.package)).size!==3)throw Error("GIT_METADATA_PACKAGE_SET");
  for(const item of packages)validateGitDeb(item);
  return packages;
}
function validateGitDeb(item:GitDeb):void {
  if(!names.includes(item.package)||!/^[0-9][A-Za-z0-9.+:~_-]{0,100}$/.test(item.version)||!/^[a-f0-9]{64}$/.test(item.sha256)||!Number.isSafeInteger(item.size)||item.size<=0||item.size>20*1024*1024)throw Error("GIT_METADATA_INVALID");
  const expectedArchitecture=item.package==="git"?"amd64":"all";
  const expectedBasename=`${item.package}_${item.version.replace(/^\d+:/,"")}_${expectedArchitecture}.deb`;
  if(item.architecture!==expectedArchitecture||!/^pool\/main\/[A-Za-z0-9+._/-]+$/.test(item.filename)||item.filename.split("/").includes("..")||path.posix.basename(item.filename)!==expectedBasename)throw Error("GIT_METADATA_UNSAFE_FILENAME");
}
async function downloadDeb(item:GitDeb,output:string,fetcher:typeof fetch):Promise<void> {
  const url=new URL(item.filename,"https://deb.debian.org/debian/");
  if(url.origin!=="https://deb.debian.org"||!url.pathname.startsWith("/debian/pool/main/")||url.search||url.hash)throw Error("GIT_UNSAFE_URL");
  const response=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(60_000)});
  if(!response.ok||!response.body)throw Error(`GIT_DOWNLOAD_FAILED:${item.package}:${response.status}`);
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let length=0;
  while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>item.size){await reader.cancel();throw Error("GIT_DOWNLOAD_TOO_LARGE");}chunks.push(part.value);}
  const bytes=Buffer.concat(chunks);
  if(bytes.length!==item.size||createHash("sha256").update(bytes).digest("hex")!==item.sha256)throw Error(`GIT_SHA256_MISMATCH:${item.package}`);
  await writeFile(path.join(output,path.posix.basename(item.filename)),bytes,{flag:"wx"});
}
export async function downloadGitDebs(packages:GitDeb[],outputRoot:string,fetcher:typeof fetch=fetch) {
  if(packages.length!==3||new Set(packages.map(item=>item.package)).size!==3)throw Error("GIT_METADATA_PACKAGE_SET");
  for(const item of packages)validateGitDeb(item);
  const output=path.join(path.resolve(outputRoot),randomUUID());await mkdir(output,{recursive:true});
  const settled=await Promise.allSettled(packages.map(item=>downloadDeb(item,output,fetcher)));
  const errors=settled.flatMap(result=>result.status==="rejected"?[String(result.reason)]:[]);
  const receipt={status:errors.length?"FAIL":"PASS",output,packages,errors};
  await writeFile(path.join(output,"download-receipt.json"),JSON.stringify(receipt,null,2)+"\n",{flag:"wx"});
  return receipt;
}
function setArgument(options:{distro?:string;output?:string},flag:string|undefined,value:string|undefined):void {
  if(!value)throw Error("GIT_ARGUMENT_VALUE_REQUIRED");
  if(flag==='--wsl'){if(options.distro||!/^[A-Za-z0-9._-]{1,64}$/.test(value))throw Error("GIT_WSL_DISTRO_INVALID");options.distro=value;return;}
  if(flag==='--output'){if(options.output)throw Error("GIT_DUPLICATE_OUTPUT");options.output=value;return;}
  throw Error("Использование: download-git-dependencies.ts [--wsl distro] --output directory");
}
async function main():Promise<void> {
  const args=process.argv.slice(2),options:{distro?:string;output?:string}={};
  for(let index=0;index<args.length;index+=2)setArgument(options,args[index],args[index+1]);
  const {distro,output}=options;if(!output)throw Error("GIT_OUTPUT_REQUIRED");
  const command=distro?"wsl.exe":"apt-cache",metadataArgs=["--no-all-versions","show",...names];
  const metadata=await runSubprocess(command,distro?["--distribution",distro,"--exec","apt-cache",...metadataArgs]:metadataArgs,{maxOutputBytes:1024*1024});
  if(metadata.code!==0||metadata.truncated||metadata.signal)throw Error("GIT_METADATA_FAILED");
  const receipt=await downloadGitDebs(parseAptGitMetadata(metadata.stdout),output);console.log(JSON.stringify(receipt,null,2));process.exitCode=receipt.status==="PASS"?0:1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await main();
