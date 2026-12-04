// App entry: Menu controller and browser bootstrap.
// createApp takes injected dependencies so jsdom tests can drive the Menu.
import { loadTokens } from './tokens/token-loader.js';
import { LevelDataLoader } from './quiz/level-data-loader.js';
import { ProgressStore } from './progress/progress-store.js';
import { AudioManager } from './audio/audio-manager.js';
import { CorruptionRenderer } from './render/corruption-renderer.js';
import { CorruptionState, StateMachine } from './state/state-machine.js';
import { QuizEngine } from './quiz/quiz-engine.js';
import { Timer } from './timer/timer.js';
import { corruptText } from './text/text-corruptor.js';
import { createRunScreen } from './run-screen.js';
import { runGameOverSequence } from './game-over.js';

export const GAME_TITLE = 'doulingo.exe';

const ICON_DIR = 'assets/icons';

/** Row state for a Level in the Level_Path: current, unlocked or locked. */
export function levelRowState(levelNumber, highestUnlocked) {
  if (levelNumber === highestUnlocked) return 'current';
  return levelNumber < highestUnlocked ? 'unlocked' : 'locked';
}

const TOKEN_PROPERTY_GROUPS = [
  ['color', null, 'color'],
  ['typography', 'fontFamily', 'font-family'],
  ['typography', 'fontSize', 'font-size'],
  ['typography', 'fontWeight', 'font-weight'],
  ['typography', 'letterSpacing', 'letter-spacing'],
  ['spacing', null, 'spacing'],
  ['radius', null, 'radius'],
  ['shadow', null, 'shadow'],
  ['button', 'primary', 'button-primary'],
  ['button', 'secondary', 'button-secondary'],
  ['button', 'outline', 'button-outline'],
  ['levelRow', 'current', 'level-row-current'],
  ['levelRow', 'unlocked', 'level-row-unlocked'],
  ['levelRow', 'locked', 'level-row-locked']
];

/** camelCase token name to kebab-case CSS custom property segment. */
const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Applies design tokens as CSS custom properties (see the header of base.css). */
export function applyTokens(tokens, element) {
  for (const [section, sub, prefix] of TOKEN_PROPERTY_GROUPS) {
    const group = tokens && tokens[section] ? (sub ? tokens[section][sub] : tokens[section]) : null;
    if (!group) continue;
    for (const [name, value] of Object.entries(group)) {
      if (value !== null && typeof value === 'object') continue;
      element.style.setProperty(`--${prefix}-${kebab(name)}`, String(value));
    }
  }
}

/**
 * @param {{
 *   document: Document,
 *   root: HTMLElement,                 game area element the Menu renders into
 *   tokens?: object,
 *   progressStore: import('./progress/progress-store.js').ProgressStore,
 *   levels: object[]|{levels: object[]},  loaded level data
 *   audioManager?: import('./audio/audio-manager.js').AudioManager,
 *   startRun: (levelNumber: number) => void,
 *   levelError?: string                level data load error to display
 * }} deps
 */
export function createApp(deps) {
  const { document: doc, root, progressStore, audioManager, startRun } = deps;
  const levels = Array.isArray(deps.levels) ? deps.levels : (deps.levels && deps.levels.levels) || [];
  let renderer = null;
  if (deps.tokens) {
    applyTokens(deps.tokens, doc.documentElement);
    renderer = new CorruptionRenderer(root, deps.tokens);
  }

  const unlockAudio = () => {
    if (audioManager) audioManager.unlock();
    doc.removeEventListener('click', unlockAudio, true);
    doc.removeEventListener('keydown', unlockAudio, true);
  };
  doc.addEventListener('click', unlockAudio, true);
  doc.addEventListener('keydown', unlockAudio, true);

  let screen = null;
  let message = '';

  function el(tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, id, onClick) {
    const b = el('button', 'button', label);
    b.type = 'button';
    b.id = id;
    b.addEventListener('click', onClick);
    return b;
  }

  function begin(levelNumber) {
    try {
      startRun(levelNumber);
    } catch (err) {
      message = `Level ${levelNumber} cannot be loaded.`;
      console.error(err);
      showMenu();
    }
  }

  function selectLevel(levelNumber) {
    // Locked Levels are inert: no Run, no state change.
    if (levelNumber > progressStore.getHighestUnlockedLevel()) return;
    begin(levelNumber);
  }

  function showMenu() {
    // Menu always uses the Clean visual style (Req 1.10).
    if (renderer) {
      renderer.destroy();
      renderer.applyState(CorruptionState.CLEAN);
    }
    root.classList.remove('game-area--shake', 'game-area--locked');
    if (screen) screen.remove();
    screen = el('section', 'menu');
    screen.id = 'menu';
    doc.title = GAME_TITLE;

    const highest = progressStore.getHighestUnlockedLevel();
    const unavailable = progressStore.isUnavailable;

    // Header: home button and sound toggle.
    const header = el('header', 'menu-header');
    const home = el('button', 'menu-header__home');
    home.type = 'button';
    home.id = 'home-button';
    home.append(icon('home', 'menu-header__icon'), el('span', null, 'MAIN MENU'));
    home.addEventListener('click', () => showMenu());
    const mute = el('button', 'menu-header__sound');
    mute.type = 'button';
    mute.id = 'mute-toggle';
    mute.addEventListener('click', () => {
      if (audioManager) audioManager.setMuted(!audioManager.isMuted);
      updateMute(mute);
    });
    updateMute(mute);
    header.append(home, mute);
    screen.append(header);

    const grid = el('div', 'menu-grid');

    // Brand card: wordmark and actions.
    const brand = el('div', 'menu-card menu-card--brand');
    const wordmark = doc.createElement('img');
    wordmark.className = 'menu-wordmark';
    wordmark.src = `${ICON_DIR}/wordmark-doulingo-exe.svg`;
    wordmark.alt = GAME_TITLE;
    brand.append(wordmark);

    if (unavailable) {
      const note = el('p', 'menu__notice', 'Saved progress is unavailable.');
      note.id = 'progress-unavailable';
      note.setAttribute('role', 'status');
      brand.append(note);
    }
    if (deps.levelError) {
      const err = el('p', 'menu__error', deps.levelError);
      err.id = 'level-error';
      err.setAttribute('role', 'alert');
      brand.append(err);
    }
    if (message) {
      const msg = el('p', 'menu__error', message);
      msg.id = 'menu-message';
      msg.setAttribute('role', 'alert');
      brand.append(msg);
      message = '';
    }

    brand.append(ledgeButton('Start', 'start-button', 'play', false, () => begin(1)));
    if (highest > 1 && !unavailable) {
      brand.append(
        ledgeButton('Continue', 'continue-button', 'play', false, () => begin(progressStore.getHighestUnlockedLevel()))
      );
    }
    brand.append(
      ledgeButton('Restart', 'restart-button', 'restart', true, () => {
        progressStore.reset();
        begin(1);
      })
    );

    // Path card: Level_Path.
    const path = el('div', 'menu-card menu-card--path');
    path.append(el('p', 'menu-eyebrow', 'LESSON PATH'));
    path.append(el('h2', 'menu-heading', 'Choose a level'));
    const list = el('ol', 'level-path');
    list.id = 'level-list';
    for (const level of levels) {
      const state = levelRowState(level.number, highest);
      const locked = state === 'locked';
      const item = doc.createElement('li');
      const b = el('button', `level-row level-row--${state}`);
      b.type = 'button';
      b.id = `level-${level.number}`;
      b.dataset.level = String(level.number);
      if (state === 'current') b.setAttribute('aria-current', 'step');
      b.addEventListener('click', () => selectLevel(level.number));
      const badge = el('span', 'level-row__badge');
      badge.append(icon(locked ? 'lock' : 'star', 'level-row__badge-icon'));
      b.append(badge, el('span', 'level-row__label', `Level ${level.number}`));
      if (locked) {
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
        b.append(el('span', 'level-row__tag', 'LOCKED'));
      } else {
        const chevron = el('span', 'level-row__chevron');
        chevron.append(icon('chevron'));
        b.append(chevron);
      }
      item.append(b);
      list.append(item);
    }
    path.append(list);

    grid.append(brand, path);
    screen.append(grid);
    root.append(screen);
  }

  function icon(name, className) {
    const img = doc.createElement('img');
    img.src = `${ICON_DIR}/${name}.svg`;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    if (className) img.className = className;
    return img;
  }

  function ledgeButton(label, id, iconName, secondary, onClick) {
    const b = el('button', secondary ? 'ledge-button ledge-button--secondary' : 'ledge-button');
    b.type = 'button';
    b.id = id;
    b.append(icon(iconName, 'ledge-button__icon'), el('span', null, label));
    b.addEventListener('click', onClick);
    return b;
  }

  function updateMute(btn) {
    const muted = audioManager ? audioManager.isMuted : false;
    btn.replaceChildren(
      icon(muted ? 'speaker-off' : 'speaker-on', 'menu-header__icon'),
      el('span', null, muted ? 'Sound: Off' : 'Sound: On')
    );
    btn.setAttribute('aria-pressed', String(muted));
  }

  function hideMenu() {
    if (screen) screen.remove();
    screen = null;
  }

  return { showMenu, hideMenu, selectLevel, renderer, destroy: () => {
    hideMenu();
    doc.removeEventListener('click', unlockAudio, true);
    doc.removeEventListener('keydown', unlockAudio, true);
  } };
}

/** Browser bootstrap: loads tokens, levels and progress, then shows the Menu. */
export async function main({ startRun, document: doc = globalThis.document } = {}) {
  const root = doc.getElementById('game-area');
  const { tokens } = await loadTokens();
  const progressStore = new ProgressStore();
  const levelLoader = new LevelDataLoader(new URL('./data/levels.json', import.meta.url).href);
  let levels = [];
  let levelError;
  try {
    levels = await levelLoader.load();
  } catch (err) {
    console.error(err);
    levelError = 'Levels could not be loaded.';
  }
  const audioManager = new AudioManager();
  let app = null;
  let runScreen = null;
  const realStartRun = (levelNumber) => {
    if (!runScreen) {
      const stateMachine = new StateMachine();
      const engine = new QuizEngine({
        levelData: levelLoader,
        stateMachine,
        progressStore,
        timerFactory: (duration) => new Timer(duration)
      });
      runScreen = createRunScreen({
        document: doc,
        root,
        engine,
        stateMachine,
        renderer: app.renderer,
        audioManager,
        corruptText,
        levelCount: levels.length,
        onExit: () => app.showMenu(),
        onGameOver: () =>
          runGameOverSequence({
            engine,
            renderer: app.renderer,
            audioManager,
            onExit: () => runScreen.exit()
          })
      });
    }
    app.hideMenu();
    try {
      runScreen.start(levelNumber); // throws LevelLoadError; the Menu reports it
    } catch (err) {
      app.showMenu();
      throw err;
    }
  };
  app = createApp({
    document: doc, root, tokens, progressStore, levels, audioManager,
    startRun: startRun ?? realStartRun, levelError
  });
  app.showMenu();
  return app;
}
