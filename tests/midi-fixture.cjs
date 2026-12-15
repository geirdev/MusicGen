// Format 0, three channels, a patch change under a held note and a tempo change.
const { MidiFile } = globalThis;
module.exports = function combo() {
  const track = [];
  function emit(deltaTime, type, data) { track.push({ deltaTime, type, ...data }); }
  emit(0, 'setTempo', { microsecondsPerBeat: 500000 });
  emit(0, 'programChange', { channel: 2, programNumber: 65 });
  emit(0, 'programChange', { channel: 4, programNumber: 33 });
  emit(0, 'programChange', { channel: 9, programNumber: 32 });
  emit(0, 'controller', { channel: 2, controllerType: 10, value: 16 });
  for (let i = 0; i < 16; i++) {
    if (i === 8) emit(0, 'setTempo', { microsecondsPerBeat: 750000 });
    emit(0, 'noteOn', { channel: 2, noteNumber: 70 + i % 4, velocity: 110 });
    emit(0, 'noteOn', { channel: 4, noteNumber: 40 + i % 2, velocity: 95 });
    emit(0, 'noteOn', { channel: 9, noteNumber: i % 2 ? 38 : 36, velocity: 90 });
    emit(40, 'noteOff', { channel: 9, noteNumber: i % 2 ? 38 : 36, velocity: 0 });
    if (i === 7) emit(0, 'programChange', { channel: 2, programNumber: 40 });
    emit(200, 'noteOff', { channel: 4, noteNumber: 40 + i % 2, velocity: 0 });
    emit(240, 'noteOff', { channel: 2, noteNumber: 70 + i % 4, velocity: 0 });
  }
  emit(0, 'endOfTrack');
  return Buffer.from(MidiFile.writeMidi({ header: { format: 0, ticksPerBeat: 480 }, tracks: [track] }));
};
