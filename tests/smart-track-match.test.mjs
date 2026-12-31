import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendTracks} from '../src/smart-track-match.js';
const ref={title:'Reference',bpm:124},a={title:'A',bpm:122},b={title:'B',bpm:127},c={title:'C',bpm:174};
test('sort by required adjustment, exclude reference and invalid BPM',()=>{const result=recommendTracks(ref,[ref,c,b,a,{bpm:0},{},{bpm:NaN},{bpm:-1},{bpm:Infinity}]);assert.deepEqual(result.map(x=>x.track),[a,b,c]);assert.equal(result[0].index,3);assert.ok(Math.abs(result[0].adjustment-(124/122-1)*100)<1e-10);assert.ok(result[0].adjustment>0&&result[1].adjustment<0);});
test('unknown reference, no candidates and distinct tracks sharing a title',()=>{assert.deepEqual(recommendTracks(null,[a]),[]);assert.deepEqual(recommendTracks({bpm:0},[a]),[]);assert.deepEqual(recommendTracks(ref,[ref]),[]);assert.equal(recommendTracks(ref,[{title:'Reference',bpm:124}]).length,1);});
test('stable ordering, no mutation and refreshed metadata',()=>{const source=[ref,c,a];recommendTracks(ref,source);assert.equal(source[1],c);assert.deepEqual(recommendTracks(ref,[{bpm:124},{bpm:124}]).map(x=>x.index),[0,1]);const pending={bpm:0};assert.equal(recommendTracks(ref,[pending]).length,0);pending.bpm=123;assert.equal(recommendTracks(ref,[pending]).length,1);});
