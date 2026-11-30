import type Phaser from "phaser";
import type { FallbackShape } from "../sim/world";

type G = Phaser.GameObjects.Graphics;

const darker = (c: number, f = 0.6): number => {
  const r = ((c >> 16) & 0xff) * f;
  const g = ((c >> 8) & 0xff) * f;
  const b = (c & 0xff) * f;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
};

/**
 * Drawn stand-ins for every character and prop, used when a sprite file is missing or empty
 * (spec §14.6: nothing may ever be invisible).
 */
export function drawShape(g: G, shape: FallbackShape, x: number, y: number, w: number, h: number, color: number, flip: boolean, alpha = 1): void {
  const dir = flip ? -1 : 1;
  const dark = darker(color);
  g.fillStyle(color, alpha);
  switch (shape) {
    case "cat": {
      g.fillEllipse(x - dir * w * 0.08, y + h * 0.12, w * 0.7, h * 0.5);
      g.fillCircle(x + dir * w * 0.22, y - h * 0.12, w * 0.22);
      g.fillTriangle(x + dir * w * 0.06, y - h * 0.22, x + dir * w * 0.14, y - h * 0.46, x + dir * w * 0.24, y - h * 0.3);
      g.fillTriangle(x + dir * w * 0.26, y - h * 0.3, x + dir * w * 0.36, y - h * 0.46, x + dir * w * 0.42, y - h * 0.2);
      g.lineStyle(Math.max(3, w * 0.07), color, alpha);
      g.beginPath();
      g.moveTo(x - dir * w * 0.4, y + h * 0.1);
      g.lineTo(x - dir * w * 0.5, y - h * 0.25);
      g.strokePath();
      g.fillStyle(0x050514, alpha);
      g.fillCircle(x + dir * w * 0.3, y - h * 0.15, Math.max(2, w * 0.04));
      break;
    }
    case "dog": {
      g.fillRoundedRect(x - w * 0.42, y - h * 0.2, w * 0.7, h * 0.5, 6);
      g.fillRoundedRect(x + dir * w * 0.12 - w * 0.18, y - h * 0.48, w * 0.36, h * 0.38, 6);
      g.fillStyle(dark, alpha);
      g.fillRect(x - w * 0.36, y + h * 0.25, w * 0.1, h * 0.25);
      g.fillRect(x + w * 0.16, y + h * 0.25, w * 0.1, h * 0.25);
      g.fillEllipse(x + dir * w * 0.1, y - h * 0.38, w * 0.12, h * 0.3);
      break;
    }
    case "mouse": {
      g.fillEllipse(x, y + h * 0.1, w * 0.7, h * 0.45);
      g.fillCircle(x + dir * w * 0.3, y - h * 0.05, w * 0.16);
      g.fillStyle(0xffb3c6, alpha);
      g.fillCircle(x + dir * w * 0.2, y - h * 0.22, w * 0.1);
      g.lineStyle(2, color, alpha);
      g.beginPath();
      g.moveTo(x - dir * w * 0.34, y + h * 0.15);
      g.lineTo(x - dir * w * 0.55, y);
      g.strokePath();
      break;
    }
    case "spider": {
      g.lineStyle(3, color, alpha);
      for (let i = 0; i < 4; i++) {
        const yy = y - h * 0.15 + i * h * 0.12;
        g.lineBetween(x, yy, x - w * 0.48, yy + h * 0.18);
        g.lineBetween(x, yy, x + w * 0.48, yy + h * 0.18);
      }
      g.fillCircle(x, y, w * 0.26);
      g.fillStyle(0xff3333, alpha);
      g.fillCircle(x - w * 0.08, y - h * 0.06, 3);
      g.fillCircle(x + w * 0.08, y - h * 0.06, 3);
      break;
    }
    case "fish": {
      g.fillEllipse(x, y, w * 0.7, h * 0.45);
      g.fillTriangle(x - dir * w * 0.3, y, x - dir * w * 0.5, y - h * 0.25, x - dir * w * 0.5, y + h * 0.25);
      g.fillStyle(0x050514, alpha);
      g.fillCircle(x + dir * w * 0.18, y - h * 0.04, 2.5);
      break;
    }
    case "eel": {
      g.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 2);
      g.fillStyle(0xffff66, alpha);
      g.fillTriangle(x - 6, y - h / 2, x + 2, y, x - 4, y);
      g.fillTriangle(x + 2, y, x + 8, y + h / 2, x - 2, y);
      break;
    }
    case "bird": {
      g.fillCircle(x, y, w * 0.28);
      g.fillCircle(x + dir * w * 0.22, y - h * 0.18, w * 0.16);
      g.fillStyle(dark, alpha);
      g.fillTriangle(x - w * 0.15, y - h * 0.05, x + w * 0.1, y - h * 0.05, x - w * 0.3, y - h * 0.4);
      g.fillStyle(0xffb333, alpha);
      g.fillTriangle(x + dir * w * 0.34, y - h * 0.22, x + dir * w * 0.5, y - h * 0.16, x + dir * w * 0.34, y - h * 0.1);
      break;
    }
    case "broom": {
      g.fillStyle(0x8a5a2a, alpha);
      g.fillRect(x - 3, y - h / 2, 6, h * 0.6);
      g.fillStyle(color, alpha);
      g.fillTriangle(x - w * 0.6, y + h / 2, x + w * 0.6, y + h / 2, x, y + h * 0.05);
      break;
    }
    case "heart": {
      const r = w * 0.27;
      g.fillCircle(x - r * 0.9, y - r * 0.4, r);
      g.fillCircle(x + r * 0.9, y - r * 0.4, r);
      g.fillTriangle(x - r * 1.85, y - r * 0.15, x + r * 1.85, y - r * 0.15, x, y + h * 0.45);
      break;
    }
    case "box": {
      g.fillRect(x - w / 2, y - h / 2, w, h);
      g.lineStyle(3, dark, alpha);
      g.strokeRect(x - w / 2, y - h / 2, w, h);
      g.lineBetween(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
      break;
    }
    case "plant": {
      g.fillStyle(0xa0522d, alpha);
      g.fillRect(x - w * 0.3, y + h * 0.1, w * 0.6, h * 0.4);
      g.fillStyle(color, alpha);
      g.fillEllipse(x - w * 0.18, y - h * 0.08, w * 0.4, h * 0.35);
      g.fillEllipse(x + w * 0.18, y - h * 0.12, w * 0.4, h * 0.35);
      g.fillEllipse(x, y - h * 0.3, w * 0.4, h * 0.35);
      break;
    }
    case "bowl": {
      g.fillEllipse(x, y - h * 0.1, w * 0.9, h * 0.35);
      g.fillStyle(dark, alpha);
      g.fillRect(x - w * 0.4, y - h * 0.1, w * 0.8, h * 0.4);
      break;
    }
  }
}
