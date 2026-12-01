'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
// Direct CurrentUser DPAPI keeps the access vault readable by both Electron
// applications under this Windows login. Electron safeStorage may use a
// different encryption key for each application's Local State profile.
const ENTROPY=Buffer.from('FormaAccess-v1','utf8');
const POSIX_MAGIC=Buffer.from('FRMV1','ascii');
function posixVaultDir(){
 const base=process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config');
 return path.join(base,'FormaAccess');
}
function readMachineSecret(){
 for(const candidate of ['/etc/machine-id','/var/lib/dbus/machine-id']){
  try{
   const v=fs.readFileSync(candidate,'utf8').trim();
   if(v)return v;
  }catch{}
 }
 return `${os.hostname()}:${os.platform()}:${os.arch()}`;
}
function posixKey(){
 const dir=posixVaultDir();
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const saltPath=path.join(dir,'.vault-salt');
 let salt;
 try{
  salt=fs.readFileSync(saltPath);
  if(salt.length<32)throw Error('short salt');
 }catch{
  salt=crypto.randomBytes(32);
  fs.writeFileSync(saltPath,salt,{mode:0o600});
 }
 try{fs.chmodSync(saltPath,0o600)}catch{}
 const uid=typeof process.getuid==='function'?String(process.getuid()):String((os.userInfo&&os.userInfo().uid)||0);
 const ikm=Buffer.concat([ENTROPY,Buffer.from(`:${readMachineSecret()}:${uid}:${os.homedir()}`,'utf8')]);
 return crypto.scryptSync(ikm,salt,32,{N:16384,r:8,p:1});
}
function posixEncrypt(plain){
 const iv=crypto.randomBytes(12);
 const cipher=crypto.createCipheriv('aes-256-gcm',posixKey(),iv);
 cipher.setAAD(ENTROPY);
 const enc=Buffer.concat([cipher.update(plain),cipher.final()]);
 const tag=cipher.getAuthTag();
 return Buffer.concat([POSIX_MAGIC,iv,tag,enc]);
}
function posixDecrypt(blob){
 const buf=Buffer.from(blob);
 if(buf.length<POSIX_MAGIC.length+12+16)throw Error('Invalid encrypted vault payload.');
 if(!buf.subarray(0,POSIX_MAGIC.length).equals(POSIX_MAGIC))throw Error('Unsupported encrypted vault header.');
 const ivStart=POSIX_MAGIC.length;
 const tagStart=ivStart+12;
 const encStart=tagStart+16;
 const decipher=crypto.createDecipheriv('aes-256-gcm',posixKey(),buf.subarray(ivStart,tagStart));
 decipher.setAAD(ENTROPY);
 decipher.setAuthTag(buf.subarray(tagStart,encStart));
 return Buffer.concat([decipher.update(buf.subarray(encStart)),decipher.final()]);
}
// FCH1 envelope: 'FCH1' + HMAC-SHA256(deriveMachineKey('fc-vault-mac-v1'), iv+tag+enc) + iv + tag + enc.
// Adds tamper integrity on top of the confidentiality-only DPAPI/FRMV1 layers; legacy
// FRMV1 (POSIX) and raw DPAPI (Windows) blobs stay readable and are rewritten as FCH1
// on the next write. MAC is verified with crypto.timingSafeEqual BEFORE decrypting.
const FCH1_MAGIC=Buffer.from('FCH1','ascii');
function deriveMachineKey(purpose){
 const uid=typeof process.getuid==='function'?String(process.getuid()):String((os.userInfo&&os.userInfo().uid)||0);
 const ikm=Buffer.concat([ENTROPY,Buffer.from(`:${readMachineSecret()}:${uid}:${os.homedir()}:${purpose}`,'utf8')]);
 return crypto.scryptSync(ikm,purpose,32,{N:16384,r:8,p:1});
}
function fcBodyKey(){
 return process.platform==='win32'?deriveMachineKey('fc-vault-key-v1'):posixKey();
}
function fch1Body(plain,bodyKey){
 const iv=crypto.randomBytes(12);
 const cipher=crypto.createCipheriv('aes-256-gcm',bodyKey,iv);
 cipher.setAAD(ENTROPY);
 const enc=Buffer.concat([cipher.update(plain),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),enc]);
}
function fch1Seal(plain,bodyKey){
 const body=fch1Body(plain,bodyKey);
 return Buffer.concat([FCH1_MAGIC,crypto.createHmac('sha256',deriveMachineKey('fc-vault-mac-v1')).update(body).digest(),body]);
}
function isFch1(blob){
 return Buffer.isBuffer(blob)&&blob.length>=FCH1_MAGIC.length+32+12+16&&blob.subarray(0,FCH1_MAGIC.length).equals(FCH1_MAGIC);
}
function fch1Open(blob,bodyKey){
 const mac=blob.subarray(FCH1_MAGIC.length,FCH1_MAGIC.length+32);
 const body=blob.subarray(FCH1_MAGIC.length+32);
 const want=crypto.createHmac('sha256',deriveMachineKey('fc-vault-mac-v1')).update(body).digest();
 if(!crypto.timingSafeEqual(mac,want))throw Error('Vault integrity check failed.');
 const decipher=crypto.createDecipheriv('aes-256-gcm',bodyKey,body.subarray(0,12));
 decipher.setAAD(ENTROPY);
 decipher.setAuthTag(body.subarray(12,28));
 return Buffer.concat([decipher.update(body.subarray(28)),decipher.final()]);
}
function dpapi(value,decrypt){
 if(process.platform!=='win32')return Promise.reject(Error('Encrypted storage is unavailable on this platform.'));
 const command="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());$e=[Text.Encoding]::UTF8.GetBytes('FormaAccess-v1');$r=[Security.Cryptography.ProtectedData]::"+(decrypt?'Unprotect':'Protect')+"($b,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Out.Write([Convert]::ToBase64String($r))";
 return new Promise((resolve,reject)=>{
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const child=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='',failed=false;
  const timer=setTimeout(()=>{failed=true;child.kill();reject(Error('Windows credential encryption timed out.'))},15000);
  child.stdout.on('data',b=>{output+=b.toString();if(output.length>20000){failed=true;child.kill();reject(Error('Unexpected credential response.'))}});
  child.stderr.on('data',()=>{});
  child.on('error',()=>{clearTimeout(timer);reject(Error('Windows credential encryption could not start.'))});
  child.on('close',code=>{clearTimeout(timer);if(failed)return;if(code!==0)return reject(Error('Windows credential encryption failed.'));try{resolve(Buffer.from(output.trim(),'base64'))}catch{reject(Error('Invalid credential response.'))}});
  child.stdin.on('error',()=>{});child.stdin.end(Buffer.from(value).toString('base64'));
 });
}
async function encryptString(value){
 const plain=Buffer.from(value,'utf8');
 if(process.platform==='win32')return dpapi(fch1Seal(plain,fcBodyKey()),false);
 if(process.platform==='linux'||process.platform==='darwin')return fch1Seal(plain,fcBodyKey());
 throw Error('Encrypted storage is unavailable on this platform.');
}
async function decryptString(value){
 try{
  if(process.platform==='win32'){
   let blob=null;
   try{
    blob=await dpapi(value,true);
   }catch{
    const raw=Buffer.from(value);
    if(isFch1(raw))blob=raw;
   }
   if(!blob)return null;
   if(isFch1(blob))return fch1Open(blob,fcBodyKey()).toString('utf8');
   return blob.toString('utf8');
  }
  if(process.platform==='linux'||process.platform==='darwin'){
   const raw=Buffer.from(value);
   if(isFch1(raw))return fch1Open(raw,fcBodyKey()).toString('utf8');
   return posixDecrypt(raw).toString('utf8');
  }
  return null;
 }catch{
  return null;
 }
}
module.exports={isEncryptionAvailable:()=>process.platform==='win32'||process.platform==='linux'||process.platform==='darwin',encryptString,decryptString};
