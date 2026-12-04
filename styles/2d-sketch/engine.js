/**
 * 2D Sketch Style Engine Wrapper.
 * Uses the unified HTML5 Canvas 2D Cartoon Engine in cel-shaded bright `2d-sketch` mode.
 */
import { create2DEngine } from "../shared-2d/engine2d.js";

const engine = create2DEngine("2d-sketch");
export const init = engine.init;
export const seek = engine.seek;
export const getSubjectBounds = engine.getSubjectBounds;
export const getActiveState = engine.getActiveState;
export default engine;
