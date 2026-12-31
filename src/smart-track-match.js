// UX-002: rank tracks by nominal BPM; no playback, pitch or mixer side effects.
export function recommendTracks(reference, tracks) {
  const valid = bpm => Number.isFinite(bpm) && bpm > 0;
  if (!reference || !valid(reference.bpm)) return [];
  return tracks.flatMap((track,index) => {
    if (track === reference || !valid(track.bpm)) return [];
    return [{track,index,adjustment:(reference.bpm / track.bpm - 1)*100}];
  }).filter(item=>Number.isFinite(item.adjustment)).sort((a,b)=>Math.abs(a.adjustment)-Math.abs(b.adjustment)||a.index-b.index);
}
