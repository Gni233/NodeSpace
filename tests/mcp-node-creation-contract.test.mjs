import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {nodeCreationTools,decodeNodeCreation,NodeCreationInputError} from '../mcp-server/node-creation-contract.js';

const server = fileURLToPath(new URL('../mcp-server/server.js',import.meta.url));
const rpc = (id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const call=(id,name,args)=>rpc(id,'tools/call',{name,arguments:args});
async function root(t){
  const dir=await mkdtemp(join(tmpdir(),'nodespace-node-command-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
function invoke(dir,requests){
  const run=spawnSync(process.execPath,[server,'--dir',dir],{input:requests.map(r=>JSON.stringify(r)).join('\n')+'\n',encoding:'utf8',timeout:15000,maxBuffer:2**20});
  assert.equal(run.status,0,run.stderr);
  return new Map(run.stdout.trim().split('\n').map(line=>{const r=JSON.parse(line);return [r.id,r];}));
}
const result=(responses,id)=>responses.get(id).result;
const value=(responses,id)=>JSON.parse(result(responses,id).content[0].text);

test('same field vocabulary drives advertised tools and validation; mode default stays explicit',()=>{
  const [single,batch]=nodeCreationTools;
  assert.deepEqual(Object.keys(single.inputSchema.properties).filter(k=>k!=='graph'),Object.keys(batch.inputSchema.properties.nodes.items.properties));
  const a=decodeNodeCreation({graph:'A',label:'same',headingLevel:3},'single').nodes[0];
  const b=decodeNodeCreation({graph:'A',nodes:[{label:'same',headingLevel:3}]},'batch').nodes[0];
  assert.equal(a.collapsed,false); assert.equal(b.collapsed,true);
  assert.throws(()=>decodeNodeCreation({graph:'A',nodes:[{label:'x'},{label:'y',tags:[1]}]},'batch'),NodeCreationInputError);
});

test('real MCP commands share creation semantics without silently changing legacy collapse defaults',async t=>{
  const dir=await root(t);
  const replies=invoke(dir,[
    rpc(1,'initialize'),
    rpc(2,'tools/list'),
    call(3,'create_node',{graph:'Review',label:'single',headingLevel:3,x:12,y:34,fixed:true,color:'',hyperlink:'https://example.test/one'}),
    call(4,'create_nodes_batch',{graph:'Review',nodes:[
      {label:'batch',headingLevel:3,x:12,y:34,fixed:true,color:'#000000',hyperlink:'https://example.test/two'},
      {label:'override',headingLevel:99,collapsed:false},
    ]}),
  ]);
  const metadata=JSON.parse(await readFile(new URL('../mcp-server/package.json',import.meta.url),'utf8'));
  assert.deepEqual(result(replies,1).serverInfo,{name:metadata.name,version:metadata.version});
  const tools=result(replies,2).tools;
  assert.equal(tools.length,30);
  for(const expected of nodeCreationTools) assert.deepEqual(tools.find(x=>x.name===expected.name),expected);
  const one=value(replies,3).created;
  const [two,override]=value(replies,4).created;
  assert.equal(one.collapsed,false); assert.equal(two.collapsed,true); assert.equal(override.collapsed,false);
  assert.equal(override.headingLevel,6);
  assert.deepEqual([one.fx,one.fy,two.fx,two.fy],[12,34,12,34]);
  assert.equal(two.hyperlink,'https://example.test/two');
  assert.equal(two.colorMode,'custom');
  assert.equal(one.colorMode,undefined);
  const graph=JSON.parse(await readFile(join(dir,'Review.json'),'utf8'));
  assert.deepEqual(graph.nodes.map(n=>n.id),[one.id,two.id,override.id]);
  assert.equal(new Set(graph.nodes.map(n=>n.createdOrder)).size,3);
});

test('invalid single or batch reports machine-readable error without touching graph contents or history',async t=>{
  const dir=await root(t), path=join(dir,'Review.json');
  const original=JSON.stringify({nodes:[{id:'keep',label:'Keep',createdOrder:0}],edges:[],groups:[],settings:{}});
  await writeFile(path,original);
  const replies=invoke(dir,[
    call(1,'create_node',{graph:'Review',label:9}),
    call(2,'create_nodes_batch',{graph:'Review',nodes:[{label:'would be valid'},{label:'bad',fixed:'true'}]}),
    call(3,'create_nodes_batch',{graph:'New',nodes:[{label:'valid first'},{label:'bad',tags:[null]}]}),
    call(4,'undo',{graph:'Review'}),
    call(5,'_createNode',{label:'removed helper'}),
    call(6,'_filterNodes',{}),
    call(7,'toString',{}),
  ]);
  for(const id of [1,2,3]){
    assert.equal(result(replies,id).isError,true);
    assert.equal(value(replies,id).code,'INVALID_ARGUMENT');
  }
  assert.equal(value(replies,2).field,'nodes[1].fixed');
  assert.ok(value(replies,4).error);
  for (const id of [5,6,7]) assert.equal(replies.get(id).error.code,-32601);
  assert.equal(await readFile(path,'utf8'),original);
  assert.deepEqual(await readdir(dir),['Review.json']);
});
