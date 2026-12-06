import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rename,unlink,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createPublishedSnapshotReader} from "../src/lib/published-snapshot-cache.ts";

test("published snapshot skips repeated decode, detects atomic replacements and never serves removed or invalid files",async()=>{
 const root=await mkdtemp(join(tmpdir(),"opal-snapshot-test-"));
 try{
  let decodes=0;
  const read=createPublishedSnapshotReader(text=>{decodes++;const value=JSON.parse(text);if(typeof value.approved!=="boolean")throw Error("Invalid snapshot");return value;});
  const file=join(root,"published.json"),next=join(root,"replacement.json");
  assert.equal(await read(file),null);
  await writeFile(file,JSON.stringify({approved:true}));
  assert.equal((await read(file)).approved,true);
  assert.equal((await read(file)).approved,true);
  assert.equal(decodes,1);
  await writeFile(next,JSON.stringify({approved:false}));
  await rename(next,file);
  assert.equal((await read(file)).approved,false);
  assert.equal(decodes,2);
  await writeFile(next,"invalid json");
  await rename(next,file);
  await assert.rejects(read(file),SyntaxError);
  await assert.rejects(read(file),SyntaxError);
  await unlink(file);
  assert.equal(await read(file),null);
  await writeFile(file,JSON.stringify({approved:true}));
  assert.equal((await read(file)).approved,true);
 }finally{await rm(root,{recursive:true,force:true});}
});

test("snapshot cache stays single-slot and does not retain oversized files",async()=>{
 const root=await mkdtemp(join(tmpdir(),"opal-snapshot-limit-"));
 try{
  let decodes=0;
  const read=createPublishedSnapshotReader(text=>{decodes++;return text.length;});
  const first=join(root,"first.json"),second=join(root,"second.json");
  await writeFile(first,"first");await writeFile(second,"second");
  assert.equal(await read(first),5);
  assert.equal(await read(second),6);
  assert.equal(await read(first),5);
  assert.equal(decodes,3);
  await writeFile(first,"x".repeat(1024*1024+1));
  assert.equal(await read(first),1024*1024+1);
  assert.equal(await read(first),1024*1024+1);
  assert.equal(decodes,5);
 }finally{await rm(root,{recursive:true,force:true});}
});
