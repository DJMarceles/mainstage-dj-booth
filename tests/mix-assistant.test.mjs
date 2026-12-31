import test from 'node:test';
import assert from 'node:assert/strict';
import { choosePair, mixDeck, mixHint } from '../src/mix-assistant.js';

const tr = {li: 7, title: '<demo>', bpm: 122};
const state = {loaded: true, playing: true, id: 7, bpm: 125.75};
const read = (id, level = 0, patch = {}, tt = false) => mixDeck(id, {tr}, {...state, ...patch}, level, tt);
const a = read(0, 0.8), paused = id => read(id, 0, {playing:false});

test('default to an open playing channel and the other selected deck', () => {
  const decks = [paused(0), read(1), read(2, 0.8), paused(3)];
  assert.deepEqual(choosePair(decks, 3), [2,3]);
  assert.deepEqual(choosePair([paused(0), paused(1)], 1), [1,0]);
  assert.deepEqual(choosePair([paused(0)], 0), []);
});

test('keep manual selection within the booth and repair stale or duplicate choices', () => {
  for (const ids of [[0,1], [0,1,2], [0,1,2,3], [4,5,6,7]]) {
    const decks = ids.map(paused);
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      const pair = choosePair(decks, ids[0], [x, y]);
      assert.equal(new Set(pair).size, 2);
      assert.ok(pair.every(id => ids.includes(id)));
      if (x !== y && ids.includes(x) && ids.includes(y)) assert.deepEqual(pair, [x, y]);
    }
  }
});

test('live BPM follows pitch, unknown BPM stays unknown, track label is text', () => {
  assert.equal(a.bpm, '125,8 BPM');
  assert.equal(a.title, tr.title);
  for (const bpm of [0, undefined, NaN, -2, Infinity]) assert.equal(read(0,1,{bpm}).bpm, 'BPM onbekend');
});

test('no stale track can be controlled while loading or awaiting a matching worklet snapshot', () => {
  for (const deck of [
    mixDeck(1, {tr, loading:true}, state, 0),
    mixDeck(1, {tr}, null, 0),
    read(1, 0, {id:8}),
    read(1, 0, {loaded:false})
  ]) {
    assert.equal(deck.ready, false);
    assert.equal(deck.playing, false);
    assert.match(mixHint(a, deck), /Deck 2 laadt/);
  }
  assert.equal(read(1).ready, true);
  assert.match(mixHint(a, mixDeck(1, {}, null, 0)), /Muziek.*Deck 2/);
});

test('manual mix instructions cover closed channels, second play, turntables and output routes', () => {
  assert.match(mixHint(paused(0), paused(1)), /Start.*Deck 1/);
  assert.match(mixHint(read(0), paused(1)), /Deck 1.*omhoog/);
  assert.match(mixHint(a, read(1, 0.4, {playing:false})), /Deck 2 eerst op 0%/);
  assert.match(mixHint(a, paused(1)), /Start Deck 2/);
  assert.match(mixHint(a, read(1)), /BEAT SYNC/);
  assert.doesNotMatch(mixHint(a, read(1, 0, {}, true)), /SYNC/);
  assert.match(mixHint(a, read(1), 'phones'), /koptelefoonbus/);
  assert.match(mixHint(read(4, 0.7), paused(7)), /Start Deck 4/);
});

test('normalized fader threshold and a manual handover never imply a verified audible mix', () => {
  assert.match(mixHint(a, read(1, 0.003, {playing:false})), /Start Deck 2/);
  assert.match(mixHint(a, read(1, 0.294)), /Deck 2.*omhoog/);
  for (const level of [0.299, 0.30, 0.6, 1]) assert.match(mixHint(a, read(1, level)), /Deck 1 langzaam naar 0%/);
  assert.match(mixHint(read(0), read(1, 1)), /Luister naar het resultaat/);
  assert.doesNotMatch(mixHint(read(0), read(1)), /resultaat/);
});
