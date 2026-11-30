import Phaser from "phaser";
import { App } from "./app/app";
import { PlayScene } from "./render/scene";
import { WORLD_H, WORLD_W } from "./sim/constants";
import "./ui/styles.css";

const ASSETS = "assets/";

function start(): void {
  const app = new App(ASSETS);
  const scene = new PlayScene(app, ASSETS);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: WORLD_W,
    height: WORLD_H,
    backgroundColor: "#050514",
    pixelArt: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false }, // the DOM handles input
    audio: { noAudio: true }, // Web Audio is handled by app/audio.ts
    fps: { target: 60, smoothStep: true },
    banner: false,
    scene,
  });
  const canvasLabel = (): void => {
    game.canvas?.setAttribute("aria-label", "Midnight Prowl game view");
    game.canvas?.setAttribute("role", "img");
  };
  game.events.once(Phaser.Core.Events.READY, canvasLabel);
  // Exposed for automated browser tests only.
  (window as unknown as { __mp?: unknown }).__mp = { app, game };
}

start();
