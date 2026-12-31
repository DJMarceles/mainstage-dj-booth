import test from 'node:test';
import assert from 'node:assert/strict';
import {firstTrackStep,nextSignal} from '../src/first-track-assistant.js';
const baseline = {"running":true,"fresh":true,"loading":false,"loaded":true,"playing":true,"level":0.2,"route":"master","otherPlaying":false,"channelPeak":0.03,"masterPeak":0.02};
for (const [name,patch,expected] of [["blocked",{"running":false},"resume"],["stale",{"fresh":false},"connect"],["loading",{"loaded":false,"loading":true},"loading"],["choose after failure",{"loaded":false},"choose"],["play",{"playing":false},"play"],["volume closed",{"level":0},"volume"],["phones only",{"route":"phones"},"route"],["other deck",{"otherPlaying":true},"solo"],["silent master",{"masterPeak":0},"noSignal"],["silent channel",{"channelPeak":0},"noSignal"],["master",{},"signal"],["split",{"route":"split"},"signal"],["quad",{"route":"quad"},"signal"]]) test(name,()=>assert.equal(firstTrackStep({...baseline,...patch}),expected));
test('invalid peak',()=>assert.equal(firstTrackStep({...baseline,masterPeak:NaN}),'noSignal'));
test('signal duration, fresh snapshots, reset on silence, deck change, or stale data',()=>{
 let p=nextSignal(null,'signal',100,0); assert.equal(p.complete,false); assert.equal(nextSignal(p,'signal',100,0),p); p=nextSignal(p,'signal',200,0); assert.equal(p.complete,false); p=nextSignal(p,'signal',350,0); assert.equal(p.complete,true); assert.equal(nextSignal(p,'noSignal',400,0),null); assert.equal(nextSignal(p,'signal',400,4).complete,false); assert.equal(nextSignal(p,'signal',900,0).complete,false); assert.equal(nextSignal(p,'signal',NaN,0),null);
});
