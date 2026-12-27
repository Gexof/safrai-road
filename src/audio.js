// src/audio.js — تسجيلات حقيقية من public/sounds (المصادر في CREDITS.txt)
// H = كلاكس، M = كتم الصوت، N = تغيير صوت الموتور
import { river, segDist } from "./network.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function createAudio() {
  let ac, master, noise, engines, loops, pickEngine = 0;
  let muted = false, honking = false, wasDriving = false, lastPhase = 0;
  const wiperBufs = [];
  let switchBuf;
  let wasStarting = false, starter = null, startBuf;

  const gain = (v = 0, to = master) => {
    const g = ac.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type, freq, to, q = 0.7) => {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  };
  const noiseLoop = (type, freq) => {
    const out = gain(0);
    const s = ac.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(filter(type, freq, out));
    s.start(0, Math.random());
    return out.gain;
  };
  // تسجيل بيلف على طول، وبنتحكم في علو صوته بس
  const sample = (name) => {
    const out = gain(0), src = ac.createBufferSource();
    src.loop = true;
    src.connect(out);
    fetch(`/sounds/${name}.snd`)
      .then((r) => {
        if (r.status !== 200) throw new Error("HTTP " + r.status);
        return r.arrayBuffer();
      })
      .then((b) => ac.decodeAudioData(b))
      .then((buf) => {
        src.buffer = buf;
        src.start();
      })
      .catch((err) => console.warn("sound failed: " + name + " | " + err.message));
    return { gain: out.gain, rate: src.playbackRate };
  };
  const burst = (type, freq, dur, vol) => {
    const t = ac.currentTime, s = ac.createBufferSource(), g = gain(0);
    s.buffer = noise;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(filter(type, freq, g));
    s.start(t, Math.random(), dur);
  };

  function init() {
    if (ac) return ac.resume();
    ac = new AudioContext();
    master = gain(0.7, ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    engines = ["engine", "engine2", "engine3"].map(sample);
    fetch("/sounds/start.snd")
      .then((r) => r.arrayBuffer())
      .then((b) => ac.decodeAudioData(b))
      .then((b) => (startBuf = b))
      .catch((err) => console.warn("sound failed: start | " + err.message));
    fetch("/sounds/switch.snd")
      .then((r) => r.arrayBuffer())
      .then((b) => ac.decodeAudioData(b))
      .then((b) => (switchBuf = b))
      .catch((err) => console.warn("sound failed: switch | " + err.message));
    ["wiper", "wiper-fast"].forEach((name, i) =>
      fetch(`/sounds/${name}.snd`)
        .then((r) => r.arrayBuffer())
        .then((b) => ac.decodeAudioData(b))
        .then((b) => (wiperBufs[i] = b))
        .catch((err) => console.warn("sound failed: " + name + " | " + err.message)),
    );
    loops = {
      wind: noiseLoop("lowpass", 500),
      rain: sample("rain").gain,
      sea: sample("sea").gain,
      river: sample("water").gain,
      birds: sample("birds").gain,
      crickets: sample("crickets").gain,
      fire: sample("fire").gain,
      horn: sample("horn").gain,
      steps: sample("steps").gain,
    };
  }

  // المتصفح مش بيشغّل صوت غير بعد ضغطة من اللاعب
  addEventListener("pointerdown", init);
  addEventListener("keydown", (e) => {
    init();
    if (e.code === "KeyM") {
      muted = !muted;
      master.gain.value = muted ? 0 : 0.7;
    }
    if (e.code === "KeyH") honking = true;
    // تكّة زرار النور
    if (e.code === "KeyL" && !e.repeat && switchBuf) {
      const click = ac.createBufferSource();
      click.buffer = switchBuf;
      click.connect(gain(0.8));
      click.start();
    }
    if (e.code === "KeyN" && !e.repeat) pickEngine = (pickEngine + 1) % 3;
  });
  addEventListener("keyup", (e) => e.code === "KeyH" && (honking = false));
  addEventListener("blur", () => (honking = false));

  return {
    update(dt, s) {
      if (!ac || ac.state !== "running") return;
      const t = ac.currentTime, v = Math.abs(s.speed);
      const set = (param, value) => param.setTargetAtTime(value, t, 0.1);
      const dist = Math.hypot(s.me.x - s.car.position.x, s.me.z - s.car.position.z);
      const heard = s.driving ? 1 : clamp(1 - dist / 30);
      const on = s.engine && s.fuel > 0;

      // الموتور: ٤ نقلات وهمية، والسرعة بتغيّر سرعة تشغيل التسجيل
      const gear = Math.min(3, Math.floor(v / 6.5));
      const rate = 1 + (v - gear * 6.5) * 0.06 + gear * 0.07 + (s.gas ? 0.05 : 0); // 1 = نفس طبقة صوت التشغيل
      engines.forEach((e, i) => {
        set(e.rate, rate);
        set(e.gain, on && i === pickEngine ? (s.gas ? 0.65 : 0.5) * heard : 0);
      });

      // التشغيل: المارش وبعده قومة الموتور
      if (s.starting && !wasStarting && startBuf) {
        starter = ac.createBufferSource();
        starter.buffer = startBuf;
        starter.connect(gain(0.5 * heard));
        starter.start();
      }
      // لو اللاعب لغى التشغيل نوقف الصوت
      if (!s.starting && wasStarting && !s.engine) starter?.stop();
      wasStarting = s.starting;

      // باب العربية
      if (s.driving !== wasDriving) burst("lowpass", 250, 0.2, 0.9);
      wasDriving = s.driving;

      const rain = window.weather?.().rain ?? 0;
      const day = s.time > 6 && s.time < 18;
      set(loops.wind, 0.03 + (s.driving ? v * 0.006 : 0));
      set(loops.rain, rain * (s.driving ? 0.35 : 0.55));
      const waves = 0.8 + 0.2 * Math.sin(t * 0.8);
      set(loops.sea, clamp((-s.me.x - 150) / 120) * 0.45 * waves);
      set(loops.river, clamp(1 - segDist(s.me.x, s.me.z, river) / 45) * 0.2);
      const quiet = rain < 0.2 ? (s.driving ? 0.4 : 1) : 0;
      set(loops.birds, day ? 0.2 * quiet : 0);
      set(loops.crickets, day ? 0 : 0.2 * quiet);
      const fire = Math.hypot(s.me.x - s.tent.position.x, s.me.z - s.tent.position.z);
      set(loops.fire, s.tent.visible ? clamp(1 - fire / 18) * 0.6 : 0);
      set(loops.steps, !s.driving && s.moving ? 0.5 : 0);
      set(loops.horn, honking && s.driving ? 0.6 : 0);
      // المساحات: تسجيل دورة كاملة مع كل رايح جاي للريشة
      const phase = s.wiperPhase ?? 0;
      const newCycle = phase > 0 && (lastPhase === 0 || phase < lastPhase);
      lastPhase = phase;
      const buf = wiperBufs[s.wipers - 1];
      if (s.wipers && newCycle && buf) {
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.connect(gain(0.7 * heard));
        src.start();
      }
    },
  };
}
