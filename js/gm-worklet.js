// 원곡은 스테레오로, 편곡은 MIDI 채널마다 별도의 믹서 입력으로 보낸다.
const { SpessaSynthProcessor, SoundBankLoader } = globalThis.MusicGenSynth;

class GMProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    const synth = this.synth = new SpessaSynthProcessor(sampleRate, { eventsEnabled: false });
    synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(processorOptions.bank), 'gs');
    this.scratch = [new Float32Array(128), new Float32Array(128)];
    this.channels = new Array(16);
    this.queue = processorOptions.events || [];
    this.next = 0;
    this.programs = new Int16Array(16).fill(-1);
    this.banks = new Uint16Array(16);
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') {
        this.queue = [];
        this.next = 0;
        this.programs.fill(-1);
        this.banks.fill(0);
        synth.stopAll(true);
        synth.reset();
        this.active = false;
      } else {
        if (this.next > 128) {
          this.queue.splice(0, this.next);
          this.next = 0;
        }
        // 실시간 재생은 짧은 구간씩 들어온다. 먼저 예약한 긴 음의 끝보다 앞에 넣을 수도 있다.
        for (const event of data) {
          let i = this.queue.length;
          while (i > this.next && this.queue[i - 1].time > event.time) i--;
          this.queue.splice(i, 0, event);
        }
      }
    };
    this.port.postMessage('ready');
  }

  process(_, outputs) {
    const synth = this.synth;
    while (this.next < this.queue.length && this.queue[this.next].time <= currentTime) {
      const e = this.queue[this.next++];
      const ch = e.channel;
      this.original = e.original;
      this.active = true;
      if (e.cc != null) {
        if (e.cc === 0 || e.cc === 32) this.programs[ch] = -1;
        synth.controllerChange(ch, e.cc, e.value);
      } else if (e.bend != null) {
        synth.pitchWheel(ch, e.bend);
      } else if (e.velocity) {
        if (e.midiBank != null && this.banks[ch] !== e.midiBank) {
          synth.controllerChange(ch, 0, e.midiBank >> 7);
          synth.controllerChange(ch, 32, e.midiBank & 127);
          this.banks[ch] = e.midiBank;
          this.programs[ch] = -1;
        }
        if (this.programs[ch] !== e.program) {
          synth.programChange(ch, e.program);
          this.programs[ch] = e.program;
        }
        synth.noteOn(ch, e.pitch, e.velocity);
      } else {
        synth.noteOff(ch, e.pitch);
      }
    }
    if (!this.active) return true;
    if (this.original) {
      synth.process(outputs[0][0], outputs[0][1]);
    } else {
      for (let i = 0; i < 16; i++) this.channels[i] = outputs[i + 1];
      synth.process(this.scratch[0], this.scratch[1], 0, 128, this.channels);
    }
    return true;
  }
}
registerProcessor('musicgen-gs', GMProcessor);
