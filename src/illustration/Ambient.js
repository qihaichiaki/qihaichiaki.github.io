import { initNebulaBackground as mount } from "../lib/nebulaBackground.js";

let busy = false;
export function setAmbientBudget(constrained, moving) {
  busy = constrained && moving;
}

export const initNebulaBackground = scene => mount(() => busy, scene);
