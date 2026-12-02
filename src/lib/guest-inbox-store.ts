import {DatabaseSync} from "node:sqlite";
import {mkdirSync,lstatSync,chmodSync} from "node:fs";
import path from "node:path";
import {randomUUID,createHmac} from "node:crypto";
import type {GuestMessage,InboxEntry,InboxKind,InboxStatus} from "./guest-inbox-schema";
function dbPath(){
 const root=process.env.OPAL_CMS_DATA_DIR||(process.env.NODE_ENV==="production"?"/var/lib/opal-hotel-cms":path.join(process.cwd(),".cms-data"));
 const dir=path.join(root,"private-inbox");
 mkdirSync(dir,{recursive:true,mode:0o700});
 if(!lstatSync(dir).isDirectory()||lstatSync(dir).isSymbolicLink())throw Error("INVALID_INBOX_DIRECTORY");
 chmodSync(dir,0o700);
 return path.join(dir,"guest-inbox.sqlite");
}
function withDb<T>(fn:(db:DatabaseSync)=>T):T{
 const file=dbPath();
 try{const s=lstatSync(file);if(!s.isFile()||s.isSymbolicLink())throw Error("INVALID_INBOX_FILE");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
 const db=new DatabaseSync(file);
 try{
  chmodSync(file,0o600);
  db.exec("PRAGMA busy_timeout=1000; PRAGMA journal_mode=DELETE; PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('contact','review')), status TEXT NOT NULL CHECK(status IN ('new','read','resolved','archived')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, digest TEXT NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS inbox_list ON messages(kind, status, created_at DESC); CREATE INDEX IF NOT EXISTS inbox_recent ON messages(digest,created_at); CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);");
  return fn(db);
 }finally{db.close();}
}
export function saveGuestMessage(data:GuestMessage,ip:string):{reference:string}|null{
 const secret=process.env.OPAL_CMS_SESSION_SECRET;
 if(!secret||secret.length<40)throw Error("INBOX_NOT_CONFIGURED");
 const ipKey=createHmac("sha256",secret).update(ip.slice(0,80)).digest("hex");
 const digest=createHmac("sha256",secret).update(ipKey+"|"+JSON.stringify(data)).digest("hex");
 return withDb(db=>{
  db.exec("BEGIN IMMEDIATE");
  try{
   const now=Date.now(),created=new Date(now).toISOString();
   db.prepare("DELETE FROM limits WHERE expires <= ?").run(now);
   const existing=db.prepare("SELECT id FROM messages WHERE digest=? AND created_at>=? LIMIT 1").get(digest,new Date(now-120000).toISOString());
   if(existing){db.exec("COMMIT");return {reference:String(existing.id)};}
   const ipLimit=db.prepare("SELECT count FROM limits WHERE key=?").get(ipKey);
   const globalLimit=db.prepare("SELECT count FROM limits WHERE key='global'").get();
   if(Number(ipLimit?.count??0)>=5||Number(globalLimit?.count??0)>=100){db.exec("COMMIT");return null;}
   const bump=db.prepare("INSERT INTO limits(key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1");
   bump.run(ipKey,now+600000);bump.run("global",now+600000);
   const id=randomUUID();
   db.prepare("INSERT INTO messages(id,kind,status,created_at,updated_at,digest,payload) VALUES (?,?,'new',?,?,?,?)").run(id,data.kind,created,created,digest,JSON.stringify(data));
   db.exec("COMMIT");return {reference:id};
  }catch(e){db.exec("ROLLBACK");throw e;}
 });
}
export function listGuestMessages(kind:InboxKind,status:InboxStatus|"all",search:string,offset:number){
 return withDb(db=>{
  const where="kind=? AND (?='all' OR status=?) AND (?='' OR instr(lower(payload),lower(?))>0)";
  const args=[kind,status,status,search,search];
  const rows=db.prepare("SELECT id,status,created_at,updated_at,payload FROM messages WHERE "+where+" ORDER BY created_at DESC,id DESC LIMIT 25 OFFSET ?").all(...args,offset);
  const total=Number(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE "+where).get(...args)?.n??0);
  const counts=db.prepare("SELECT kind,status,COUNT(*) AS n FROM messages GROUP BY kind,status").all();
  const entries=rows.map(r=>({id:String(r.id),status:r.status as InboxStatus,createdAt:String(r.created_at),updatedAt:String(r.updated_at),data:JSON.parse(String(r.payload)) as GuestMessage} satisfies InboxEntry));
  return {entries,total,counts};
 });
}
export function setGuestMessageStatus(id:string,status:InboxStatus){
 return withDb(db=>Number(db.prepare("UPDATE messages SET status=?,updated_at=? WHERE id=?").run(status,new Date().toISOString(),id).changes)===1);
}
