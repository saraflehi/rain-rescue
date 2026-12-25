import { Sound } from './audio/sound.ts';
import { dailyLevel, fetchForecast, findPlaces, SAVED_STORMS, weatherLevel } from './net/weather.ts';
import type { WeatherDay } from './net/weather.ts';
import { CLOUDS, cloudList, OUTCOMES } from './sim/clouds.ts';
import { payout, STAKE } from './sim/forecast.ts';
import { LEVELS } from './sim/levels.ts';
import { hashSeed } from './sim/rng.ts';
import { TOOL_ORDER, TOOLS } from './sim/tools.ts';
import type { Cell } from './sim/tools.ts';
import { turn } from './sim/types.ts';
import type { Dir, Level, Outcome, SimEvent, ToolKind } from './sim/types.ts';
import { opposite, TICK, World } from './sim/world.ts';
import { ICON, OUTCOME_ICON, TOOL_ICON } from './ui/icons.ts';
import { readSave, writeSave } from './ui/save.ts';
import { dirBetween } from './view/scene.ts';
import type { TownScene } from './view/scene.ts';

const FROM = ['east', 'south', 'west', 'north'] as const;
/** On-screen angle of each map direction. */
const ANGLE = [27, 153, 207, 333] as const;

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const stars = (n: number): string => `<div class="stars" role="img" aria-label="${n} of 3 stars">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">${ICON.star}</i>`).join('')}</div>`;
const $ = <T extends HTMLElement = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);

export class App {
  world!: World;
  readonly scene: TownScene;
  readonly sound = new Sound();
  private save = readSave();
  private ui = $('#ui')!;
  private screen: 'menu' | 'game' = 'menu';
  private speed = 1;
  private backlog = 0;
  private level: Level = LEVELS[0]!;
  private seed = 1;
  private drag: Cell[] | null = null;
  private stamp = '';
  private shownDrops = -1;
  private toastTimer = 0;
  private tutoring = false;

  constructor(scene: TownScene) {
    this.scene = scene;
  }

  boot(): void {
    const s = this.scene;
    s.onFrame = (dt) => this.frame(dt);
    s.onDown = (c, second) => this.down(c, second);
    s.onMove = (c) => this.move(c);
    s.onUp = () => this.up();
    s.highContrast = this.save.contrast;
    s.calm = this.save.calm;
    this.sound.setMuted(this.save.muted);
    $('#hand')!.innerHTML = ICON.hand;
    addEventListener('pointerdown', () => this.sound.unlock());
    addEventListener('keydown', (e) => this.key(e));
    this.ui.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (!b || (b as HTMLButtonElement).disabled) return;
      this.sound.click();
      this.act(b.dataset.do!, b.dataset.arg ?? '');
    });
    this.menu();
  }

  // ---- screens ----

  menu(): void {
    this.screen = 'menu';
    this.disarm();
    this.tutoring = false;
    document.body.classList.remove('sunny');
    this.demo();
    this.ui.innerHTML = `
      <section class="menu">
        <h1>Rain<br>Rescue</h1>
        <p class="pitch">You can’t stop the rain. You can only decide where it goes.</p>
        <div class="levels">
          ${LEVELS.map((l) => `<button class="level" data-do="level" data-arg="${l.id}"><b>${esc(l.name)}</b><span>${esc(l.blurb)}</span>${stars(this.save.stars[l.id] ?? 0)}</button>`).join('')}
        </div>
        <div class="row">
          <button class="btn sun" data-do="daily">Today’s storm</button>
          <button class="btn" data-do="city">Your city’s weather</button>
        </div>
      </section>`;
    this.layout();
  }

  /** A small town that plays itself behind the menu. */
  private demo(): void {
    const w = (this.world = new World({ ...LEVELS[1]!, drops: 900 }, Math.floor(Math.random() * 1e6)));
    w.place('umbrella', 2, 6);
    w.place('umbrella', 9, 2);
    w.place('awning', 7, 1, 1);
    w.place('garden', 6, 5);
    w.place('garden', 3, 9);
    w.place('barrel', 6, 10);
    w.place('fan', 3, 3, 3);
    for (const x of [6, 7, 8]) w.place('gutter', x, 7, 0);
    w.day = 3;
    w.startStorm();
    this.scene.show(w);
  }

  play(level: Level, seed: number): void {
    this.level = level;
    this.seed = seed;
    this.world = new World(level, seed);
    this.screen = 'game';
    this.speed = 1;
    this.backlog = 0;
    this.disarm();
    this.tutoring = level.id === LEVELS[0]!.id && !this.save.tutored;
    document.body.classList.remove('sunny');
    this.ui.innerHTML = `
      <header class="topbar">
        <div class="panel stats">
          <div class="wallet num" aria-label="Water to spend"><i>${ICON.drop}</i><span id="drops"></span></div>
          <div class="where"><b>${esc(level.name)}</b><div class="pips" id="pips"></div></div>
          <div class="town"><div><span>Town dry</span><b class="num" id="dry"></b></div><div class="bar"><i id="drybar"></i></div></div>
        </div>
        <div class="panel controls" id="controls"></div>
      </header>
      <aside class="panel forecast" id="forecast"></aside>
      <div class="panel hint" id="hint" hidden></div>
      <footer class="dock">
        <div class="panel toolbar" id="toolbar"></div>
        <button class="btn sun start" id="start" data-do="storm">Let it rain</button>
      </footer>
      <div id="over"></div>`;
    this.controls();
    this.scene.show(this.world);
    this.stamp = '';
    this.shownDrops = -1;
    this.refresh();
    this.layout();
  }

  private controls(): void {
    const c = $('#controls');
    if (!c) return;
    const b = (act: string, arg: string, label: string, body: string, on?: boolean): string =>
      `<button data-do="${act}" data-arg="${arg}" aria-label="${label}" title="${label}" ${on === undefined ? '' : `aria-pressed="${on}"`}>${body}</button>`;
    c.innerHTML =
      b('speed', '0', 'Pause (Space)', ICON.pause, this.speed === 0) +
      [1, 2, 3].map((n) => b('speed', String(n), `Speed ${n}×`, `${n}×`, this.speed === n)).join('') +
      '<hr>' +
      b('mute', '', this.save.muted ? 'Sound on' : 'Sound off', this.save.muted ? ICON.mute : ICON.sound) +
      b('contrast', '', 'High contrast water', ICON.contrast, this.save.contrast) +
      b('calm', '', 'Less motion', ICON.calm, this.save.calm) +
      '<hr>' +
      b('restart', '', 'Restart level', ICON.restart) +
      b('menu', '', 'Back to menu', ICON.home);
  }

  layout(): void {
    const small = innerWidth <= 820;
    this.scene.insets =
      this.screen === 'menu'
        ? small
          ? { top: 0, right: 0, bottom: innerHeight * 0.62, left: 0 }
          : { top: 10, right: 16, bottom: 10, left: 500 }
        : small
          ? { top: 235, right: 4, bottom: 150, left: 4 }
          : { top: 74, right: 24, bottom: 126, left: innerWidth > 1100 ? 290 : 230 };
    this.scene.fit();
  }

  // ---- loop ----

  private frame(dt: number): void {
    const w = this.world;
    const running = this.screen === 'menu' ? 1 : this.speed;
    this.backlog = Math.min(0.5, this.backlog + dt * running);
    while (this.backlog >= TICK) {
      this.backlog -= TICK;
      w.step();
    }
    if (this.screen === 'game') this.sound.update(w.hits, dt);
    w.hits = { ground: 0, roof: 0, umbrella: 0, awning: 0, barrel: 0, garden: 0 };
    const events = w.events;
    w.events = [];
    for (const e of events) {
      if (this.screen === 'game') {
        this.sound.event(e);
        this.react(e);
      }
      this.scene.effect(e);
    }
    if (this.screen === 'menu') {
      if (w.phase === 'plan') w.startStorm();
      if (w.phase === 'won' || w.phase === 'lost') this.demo();
      this.pointHand(null);
      return;
    }
    this.refresh();
    this.tutor();
  }

  private react(e: SimEvent): void {
    if (e.type === 'storm') {
      const a = this.world.actual;
      const surprise = this.world.odds[this.world.forecast.indexOf(a)]! < 0.5;
      this.toast(`${surprise ? 'Surprise! ' : ''}${OUTCOMES[a.kind].name} from the ${FROM[a.from]}`);
    } else if (e.type === 'clear' && e.call !== 'none') {
      this.toast(e.call === 'hit' ? `You called it! +${e.payout} water` : 'Wrong call. The stake is gone.');
    } else if (e.type === 'end') {
      this.disarm();
      if (e.won) {
        document.body.classList.add('sunny');
        const id = this.level.id;
        this.save.stars[id] = Math.max(this.save.stars[id] ?? 0, this.world.stars);
        this.save.best[id] = Math.max(this.save.best[id] ?? 0, this.world.score);
        writeSave(this.save);
      }
      const w = this.world;
      setTimeout(() => this.world === w && this.screen === 'game' && this.ending(e.won), e.won ? 1900 : 1100);
    }
  }

  private ending(won: boolean): void {
    const w = this.world;
    const i = LEVELS.findIndex((l) => l.id === this.level.id);
    const next = won && i >= 0 ? LEVELS[i + 1] : undefined;
    const saved = w.buildings.length - w.lostCount;
    $('#over')!.innerHTML = `
      <div class="scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="${won ? 'Level won' : 'Level lost'}">
        ${won ? stars(w.stars) : ''}
        <h2>${won ? 'The sun is out' : 'The town is under water'}</h2>
        <p>${won ? (w.stars === 3 ? 'Barely a wet sock in town.' : 'Finish above 80% dry for three stars.') : 'Look where the water gathered. A barrel, a garden or a gutter there changes everything.'}</p>
        <dl>
          <dt>Buildings saved</dt><dd class="num">${saved} of ${w.buildings.length}</dd>
          <dt>Town dry</dt><dd class="num">${Math.round(w.dryness)}%</dd>
          ${w.callsMade ? `<dt>Forecasts called right</dt><dd class="num">${w.callsHit} of ${w.callsMade}</dd>` : ''}
          <dt>Score</dt><dd class="num">${w.score.toLocaleString('en')}</dd>
        </dl>
        <div class="row">
          ${next ? `<button class="btn sun" data-do="level" data-arg="${next.id}">Next: ${esc(next.name)}</button>` : ''}
          <button class="btn ${next ? '' : 'sun'}" data-do="restart">${won ? 'Play again' : 'Try again'}</button>
          ${this.level.id.startsWith('daily') ? '<button class="btn quiet" data-do="share">Copy result</button>' : ''}
          <button class="btn quiet" data-do="menu">Menu</button>
        </div>
      </div></div>`;
    $('#over .btn')?.focus();
  }

  // ---- interface ----

  private refresh(): void {
    const w = this.world;
    const v = this.scene.view;
    const drops = Math.floor(w.drops);
    v.affordable = v.tool ? w.drops >= TOOLS[v.tool].cost : true;
    if (v.selected && !w.tools.includes(v.selected)) v.selected = null;
    if (drops !== this.shownDrops) {
      const el = $('#drops')!;
      el.textContent = String(drops);
      if (this.shownDrops >= 0 && drops > this.shownDrops) {
        const wallet = el.parentElement!;
        wallet.classList.remove('pop');
        void wallet.offsetWidth;
        wallet.classList.add('pop');
      }
      this.shownDrops = drops;
      this.stamp = '';
    }
    const dry = Math.round(w.dryness);
    $('#dry')!.textContent = `${dry}%`;
    $('#drybar')!.style.width = `${dry}%`;

    const sel = v.selected;
    const stamp = [w.phase, w.day, w.call, w.scans, v.tool, v.dir, sel?.id, sel?.dir, sel && Math.ceil(sel.hp), w.cloudsLeft].join();
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    $('#pips')!.innerHTML = w.level.days.map((_, i) => `<i class="${i < w.day || w.phase === 'won' ? 'done' : i === w.day ? 'now' : ''}"></i>`).join('');
    $('#toolbar')!.innerHTML = this.kit
      .map((k, i) => {
        const t = TOOLS[k];
        return `<button class="tool ${w.drops < t.cost ? 'poor' : ''}" data-do="tool" data-arg="${k}" aria-pressed="${v.tool === k}" title="${t.job}. ${t.catch}."><kbd>${i + 1}</kbd><i>${TOOL_ICON[k]}</i><b>${t.name}</b><small class="num">${t.cost}</small></button>`;
      })
      .join('');
    $('#start')!.hidden = w.phase !== 'plan';
    this.drawForecast();
    this.drawHint();
  }

  private get kit(): ToolKind[] {
    return TOOL_ORDER.filter((k) => this.world.level.tools.includes(k));
  }

  private card(o: Outcome, odds: number, i: number, live: boolean): string {
    const w = this.world;
    const called = w.call === i;
    const list = cloudList(o);
    const star = list.find((c) => c !== 'drizzle') ?? list[0]!;
    const callable = !live && odds > 0 && odds < 0.999;
    return `<div class="outcome ${odds === 0 ? 'out' : ''} ${called ? 'called' : ''}">
      <i>${OUTCOME_ICON[o.kind]}</i><b>${OUTCOMES[o.kind].name}</b>
      <span class="from"><i style="transform:rotate(${ANGLE[opposite(o.from)]}deg)">${ICON.arrow}</i>from ${FROM[o.from]}, ×${list.length}</span>
      ${live ? '' : `<span class="odds num">${Math.round(odds * 100)}%</span>`}
      <span class="trait">${CLOUDS[star].name}: ${CLOUDS[star].trait.toLowerCase()}</span>
      ${callable ? `<button class="call num" data-do="call" data-arg="${i}" aria-pressed="${called}" ${w.canCall(i) ? '' : 'disabled'}>${called ? `Called. Pays ${payout(odds)}` : `Bet ${STAKE}, win ${payout(odds)}`}</button>` : ''}
    </div>`;
  }

  private drawForecast(): void {
    const w = this.world;
    const el = $('#forecast')!;
    el.hidden = w.phase === 'won' || w.phase === 'lost';
    if (w.phase === 'storm') {
      el.innerHTML = `<h2>${w.cloudsLeft} ${w.cloudsLeft === 1 ? 'cloud' : 'clouds'} left</h2><div class="cards">${this.card(w.actual, 1, -1, true)}</div>`;
      return;
    }
    const cost = w.radarCost;
    el.innerHTML = `<h2>Forecast for day ${w.day + 1}</h2>
      <div class="cards">${w.forecast.map((o, i) => this.card(o, w.odds[i]!, i, false)).join('')}</div>
      ${cost === null ? '' : `<button class="btn quiet num" data-do="radar" ${w.drops < cost ? 'disabled' : ''}>Radar: rule one out (${cost})</button>`}`;
  }

  private drawHint(): void {
    const v = this.scene.view;
    const el = $('#hint')!;
    const turnBtn = `<button class="btn quiet" data-do="rotate">Turn (R)</button>`;
    el.hidden = !v.tool && !v.selected;
    if (v.tool) {
      const t = TOOLS[v.tool];
      const tip = v.tool === 'gutter' ? 'Drag to lay a run' : t.job;
      el.innerHTML = `<span>${tip}. <em>${t.catch}.</em></span>${t.aimed ? turnBtn : ''}<button class="btn quiet" data-do="cancel">Done</button>`;
    } else if (v.selected) {
      const s = v.selected;
      const fix = this.world.repairCost(s);
      el.innerHTML = `<b>${TOOLS[s.kind].name}</b>${TOOLS[s.kind].aimed ? turnBtn : ''}
        ${fix ? `<button class="btn" data-do="repair" ${this.world.drops < fix ? 'disabled' : ''}>Repair (${fix})</button>` : ''}
        <button class="btn quiet" data-do="sell">Remove, get ${this.world.sellValue(s)}</button>`;
    }
  }

  private toast(text: string): void {
    const t = $('#toast')!;
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), 2600);
  }

  // ---- wordless tutorial ----

  private tutor(): void {
    const w = this.world;
    const v = this.scene.view;
    v.guide = null;
    document.querySelectorAll('.glow').forEach((e) => e.classList.remove('glow'));
    if (!this.tutoring || w.phase === 'won' || w.phase === 'lost') return this.pointHand(null);
    const has = (k: ToolKind): boolean => w.tools.some((t) => t.kind === k);
    const teach = (k: ToolKind, x: number, y: number): void => {
      if (v.tool === k) {
        v.guide = [x, y];
        this.pointHand(this.scene.toPage(x, y));
      } else this.pointAt(`[data-arg="${k}"]`);
    };
    if (w.phase === 'plan' && w.day === 0) {
      if (!has('umbrella')) teach('umbrella', 2, 2);
      else if (!has('barrel')) teach('barrel', 6, 8);
      else {
        if (v.tool) this.disarm();
        this.pointAt('#start');
      }
      return;
    }
    const full = w.tools.find((t) => t.kind === 'barrel' && t.store >= 4.4);
    if (full) return this.pointHand(this.scene.toPage(full.x, full.y, 1));
    if (w.ledger.banked > 0 || w.day > 1) {
      this.tutoring = false;
      this.save.tutored = true;
      writeSave(this.save);
    }
    this.pointHand(null);
  }

  private pointAt(sel: string): void {
    const el = $(sel);
    if (!el) return this.pointHand(null);
    el.classList.add('glow');
    const r = el.getBoundingClientRect();
    this.pointHand({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }

  private pointHand(at: { x: number; y: number } | null): void {
    const h = $('#hand')!;
    h.hidden = !at;
    if (at) {
      h.style.left = `${at.x - 20}px`;
      h.style.top = `${at.y}px`;
    }
  }

  // ---- input ----

  private get live(): boolean {
    return this.screen === 'game' && (this.world.phase === 'plan' || this.world.phase === 'storm') && !$('#over')?.childElementCount;
  }

  private disarm(): void {
    const v = this.scene.view;
    v.tool = null;
    v.selected = null;
    v.path = [];
    this.drag = null;
  }

  private down(c: Cell | null, second: boolean): void {
    if (!this.live) return;
    if (second || !c) return this.disarm();
    const w = this.world;
    const v = this.scene.view;
    if (v.tool === 'gutter') {
      this.drag = [c];
      v.path = this.drag;
      return;
    }
    if (v.tool) {
      if (w.place(v.tool, c[0], c[1], v.dir)) return;
      if (w.drops < TOOLS[v.tool].cost) return this.toast(`Not enough water for ${v.tool === 'umbrella' || v.tool === 'awning' ? 'an' : 'a'} ${TOOLS[v.tool].name.toLowerCase()}`);
      if (!w.toolAt[w.at(c[0], c[1])]) return this.toast('Tools need open grass or street');
      v.tool = null;
    }
    const t = w.toolAt[w.at(c[0], c[1])] ?? null;
    if (t?.kind === 'barrel' && w.bank(t)) return;
    v.selected = t;
  }

  private move(c: Cell | null): void {
    if (!this.drag || !c) return;
    // Walk tile by tile, so a fast drag never leaves gaps.
    let last = this.drag[this.drag.length - 1]!;
    while (last[0] !== c[0] || last[1] !== c[1]) {
      const dx = c[0] - last[0];
      const dy = c[1] - last[1];
      last = Math.abs(dx) >= Math.abs(dy) ? [last[0] + Math.sign(dx), last[1]] : [last[0], last[1] + Math.sign(dy)];
      const back = this.drag.findIndex(([x, y]) => x === last[0] && y === last[1]);
      if (back >= 0) this.drag.length = back + 1;
      else this.drag.push(last);
    }
  }

  private up(): void {
    const path = this.drag;
    if (!path) return;
    this.drag = null;
    this.scene.view.path = [];
    const w = this.world;
    let broke = false;
    path.forEach((c, i) => {
      const next = path[i + 1];
      const dir = next ? dirBetween(c, next) : i ? dirBetween(path[i - 1]!, c) : this.scene.view.dir;
      const old = w.toolAt[w.at(c[0], c[1])];
      if (old?.kind === 'gutter') w.aim(old, dir);
      else if (!w.place('gutter', c[0], c[1], dir) && w.drops < TOOLS.gutter.cost) broke = true;
    });
    if (broke) this.toast('Ran out of water for gutters');
  }

  private key(e: KeyboardEvent): void {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (this.screen === 'menu' && $('.scrim')) this.menu();
      else this.disarm();
      return;
    }
    if (!this.live) return;
    const n = Number(e.key);
    if (n >= 1 && n <= this.kit.length) this.act('tool', this.kit[n - 1]!);
    else if (e.key.toLowerCase() === 'r') this.act('rotate', '');
    else if (e.key === ' ') {
      e.preventDefault();
      this.act('speed', this.speed ? '0' : '1');
    } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') this.act('storm', '');
  }

  private act(what: string, arg: string): void {
    const w = this.world;
    const v = this.scene.view;
    switch (what) {
      case 'level': {
        const l = LEVELS.find((x) => x.id === arg)!;
        return this.play(l, Math.floor(Math.random() * 2 ** 31));
      }
      case 'daily': {
        const d = dailyLevel();
        return this.play(d.level, d.seed);
      }
      case 'city': return this.cityModal();
      case 'saved': {
        const s = SAVED_STORMS[Number(arg)]!;
        return this.play(weatherLevel(s.name, '', s.days, `saved-${arg}`), hashSeed(s.name));
      }
      case 'menu': return this.menu();
      case 'restart':
        // The same seed brings the same weather, so a retry is a fair rematch.
        return this.play(this.level, this.seed);
      case 'share': return void this.share();
      case 'speed':
        this.speed = Number(arg);
        return this.controls();
      case 'mute':
        this.save.muted = !this.save.muted;
        this.sound.setMuted(this.save.muted);
        break;
      case 'contrast':
        this.save.contrast = this.scene.highContrast = !this.save.contrast;
        break;
      case 'calm':
        this.save.calm = this.scene.calm = !this.save.calm;
        break;
      case 'tool': {
        const k = arg as ToolKind;
        v.selected = null;
        v.tool = v.tool === k ? null : k;
        return;
      }
      case 'rotate':
        if (v.selected) w.aim(v.selected, turn(v.selected.dir));
        else v.dir = turn(v.dir) as Dir;
        return;
      case 'cancel': return this.disarm();
      case 'repair': if (v.selected) w.repair(v.selected); return;
      case 'sell': if (v.selected) w.sell(v.selected); return;
      case 'radar': w.scan(); return;
      case 'call': w.setCall(w.call === Number(arg) ? null : Number(arg)); return;
      case 'storm': return w.startStorm();
    }
    writeSave(this.save);
    this.controls();
  }

  private async share(): Promise<void> {
    const w = this.world;
    const text = `Rain Rescue, ${this.level.name}\n${'★'.repeat(w.stars)}${'☆'.repeat(3 - w.stars)}  ${Math.round(w.dryness)}% dry, score ${w.score}`;
    try {
      await navigator.clipboard.writeText(text);
      this.toast('Result copied');
    } catch {
      this.toast('Copying is blocked in this browser');
    }
  }

  // ---- real weather ----

  private cityModal(): void {
    $('.scrim')?.remove();
    this.ui.insertAdjacentHTML('beforeend', `
      <div class="scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="Play your city’s weather">
        <h2>Play your city’s weather</h2>
        <p>The next five days of real forecast become your five waves.</p>
        <form><input name="q" aria-label="City" placeholder="City name" autocomplete="off" maxlength="60" required><button class="btn sun">Find</button></form>
        <div class="list" id="found" aria-live="polite"></div>
        <p>Or play a saved storm offline:</p>
        <div class="list">${SAVED_STORMS.map((s, i) => `<button data-do="saved" data-arg="${i}">${esc(s.name)}</button>`).join('')}</div>
        <div class="row"><button class="btn quiet" data-do="menu">Back</button></div>
        <p class="note">Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a></p>
      </div></div>`);
    const form = $<HTMLFormElement>('.modal form')!;
    const input = form.querySelector('input')!;
    const found = $('#found')!;
    const say = (t: string): void => void (found.innerHTML = `<p>${esc(t)}</p>`);
    input.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      say('Looking…');
      try {
        const places = await findPlaces(input.value.trim());
        if (!places.length) return say('No city by that name. Check the spelling?');
        found.replaceChildren(
          ...places.map((p) => {
            const b = document.createElement('button');
            b.textContent = p.country ? `${p.name}, ${p.country}` : p.name;
            b.addEventListener('click', async () => {
              say('Reading the sky…');
              let days: WeatherDay[];
              try {
                days = await fetchForecast(p);
              } catch {
                return say('The weather service did not answer. Try a saved storm.');
              }
              if (!found.isConnected) return;
              const id = `city-${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;
              this.play(weatherLevel(p.name, '', days, id), hashSeed(id + new Date().toISOString().slice(0, 10)));
            });
            return b;
          }),
        );
      } catch {
        say('The weather service did not answer. Try a saved storm.');
      }
    });
  }
}
