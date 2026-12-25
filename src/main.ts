import '@fontsource-variable/bricolage-grotesque';
import './ui/style.css';
import Phaser from 'phaser';
import { App } from './app.ts';
import { TownScene } from './view/scene.ts';

const scene = new TownScene();
const dpr = (): number => window.devicePixelRatio || 1;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent: true,
  scene,
  audio: { noAudio: true },
  render: { antialias: true, antialiasGL: true, powerPreference: 'high-performance' },
  // Draw at the screen's real resolution, then scale back down with CSS.
  scale: { mode: Phaser.Scale.NONE, width: innerWidth * dpr(), height: innerHeight * dpr(), zoom: 1 / dpr() },
});

const app = new App(scene);
scene.onReady = () => app.boot();

addEventListener('resize', () => {
  game.scale.setZoom(1 / dpr());
  game.scale.resize(innerWidth * dpr(), innerHeight * dpr());
  app.layout();
});

if (import.meta.env.DEV) Object.assign(window, { rainRescue: app });
