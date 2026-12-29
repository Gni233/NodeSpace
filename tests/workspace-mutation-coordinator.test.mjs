import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const read = name => readFile(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const { WorkspaceMutationCoordinator } = await import('data:text/javascript;base64,'+Buffer.from(compile(await read('workspace-mutation-coordinator'))).toString('base64'));
const deferred = () => { let resolve; const promise = new Promise(done => resolve = done); return {promise,resolve}; };

test('leases pin the exact adapter and scope, release once, and never revive after release', async () => {
  let adapter = {}, scope = 'old', paused = false, captured;
  const coordinator = new WorkspaceMutationCoordinator(() => ({adapter,scope,paused}));
  const gate = deferred();
  const original = adapter;
  const pending = coordinator.run(async lease => { captured = lease; await gate.promise; return 'done'; });
  assert.equal(coordinator.pending,1);
  assert.equal(captured.adapter,original);
  assert.equal(captured.isCurrent(),true);
  assert.equal(coordinator.tryBeginSwitch(),null);
  adapter={}; assert.equal(captured.isCurrent(),false);
  adapter=original; assert.equal(captured.isCurrent(),false); // an observed invalidation is permanent
  scope='different'; assert.equal(captured.isCurrent(),false);
  scope='old'; paused=true; assert.equal(captured.isCurrent(),false);
  paused=false;
  gate.resolve(); assert.equal(await pending,'done');
  assert.equal(captured.isCurrent(),false);
  const end = coordinator.tryBeginSwitch(); assert.ok(end); assert.equal(coordinator.switching,true);
  assert.equal(coordinator.tryBeginSwitch(),null);
  let called = false;
  await assert.rejects(coordinator.run(async()=>{called=true;}), /资料库正在切换/);
  assert.equal(called,false);
  end(); end(); assert.equal(coordinator.switching,false);
  assert.equal(captured.isCurrent(),false);
  await assert.rejects(coordinator.run(async()=>{throw Error('disk failure')}));
  assert.equal(coordinator.pending,0);
  paused=true; assert.equal(coordinator.tryBeginSwitch(),null);
  await assert.rejects(coordinator.run(async()=>{called=true;}), /资料库正在切换/);
  assert.equal(called,false);
});

// Exercise the real closed-file delete function with a deliberately pending adapter;
// no filesystem or Android device is touched.
const main = ts.createSourceFile('main.ts',await read('main'),ts.ScriptTarget.ESNext,true);
const names = new Set(['deleteSpaceFile','saveBeforeWorkspaceSwitch']);
const declarations=[];
function visit(node) {
  if(ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>names.has(d.name.getText(main)))) declarations.push(node.getText(main));
  ts.forEachChild(node,visit);
}
visit(main); assert.equal(declarations.length,names.size);
const readHandlers = new Function('context','with(context){'+compile(declarations.join('\n'))+'\nreturn {deleteSpaceFile,saveBeforeWorkspaceSwitch}}');
function fixture() {
  const gate=deferred(), started=deferred(), events=[];
  const noop=()=>{};
  const context={
    adapter:{deleteFile:async()=>{started.resolve();return await gate.promise;}},
    mountedStorageScope:'saf:old',mountWritesPaused:false,blockForTextDraft:()=>false,
    runtimeRegistry:{get:()=>null,delete:()=>events.push('runtime')},
    markdownSourceEditor:null,hasActiveTextDraft:()=>false,flushAllGraphs:async()=>true,showToast:noop,
    removeOpenFile:async()=>{events.push('tab')},graphRecovery:()=>({delete:()=>events.push('recovery')}),
    readingRouteMemory:{remove:noop},moveReadingRouteSessions:noop,
    graphDraftStore:{remove:async(scope)=>events.push('draft:'+scope)},
    graphPrintStore:{remove:async(scope)=>events.push('print:'+scope)},
    syncSpaceNavigation:noop,persistTabs:noop,refreshFileTree:async()=>{},
  };
  const coordinator=context.workspaceMutations=new WorkspaceMutationCoordinator(()=>({
    adapter:context.adapter,scope:context.mountedStorageScope,paused:context.mountWritesPaused,
  }));
  return {context,coordinator,gate,started,events,...readHandlers(context)};
}
test('pending closed-file delete prevents a workspace switch through metadata completion', async () => {
  const f=fixture();
  const result=f.deleteSpaceFile('closed.json');
  await f.started.promise;
  assert.equal(f.coordinator.pending,1);
  assert.equal(await f.saveBeforeWorkspaceSwitch(),false);
  assert.equal(f.coordinator.tryBeginSwitch(),null);
  f.gate.resolve({ok:true,value:true});
  assert.equal(await result,true);
  assert.deepEqual(f.events,['tab','runtime','recovery','draft:saf:old','print:saf:old']);
  assert.equal(f.coordinator.pending,0);
  const end=f.coordinator.tryBeginSwitch();assert.ok(end);end();
});
test('delete failure or externally invalidated workspace never clears recovery metadata',async()=>{
  const f=fixture();
  const result=f.deleteSpaceFile('closed.json');await f.started.promise;
  f.gate.resolve({ok:false,error:'locked'});assert.equal(await result,false);
  assert.deepEqual(f.events,[]);assert.equal(f.coordinator.pending,0);
  const changed=fixture(), pending=changed.deleteSpaceFile('closed.json');await changed.started.promise;
  changed.context.mountedStorageScope='saf:new';
  changed.gate.resolve({ok:true,value:true});assert.equal(await pending,false);
  assert.deepEqual(changed.events,[]);assert.equal(changed.coordinator.pending,0);
});
