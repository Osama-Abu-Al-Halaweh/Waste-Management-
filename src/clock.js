// Simulation clock (Shared Technical Reference §9: "use a shared test clock").
// - By default it follows the real time.
// - SIM_CLOCK_START in .env, or a case file's simulation_time, fixes the start instant; from there
//   the clock moves forward in real time, so ordering and timeouts still work.
// Every business timestamp and freshness check in the module uses clock.now().
let offsetMs = 0;
let fixedStart = null;

const clock = {
  now: () => Date.now() + offsetMs,
  date: () => new Date(Date.now() + offsetMs),
  set(iso) {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) throw new Error(`invalid simulation time: ${iso}`);
    offsetMs = t - Date.now();
    fixedStart = iso;
  },
  clear() { offsetMs = 0; fixedStart = null; },
  info: () => ({ simulated: fixedStart !== null, fixed_start: fixedStart, now_ms: Date.now() + offsetMs }),
};

module.exports = { clock };
