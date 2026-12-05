export const RUN_STEP_SECONDS = Math.PI / 11;

export function isRunAction(action) {
  return action === "run" || action === "approach_run";
}

const clamp01 = (value) => Math.max(0, Math.min(1, value));

function ease(value) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function pulse(progress, start, end) {
  if (progress <= start || progress >= end) return 0;
  return Math.sin(Math.PI * (progress - start) / (end - start));
}

export function getRunStep(t) {
  const step = t / RUN_STEP_SECONDS;
  const index = Math.floor(step + 1e-9);
  return {
    angle: step * Math.PI,
    side: index % 2 === 0 ? -1 : 1,
    dustAge: clamp01((step - index) / 0.58),
  };
}

export function getRunMotion(progress) {
  return {
    effort: ease(progress / 0.09) * ease((1 - progress) / 0.12),
    stretch: -0.042 * pulse(progress, 0, 0.09)
      + 0.045 * pulse(progress, 0.045, 0.23)
      - 0.042 * pulse(progress, 0.80, 1),
  };
}

export function getShockStretch(progress) {
  const t = clamp01(progress / 0.24);
  return 0.068 * Math.sin(3 * Math.PI * t) * (1 - t) ** 2;
}
