import type { SceneObject } from "./scene";
import type { PanoSpotId } from "./panorama";
import type { SpaceId, ViewMode } from "./store";

export type ObjectPatch = {
  position?: SceneObject["position"];
  rotation?: SceneObject["rotation"];
  fitHeight?: number;
};

export type EngineApi = {
  enterWalk: () => void;
  enterOrbit: () => void;
  enterPano: (spot?: PanoSpotId) => void;
  enterSpace: (space: SpaceId) => void;
  setView: (view: ViewMode) => void;
  toggleNearby: () => void;
  teleport: (x: number, z: number, yaw: number) => void;
  setTouch: (x: number, y: number) => void;
  moveObject: (id: string, patch: ObjectPatch) => void;
  resetScene: () => void;
  lookAtObject: (id: string) => void;
  applyObjects: (objects: SceneObject[]) => void;
  /** Render the current view and return it as a data URL (same task, so no preserveDrawingBuffer needed). */
  capture: (type?: string, quality?: number) => string;
  /** Top-down orthographic plan of the active space, cropped to the room (north up). */
  capturePlan: () => { url: string; width: number; depth: number; originX: number; originZ: number } | null;
  dispose: () => void;
};

/** Per-frame camera readout for the viewfinder HUD. Mutated in place by the engine; read it from rAF. */
export const telemetry = {
  view: "orbit" as string,
  space: "apt" as string,
  /** walker position (m) and facing — valid in every view */
  px: 0,
  pz: 0,
  pheading: 0,
  /** render camera position (m), heading (rad, 0 = north/-Z, clockwise), pitch (rad) */
  x: 0,
  y: 0,
  z: 0,
  aspect: 1,
  heading: 0,
  pitch: 0,
  fov: 46,
  frame: 0,
};

export const engineApi: { current: EngineApi | null } = { current: null };
const pending: Array<(engine: EngineApi) => void> = [];

export function attachEngine(engine: EngineApi | null): void {
  engineApi.current = engine;
  if (!engine) return;
  for (const call of pending.splice(0)) call(engine);
}

export function callEngine<K extends keyof EngineApi>(method: K, ...args: Parameters<EngineApi[K]>): void {
  const engine = engineApi.current;
  if (engine) {
    (engine[method] as (...values: Parameters<EngineApi[K]>) => void)(...args);
    return;
  }
  pending.push((attached) => {
    (attached[method] as (...values: Parameters<EngineApi[K]>) => void)(...args);
  });
}
