// Original additive and filtered-noise compositions. Rebuild on macOS with
// node scripts/compose-ambiences.mjs <empty output directory>. No samples or network.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw Error('Provide an output directory');
mkdirSync(directory, { recursive: true });
const rate = 48000;
const seconds = 90;
const tail = 6;
const n = seconds * rate;
const samples = new Float32Array((seconds + tail) * rate);
const tau = Math.PI * 2;
const { sin, exp, tanh } = Math;
let seed = 0;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const pitch = step => 146.83238 * 2 ** (step / 12);

// Subtract two one-pole filters for a soft band of air. The two independent
// envelopes keep the movement slow and avoid a repeating mechanical pulse.
function wind(low, high, gain, speed = 0.06) {
  const cutoff = hz => 1 - exp(-tau * hz / rate);
  const a = cutoff(low), b = cutoff(high);
  const normal = gain * Math.sqrt(3 / b);
  let dark = 0, bright = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, r = 2 * random() - 1;
    dark += a * (r - dark);
    bright += b * (r - bright);
    samples[i] += normal * (bright - dark) *
      (0.72 + 0.19 * sin(tau * speed * t) + 0.09 * sin(tau * speed * 2.37 * t));
  }
}

// Render tails from before the beginning so the opening is already in motion.
function tone(start, length, hz, gain, attack = 0.05, decay = 3, glide = 0, shimmer = 0) {
  const first = Math.max(0, Math.floor(start * rate));
  const last = Math.min(samples.length, Math.floor((start + length) * rate));
  const phase = random() * tau;
  for (let i = first; i < last; i++) {
    const t = i / rate - start;
    const envelope = (1 - exp(-t / attack)) * exp(-decay * t / length) *
      Math.min(1, (length - t) / (length * 0.2));
    samples[i] += gain * envelope * sin(phase + tau * (hz * t + 0.5 * glide * t * t / length)
      + shimmer * sin(28 * t));
  }
}

function pad(notes, brightness, length) {
  for (let j = -6; j < (seconds + tail) * 3 / length; j++) {
    const hz = pitch(notes[(j + notes.length * 2) % notes.length]);
    const start = j * length / 3;
    for (const delta of [0, 0.18, -0.13]) {
      tone(start, length, hz + delta, 0.5, length / 4, 1.8);
    }
    tone(start, length, hz * 2, brightness, length / 5, 2.1);
  }
}

function chime(notes, interval, length, partials) {
  let index = 0;
  for (let t = -length; t < seconds + tail; t += interval * (0.75 + 0.5 * random())) {
    const hz = pitch(notes[index++ % notes.length]);
    partials.forEach(([ratio, volume], i) => {
      tone(t, length, hz * ratio, volume * (0.8 + random() * 0.2), 0.055, 4 + i);
      tone(t + 0.06, length, hz * ratio + 0.45, volume * 0.38, 0.09, 3 + i);
    });
  }
}

function water(density, frequency) {
  for (let t = 0; t < seconds + tail; t += 2 * random() / density) {
    const hz = frequency * (1 + 1.9 * random());
    tone(t, 0.08 + 0.19 * random(), hz, 0.1 * random(), 0.012, 5, hz * 0.56);
  }
}

const scores = {
  aurora() { pad([0, 7, 12, 16, 9, 7], 0.16, 26); wind(150, 1500, 0.04); },
  embers() {
    wind(58, 380, 0.46); wind(420, 2300, 0.075, 0.45);
    for (let t = 0; t < seconds + tail; t += random() * 0.27) {
      tone(t, 0.026 + 0.08 * random(), 200 + random() * 1100, random() * 0.56, 0.002, 8, -180, 4);
    }
  },
  stream() { wind(160, 3400, 0.23, 0.18); wind(55, 550, 0.22); water(135, 287); },
  pines() { wind(37, 220, 0.5); wind(600, 1800, 0.11, 0.105); wind(2250, 5700, 0.044, 0.22); },
  meadow() {
    wind(110, 1100, 0.26);
    for (let t = 0; t < seconds + tail; t += 0.5 + 2.5 * random()) {
      const hz = 2600 + random() * 450;
      for (let i = 0; i < 6; i++) tone(t + i * 0.103, 0.096, hz, 0.05, 0.022, 1, 44);
    }
  },
  canopy() {
    wind(90, 800, 0.34); wind(420, 2900, 0.085);
    for (let t = 0; t < seconds + tail; t += 2.2 + 5.3 * random()) {
      const hz = 900 + random() * 650;
      tone(t, 0.48, hz, 0.11, 0.08, 1.6, 430, 1.5);
      tone(t + 0.3, 0.55, hz * 1.3, 0.1, 0.08, 1.9, -350, 1.7);
    }
  },
  glass() { pad([0, 7, 4, 9], 0.095, 27); chime([19, 21, 16, 12, 7], 5.4, 12, [[1, 0.36], [2.002, 0.08], [3, 0.02]]); },
  mist() { wind(42, 185, 0.34, 0.035); wind(420, 1400, 0.08); pad([0, 7, 14, 7], 0.04, 39); },
  drift() { pad([-12, 0, 4, -5, 2, 7, 0], 0.06, 34); },
  lullaby() { wind(80, 460, 0.09); chime([7, 12, 16, 9, 7, 4, 0, 2, 4, 7, 2, 0], 3.65, 12, [[1, 0.8], [2, 0.25], [3.001, 0.06]]); },
  temple() { wind(65, 210, 0.09); chime([0, 7, 0, 4], 13.2, 30, [[1, 0.8], [2.003, 0.3], [3.011, 0.075], [4.21, 0.016]]); },
  tidepool() { wind(95, 470, 0.22, 0.12); wind(400, 2200, 0.05); water(11, 420); },
};

for (const [id, score] of Object.entries(scores)) {
  const file = join(directory, id + '.m4a');
  if (existsSync(file) || existsSync(file + '.wav')) throw Error('Refusing to overwrite ' + file);
  seed = 37;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  samples.fill(0);
  score();
  // Equal-power wrap. The sample immediately before the loop leads into
  // the extra six seconds of sound, which blend into the opening.
  for (let i = 0; i < tail * rate; i++) {
    const u = i / (tail * rate);
    samples[i] = samples[n+i] * Math.cos(u * tau / 4) + samples[i] * sin(u * tau / 4);
  }
  let energy = 0;
  for (let i = 0; i < n; i++) energy += samples[i] ** 2;
  const gain = 0.047 / Math.sqrt(energy / n);
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36);
  wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(10800 * tanh(samples[i] * gain * 3)), 44 + i * 2);
  writeFileSync(file + '.wav', wav, { flag: 'wx' });
  execFileSync('afconvert', ['-f','m4af','-d','aac','-b','48000','-q','127',file + '.wav',file]);
  unlinkSync(file + '.wav');
  console.log(id);
}
