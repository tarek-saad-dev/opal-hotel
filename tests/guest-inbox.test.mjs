import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import ts from "typescript";
async function load(path){
 const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
}
const {parseGuestMessage}=await load("src/lib/guest-inbox-schema.ts");
const {saveGuestMessage,listGuestMessages,setGuestMessageStatus}=await load("src/lib/guest-inbox-store.ts");
const contact={locale:"en",name:"Fixture Guest",email:"guest@example.invalid",subject:"group_booking",message:"Please send group rates."};
test("validate only supported contact and review fields",()=>{
 assert.deepEqual(parseGuestMessage("contact",{...contact,admin:true}),{...contact,kind:"contact"});
 for(const patch of [{locale:"fr"},{email:"invalid"},{message:" "},{subject:"bad"},{name:"a".repeat(101)}])assert.equal(parseGuestMessage("contact",{...contact,...patch}),null);
 const review={locale:"ar",name:"ضيف",email:contact.email,rating:10,visitMonth:"2020-01",story:"إقامة رائعة",pros:"",cons:""};
 assert.equal(parseGuestMessage("review",review).rating,10);
 for(const patch of [{rating:0},{rating:11},{rating:"10"},{visitMonth:"2099-01"},{visitMonth:"2020-13"}])assert.equal(parseGuestMessage("review",{...review,...patch}),null);
});
test("persistent SQLite stores both types privately; status, search, duplicate and rate rules work",()=>{
 const root=mkdtempSync(join(tmpdir(),"opal-inbox-test-"));
 const oldRoot=process.env.OPAL_CMS_DATA_DIR,oldSecret=process.env.OPAL_CMS_SESSION_SECRET;
 process.env.OPAL_CMS_DATA_DIR=root;process.env.OPAL_CMS_SESSION_SECRET="fixture-secret-not-for-production-0123456789";
 try{
  const first=saveGuestMessage(parseGuestMessage("contact",contact),"fixture-ip");
  assert.equal(saveGuestMessage(parseGuestMessage("contact",contact),"fixture-ip").reference,first.reference);
  const review=parseGuestMessage("review",{locale:"en",name:"Second",email:contact.email,rating:8,visitMonth:"",story:"Nice stay",pros:"Pool",cons:""});
  const r=saveGuestMessage(review,"fixture-ip");
  assert.ok(r.reference);
  assert.equal(listGuestMessages("contact","new","group rates",0).entries[0].id,first.reference);
  assert.equal(listGuestMessages("review","all","",0).total,1);
  assert.equal(setGuestMessageStatus(first.reference,"resolved"),true);
  assert.equal(listGuestMessages("contact","new","",0).total,0);
  assert.equal(listGuestMessages("contact","resolved","",0).total,1);
  assert.equal(setGuestMessageStatus("missing","read"),false);
  for(let i=0;i<3;i++)assert.ok(saveGuestMessage(parseGuestMessage("contact",{...contact,message:"Other "+i}),"fixture-ip"));
  assert.equal(saveGuestMessage(parseGuestMessage("contact",{...contact,message:"Rate limited"}),"fixture-ip"),null);
  assert.equal(statSync(join(root,"private-inbox","guest-inbox.sqlite")).mode&0o777,0o600);
  assert.equal(statSync(join(root,"private-inbox")).mode&0o777,0o700);
 }finally{
  if(oldRoot===undefined)delete process.env.OPAL_CMS_DATA_DIR;else process.env.OPAL_CMS_DATA_DIR=oldRoot;
  if(oldSecret===undefined)delete process.env.OPAL_CMS_SESSION_SECRET;else process.env.OPAL_CMS_SESSION_SECRET=oldSecret;
  rmSync(root,{recursive:true,force:true});
 }
});
test("routes keep writes same-origin and owner reads authenticated",()=>{
 const pub=readFileSync(new URL("../src/app/api/guest-inbox/[kind]/route.ts",import.meta.url),"utf8");
 const admin=readFileSync(new URL("../src/app/api/admin/cms/inbox/route.ts",import.meta.url),"utf8");
 assert.match(pub,/validCmsMutationOrigin\(request\)/);
 assert.doesNotMatch(pub,/export async function GET/);
 assert.match(pub,/size>16384/);
 assert.match(pub,/reply\(201,saved\)/);
 assert.equal((admin.match(/await isCmsAuthenticated\(\)/g)||[]).length,2);
 assert.match(admin,/validCmsMutationOrigin\(request\)/);
 assert.doesNotMatch(admin,/export async function DELETE/);
});
