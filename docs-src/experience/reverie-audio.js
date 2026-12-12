// A slow, quiet chord, created only after an explicit gesture. No downloads.
const chords = {
  ocean: [146.83, 220, 329.63, 493.88],
  forest: [174.61, 261.63, 349.23, 440],
  book: [130.81, 196, 293.66, 392],
};

export function createAmbience() {
  let audio;
  let loop;
  let bus;
  function stop() {
    clearInterval(loop);
    if (!bus) return;
    const previous = bus;
    previous.gain.setTargetAtTime(0, audio.currentTime, .065);
    setTimeout(() => previous.disconnect(), 600);
    bus = null;
  }

  function play(motif) {
    stop();
    audio ??= new AudioContext();
    audio.resume();
    bus = audio.createGain();
    bus.connect(audio.destination);
    const notes = chords[motif] || (motif === 'water' ? chords.ocean : chords.book);
    const chord = () => notes.forEach((frequency, index) => {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      const start = audio.currentTime + [0, 1.3, 1.83, 3.8][index];
      oscillator.frequency.value = frequency;
      oscillator.connect(envelope);
      envelope.connect(bus);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(.034 - index * .005, start + .4);
      envelope.gain.exponentialRampToValueAtTime(.00001, start + 5.9);
      oscillator.start(start);
      oscillator.stop(start + 6);
    });
    chord();
    loop = setInterval(chord, 7100);
  }
  return {
    play, stop,
    close() {
      stop();
      audio?.close();
    },
  };
}
