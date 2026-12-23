/*
 * src/ui.js — M2-3 NPC interaction prompt + two-tier chest-location dialogue UI,
 * plus M3-1 treasure prompt, M3-2 puzzle overlay / answer validation and
 * M3-3 opening story / persistent HUD / reward cards / Game Over / local save.
 *
 * Classic same-origin script (no imports, fetch, external libraries or network
 * resources; only the bundled same-origin assets/bgm.mp3 is used as audio).
 * Loaded by the small bridge at the end of data/campus.js because index.html and
 * src/main.js are outside this Issue's file set. Auto-mounts as the
 * "npcInteraction" module once the player + npc modules are running.
 *
 * Data (interaction radius, every NPC's two hint tiers and the matching chest id)
 * lives in window.CampusData.npcInteractions in data/campus.js. This file only
 * renders it and handles proximity / input:
 *   - nearest NPC within the radius -> one small clickable "按 E 与 XXX 交谈" prompt
 *   - E on the prompt or a click/tap on it opens the dialogue box
 *   - first conversation with an NPC shows that NPC's tier-1 "大致方向" text;
 *     the second and later conversations show tier-2 "更具体的位置" text
 *   - E, Escape or a close button closes it; while open player movement input is
 *     zeroed, any camera drag is cancelled and the modal layer covers the canvas
 *     so pointer/wheel camera input cannot reach it; closing restores everything
 *
 * Runtime handle exposed on context.npcInteraction:
 *   { count, interactionRadius, getHintLevel(id), getState(), resetHints(),
 *     update(deltaSeconds, elapsedSeconds), dispose() }
 *
 * M3-1 / M3-2 / M3-3 additions (only src/ui.js + src/treasure.js are in scope):
 *   - At the bottom of this file load data/puzzles.js + src/treasure.js as
 *     same-origin classic scripts, then mount the "treasureInteraction" module
 *     after the "treasure" module is running.
 *   - A treasure prompt ("按 E 调查") + a data-driven HTML overlay puzzle modal:
 *     title / prompt / text input (plus clickable option buttons for choice
 *     puzzles) / two sequential hint buttons / submit button / inline feedback.
 *     The modal locks movement, is not closed by backdrop clicks, is submitted
 *     with Enter, closed with Esc or its buttons, and traps Tab within the card.
 *   - Input is normalized (trim, collapse spaces, full-width -> half-width,
 *     lower-case) and compared with both puzzle.acceptedAnswers and puzzle.answer.
 *     Empty/whitespace input is rejected without touching progress. A wrong answer
 *     shows puzzle.feedback.wrong and leaves progress untouched for retry.
 *     A correct answer calls context.treasures.openChest(id) exactly once and
 *     closes the puzzle modal immediately; the subscribed 'opened' event then
 *     updates the HUD/save and opens the stage reward card (or, at 5/5, Game Over).
 *   - NPC prompt and treasure prompt are mutually exclusive: while an
 *     unopened chest is in range (or the puzzle modal is open), the NPC
 *     prompt yields so E never opens two things at once.
 *
 * M3-3 flow:
 *   - No saved run -> 3-page opening story (next/prev/skip); the run clock starts
 *     after the opening. A saved partial run skips the opening and restores HUD.
 *   - Every correct answer shows its stage reward card (story text + fragment);
 *     "继续探索"/Esc closes it. 5/5 opens the ending + Game Over summary:
 *     completion, total time, accuracy, fragment list, restart buttons, confetti.
 *   - localStorage key SAVE_STORAGE_KEY stores { version, started, opened,
 *     elapsedSeconds, attempts }; a refresh restores opened chests, HUD, timer
 *     and attempts. Malformed/blocked storage is ignored without throwing.
 *   - "重新开始"/R and "重置进度" restore spawn, clear hints/chests/progress/save,
 *     close every overlay and replay the opening story without a page refresh.
 *   - Audio: assets/bgm.mp3 loops at a moderate default volume (0.25), starts only
 *     after the first click/keydown, ducks while a story/puzzle/reward/Game Over
 *     overlay is open, and has explicit mute + volume controls. Mute/volume
 *     preferences persist under AUDIO_STORAGE_KEY. Correct answers, chest opens
 *     and Game Over play short synthesized Web Audio cues (no sound files needed);
 *     mute also disables those cues.
 *
 * Runtime handle exposed on context.treasureInteraction:
 *   { getState(), isModalOpen(), isBlockingOverlay(), refreshPrompt(),
 *     openPuzzle(), closePuzzle(), restart(), update(), dispose() }
 */
(function (global) {
  'use strict';

  var UI_CONFIG = Object.freeze({
    defaultInteractionRadius: 3.2,
    defaultSwitchMargin: 0.35
  });
  var SAVE_STORAGE_KEY = 'campus-treasure:progress:v1';
  var AUDIO_STORAGE_KEY = 'campus-treasure:audio:v1';
  var AUDIO_DEFAULT_VOLUME = 0.25;
  var AUDIO_DUCK_FACTOR = 0.28;
  var AUDIO_VOLUME_STEP = 0.05;
  var INFERENCE_ENDPOINT = 'http://127.0.0.1:8000/predict';
  var INFERENCE_TIMEOUT_MS = 3500;

  // M6-2: only lightweight, in-memory counters. Nothing here is persisted or
  // fed back into gameplay; existing save data and puzzle/treasure behavior stay intact.
  function createGameTelemetry() {
    var counters = {
      wrongAnswers: 0,
      npcTalks: 0,
      hintsUsed: 0,
      restarts: 0,
      moveDistance: 0,
      lastX: null,
      lastZ: null
    };

    return {
      recordWrongAnswer: function () {
        counters.wrongAnswers += 1;
      },
      setWrongAnswers: function (value) {
        var count = Math.floor(Number(value));
        counters.wrongAnswers = isFinite(count) && count > 0 ? count : 0;
      },
      recordNpcTalk: function () {
        counters.npcTalks += 1;
      },
      recordHintUsed: function () {
        counters.hintsUsed += 1;
      },
      noteRestart: function () {
        counters.restarts += 1;
        counters.wrongAnswers = 0;
        counters.npcTalks = 0;
        counters.hintsUsed = 0;
        counters.moveDistance = 0;
        counters.lastX = null;
        counters.lastZ = null;
      },
      updateMovement: function (player, active) {
        var position = player && player.position;
        if (!position || !isFinite(position.x) || !isFinite(position.z)) {
          counters.lastX = null;
          counters.lastZ = null;
          return;
        }
        if (!active || counters.lastX === null || counters.lastZ === null) {
          counters.lastX = position.x;
          counters.lastZ = position.z;
          return;
        }
        var step = Math.hypot(position.x - counters.lastX, position.z - counters.lastZ);
        if (isFinite(step)) counters.moveDistance += step;
        counters.lastX = position.x;
        counters.lastZ = position.z;
      },
      getCounters: function () {
        return {
          wrongAnswers: counters.wrongAnswers,
          npcTalks: counters.npcTalks,
          hintsUsed: counters.hintsUsed,
          restarts: counters.restarts,
          moveDistance: counters.moveDistance
        };
      }
    };
  }

  function ensureGameTelemetry(context) {
    if (!context.telemetry || typeof context.telemetry.getCounters !== 'function') {
      context.telemetry = createGameTelemetry();
    }
    return context.telemetry;
  }

  function formatDuration(totalSeconds) {
    var seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    var minutes = Math.floor(seconds / 60);
    seconds %= 60;
    var pad = function (value) { return value < 10 ? '0' + value : String(value); };
    if (minutes >= 60) {
      var hours = Math.floor(minutes / 60);
      minutes %= 60;
      return hours + ':' + pad(minutes) + ':' + pad(seconds);
    }
    return pad(minutes) + ':' + pad(seconds);
  }

  var STYLE = [
    '.campus-npc-prompt {',
    '  position: absolute;',
    '  left: 50%;',
    '  bottom: 88px;',
    '  z-index: 8;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  gap: 10px;',
    '  max-width: calc(100vw - 24px);',
    '  margin: 0;',
    '  padding: 8px 16px 8px 9px;',
    '  border: 1px solid rgba(247, 216, 139, 0.6);',
    '  border-radius: 999px;',
    '  background: linear-gradient(180deg, rgba(11, 34, 38, 0.95), rgba(5, 19, 25, 0.96));',
    '  box-shadow: 0 14px 36px rgba(0, 12, 20, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;',
    '  color: #fff7e2;',
    '  font: 600 14px/1.45 "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;',
    '  letter-spacing: 0.02em;',
    '  text-align: left;',
    '  cursor: pointer;',
    '  transform: translateX(-50%);',
    '  -webkit-backdrop-filter: blur(10px);',
    '  backdrop-filter: blur(10px);',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '  animation: campus-npc-prompt-in 0.18s ease-out both;',
    '}',
    '.campus-npc-prompt:hover {',
    '  border-color: rgba(255, 232, 166, 0.95);',
    '  background: linear-gradient(180deg, rgba(16, 48, 50, 0.97), rgba(7, 26, 30, 0.97));',
    '}',
    '.campus-npc-prompt:focus-visible {',
    '  outline: 2px solid #8fe3c2;',
    '  outline-offset: 3px;',
    '}',
    '.campus-npc-prompt__key {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  flex: 0 0 auto;',
    '  min-width: 27px;',
    '  height: 27px;',
    '  padding: 0 6px;',
    '  border: 1px solid rgba(143, 227, 194, 0.55);',
    '  border-bottom-color: rgba(143, 227, 194, 0.85);',
    '  border-radius: 8px;',
    '  background: rgba(143, 227, 194, 0.14);',
    '  color: #eafff8;',
    '  font: 700 12px/1 "Cascadia Mono", "Consolas", ui-monospace, monospace;',
    '}',
    '.campus-npc-prompt__text { min-width: 0; }',
    '.campus-npc-prompt__tap {',
    '  flex: 0 0 auto;',
    '  padding-left: 10px;',
    '  border-left: 1px solid rgba(182, 225, 212, 0.24);',
    '  color: #9fb9b3;',
    '  font-size: 11.5px;',
    '  font-weight: 500;',
    '  white-space: nowrap;',
    '}',
    '.campus-npc-dialog {',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: 40;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  padding: 24px 24px 76px;',
    '  background: radial-gradient(circle at 50% 45%, rgba(7, 27, 32, 0.45), rgba(2, 9, 14, 0.74));',
    '  -webkit-backdrop-filter: blur(5px);',
    '  backdrop-filter: blur(5px);',
    '}',
    '.campus-npc-dialog[hidden] { display: none !important; }',
    '.campus-npc-dialog__card {',
    '  position: relative;',
    '  width: min(580px, 100%);',
    '  max-height: calc(100vh - 100px);',
    '  overflow: auto;',
    '  padding: 30px 32px 24px;',
    '  border: 1px solid rgba(247, 216, 139, 0.34);',
    '  border-radius: 24px;',
    '  background: linear-gradient(155deg, rgba(17, 49, 50, 0.98) 0%, rgba(8, 26, 32, 0.985) 58%, rgba(6, 19, 25, 0.99) 100%);',
    '  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255, 255, 255, 0.045) inset, inset 0 1px 0 rgba(255, 255, 255, 0.1);',
    '  color: #f1f7f5;',
    '  text-align: left;',
    '  outline: none;',
    '  animation: campus-npc-dialog-in 0.2s ease-out both;',
    '}',
    '.campus-npc-dialog__card::before {',
    '  content: "";',
    '  position: absolute;',
    '  top: 0;',
    '  left: 32px;',
    '  right: 32px;',
    '  height: 2px;',
    '  border-radius: 0 0 2px 2px;',
    '  background: linear-gradient(90deg, rgba(247, 216, 139, 0), rgba(247, 216, 139, 0.75), rgba(143, 227, 194, 0.65), rgba(143, 227, 194, 0));',
    '}',
    '.campus-npc-dialog__x {',
    '  position: absolute;',
    '  top: 15px;',
    '  right: 15px;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  width: 34px;',
    '  height: 34px;',
    '  padding: 0;',
    '  border: 1px solid rgba(182, 225, 212, 0.22);',
    '  border-radius: 50%;',
    '  background: rgba(255, 255, 255, 0.04);',
    '  color: #bfd9d2;',
    '  font: 400 22px/1 "Segoe UI", system-ui, sans-serif;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;',
    '}',
    '.campus-npc-dialog__x:hover {',
    '  border-color: rgba(247, 216, 139, 0.65);',
    '  background: rgba(247, 216, 139, 0.12);',
    '  color: #fff2cf;',
    '}',
    '.campus-npc-dialog__kicker {',
    '  margin: 0 0 8px;',
    '  color: #f7d88b;',
    '  font-size: 11px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.22em;',
    '}',
    '.campus-npc-dialog__name {',
    '  margin: 0;',
    '  color: #fffaf0;',
    '  font-family: "STZhongsong", "Songti SC", "SimSun", "Noto Serif SC", "Source Han Serif SC", serif;',
    '  font-size: 30px;',
    '  font-weight: 700;',
    '  line-height: 1.25;',
    '  letter-spacing: 0.08em;',
    '}',
    '.campus-npc-dialog__role {',
    '  margin: 6px 0 0;',
    '  color: #9fb9b3;',
    '  font-size: 12.5px;',
    '  letter-spacing: 0.06em;',
    '}',
    '.campus-npc-dialog__hint {',
    '  margin: 22px 0 0;',
    '  padding: 16px 18px 18px;',
    '  border: 1px solid rgba(143, 227, 194, 0.18);',
    '  border-left: 3px solid rgba(247, 216, 139, 0.7);',
    '  border-radius: 4px 16px 16px 4px;',
    '  background: linear-gradient(90deg, rgba(247, 216, 139, 0.075), rgba(143, 227, 194, 0.035));',
    '}',
    '.campus-npc-dialog__hint-head {',
    '  display: flex;',
    '  align-items: center;',
    '  flex-wrap: wrap;',
    '  gap: 8px 12px;',
    '  margin: 0 0 8px;',
    '}',
    '.campus-npc-dialog__level {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  padding: 3px 9px;',
    '  border: 1px solid rgba(143, 227, 194, 0.35);',
    '  border-radius: 999px;',
    '  color: #8fe3c2;',
    '  font-size: 11px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.08em;',
    '  white-space: nowrap;',
    '}',
    '.campus-npc-dialog__label {',
    '  color: #f7d88b;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.04em;',
    '}',
    '.campus-npc-dialog__text {',
    '  margin: 0;',
    '  color: #eef8f4;',
    '  font-size: 15.5px;',
    '  line-height: 1.95;',
    '  letter-spacing: 0.02em;',
    '  overflow-wrap: anywhere;',
    '}',
    '.campus-npc-dialog__footer {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  flex-wrap: wrap;',
    '  gap: 12px 18px;',
    '  margin-top: 22px;',
    '}',
    '.campus-npc-dialog__keys {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  flex-wrap: wrap;',
    '  gap: 6px;',
    '  color: #9fb9b3;',
    '  font-size: 12px;',
    '}',
    '.campus-npc-dialog__keys kbd {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  min-width: 22px;',
    '  height: 22px;',
    '  padding: 0 6px;',
    '  border: 1px solid rgba(143, 227, 194, 0.3);',
    '  border-bottom-color: rgba(143, 227, 194, 0.55);',
    '  border-radius: 6px;',
    '  background: rgba(143, 227, 194, 0.09);',
    '  color: #e6fff8;',
    '  font: 600 11px/1 "Cascadia Mono", "Consolas", ui-monospace, monospace;',
    '}',
    '.campus-npc-dialog__close {',
    '  padding: 10px 20px;',
    '  border: 1px solid rgba(247, 216, 139, 0.55);',
    '  border-radius: 999px;',
    '  background: rgba(247, 216, 139, 0.12);',
    '  color: #fff0c4;',
    '  font: inherit;',
    '  font-size: 13.5px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.04em;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;',
    '}',
    '.campus-npc-dialog__close:hover {',
    '  border-color: rgba(247, 216, 139, 0.9);',
    '  background: rgba(247, 216, 139, 0.22);',
    '}',
    '.campus-npc-dialog__close:active { transform: translateY(1px); }',
    '.campus-npc-dialog__x:focus-visible,',
    '.campus-npc-dialog__close:focus-visible {',
    '  outline: 2px solid #8fe3c2;',
    '  outline-offset: 3px;',
    '}',
    '@keyframes campus-npc-prompt-in {',
    '  from { opacity: 0; transform: translate(-50%, 8px); }',
    '  to { opacity: 1; transform: translate(-50%, 0); }',
    '}',
    '@keyframes campus-npc-dialog-in {',
    '  from { opacity: 0; transform: translateY(10px) scale(0.985); }',
    '  to { opacity: 1; transform: none; }',
    '}',
    '@media (max-width: 560px) {',
    '  .campus-npc-prompt {',
    '    bottom: 100px;',
    '    gap: 8px;',
    '    padding: 7px 12px 7px 8px;',
    '    font-size: 12.5px;',
    '  }',
    '  .campus-npc-prompt__tap { display: none; }',
    '  .campus-npc-dialog { padding: 12px 12px 64px; }',
    '  .campus-npc-dialog__card {',
    '    max-height: calc(100vh - 76px);',
    '    padding: 24px 20px 18px;',
    '    border-radius: 18px;',
    '  }',
    '  .campus-npc-dialog__name { font-size: 25px; }',
    '  .campus-npc-dialog__hint {',
    '    margin-top: 16px;',
    '    padding: 13px 13px 14px;',
    '  }',
    '  .campus-npc-dialog__text {',
    '    font-size: 14.5px;',
    '    line-height: 1.85;',
    '  }',
    '  .campus-npc-dialog__footer { margin-top: 16px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .campus-npc-prompt, .campus-npc-dialog__card { animation: none; }',
    '  .campus-npc-dialog__x, .campus-npc-dialog__close { transition: none; }',
    '}'
  ].join('\n');

  /* ------------------------------------------------- M3-1 prompt + puzzle UI */

  var TREASURE_STYLE = [
    '.campus-chest-prompt {',
    '  border-color: rgba(247, 216, 139, 0.55);',
    '}',
    '.campus-chest-prompt .campus-npc-prompt__key {',
    '  border-color: rgba(247, 216, 139, 0.55);',
    '  border-bottom-color: rgba(247, 216, 139, 0.86);',
    '  background: rgba(247, 216, 139, 0.14);',
    '  color: #fff2cb;',
    '}',
    '.campus-puzzle {',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: 46;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  padding: 24px 24px 76px;',
    '  background: radial-gradient(circle at 50% 42%, rgba(8, 30, 35, 0.52), rgba(2, 9, 14, 0.83));',
    '  -webkit-backdrop-filter: blur(6px);',
    '  backdrop-filter: blur(6px);',
    '}',
    '.campus-puzzle[hidden] { display: none !important; }',
    '.campus-puzzle [hidden] { display: none !important; }',
    '.campus-puzzle__card {',
    '  position: relative;',
    '  width: min(660px, 100%);',
    '  max-height: calc(100vh - 100px);',
    '  overflow: auto;',
    '  padding: 30px 32px 24px;',
    '  border: 1px solid rgba(247, 216, 139, 0.38);',
    '  border-radius: 24px;',
    '  background: linear-gradient(155deg, rgba(17, 49, 50, 0.985) 0%, rgba(8, 26, 32, 0.99) 58%, rgba(6, 19, 25, 0.995) 100%);',
    '  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.045) inset, inset 0 1px 0 rgba(255, 255, 255, 0.1);',
    '  color: #f1f7f5;',
    '  text-align: left;',
    '  outline: none;',
    '  animation: campus-npc-dialog-in 0.2s ease-out both;',
    '}',
    '.campus-puzzle__card::before {',
    '  content: "";',
    '  position: absolute;',
    '  top: 0;',
    '  left: 32px;',
    '  right: 32px;',
    '  height: 2px;',
    '  border-radius: 0 0 2px 2px;',
    '  background: linear-gradient(90deg, rgba(247, 216, 139, 0), rgba(247, 216, 139, 0.78), rgba(143, 227, 194, 0.65), rgba(143, 227, 194, 0));',
    '}',
    '.campus-puzzle__x {',
    '  position: absolute;',
    '  top: 15px;',
    '  right: 15px;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  width: 34px;',
    '  height: 34px;',
    '  padding: 0;',
    '  border: 1px solid rgba(182, 225, 212, 0.22);',
    '  border-radius: 50%;',
    '  background: rgba(255, 255, 255, 0.04);',
    '  color: #bfd9d2;',
    '  font: 400 22px/1 "Segoe UI", system-ui, sans-serif;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;',
    '}',
    '.campus-puzzle__x:hover {',
    '  border-color: rgba(247, 216, 139, 0.65);',
    '  background: rgba(247, 216, 139, 0.12);',
    '  color: #fff2cf;',
    '}',
    '.campus-puzzle__kicker {',
    '  margin: 0 0 8px;',
    '  color: #f7d88b;',
    '  font-size: 11px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.18em;',
    '}',
    '.campus-puzzle__title {',
    '  margin: 0;',
    '  padding-right: 28px;',
    '  color: #fffaf0;',
    '  font-family: "STZhongsong", "Songti SC", "SimSun", "Noto Serif SC", "Source Han Serif SC", serif;',
    '  font-size: clamp(25px, 4.5vw, 32px);',
    '  font-weight: 700;',
    '  line-height: 1.25;',
    '  letter-spacing: 0.06em;',
    '}',
    '.campus-puzzle__meta {',
    '  margin: 7px 0 0;',
    '  color: #9fb9b3;',
    '  font-size: 12.5px;',
    '  letter-spacing: 0.04em;',
    '}',
    '.campus-puzzle__prompt {',
    '  margin: 20px 0 0;',
    '  padding: 17px 18px 18px;',
    '  border: 1px solid rgba(143, 227, 194, 0.16);',
    '  border-left: 3px solid rgba(247, 216, 139, 0.68);',
    '  border-radius: 4px 14px 14px 4px;',
    '  background: rgba(3, 15, 20, 0.43);',
    '  color: #edf7f2;',
    '  font: 15px/1.9 "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;',
    '  white-space: pre-wrap;',
    '  overflow-wrap: anywhere;',
    '  tab-size: 4;',
    '}',
    '.campus-puzzle__form { margin-top: 16px; }',
    '.campus-puzzle__label {',
    '  display: block;',
    '  margin: 0 0 7px;',
    '  color: #c9dfd8;',
    '  font-size: 12.5px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.06em;',
    '}',
    '.campus-puzzle__answer-row {',
    '  display: flex;',
    '  gap: 10px;',
    '  align-items: stretch;',
    '}',
    '.campus-puzzle__input {',
    '  flex: 1 1 auto;',
    '  min-width: 0;',
    '  padding: 11px 14px;',
    '  border: 1px solid rgba(143, 227, 194, 0.28);',
    '  border-radius: 12px;',
    '  background: rgba(3, 15, 20, 0.55);',
    '  color: #f5fffa;',
    '  font: 16px/1.4 "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;',
    '  letter-spacing: 0.02em;',
    '  outline: none;',
    '  transition: border-color 0.15s ease, box-shadow 0.15s ease;',
    '}',
    '.campus-puzzle__input::placeholder { color: #76928c; }',
    '.campus-puzzle__input:focus {',
    '  border-color: #8fe3c2;',
    '  box-shadow: 0 0 0 3px rgba(143, 227, 194, 0.14);',
    '}',
    '.campus-puzzle__input:disabled { opacity: 0.5; }',
    '.campus-puzzle__submit {',
    '  flex: 0 0 auto;',
    '  padding: 10px 20px;',
    '  border: 1px solid rgba(247, 216, 139, 0.55);',
    '  border-radius: 12px;',
    '  background: rgba(247, 216, 139, 0.13);',
    '  color: #fff0c4;',
    '  font: inherit;',
    '  font-size: 13.5px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.04em;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;',
    '}',
    '.campus-puzzle__submit:hover {',
    '  border-color: rgba(247, 216, 139, 0.9);',
    '  background: rgba(247, 216, 139, 0.22);',
    '}',
    '.campus-puzzle__submit:active { transform: translateY(1px); }',
    '.campus-puzzle__submit:disabled { opacity: 0.45; cursor: default; }',
    '.campus-puzzle__format {',
    '  margin: 9px 0 0;',
    '  color: #9fb9b3;',
    '  font-size: 12.5px;',
    '  line-height: 1.65;',
    '}',
    '.campus-puzzle__feedback {',
    '  margin: 12px 0 0;',
    '  padding: 9px 12px 10px;',
    '  border-left: 3px solid rgba(143, 227, 194, 0.6);',
    '  border-radius: 3px 10px 10px 3px;',
    '  background: rgba(143, 227, 194, 0.07);',
    '  color: #d9f4ea;',
    '  font-size: 13.5px;',
    '  line-height: 1.75;',
    '}',
    '.campus-puzzle__feedback--wrong {',
    '  border-left-color: rgba(255, 151, 126, 0.82);',
    '  background: rgba(255, 125, 104, 0.08);',
    '  color: #ffd2c6;',
    '}',
    '.campus-puzzle__feedback--info {',
    '  border-left-color: rgba(247, 216, 139, 0.72);',
    '  background: rgba(247, 216, 139, 0.07);',
    '  color: #f6e4b8;',
    '}',
    '.campus-puzzle__hints {',
    '  margin-top: 17px;',
    '  padding-top: 14px;',
    '  border-top: 1px solid rgba(182, 225, 212, 0.12);',
    '}',
    '.campus-puzzle__hint-head {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  flex-wrap: wrap;',
    '  gap: 8px 12px;',
    '}',
    '.campus-puzzle__hint-title {',
    '  color: #b8d8cf;',
    '  font-size: 12.5px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.08em;',
    '}',
    '.campus-puzzle__hint-buttons {',
    '  display: flex;',
    '  flex-wrap: wrap;',
    '  gap: 7px;',
    '}',
    '.campus-puzzle__hint-button {',
    '  padding: 5px 12px;',
    '  border: 1px solid rgba(143, 227, 194, 0.3);',
    '  border-radius: 999px;',
    '  background: rgba(143, 227, 194, 0.07);',
    '  color: #b8eee0;',
    '  font: inherit;',
    '  font-size: 12px;',
    '  font-weight: 600;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '}',
    '.campus-puzzle__hint-button:hover { border-color: rgba(143, 227, 194, 0.72); color: #effff9; }',
    '.campus-puzzle__hint-button:disabled { opacity: 0.5; cursor: default; }',
    '.campus-puzzle__hint-list {',
    '  margin: 11px 0 0;',
    '  padding: 0;',
    '  list-style: none;',
    '}',
    '.campus-puzzle__hint-item {',
    '  margin: 0 0 8px;',
    '  padding: 9px 12px 10px;',
    '  border-left: 2px solid rgba(247, 216, 139, 0.58);',
    '  border-radius: 3px 10px 10px 3px;',
    '  background: rgba(247, 216, 139, 0.055);',
    '}',
    '.campus-puzzle__hint-label {',
    '  display: block;',
    '  margin: 0 0 2px;',
    '  color: #f4d58a;',
    '  font-size: 12px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.05em;',
    '}',
    '.campus-puzzle__hint-text {',
    '  margin: 0;',
    '  color: #e2efe9;',
    '  font-size: 13.5px;',
    '  line-height: 1.8;',
    '}',
    '.campus-puzzle__options {',
    '  display: grid;',
    '  grid-template-columns: repeat(2, minmax(0, 1fr));',
    '  gap: 8px;',
    '  margin-top: 12px;',
    '}',
    '.campus-puzzle__option {',
    '  padding: 8px 12px;',
    '  border: 1px solid rgba(143, 227, 194, 0.22);',
    '  border-radius: 10px;',
    '  background: rgba(3, 15, 20, 0.4);',
    '  color: #d9ede8;',
    '  font: inherit;',
    '  font-size: 13.5px;',
    '  line-height: 1.6;',
    '  text-align: left;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '}',
    '.campus-puzzle__option:hover { border-color: rgba(143, 227, 194, 0.6); color: #f4fffb; }',
    '.campus-puzzle__option[aria-pressed="true"] {',
    '  border-color: rgba(247, 216, 139, 0.85);',
    '  background: rgba(247, 216, 139, 0.13);',
    '  color: #fff2cf;',
    '}',
    '.campus-puzzle__footer {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  flex-wrap: wrap;',
    '  gap: 12px 18px;',
    '  margin-top: 20px;',
    '}',
    '.campus-puzzle__keys {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  flex-wrap: wrap;',
    '  gap: 6px;',
    '  color: #9fb9b3;',
    '  font-size: 12px;',
    '}',
    '.campus-puzzle__keys kbd {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  min-width: 22px;',
    '  height: 22px;',
    '  padding: 0 6px;',
    '  border: 1px solid rgba(143, 227, 194, 0.3);',
    '  border-bottom-color: rgba(143, 227, 194, 0.55);',
    '  border-radius: 6px;',
    '  background: rgba(143, 227, 194, 0.09);',
    '  color: #e6fff8;',
    '  font: 600 11px/1 "Cascadia Mono", "Consolas", ui-monospace, monospace;',
    '}',
    '.campus-puzzle__close {',
    '  padding: 8px 18px;',
    '  border: 1px solid rgba(182, 225, 212, 0.3);',
    '  border-radius: 999px;',
    '  background: rgba(255, 255, 255, 0.035);',
    '  color: #cfe5de;',
    '  font: inherit;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '}',
    '.campus-puzzle__close:hover { border-color: rgba(247, 216, 139, 0.7); color: #fff2cf; }',
    '.campus-fragment-toast {',
    '  position: absolute;',
    '  top: 22px;',
    '  left: 50%;',
    '  z-index: 44;',
    '  width: min(470px, calc(100vw - 28px));',
    '  padding: 12px 18px 13px;',
    '  border: 1px solid rgba(247, 216, 139, 0.48);',
    '  border-radius: 16px;',
    '  background: linear-gradient(155deg, rgba(19, 51, 50, 0.97), rgba(7, 24, 30, 0.985));',
    '  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08);',
    '  color: #fff7e2;',
    '  text-align: center;',
    '  pointer-events: none;',
    '  transform: translateX(-50%);',
    '}',
    '.campus-fragment-toast[hidden] { display: none !important; }',
    '.campus-fragment-toast__kicker {',
    '  margin: 0 0 2px;',
    '  color: #f7d88b;',
    '  font-size: 11px;',
    '  font-weight: 700;',
    '  letter-spacing: 0.16em;',
    '}',
    '.campus-fragment-toast__title {',
    '  margin: 0;',
    '  color: #fff4d6;',
    '  font-family: "STZhongsong", "Songti SC", "SimSun", Georgia, serif;',
    '  font-size: 21px;',
    '  font-weight: 700;',
    '  letter-spacing: 0.06em;',
    '}',
    '.campus-fragment-toast__text {',
    '  margin: 4px 0 0;',
    '  color: #d7e8e2;',
    '  font-size: 13px;',
    '  line-height: 1.7;',
    '  white-space: pre-line;',
    '}',
    '.campus-puzzle__x:focus-visible,',
    '.campus-puzzle__close:focus-visible,',
    '.campus-puzzle__submit:focus-visible,',
    '.campus-puzzle__hint-button:focus-visible,',
    '.campus-puzzle__option:focus-visible { outline: 2px solid #8fe3c2; outline-offset: 3px; }',
    '@media (max-width: 560px) {',
    '  .campus-puzzle { padding: 10px 10px 64px; }',
    '  .campus-puzzle__card {',
    '    max-height: calc(100vh - 74px);',
    '    padding: 23px 16px 17px;',
    '    border-radius: 18px;',
    '  }',
    '  .campus-puzzle__title { font-size: 25px; }',
    '  .campus-puzzle__prompt {',
    '    margin-top: 15px;',
    '    padding: 13px 13px 14px;',
    '    font-size: 13.5px;',
    '    line-height: 1.82;',
    '  }',
    '  .campus-puzzle__answer-row { flex-direction: column; }',
    '  .campus-puzzle__submit { width: 100%; }',
    '  .campus-puzzle__options { grid-template-columns: 1fr; }',
    '  .campus-puzzle__footer { align-items: flex-start; flex-direction: column; margin-top: 16px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .campus-puzzle__card { animation: none; }',
    '  .campus-puzzle__input, .campus-puzzle__submit, .campus-puzzle__x { transition: none; }',
    '}'
  ].join('\n');

  /* --------------------------------------------- M3-3 HUD / story / ending */

  var PROGRESS_STYLE = [
    '.campus-hud {',
    '  position: absolute;',
    '  top: 20px;',
    '  left: 20px;',
    '  z-index: 7;',
    '  width: min(268px, calc(100vw - 32px));',
    '  padding: 12px 14px 11px;',
    '  border: 1px solid rgba(247, 216, 139, 0.28);',
    '  border-radius: 16px;',
    '  background: linear-gradient(155deg, rgba(8, 29, 36, 0.88), rgba(5, 18, 25, 0.92));',
    '  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.05);',
    '  -webkit-backdrop-filter: blur(8px);',
    '  backdrop-filter: blur(8px);',
    '  color: #edf7f2;',
    '  pointer-events: none;',
    '}',
    '.campus-hud__kicker { margin: 0 0 1px; color: #f7d88b; font-size: 10.5px; font-weight: 700; letter-spacing: .18em; }',
    '.campus-hud__progress { margin: 0; color: #fffaf0; font-family: "STZhongsong", "Songti SC", "SimSun", Georgia, serif; font-size: 22px; font-weight: 700; line-height: 1.35; letter-spacing: .04em; white-space: nowrap; }',
    '.campus-hud__objective { margin: 4px 0 0; color: #c8e0d9; font-size: 12px; line-height: 1.55; }',
    '.campus-hud__keys { margin: 4px 0 0; color: #8eaca5; font-size: 10.3px; line-height: 1.55; }',
    '.campus-hud__audio { position: fixed; right: 16px; bottom: 18px; z-index: 90; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 5px 6px; max-width: calc(100vw - 20px); margin: 0; padding: 5px 9px; border: 1px solid rgba(247, 216, 139, 0.26); border-radius: 999px; background: rgba(5, 18, 25, 0.88); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.05); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); color: #edf7f2; pointer-events: auto; }',
    '.campus-hud__audio-button { padding: 3px 8px; border: 1px solid rgba(143, 227, 194, 0.28); border-radius: 999px; background: rgba(143, 227, 194, 0.07); color: #c7e8de; font: inherit; font-size: 10.5px; line-height: 1.5; white-space: nowrap; cursor: pointer; -webkit-appearance: none; appearance: none; }',
    '.campus-hud__audio-button:hover { border-color: rgba(247, 216, 139, 0.7); color: #fff2cf; }',
    '.campus-hud__audio-button:focus-visible { outline: 2px solid #8fe3c2; outline-offset: 2px; }',
    '.campus-hud__audio-button[aria-pressed="true"] { border-color: rgba(255, 179, 157, 0.65); background: rgba(255, 179, 157, 0.1); color: #ffd2c6; }',
    '.campus-hud__volume-value { min-width: 29px; color: #9fb9b3; font-size: 10.5px; line-height: 1.5; font-variant-numeric: tabular-nums; text-align: right; }',
    '.campus-bgm { display: none !important; }',
    '.campus-hud__reset { pointer-events: auto; margin-top: 6px; padding: 3px 10px; border: 1px solid rgba(182, 225, 212, .26); border-radius: 999px; background: rgba(255, 255, 255, .03); color: #a9c7bf; font: inherit; font-size: 10.5px; cursor: pointer; }',
    '.campus-hud__reset:hover { border-color: rgba(255, 179, 157, .65); color: #ffd2c6; }',
    '.campus-hud__reset:focus-visible { outline: 2px solid #8fe3c2; outline-offset: 2px; }',
    '@media (max-width: 1350px) { .campus-hud { top: 132px; left: 16px; } }',
    '@media (max-width: 560px) {',
    '  .campus-hud { top: 100px; left: 10px; width: min(235px, calc(100vw - 20px)); padding: 9px 11px; border-radius: 14px; }',
    '  .campus-hud__progress { font-size: 19px; }',
    '  .campus-hud__objective { font-size: 11.3px; }',
    '  .campus-hud__keys { font-size: 9.5px; }',
    '  .campus-hud__audio { right: 10px; bottom: 10px; padding: 4px 7px; gap: 4px 5px; }',
    '  .campus-hud__audio-button { padding: 3px 7px; font-size: 10px; }',
    '}',
    '.campus-screen {',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: 60;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  padding: 24px 24px 76px;',
    '  background: radial-gradient(circle at 50% 42%, rgba(8, 30, 35, 0.72), rgba(2, 9, 14, 0.93));',
    '  -webkit-backdrop-filter: blur(7px);',
    '  backdrop-filter: blur(7px);',
    '}',
    '.campus-screen[hidden] { display: none !important; }',
    '.campus-screen__card {',
    '  position: relative;',
    '  z-index: 1;',
    '  width: min(620px, 100%);',
    '  max-height: calc(100vh - 100px);',
    '  overflow: auto;',
    '  padding: 30px 32px 26px;',
    '  border: 1px solid rgba(247, 216, 139, 0.36);',
    '  border-radius: 24px;',
    '  background: linear-gradient(155deg, rgba(17, 49, 50, 0.985) 0%, rgba(8, 26, 32, 0.99) 58%, rgba(6, 19, 25, 0.995) 100%);',
    '  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.1);',
    '  color: #f1f7f5;',
    '  text-align: left;',
    '  outline: none;',
    '  animation: campus-npc-dialog-in 0.22s ease-out both;',
    '}',
    '.campus-screen__card--wide { width: min(830px, 100%); }',
    '.campus-screen__kicker { margin: 0 0 7px; color: #f7d88b; font-size: 11px; font-weight: 700; letter-spacing: .18em; }',
    '.campus-screen__title { margin: 0; padding-right: 8px; color: #fffaf0; font-family: "STZhongsong", "Songti SC", "SimSun", "Noto Serif SC", serif; font-size: clamp(26px, 4.4vw, 36px); font-weight: 700; line-height: 1.25; letter-spacing: .06em; }',
    '.campus-screen__primary {',
    '  padding: 10px 20px;',
    '  border: 1px solid rgba(247, 216, 139, 0.55);',
    '  border-radius: 999px;',
    '  background: rgba(247, 216, 139, 0.13);',
    '  color: #fff0c4;',
    '  font: inherit;',
    '  font-size: 13.5px;',
    '  font-weight: 600;',
    '  letter-spacing: 0.04em;',
    '  cursor: pointer;',
    '  -webkit-appearance: none;',
    '  appearance: none;',
    '}',
    '.campus-screen__primary:hover { border-color: rgba(247, 216, 139, 0.9); background: rgba(247, 216, 139, 0.22); }',
    '.campus-screen__primary:disabled { opacity: 0.45; cursor: default; }',
    '.campus-screen__ghost { padding: 9px 17px; border: 1px solid rgba(182, 225, 212, 0.3); border-radius: 999px; background: rgba(255, 255, 255, 0.035); color: #cfe5de; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; -webkit-appearance: none; appearance: none; }',
    '.campus-screen__ghost:hover { border-color: rgba(247, 216, 139, 0.7); color: #fff2cf; }',
    '.campus-screen__ghost:disabled { opacity: 0.4; cursor: default; }',
    '.campus-screen__primary:focus-visible, .campus-screen__ghost:focus-visible { outline: 2px solid #8fe3c2; outline-offset: 3px; }',
    '.campus-opening__page-title { margin: 18px 0 4px; color: #f4d58a; font-size: 14px; font-weight: 700; letter-spacing: 0.08em; }',
    '.campus-opening__text { margin: 0; color: #e6f0ec; font-size: 15.5px; line-height: 2; white-space: pre-line; overflow-wrap: anywhere; }',
    '.campus-opening__actions { display: flex; flex-wrap: wrap; gap: 12px 16px; align-items: center; justify-content: space-between; margin-top: 24px; }',
    '.campus-opening__buttons { display: flex; flex-wrap: wrap; gap: 8px; }',
    '.campus-opening__progress { color: #9fb9b3; font-size: 12.5px; letter-spacing: 0.08em; }',
    '.campus-reward__card { width: min(590px, 100%); }',
    '.campus-reward__fragment { display: inline-flex; align-items: center; margin: 0 0 8px; padding: 4px 12px; border: 1px solid rgba(247, 216, 139, 0.36); border-radius: 999px; background: rgba(247, 216, 139, 0.08); color: #f7d88b; font-size: 12px; font-weight: 600; letter-spacing: 0.05em; }',
    '.campus-reward__feedback { margin: 10px 0 0; color: #cfe7df; font-size: 13.5px; line-height: 1.8; }',
    '.campus-reward__text { margin: 14px 0 0; padding: 16px 18px 17px; border-left: 3px solid rgba(247, 216, 139, 0.68); border-radius: 3px 14px 14px 3px; background: rgba(247, 216, 139, 0.06); color: #edf6f1; font-size: 15px; line-height: 1.95; white-space: pre-line; overflow-wrap: anywhere; }',
    '.campus-reward__progress { margin: 12px 0 0; color: #9fb9b3; font-size: 12.5px; letter-spacing: 0.05em; }',
    '.campus-reward__continue { display: block; width: 100%; margin-top: 18px; border-radius: 12px; padding: 11px 18px; }',
    '.campus-gameover { overflow: hidden; z-index: 65; }',
    '.campus-gameover__card { width: min(830px, 100%); }',
    '.campus-gameover__title { font-size: clamp(30px, 5vw, 44px); }',
    '.campus-gameover__ending { margin: 10px 0 0; color: #e6f1ec; font-size: 14.5px; line-height: 1.95; }',
    '.campus-gameover__final-stage { margin: 12px 0 0; padding: 11px 14px; border-left: 2px solid rgba(247, 216, 139, 0.58); border-radius: 3px 10px 10px 3px; background: rgba(247, 216, 139, 0.05); color: #d6e6e0; font-size: 13px; line-height: 1.8; white-space: pre-line; }',
    '.campus-gameover__stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: 16px 0 0; padding: 0; list-style: none; }',
    '.campus-gameover__stat { padding: 9px 12px 10px; border: 1px solid rgba(182, 225, 212, 0.16); border-radius: 12px; background: rgba(3, 15, 20, 0.34); }',
    '.campus-gameover__stat-label { margin: 0 0 2px; color: #9fb9b3; font-size: 10.5px; letter-spacing: 0.08em; }',
    '.campus-gameover__stat-value { margin: 0; color: #fff6d9; font-size: 21px; font-weight: 700; line-height: 1.35; font-variant-numeric: tabular-nums; white-space: nowrap; }',
    '.campus-gameover__fragments-title { margin: 16px 0 8px; color: #f7d88b; font-size: 11.5px; font-weight: 700; letter-spacing: 0.12em; }',
    '.campus-final-fragments { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }',
    '.campus-final-fragment { padding: 8px 9px 9px; border: 1px solid rgba(247, 216, 139, 0.24); border-radius: 11px; background: rgba(247, 216, 139, 0.06); color: #fff1cc; font-size: 13px; font-weight: 600; text-align: center; }',
    '.campus-final-fragment span { display: block; margin-top: 1px; color: #9cc9bb; font-size: 10.5px; font-weight: 400; }',
    '.campus-gameover__attempts { margin: 10px 0 0; color: #9fb9b3; font-size: 11.5px; line-height: 1.6; }',
    '.campus-gameover__assessment { margin: 13px 0 0; padding: 11px 13px 12px; border: 1px solid rgba(143, 227, 194, 0.3); border-radius: 12px; background: rgba(6, 25, 29, 0.62); color: #e0fff4; }',
    '.campus-gameover__assessment-title { display: flex; align-items: center; gap: 6px; margin: 0 0 4px; color: #f7d88b; font-size: 11.5px; font-weight: 700; letter-spacing: 0.12em; }',
    '.campus-gameover__assessment-title::before { content: "◆"; color: #8fe3c2; font-size: 8px; }',
    '.campus-gameover__assessment-text { margin: 0; color: inherit; font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }',
    '.campus-gameover__assessment[data-state="loading"] { border-color: rgba(182, 225, 212, 0.18); color: #b8d4cc; }',
    '.campus-gameover__assessment[data-state="error"] { border-color: rgba(255, 179, 157, 0.45); background: rgba(255, 125, 104, 0.08); color: #ffd2c6; }',
    '.campus-gameover__assessment[data-state="error"] .campus-gameover__assessment-title { color: #ffb39d; }',
    '.campus-gameover__assessment[data-state="success"] { border-color: rgba(143, 227, 194, 0.42); }',
    '.campus-gameover__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 16px; }',
    '.campus-gameover__hint { margin: 10px 0 0; color: #8daba4; font-size: 11.5px; text-align: right; }',
    '.campus-gameover__hint kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border: 1px solid rgba(143, 227, 194, 0.3); border-radius: 5px; background: rgba(143, 227, 194, 0.09); color: #e6fff8; font: 600 10.5px/1 "Cascadia Mono", Consolas, monospace; }',
    '.campus-confetti { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }',
    '.campus-confetti__piece { position: absolute; top: -12vh; width: 9px; height: 15px; border-radius: 2px; opacity: 0.9; animation-name: campus-confetti-fall; animation-timing-function: linear; animation-iteration-count: infinite; }',
    '@keyframes campus-confetti-fall {',
    '  0% { transform: translate3d(0, -12vh, 0) rotate(0deg); opacity: 0; }',
    '  8% { opacity: 0.95; }',
    '  100% { transform: translate3d(var(--campus-confetti-drift, 0px), 114vh, 0) rotate(740deg); opacity: 0.85; }',
    '}',
    '@media (max-width: 900px) { .campus-final-fragments { grid-template-columns: repeat(3, minmax(0, 1fr)); } }',
    '@media (max-width: 700px) { .campus-gameover__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
    '@media (max-width: 560px) {',
    '  .campus-screen { padding: 10px 10px 64px; }',
    '  .campus-screen__card { max-height: calc(100vh - 74px); padding: 23px 17px 18px; border-radius: 19px; }',
    '  .campus-screen__title { font-size: 26px; }',
    '  .campus-opening__text, .campus-reward__text, .campus-gameover__ending { font-size: 13.8px; line-height: 1.85; }',
    '  .campus-opening__actions { align-items: flex-start; flex-direction: column; }',
    '  .campus-opening__buttons { width: 100%; }',
    '  .campus-opening__buttons .campus-screen__primary { flex: 1; }',
    '  .campus-gameover__title { font-size: 31px; }',
    '  .campus-gameover__stat-value { font-size: 19px; }',
    '  .campus-final-fragments { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
    '  .campus-gameover__actions { justify-content: stretch; }',
    '  .campus-gameover__actions button { flex: 1; }',
    '  .campus-gameover__hint { text-align: left; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .campus-screen__card { animation: none; }',
    '  .campus-confetti { display: none; }',
    '  .campus-screen__primary, .campus-screen__ghost { transition: none; }',
    '}'
  ].join('\n');

  function positiveNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) && number > 0 ? number : fallback;
  }

  function nonNegativeNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) && number >= 0 ? number : fallback;
  }

  function isEditableTarget(target) {
    if (!target || !target.tagName) return false;
    var tag = String(target.tagName).toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
  }

  function focusElement(element) {
    if (!element || typeof element.focus !== 'function') return;
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      try { element.focus(); } catch (ignored) { /* focus is optional */ }
    }
  }

  /** M3-2-ready answer normalization (data file only declares the same rules). */
  function normalizePuzzleAnswer(value) {
    var text = value === undefined || value === null ? '' : String(value);
    text = text.replace(/[\uFF01-\uFF5E]/g, function (character) {
      return String.fromCharCode(character.charCodeAt(0) - 0xFEE0);
    }).replace(/\u3000/g, ' ');
    return text.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  /* ------------------------------------------------------ data (from campus.js) */

  function readInteractionConfig(data) {
    var raw = data && data.npcInteractions;
    if (!raw || !Array.isArray(raw.dialogues) || raw.dialogues.length === 0) {
      throw new Error('data/campus.js 缺少 npcInteractions.dialogues（M2-3 的 NPC 对话数据）。');
    }
    var radius = positiveNumber(raw.radius, UI_CONFIG.defaultInteractionRadius);
    var switchMargin = nonNegativeNumber(raw.switchMargin, UI_CONFIG.defaultSwitchMargin);
    var chestIds = Object.create(null);
    if (Array.isArray(data.chests)) {
      for (var ci = 0; ci < data.chests.length; ci++) chestIds[data.chests[ci].id] = true;
    }
    var byNpcId = Object.create(null);
    var dialogues = [];
    for (var i = 0; i < raw.dialogues.length; i++) {
      var entry = raw.dialogues[i];
      if (!entry || typeof entry.npcId !== 'string' || !entry.npcId) {
        throw new Error('npcInteractions.dialogues[' + i + '] 缺少 npcId。');
      }
      if (byNpcId[entry.npcId]) throw new Error('npcInteractions.dialogues 的 npcId 重复：' + entry.npcId);
      if (typeof entry.chestId !== 'string' || !entry.chestId) {
        throw new Error('NPC 对话缺少 chestId：' + entry.npcId);
      }
      if (Array.isArray(data.chests) && !chestIds[entry.chestId]) {
        throw new Error('NPC 对话引用了不存在的宝箱：' + entry.chestId);
      }
      if (!Array.isArray(entry.tiers) || entry.tiers.length < 2) {
        throw new Error('NPC 对话至少需要两级提示：' + entry.npcId);
      }
      var tiers = [];
      for (var j = 0; j < entry.tiers.length; j++) {
        var tier = entry.tiers[j];
        if (!tier || typeof tier.text !== 'string' || !tier.text.trim()) {
          throw new Error('NPC 对话第 ' + (j + 1) + ' 级文本为空：' + entry.npcId);
        }
        tiers.push({
          tier: j + 1,
          label: typeof tier.label === 'string' && tier.label.trim() ? tier.label.trim() : '第 ' + (j + 1) + ' 级线索',
          text: tier.text.trim()
        });
      }
      var dialogue = {
        npcId: entry.npcId,
        roleLabel: typeof entry.roleLabel === 'string' ? entry.roleLabel.trim() : '',
        chestId: entry.chestId,
        direction: typeof entry.direction === 'string' ? entry.direction.trim() : '',
        tiers: tiers
      };
      byNpcId[dialogue.npcId] = dialogue;
      dialogues.push(dialogue);
    }
    if (Array.isArray(data.npcPaths)) {
      for (var pi = 0; pi < data.npcPaths.length; pi++) {
        var pathId = data.npcPaths[pi] && data.npcPaths[pi].id;
        if (pathId && !byNpcId[pathId]) throw new Error('NPC 缺少交互对话数据：' + pathId);
      }
    }
    return { radius: radius, switchMargin: switchMargin, byNpcId: byNpcId, dialogues: dialogues };
  }

  /* -------------------------------------------------------------------- DOM */

  function buildDom(doc) {
    var mount = doc.getElementById('app') || doc.body;
    if (!mount) throw new Error('NPC 交互界面缺少可挂载的 #app 节点。');
    var style = doc.createElement('style');
    style.id = 'campus-npc-ui-style';
    style.textContent = STYLE;
    (doc.head || doc.documentElement).appendChild(style);

    var prompt = doc.createElement('button');
    prompt.type = 'button';
    prompt.id = 'campus-npc-prompt';
    prompt.className = 'campus-npc-prompt';
    prompt.hidden = true;
    prompt.setAttribute('aria-live', 'polite');
    prompt.innerHTML = [
      '<span class="campus-npc-prompt__key" aria-hidden="true">E</span>',
      '<span class="campus-npc-prompt__text" id="campus-npc-prompt-text"></span>',
      '<span class="campus-npc-prompt__tap" aria-hidden="true">点击交谈</span>'
    ].join('');

    var dialog = doc.createElement('div');
    dialog.id = 'campus-npc-dialog';
    dialog.className = 'campus-npc-dialog';
    dialog.hidden = true;
    dialog.innerHTML = [
      '<div class="campus-npc-dialog__card" role="dialog" aria-modal="true" aria-labelledby="campus-npc-dialog-name" aria-describedby="campus-npc-dialog-text" tabindex="-1">',
      '  <button type="button" class="campus-npc-dialog__x" data-npc-dialog-close="icon" aria-label="关闭对话" title="关闭对话">×</button>',
      '  <p class="campus-npc-dialog__kicker">✦ NPC 对话</p>',
      '  <h2 id="campus-npc-dialog-name" class="campus-npc-dialog__name"></h2>',
      '  <p id="campus-npc-dialog-role" class="campus-npc-dialog__role"></p>',
      '  <div class="campus-npc-dialog__hint">',
      '    <div class="campus-npc-dialog__hint-head">',
      '      <span id="campus-npc-dialog-level" class="campus-npc-dialog__level"></span>',
      '      <span id="campus-npc-dialog-label" class="campus-npc-dialog__label"></span>',
      '    </div>',
      '    <p id="campus-npc-dialog-text" class="campus-npc-dialog__text"></p>',
      '  </div>',
      '  <div class="campus-npc-dialog__footer">',
      '    <span class="campus-npc-dialog__keys"><kbd>E</kbd><span>/</span><kbd>Esc</kbd><span>关闭</span></span>',
      '    <button type="button" id="campus-npc-dialog-close" class="campus-npc-dialog__close" data-npc-dialog-close="button">关闭对话</button>',
      '  </div>',
      '</div>'
    ].join('\n');

    mount.appendChild(prompt);
    mount.appendChild(dialog);

    var dom = {
      mount: mount,
      style: style,
      prompt: prompt,
      promptText: doc.getElementById('campus-npc-prompt-text'),
      dialog: dialog,
      card: dialog.querySelector('.campus-npc-dialog__card'),
      name: doc.getElementById('campus-npc-dialog-name'),
      role: doc.getElementById('campus-npc-dialog-role'),
      level: doc.getElementById('campus-npc-dialog-level'),
      label: doc.getElementById('campus-npc-dialog-label'),
      text: doc.getElementById('campus-npc-dialog-text'),
      closeButtons: dialog.querySelectorAll('[data-npc-dialog-close]')
    };
    if (!dom.promptText || !dom.card || !dom.name || !dom.role || !dom.level || !dom.label || !dom.text || dom.closeButtons.length === 0) {
      if (prompt.parentNode) prompt.parentNode.removeChild(prompt);
      if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
      if (style.parentNode) style.parentNode.removeChild(style);
      throw new Error('NPC 交互界面 DOM 创建不完整。');
    }
    return dom;
  }

  /* ----------------------------------------------------------- interaction */

  function createNpcInteractionSystem(context) {
    var doc = global.document;
    if (!doc) throw new Error('NPC 交互模块需要 document。');
    var data = context.scaffold && context.scaffold.data ? context.scaffold.data : global.CampusData;
    var npcs = context.npcs;
    var player = context.player;
    var input = context.playerInput;
    var cameraRig = context.playerCamera;
    if (!npcs || typeof npcs.getState !== 'function') throw new Error('NPC 交互模块需要 context.npcs（M2-1/M2-2）。');
    if (!player || !player.position) throw new Error('NPC 交互模块需要 context.player。');
    if (!input || typeof input.getAxes !== 'function') throw new Error('NPC 交互模块需要 context.playerInput。');

    var config = readInteractionConfig(data);
    var dom = buildDom(doc);
    var telemetry = ensureGameTelemetry(context);
    var state = {
      disposed: false,
      dialogueNpcId: null,
      dialogueLevel: 0,
      promptNpcId: null,
      hintLevels: Object.create(null),
      inputLocked: false,
      baseGetAxes: null
    };
    for (var hi = 0; hi < config.dialogues.length; hi++) state.hintLevels[config.dialogues[hi].npcId] = 0;

    // M3-1: while a chest is investigable, or its puzzle modal is open, E belongs
    // to the treasure UI. NPC prompts stay hidden so only one action is offered.
    function treasureOwnsPrompt() {
      var interaction = context.treasureInteraction;
      if (!interaction || typeof interaction.isModalOpen !== 'function') return false;
      if (typeof interaction.isBlockingOverlay === 'function' ? interaction.isBlockingOverlay() : interaction.isModalOpen()) return true;
      var treasure = context.treasures;
      if (!treasure || typeof treasure.getNearestInteractable !== 'function' ||
          !player.position || !isFinite(player.position.x) || !isFinite(player.position.z)) return false;
      return !!treasure.getNearestInteractable(player.position.x, player.position.z);
    }

    function hidePrompt() {
      if (state.promptNpcId === null && dom.prompt.hidden) return;
      state.promptNpcId = null;
      dom.prompt.hidden = true;
      dom.prompt.removeAttribute('data-npc-id');
    }

    function showPrompt(npcId) {
      var dialogue = config.byNpcId[npcId];
      var npcState = dialogue ? npcs.getState(npcId) : null;
      if (!dialogue || !npcState) {
        hidePrompt();
        return;
      }
      var name = typeof npcState.name === 'string' && npcState.name ? npcState.name : npcId;
      var label = '按 E 与「' + name + '」交谈';
      if (dom.promptText.textContent !== label) dom.promptText.textContent = label;
      dom.prompt.setAttribute('aria-label', label + '，也可以点击提示打开对话');
      dom.prompt.setAttribute('data-npc-id', npcId);
      dom.prompt.hidden = false;
      state.promptNpcId = npcId;
    }

    /** Pick the single nearest in-range NPC (with a small hysteresis margin). */
    function refreshPrompt() {
      if (state.disposed) return;
      if (state.dialogueNpcId !== null) {
        hidePrompt();
        return;
      }
      if (treasureOwnsPrompt()) {
        hidePrompt();
        return;
      }
      var position = player.position;
      if (!position || !isFinite(position.x) || !isFinite(position.z)) {
        hidePrompt();
        return;
      }
      var nearestId = null;
      var nearestDistance = Infinity;
      for (var i = 0; i < config.dialogues.length; i++) {
        var dialogue = config.dialogues[i];
        var npcState = npcs.getState(dialogue.npcId);
        if (!npcState || !isFinite(npcState.x) || !isFinite(npcState.z)) continue;
        var distance = Math.hypot(npcState.x - position.x, npcState.z - position.z);
        if (distance <= config.radius && distance < nearestDistance) {
          nearestDistance = distance;
          nearestId = dialogue.npcId;
        }
      }
      if (state.promptNpcId !== null && nearestId !== state.promptNpcId) {
        var currentState = npcs.getState(state.promptNpcId);
        if (currentState && isFinite(currentState.x) && isFinite(currentState.z)) {
          var currentDistance = Math.hypot(currentState.x - position.x, currentState.z - position.z);
          if (currentDistance <= config.radius && nearestDistance >= currentDistance - config.switchMargin) {
            nearestId = state.promptNpcId;
          }
        }
      }
      if (nearestId !== null) {
        if (state.promptNpcId !== nearestId || dom.prompt.hidden) showPrompt(nearestId);
      } else {
        hidePrompt();
      }
    }

    function lockInput() {
      if (state.inputLocked) return;
      state.baseGetAxes = input.getAxes;
      input.getAxes = function () { return { x: 0, z: 0 }; };
      state.inputLocked = true;
      if (typeof input.clear === 'function') input.clear();
      if (cameraRig && typeof cameraRig.cancelDrag === 'function') cameraRig.cancelDrag();
    }

    function unlockInput() {
      if (state.inputLocked) {
        input.getAxes = state.baseGetAxes;
        state.baseGetAxes = null;
        state.inputLocked = false;
      }
      // Drop keys captured during the conversation so no stale direction survives.
      if (typeof input.clear === 'function') input.clear();
    }

    function openDialogue(npcId) {
      if (state.disposed || state.dialogueNpcId !== null) return false;
      var dialogue = config.byNpcId[npcId];
      if (!dialogue) return false;
      var npcState = npcs.getState(npcId);
      if (!npcState) return false;

      var level = Math.min(dialogue.tiers.length, (state.hintLevels[npcId] || 0) + 1);
      state.hintLevels[npcId] = level;
      state.dialogueNpcId = npcId;
      state.dialogueLevel = level;
      hidePrompt();

      var tier = dialogue.tiers[level - 1];
      dom.name.textContent = typeof npcState.name === 'string' && npcState.name ? npcState.name : npcId;
      dom.role.textContent = dialogue.roleLabel || '';
      dom.role.hidden = !dialogue.roleLabel;
      dom.level.textContent = '线索 ' + level + ' / ' + dialogue.tiers.length;
      dom.label.textContent = tier.label;
      dom.text.textContent = tier.text;
      dom.dialog.setAttribute('data-npc-id', npcId);
      dom.dialog.setAttribute('data-chest-id', dialogue.chestId);
      dom.dialog.setAttribute('data-hint-level', String(level));
      dom.dialog.hidden = false;

      telemetry.recordNpcTalk();
      lockInput();
      focusElement(dom.card);
      return true;
    }

    function closeDialogue() {
      if (state.disposed || state.dialogueNpcId === null) return false;
      state.dialogueNpcId = null;
      state.dialogueLevel = 0;
      dom.dialog.hidden = true;
      dom.dialog.removeAttribute('data-npc-id');
      dom.dialog.removeAttribute('data-chest-id');
      dom.dialog.removeAttribute('data-hint-level');
      unlockInput();
      focusElement(context.canvas);
      refreshPrompt();
      return true;
    }

    function onPromptClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      if (state.dialogueNpcId !== null || state.promptNpcId === null) return;
      openDialogue(state.promptNpcId);
    }

    function onCloseClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      closeDialogue();
    }

    function onKeyDown(event) {
      if (state.disposed) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat) return;
      if (isEditableTarget(event.target)) return;
      if (state.dialogueNpcId !== null) {
        if (event.code === 'Escape' || event.code === 'KeyE') {
          if (event.cancelable) event.preventDefault();
          closeDialogue();
        }
        return;
      }
      if (treasureOwnsPrompt()) return;
      if (event.code === 'KeyE' && state.promptNpcId !== null) {
        if (event.cancelable) event.preventDefault();
        openDialogue(state.promptNpcId);
      }
    }

    global.addEventListener('keydown', onKeyDown);
    dom.prompt.addEventListener('click', onPromptClick);
    for (var bi = 0; bi < dom.closeButtons.length; bi++) dom.closeButtons[bi].addEventListener('click', onCloseClick);

    function getState() {
      var dialogue = state.dialogueNpcId !== null ? config.byNpcId[state.dialogueNpcId] : null;
      var tier = dialogue ? dialogue.tiers[Math.max(0, Math.min(state.dialogueLevel, dialogue.tiers.length) - 1)] : null;
      var levels = {};
      for (var li = 0; li < config.dialogues.length; li++) {
        var id = config.dialogues[li].npcId;
        levels[id] = state.hintLevels[id] || 0;
      }
      return {
        open: state.dialogueNpcId !== null,
        npcId: state.dialogueNpcId,
        npcName: dialogue ? dom.name.textContent : null,
        chestId: dialogue ? dialogue.chestId : null,
        hintLevel: dialogue ? state.dialogueLevel : 0,
        maxHintLevel: dialogue ? dialogue.tiers.length : 0,
        tierLabel: tier ? tier.label : null,
        text: tier ? tier.text : null,
        promptVisible: state.promptNpcId !== null,
        promptNpcId: state.promptNpcId,
        promptText: state.promptNpcId !== null ? dom.promptText.textContent : null,
        interactionRadius: config.radius,
        inputLocked: state.inputLocked,
        hintLevels: levels
      };
    }

    function resetHints() {
      if (state.disposed) return;
      if (state.dialogueNpcId !== null) closeDialogue();
      for (var i = 0; i < config.dialogues.length; i++) state.hintLevels[config.dialogues[i].npcId] = 0;
    }

    function dispose() {
      if (state.disposed) return;
      state.disposed = true;
      if (state.inputLocked) {
        input.getAxes = state.baseGetAxes;
        state.baseGetAxes = null;
        state.inputLocked = false;
      }
      if (typeof input.clear === 'function') input.clear();
      global.removeEventListener('keydown', onKeyDown);
      dom.prompt.removeEventListener('click', onPromptClick);
      for (var i = 0; i < dom.closeButtons.length; i++) dom.closeButtons[i].removeEventListener('click', onCloseClick);
      state.promptNpcId = null;
      state.dialogueNpcId = null;
      state.dialogueLevel = 0;
      dom.dialog.hidden = true;
      dom.prompt.hidden = true;
      if (dom.prompt.parentNode) dom.prompt.parentNode.removeChild(dom.prompt);
      if (dom.dialog.parentNode) dom.dialog.parentNode.removeChild(dom.dialog);
      if (dom.style.parentNode) dom.style.parentNode.removeChild(dom.style);
    }

    var api = {
      count: config.dialogues.length,
      interactionRadius: config.radius,
      switchMargin: config.switchMargin,
      getHintLevel: function (id) { return state.hintLevels[id] || 0; },
      getState: getState,
      resetHints: resetHints,
      update: function () {
        if (state.disposed) return;
        refreshPrompt();
      },
      dispose: dispose
    };
    refreshPrompt();
    return api;
  }

  /* ---------------------------------------------------------- module bridge */

  function createModule() {
    var system = null;
    return {
      init: function (context) {
        if (system) return;
        system = createNpcInteractionSystem(context);
        context.npcInteraction = system;
      },
      update: function (deltaSeconds, elapsedSeconds) {
        if (system) system.update(deltaSeconds, elapsedSeconds);
      },
      dispose: function (context) {
        if (!system) return;
        var disposing = system;
        system = null;
        if (context.npcInteraction === disposing) context.npcInteraction = null;
        disposing.dispose();
      }
    };
  }

  /* ------------------------------------------ M3-1 chest prompt + puzzle UI */

  function buildProgressDom(doc, mount) {
    var hud = doc.createElement('aside');
    hud.id = 'campus-hud';
    hud.className = 'campus-hud';
    hud.setAttribute('aria-label', '星图收集进度');
    hud.innerHTML = [
      '<p class="campus-hud__kicker">✦ 星图社 · 进度</p>',
      '<p id="campus-hud-progress" class="campus-hud__progress" aria-live="polite">已收集 0 / 5</p>',
      '<p id="campus-hud-objective" class="campus-hud__objective"></p>',
      '<p class="campus-hud__keys">WASD 移动 · E 交谈/调查 · Enter 提交 · Esc 关闭</p>',
      '<button type="button" id="campus-hud-reset" class="campus-hud__reset">重置进度</button>'
    ].join('\n');

    var opening = doc.createElement('div');
    opening.id = 'campus-opening';
    opening.className = 'campus-screen campus-opening';
    opening.hidden = true;
    opening.innerHTML = [
      '<div class="campus-screen__card campus-opening__card" role="dialog" aria-modal="true" aria-labelledby="campus-opening-title" aria-describedby="campus-opening-text" tabindex="-1">',
      '  <p class="campus-screen__kicker">✦ 开场剧情 · 星图社的邀请</p>',
      '  <h2 id="campus-opening-title" class="campus-screen__title"></h2>',
      '  <p id="campus-opening-page-title" class="campus-opening__page-title"></p>',
      '  <p id="campus-opening-text" class="campus-opening__text"></p>',
      '  <div class="campus-opening__actions">',
      '    <span id="campus-opening-progress" class="campus-opening__progress"></span>',
      '    <div class="campus-opening__buttons">',
      '      <button type="button" id="campus-opening-skip" class="campus-screen__ghost">跳过开场</button>',
      '      <button type="button" id="campus-opening-prev" class="campus-screen__ghost">上一页</button>',
      '      <button type="button" id="campus-opening-next" class="campus-screen__primary">下一页</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    var reward = doc.createElement('div');
    reward.id = 'campus-reward';
    reward.className = 'campus-screen campus-reward';
    reward.hidden = true;
    reward.innerHTML = [
      '<div class="campus-screen__card campus-reward__card" role="dialog" aria-modal="true" aria-labelledby="campus-reward-title" aria-describedby="campus-reward-text" tabindex="-1">',
      '  <p class="campus-screen__kicker">✦ 开箱剧情 · 星图碎片</p>',
      '  <span id="campus-reward-fragment" class="campus-reward__fragment"></span>',
      '  <h2 id="campus-reward-title" class="campus-screen__title"></h2>',
      '  <p id="campus-reward-feedback" class="campus-reward__feedback"></p>',
      '  <p id="campus-reward-text" class="campus-reward__text"></p>',
      '  <p id="campus-reward-progress" class="campus-reward__progress"></p>',
      '  <button type="button" id="campus-reward-continue" class="campus-screen__primary campus-reward__continue">继续探索</button>',
      '</div>'
    ].join('\n');

    var gameover = doc.createElement('div');
    gameover.id = 'campus-gameover';
    gameover.className = 'campus-screen campus-gameover';
    gameover.hidden = true;
    gameover.innerHTML = [
      '<div id="campus-confetti" class="campus-confetti" aria-hidden="true"></div>',
      '<div class="campus-screen__card campus-screen__card--wide campus-gameover__card" role="dialog" aria-modal="true" aria-labelledby="campus-gameover-title" aria-describedby="campus-gameover-ending" tabindex="-1">',
      '  <p class="campus-screen__kicker">✦ ENDING · 通关结算</p>',
      '  <h2 id="campus-gameover-title" class="campus-screen__title campus-gameover__title"></h2>',
      '  <p id="campus-gameover-ending" class="campus-gameover__ending"></p>',
      '  <p id="campus-gameover-final-stage" class="campus-gameover__final-stage"></p>',
      '  <ul class="campus-gameover__stats" aria-label="通关统计">',
      '    <li class="campus-gameover__stat"><p class="campus-gameover__stat-label">收集进度</p><p id="campus-final-progress" class="campus-gameover__stat-value">5 / 5</p></li>',
      '    <li class="campus-gameover__stat"><p class="campus-gameover__stat-label">总用时</p><p id="campus-final-time" class="campus-gameover__stat-value">00:00</p></li>',
      '    <li class="campus-gameover__stat"><p class="campus-gameover__stat-label">正确率</p><p id="campus-final-accuracy" class="campus-gameover__stat-value">100%</p></li>',
      '    <li class="campus-gameover__stat"><p class="campus-gameover__stat-label">星图碎片</p><p id="campus-final-fragments" class="campus-gameover__stat-value">5 / 5</p></li>',
      '  </ul>',
      '  <h3 class="campus-gameover__fragments-title">✦ 星图碎片 / 道具</h3>',
      '  <ul id="campus-final-fragment-list" class="campus-final-fragments"></ul>',
      '  <p id="campus-final-attempts" class="campus-gameover__attempts"></p>',
      '  <section id="campus-gameover-assessment" class="campus-gameover__assessment" aria-labelledby="campus-gameover-assessment-title" hidden>',
      '    <h3 id="campus-gameover-assessment-title" class="campus-gameover__assessment-title">本局评估</h3>',
      '    <p id="campus-final-assessment" class="campus-gameover__assessment-text" role="status" aria-live="polite"></p>',
      '  </section>',
      '  <div class="campus-gameover__actions">',
      '    <button type="button" id="campus-gameover-reset" class="campus-screen__ghost">重置进度</button>',
      '    <button type="button" id="campus-restart" class="campus-screen__primary">重新开始</button>',
      '  </div>',
      '  <p class="campus-gameover__hint">按 <kbd>R</kbd> 也可以重新开始</p>',
      '</div>'
    ].join('\n');

    var audioControls = doc.createElement('div');
    audioControls.id = 'campus-audio-controls';
    audioControls.className = 'campus-hud__audio';
    audioControls.setAttribute('role', 'group');
    audioControls.setAttribute('aria-label', '背景音乐控制');
    audioControls.innerHTML = [
      '<button type="button" id="campus-mute-button" class="campus-hud__audio-button" aria-pressed="false" title="静音背景音乐与音效">静音</button>',
      '<button type="button" id="campus-volume-down" class="campus-hud__audio-button" aria-label="降低背景音乐音量">音量 −</button>',
      '<button type="button" id="campus-volume-up" class="campus-hud__audio-button" aria-label="提高背景音乐音量">音量 ＋</button>',
      '<span id="campus-volume-value" class="campus-hud__volume-value">25%</span>'
    ].join('\n');

    var audio = doc.createElement('audio');
    audio.id = 'campus-bgm';
    audio.className = 'campus-bgm';
    audio.hidden = true;
    audio.preload = 'auto';
    audio.loop = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('aria-hidden', 'true');
    var audioBase = doc.baseURI || (doc.defaultView && doc.defaultView.location ? doc.defaultView.location.href : 'http://127.0.0.1/');
    audio.src = new URL('assets/bgm.mp3', audioBase).href;

    mount.appendChild(hud);
    mount.appendChild(audioControls);
    mount.appendChild(audio);
    mount.appendChild(opening);
    mount.appendChild(reward);
    mount.appendChild(gameover);

    var confetti = gameover.querySelector('#campus-confetti');
    if (confetti) {
      var colors = ['#f7d88b', '#8fe3c2', '#ffb39d', '#b9a7ff', '#f6e7b2'];
      for (var ci = 0; ci < 44; ci++) {
        var piece = doc.createElement('span');
        piece.className = 'campus-confetti__piece';
        piece.style.left = (((ci * 37) % 100) + 0.3).toFixed(2) + '%';
        piece.style.background = colors[ci % colors.length];
        piece.style.width = (6 + (ci % 4) * 2) + 'px';
        piece.style.height = (11 + (ci % 5) * 2) + 'px';
        piece.style.animationDelay = (-0.4 - (ci % 9) * 0.37).toFixed(2) + 's';
        piece.style.animationDuration = (2.9 + (ci % 6) * 0.42).toFixed(2) + 's';
        piece.style.setProperty('--campus-confetti-drift', ((ci % 2 ? 1 : -1) * (18 + (ci * 13) % 74)) + 'px');
        confetti.appendChild(piece);
      }
    }

    return {
      hud: hud,
      hudProgress: doc.getElementById('campus-hud-progress'),
      hudObjective: doc.getElementById('campus-hud-objective'),
      hudReset: doc.getElementById('campus-hud-reset'),
      muteButton: doc.getElementById('campus-mute-button'),
      volumeDown: doc.getElementById('campus-volume-down'),
      volumeUp: doc.getElementById('campus-volume-up'),
      volumeValue: doc.getElementById('campus-volume-value'),
      audioControls: audioControls,
      audio: audio,
      opening: opening,
      openingTitle: doc.getElementById('campus-opening-title'),
      openingPageTitle: doc.getElementById('campus-opening-page-title'),
      openingText: doc.getElementById('campus-opening-text'),
      openingProgress: doc.getElementById('campus-opening-progress'),
      openingPrev: doc.getElementById('campus-opening-prev'),
      openingNext: doc.getElementById('campus-opening-next'),
      openingSkip: doc.getElementById('campus-opening-skip'),
      reward: reward,
      rewardFragment: doc.getElementById('campus-reward-fragment'),
      rewardTitle: doc.getElementById('campus-reward-title'),
      rewardFeedback: doc.getElementById('campus-reward-feedback'),
      rewardText: doc.getElementById('campus-reward-text'),
      rewardProgress: doc.getElementById('campus-reward-progress'),
      rewardContinue: doc.getElementById('campus-reward-continue'),
      gameOver: gameover,
      gameOverTitle: doc.getElementById('campus-gameover-title'),
      gameOverEnding: doc.getElementById('campus-gameover-ending'),
      gameOverFinalStage: doc.getElementById('campus-gameover-final-stage'),
      finalProgress: doc.getElementById('campus-final-progress'),
      finalTime: doc.getElementById('campus-final-time'),
      finalAccuracy: doc.getElementById('campus-final-accuracy'),
      finalFragments: doc.getElementById('campus-final-fragments'),
      finalFragmentList: doc.getElementById('campus-final-fragment-list'),
      finalAttempts: doc.getElementById('campus-final-attempts'),
      assessmentCard: doc.getElementById('campus-gameover-assessment'),
      assessmentTitle: doc.getElementById('campus-gameover-assessment-title'),
      finalAssessment: doc.getElementById('campus-final-assessment'),
      restartButton: doc.getElementById('campus-restart'),
      gameOverReset: doc.getElementById('campus-gameover-reset'),
      confetti: confetti
    };
  }

  function buildTreasureDom(doc) {
    var mount = doc.getElementById('app') || doc.body;
    if (!mount) throw new Error('宝箱交互界面缺少可挂载的 #app 节点。');

    var style = doc.createElement('style');
    style.id = 'campus-treasure-ui-style';
    style.textContent = TREASURE_STYLE + '\n' + PROGRESS_STYLE;
    (doc.head || doc.documentElement).appendChild(style);

    var prompt = doc.createElement('button');
    prompt.type = 'button';
    prompt.id = 'campus-chest-prompt';
    prompt.className = 'campus-npc-prompt campus-chest-prompt';
    prompt.hidden = true;
    prompt.setAttribute('aria-live', 'polite');
    prompt.innerHTML = [
      '<span class="campus-npc-prompt__key" aria-hidden="true">E</span>',
      '<span class="campus-npc-prompt__text" id="campus-chest-prompt-text"></span>',
      '<span class="campus-npc-prompt__tap" aria-hidden="true">点击调查</span>'
    ].join('');

    var modal = doc.createElement('div');
    modal.id = 'campus-puzzle';
    modal.className = 'campus-puzzle';
    modal.hidden = true;
    modal.innerHTML = [
      '<div class="campus-puzzle__card" role="dialog" aria-modal="true" aria-labelledby="campus-puzzle-title" aria-describedby="campus-puzzle-prompt" tabindex="-1">',
      '  <button type="button" class="campus-puzzle__x" data-puzzle-close="icon" aria-label="关闭谜题" title="关闭谜题">×</button>',
      '  <p class="campus-puzzle__kicker">✦ 星图宝箱 · <span id="campus-puzzle-location"></span></p>',
      '  <h2 id="campus-puzzle-title" class="campus-puzzle__title"></h2>',
      '  <p id="campus-puzzle-meta" class="campus-puzzle__meta"></p>',
      '  <pre id="campus-puzzle-prompt" class="campus-puzzle__prompt"></pre>',
      '  <form id="campus-puzzle-form" class="campus-puzzle__form" novalidate autocomplete="off">',
      '    <label class="campus-puzzle__label" for="campus-puzzle-input">你的答案</label>',
      '    <div class="campus-puzzle__answer-row">',
      '      <input id="campus-puzzle-input" class="campus-puzzle__input" name="answer" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="64" aria-describedby="campus-puzzle-format">',
      '      <button type="submit" id="campus-puzzle-submit" class="campus-puzzle__submit">提交答案</button>',
      '    </div>',
      '  </form>',
      '  <p id="campus-puzzle-format" class="campus-puzzle__format"></p>',
      '  <div id="campus-puzzle-options" class="campus-puzzle__options" role="group" aria-label="选项" hidden></div>',
      '  <div id="campus-puzzle-feedback" class="campus-puzzle__feedback" role="status" aria-live="polite" hidden></div>',
      '  <div id="campus-puzzle-hints" class="campus-puzzle__hints">',
      '    <div class="campus-puzzle__hint-head">',
      '      <span class="campus-puzzle__hint-title">线索提示</span>',
      '      <div id="campus-puzzle-hint-buttons" class="campus-puzzle__hint-buttons" role="group" aria-label="两级提示"></div>',
      '    </div>',
      '    <ol id="campus-puzzle-hint-list" class="campus-puzzle__hint-list"></ol>',
      '  </div>',
      '  <div class="campus-puzzle__footer">',
      '    <span class="campus-puzzle__keys"><kbd>Enter</kbd> 提交 <span>·</span> <kbd>Esc</kbd> 关闭</span>',
      '    <button type="button" id="campus-puzzle-close" class="campus-puzzle__close" data-puzzle-close="button">先不解了</button>',
      '  </div>',
      '</div>'
    ].join('\n');

    var toast = doc.createElement('div');
    toast.id = 'campus-fragment-toast';
    toast.className = 'campus-fragment-toast';
    toast.hidden = true;
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = [
      '<p class="campus-fragment-toast__kicker">✦ 星图碎片到手</p>',
      '<p id="campus-fragment-toast-title" class="campus-fragment-toast__title"></p>',
      '<p id="campus-fragment-toast-text" class="campus-fragment-toast__text"></p>'
    ].join('\n');

    mount.appendChild(prompt);
    mount.appendChild(modal);
    mount.appendChild(toast);
    var progressDom = buildProgressDom(doc, mount);

    var dom = {
      mount: mount,
      style: style,
      prompt: prompt,
      promptText: doc.getElementById('campus-chest-prompt-text'),
      modal: modal,
      card: modal.querySelector('.campus-puzzle__card'),
      title: doc.getElementById('campus-puzzle-title'),
      location: doc.getElementById('campus-puzzle-location'),
      meta: doc.getElementById('campus-puzzle-meta'),
      promptTextArea: doc.getElementById('campus-puzzle-prompt'),
      form: doc.getElementById('campus-puzzle-form'),
      input: doc.getElementById('campus-puzzle-input'),
      submit: doc.getElementById('campus-puzzle-submit'),
      format: doc.getElementById('campus-puzzle-format'),
      options: doc.getElementById('campus-puzzle-options'),
      feedback: doc.getElementById('campus-puzzle-feedback'),
      hints: doc.getElementById('campus-puzzle-hints'),
      hintButtons: doc.getElementById('campus-puzzle-hint-buttons'),
      hintList: doc.getElementById('campus-puzzle-hint-list'),
      close: doc.getElementById('campus-puzzle-close'),
      toast: toast,
      toastTitle: doc.getElementById('campus-fragment-toast-title'),
      toastText: doc.getElementById('campus-fragment-toast-text'),
      closeButtons: modal.querySelectorAll('[data-puzzle-close]')
    };
    var progressKey;
    for (progressKey in progressDom) {
      if (Object.prototype.hasOwnProperty.call(progressDom, progressKey)) dom[progressKey] = progressDom[progressKey];
    }
    if (!dom.promptText || !dom.card || !dom.title || !dom.location || !dom.meta || !dom.promptTextArea ||
        !dom.form || !dom.input || !dom.submit || !dom.format || !dom.options || !dom.feedback || !dom.hints ||
        !dom.hintButtons || !dom.hintList || !dom.close || !dom.toast || !dom.toastTitle || !dom.toastText ||
        !dom.hud || !dom.hudProgress || !dom.hudObjective || !dom.hudReset || !dom.muteButton || !dom.volumeDown ||
        !dom.volumeUp || !dom.volumeValue || !dom.audio || !dom.opening || !dom.openingTitle ||
        !dom.openingPageTitle || !dom.openingText || !dom.openingProgress || !dom.openingPrev || !dom.openingNext ||
        !dom.openingSkip || !dom.reward || !dom.rewardFragment || !dom.rewardTitle || !dom.rewardFeedback ||
        !dom.rewardText || !dom.rewardProgress || !dom.rewardContinue || !dom.gameOver || !dom.gameOverTitle ||
        !dom.gameOverEnding || !dom.gameOverFinalStage || !dom.finalProgress || !dom.finalTime ||
        !dom.finalAccuracy || !dom.finalFragments || !dom.finalFragmentList || !dom.finalAttempts ||
        !dom.assessmentCard || !dom.assessmentTitle || !dom.finalAssessment ||
        !dom.restartButton || !dom.gameOverReset || !dom.confetti ||
        dom.closeButtons.length === 0) {
      if (prompt.parentNode) prompt.parentNode.removeChild(prompt);
      if (modal.parentNode) modal.parentNode.removeChild(modal);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
      if (progressDom.hud && progressDom.hud.parentNode) progressDom.hud.parentNode.removeChild(progressDom.hud);
      if (progressDom.opening && progressDom.opening.parentNode) progressDom.opening.parentNode.removeChild(progressDom.opening);
      if (progressDom.reward && progressDom.reward.parentNode) progressDom.reward.parentNode.removeChild(progressDom.reward);
      if (progressDom.gameOver && progressDom.gameOver.parentNode) progressDom.gameOver.parentNode.removeChild(progressDom.gameOver);
      if (progressDom.audioControls && progressDom.audioControls.parentNode) progressDom.audioControls.parentNode.removeChild(progressDom.audioControls);
      if (progressDom.audio && progressDom.audio.parentNode) progressDom.audio.parentNode.removeChild(progressDom.audio);
      if (style.parentNode) style.parentNode.removeChild(style);
      throw new Error('宝箱交互界面 DOM 创建不完整。');
    }
    return dom;
  }

  function createTreasureInteractionSystem(context) {
    var doc = global.document;
    if (!doc) throw new Error('宝箱交互界面需要 document。');
    var data = context.scaffold && context.scaffold.data ? context.scaffold.data : global.CampusData;
    var treasures = context.treasures;
    var npcInteraction = context.npcInteraction;
    var player = context.player;
    var input = context.playerInput;
    var cameraRig = context.playerCamera;
    var puzzleData = global.PUZZLE_DATA;
    if (!treasures || typeof treasures.getNearestInteractable !== 'function' || typeof treasures.openChest !== 'function') {
      throw new Error('宝箱交互界面需要 context.treasures（M3-1）。');
    }
    if (!player || !player.position) throw new Error('宝箱交互界面需要 context.player。');
    if (!input || typeof input.getAxes !== 'function') throw new Error('宝箱交互界面需要 context.playerInput。');
    if (!puzzleData || !Array.isArray(puzzleData.puzzles) || !puzzleData.story || !Array.isArray(puzzleData.story.stages)) {
      throw new Error('宝箱交互界面需要 data/puzzles.js 的 window.PUZZLE_DATA。');
    }

    var puzzleByChest = Object.create(null);
    var stageById = Object.create(null);
    var stageByChest = Object.create(null);
    var pi;
    for (pi = 0; pi < puzzleData.puzzles.length; pi++) {
      var candidate = puzzleData.puzzles[pi];
      if (candidate && candidate.chestId) puzzleByChest[candidate.chestId] = candidate;
    }
    for (pi = 0; pi < puzzleData.story.stages.length; pi++) {
      var stage = puzzleData.story.stages[pi];
      if (stage && stage.id) stageById[stage.id] = stage;
      if (stage && stage.chestId) stageByChest[stage.chestId] = stage;
    }

    var dom = buildTreasureDom(doc);
    var state = {
      disposed: false,
      promptChestId: null,
      modalOpen: false,
      modalChestId: null,
      puzzle: null,
      solved: false,
      hintsShown: 0,
      feedbackKind: '',
      inputLocked: false,
      baseGetAxes: null,
      toastTimer: 0,
      lastReward: null,
      openingOpen: false,
      openingPageIndex: 0,
      rewardCardOpen: false,
      rewardCardChestId: null,
      gameOverOpen: false,
      started: false,
      completed: false,
      elapsedSeconds: 0,
      attempts: 0,
      restoring: false,
      lastSavedSecond: -1,
      lastAccuracy: 100,
      audioVolume: AUDIO_DEFAULT_VOLUME,
      audioMuted: false,
      audioUnlocked: false,
      audioDucked: false,
      audioContext: null,
      audioError: false,
      audioGestureBound: false,
      audioSfxCounts: { correct: 0, chest: 0, clear: 0 }
    };
    var telemetry = ensureGameTelemetry(context);
    var assessment = {
      requestId: 0,
      controller: null,
      timer: 0,
      state: 'idle',
      result: null
    };

    function isBlockingOverlay() {
      return state.openingOpen || state.rewardCardOpen || state.gameOverOpen || state.modalOpen;
    }

    function hidePrompt() {
      if (state.promptChestId === null && dom.prompt.hidden) return;
      state.promptChestId = null;
      dom.prompt.hidden = true;
      dom.prompt.removeAttribute('data-chest-id');
    }

    function showPrompt(chest) {
      var label = '按 E 调查「' + chest.name + '」';
      if (dom.promptText.textContent !== label) dom.promptText.textContent = label;
      dom.prompt.setAttribute('aria-label', label + '，也可以点击提示打开谜题');
      dom.prompt.setAttribute('data-chest-id', chest.id);
      dom.prompt.hidden = false;
      state.promptChestId = chest.id;
    }

    function refreshPrompt() {
      if (state.disposed) return;
      if (isBlockingOverlay()) {
        hidePrompt();
        return;
      }
      if (npcInteraction && typeof npcInteraction.getState === 'function') {
        var npcState = npcInteraction.getState();
        if (npcState && npcState.open) {
          hidePrompt();
          return;
        }
      }
      var position = player.position;
      if (!position || !isFinite(position.x) || !isFinite(position.z)) {
        hidePrompt();
        return;
      }
      var chest = treasures.getNearestInteractable(position.x, position.z);
      if (!chest) {
        hidePrompt();
        return;
      }
      if (state.promptChestId !== chest.id || dom.prompt.hidden) showPrompt(chest);
    }

    function setFeedback(kind, text) {
      if (!text) {
        state.feedbackKind = '';
        dom.feedback.hidden = true;
        dom.feedback.textContent = '';
        dom.feedback.className = 'campus-puzzle__feedback';
        return;
      }
      state.feedbackKind = kind;
      dom.feedback.className = 'campus-puzzle__feedback campus-puzzle__feedback--' + kind;
      dom.feedback.textContent = text;
      dom.feedback.hidden = false;
    }

    function hideToast() {
      if (state.toastTimer) {
        global.clearTimeout(state.toastTimer);
        state.toastTimer = 0;
      }
      dom.toast.hidden = true;
    }

    function showToast(title, text) {
      hideToast();
      dom.toastTitle.textContent = title;
      dom.toastText.textContent = text;
      dom.toast.hidden = false;
      state.toastTimer = global.setTimeout(function () {
        state.toastTimer = 0;
        if (!state.disposed) dom.toast.hidden = true;
      }, 3200);
    }

    /* ----------------------------------------- M3-3 storage + HUD + cards */

    function getStorage() {
      try { return global.localStorage || null; } catch (error) { return null; }
    }

    /* ------------------------------------------------ M3-3 audio: BGM + SFX */

    function readAudioPrefs() {
      var storage = getStorage();
      if (!storage) return null;
      var raw = null;
      try { raw = storage.getItem(AUDIO_STORAGE_KEY); } catch (error) { return null; }
      if (!raw) return null;
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch (error) { return null; }
      if (!parsed || typeof parsed !== 'object') return null;
      var volume = Number(parsed.volume);
      if (!isFinite(volume) || volume < 0 || volume > 1) volume = AUDIO_DEFAULT_VOLUME;
      return { muted: parsed.muted === true, volume: volume };
    }

    function writeAudioPrefs() {
      var storage = getStorage();
      if (!storage) return;
      try {
        storage.setItem(AUDIO_STORAGE_KEY, JSON.stringify({
          version: 1,
          muted: !!state.audioMuted,
          volume: Math.round(state.audioVolume * 1000) / 1000
        }));
      } catch (error) { /* audio preferences are optional */ }
    }

    function applyAudioState() {
      if (!dom.audio) return;
      var volume = state.audioVolume * (state.audioDucked ? AUDIO_DUCK_FACTOR : 1);
      volume = Math.max(0, Math.min(1, volume));
      try {
        dom.audio.volume = volume;
        dom.audio.muted = !!state.audioMuted;
      } catch (error) {
        state.audioError = true;
      }
    }

    function updateAudioUi() {
      if (dom.muteButton) {
        dom.muteButton.textContent = state.audioMuted ? '取消静音' : '静音';
        dom.muteButton.setAttribute('aria-pressed', state.audioMuted ? 'true' : 'false');
        dom.muteButton.setAttribute('aria-label', state.audioMuted ? '取消静音并继续播放背景音乐' : '静音背景音乐与音效');
        dom.muteButton.setAttribute('title', state.audioMuted ? '取消静音' : '静音');
      }
      if (dom.volumeValue) dom.volumeValue.textContent = Math.round(state.audioVolume * 100) + '%';
    }

    function removeAudioUnlockListeners() {
      if (!state.audioGestureBound) return;
      doc.removeEventListener('pointerdown', onFirstAudioGesture, true);
      doc.removeEventListener('keydown', onFirstAudioGesture, true);
      doc.removeEventListener('touchstart', onFirstAudioGesture, true);
      state.audioGestureBound = false;
    }

    function attemptStartBgm() {
      if (!dom.audio || state.disposed || state.audioMuted) return false;
      applyAudioState();
      var played = null;
      try {
        played = dom.audio.play();
      } catch (error) {
        state.audioError = true;
        return false;
      }
      if (played && typeof played.then === 'function') {
        played.then(function () {
          if (state.disposed) return;
          state.audioUnlocked = true;
          state.audioError = false;
          removeAudioUnlockListeners();
          updateAudioUi();
        }, function () {
          // Autoplay was still blocked (or the load was interrupted); keep the
          // one-time gesture listeners so the next click/key can try again.
        });
      } else {
        state.audioUnlocked = true;
        state.audioError = false;
        removeAudioUnlockListeners();
        updateAudioUi();
      }
      return true;
    }

    function onFirstAudioGesture() {
      if (state.disposed) return;
      if (state.audioMuted) {
        // The user has now interacted; a later click on "取消静音" may start playback.
        state.audioUnlocked = true;
        removeAudioUnlockListeners();
        updateAudioUi();
        return;
      }
      attemptStartBgm();
    }

    function syncAudioDuck() {
      if (!dom.audio) return;
      var shouldDuck = state.openingOpen || state.modalOpen || state.rewardCardOpen || state.gameOverOpen;
      if (state.audioDucked === shouldDuck) return;
      state.audioDucked = shouldDuck;
      applyAudioState();
    }

    function setAudioMuted(muted) {
      var next = !!muted;
      if (state.audioMuted === next) {
        applyAudioState();
        updateAudioUi();
        return;
      }
      if (!state.audioUnlocked) {
        state.audioUnlocked = true;
        removeAudioUnlockListeners();
      }
      state.audioMuted = next;
      applyAudioState();
      if (next) {
        try { dom.audio.pause(); } catch (error) { state.audioError = true; }
      } else {
        attemptStartBgm();
      }
      updateAudioUi();
      writeAudioPrefs();
    }

    function changeAudioVolume(delta) {
      var next = Math.round(Math.max(0, Math.min(1, state.audioVolume + delta)) * 100) / 100;
      if (next === state.audioVolume) {
        updateAudioUi();
        return;
      }
      state.audioVolume = next;
      applyAudioState();
      updateAudioUi();
      writeAudioPrefs();
    }

    function onMuteClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      setAudioMuted(!state.audioMuted);
    }

    function onVolumeDownClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      changeAudioVolume(-AUDIO_VOLUME_STEP);
    }

    function onVolumeUpClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      changeAudioVolume(AUDIO_VOLUME_STEP);
    }

    function getAudioContext() {
      if (state.audioContext) return state.audioContext;
      var Ctor = global.AudioContext || global.webkitAudioContext;
      if (!Ctor) return null;
      try {
        state.audioContext = new Ctor();
        state.audioError = false;
      } catch (error) {
        state.audioError = true;
        return null;
      }
      return state.audioContext;
    }

    function playTone(context, frequency, startOffset, duration, peakGain, waveform) {
      var start = context.currentTime + startOffset;
      var oscillator = context.createOscillator();
      var gain = context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain), start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.04);
    }

    function playSfx(kind) {
      if (state.audioMuted || state.audioVolume <= 0) return false;
      var context = getAudioContext();
      if (!context) return false;
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        try {
          var resumed = context.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
        } catch (error) { /* audio context may be unavailable */ }
      }
      var master = state.audioVolume;
      var sequences = {
        correct: {
          waveform: 'triangle',
          notes: [
            { f: 659.25, t: 0, d: 0.10, g: 0.34 },
            { f: 880.0, t: 0.075, d: 0.14, g: 0.36 }
          ]
        },
        chest: {
          waveform: 'triangle',
          notes: [
            { f: 523.25, t: 0.02, d: 0.08, g: 0.3 },
            { f: 659.25, t: 0.085, d: 0.09, g: 0.3 },
            { f: 783.99, t: 0.16, d: 0.16, g: 0.34 }
          ]
        },
        clear: {
          waveform: 'triangle',
          notes: [
            { f: 523.25, t: 0.0, d: 0.16, g: 0.3 },
            { f: 659.25, t: 0.12, d: 0.16, g: 0.3 },
            { f: 783.99, t: 0.24, d: 0.18, g: 0.32 },
            { f: 1046.5, t: 0.38, d: 0.34, g: 0.36 }
          ]
        }
      };
      var sequence = sequences[kind];
      if (!sequence) return false;
      try {
        for (var i = 0; i < sequence.notes.length; i++) {
          var note = sequence.notes[i];
          playTone(context, note.f, note.t, note.d, note.g * master, sequence.waveform);
        }
        state.audioSfxCounts[kind] = (state.audioSfxCounts[kind] || 0) + 1;
        return true;
      } catch (error) {
        state.audioError = true;
        return false;
      }
    }

    function initAudio() {
      var prefs = readAudioPrefs();
      if (prefs) {
        state.audioMuted = !!prefs.muted;
        state.audioVolume = prefs.volume;
      }
      applyAudioState();
      updateAudioUi();
      doc.addEventListener('pointerdown', onFirstAudioGesture, true);
      doc.addEventListener('keydown', onFirstAudioGesture, true);
      doc.addEventListener('touchstart', onFirstAudioGesture, true);
      state.audioGestureBound = true;
    }

    function readSavedProgress() {
      var storage = getStorage();
      if (!storage) return null;
      var raw = null;
      try { raw = storage.getItem(SAVE_STORAGE_KEY); } catch (error) { return null; }
      if (!raw) return null;
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch (error) { return null; }
      if (!parsed || typeof parsed !== 'object') return null;

      var opened = [];
      if (Array.isArray(parsed.opened)) {
        for (var oi = 0; oi < parsed.opened.length; oi++) {
          var id = parsed.opened[oi];
          if (typeof id !== 'string' || opened.indexOf(id) !== -1) continue;
          if (!treasures.getState(id)) continue;
          opened.push(id);
        }
      }
      var elapsed = Number(parsed.elapsedSeconds);
      if (!isFinite(elapsed) || elapsed < 0) elapsed = 0;
      var attempts = Math.floor(Number(parsed.attempts));
      if (!isFinite(attempts) || attempts < opened.length) attempts = opened.length;
      var started = parsed.started === true || opened.length > 0 || attempts > opened.length || elapsed > 0.05;
      return { opened: opened, elapsedSeconds: elapsed, attempts: attempts, started: started };
    }

    function saveProgress() {
      if (state.disposed || state.restoring) return false;
      var storage = getStorage();
      if (!storage) return false;
      var progress = treasures.getProgress();
      var opened = [];
      for (var fi = 0; fi < progress.fragments.length; fi++) opened.push(progress.fragments[fi].chestId);
      var payload = {
        version: 1,
        started: !!state.started,
        opened: opened,
        elapsedSeconds: Math.round(state.elapsedSeconds * 1000) / 1000,
        attempts: Math.max(Math.floor(state.attempts) || 0, opened.length)
      };
      try {
        storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
        state.lastSavedSecond = Math.floor(state.elapsedSeconds);
        return true;
      } catch (error) {
        return false;
      }
    }

    function clearSavedProgress() {
      var storage = getStorage();
      if (!storage) return;
      try { storage.removeItem(SAVE_STORAGE_KEY); } catch (error) { /* storage is optional */ }
    }

    function updateHud() {
      var progress = treasures.getProgress();
      var opened = progress.opened;
      var total = progress.total;
      dom.hudProgress.textContent = '已收集 ' + opened + ' / ' + total;
      dom.hud.setAttribute('data-opened', String(opened));
      if (total > 0 && opened >= total) {
        dom.hudObjective.textContent = '当前目标：星图已集齐，查看通关结算';
      } else if (opened === 0) {
        dom.hudObjective.textContent = '当前目标：与引路人交谈两次，寻找并调查宝箱';
      } else {
        dom.hudObjective.textContent = '当前目标：继续寻找剩余 ' + (total - opened) + ' 只宝箱';
      }
    }

    function computeAccuracyPercent() {
      var opened = treasures.getProgress().opened;
      var attempts = Math.max(opened, Math.floor(Number(state.attempts) || 0));
      if (attempts <= 0) return 100;
      return Math.max(0, Math.min(100, Math.round((opened / attempts) * 100)));
    }

    function buildFeatureVector() {
      var progress = treasures.getProgress();
      var opened = Math.max(0, Math.floor(Number(progress.opened) || 0));
      var counters = telemetry.getCounters();
      return {
        time_spent: Math.round(state.elapsedSeconds * 1000) / 1000,
        wrong_answers: counters.wrongAnswers,
        npc_talks: counters.npcTalks,
        move_distance: Math.round(counters.moveDistance * 100) / 100,
        chests_opened: opened,
        restarts: counters.restarts,
        hints_used: counters.hintsUsed,
        completed: state.completed ? 1 : 0
      };
    }

    function abortAssessmentRequest() {
      if (assessment.timer) {
        global.clearTimeout(assessment.timer);
        assessment.timer = 0;
      }
      if (assessment.controller) {
        var controller = assessment.controller;
        assessment.controller = null;
        try { controller.abort(); } catch (ignored) { /* abort is best-effort */ }
      }
    }

    function clearAssessmentDisplay() {
      assessment.requestId += 1;
      abortAssessmentRequest();
      assessment.state = 'idle';
      assessment.result = null;
      if (dom.assessmentCard) {
        dom.assessmentCard.hidden = true;
        dom.assessmentCard.removeAttribute('data-state');
      }
      if (dom.finalAssessment) dom.finalAssessment.textContent = '';
    }

    function showAssessmentFailure(token) {
      if (token !== assessment.requestId) return;
      assessment.requestId += 1;
      abortAssessmentRequest();
      assessment.state = 'error';
      assessment.result = null;
      dom.assessmentCard.hidden = false;
      dom.assessmentCard.setAttribute('data-state', 'error');
      dom.finalAssessment.textContent =
        '本局评估暂不可用：模型服务未连接（本地推理后端未启动或请求失败）。请确认 http://127.0.0.1:8000 可访问；不影响重新开始。';
    }

    function startAssessment() {
      clearAssessmentDisplay();
      var token = assessment.requestId;
      assessment.state = 'loading';
      dom.assessmentCard.hidden = false;
      dom.assessmentCard.setAttribute('data-state', 'loading');
      dom.finalAssessment.textContent = '正在连接本地模型服务，获取本局评估…';
      var features = buildFeatureVector();
      if (typeof global.fetch !== 'function') {
        showAssessmentFailure(token);
        return;
      }

      var controller = null;
      try {
        if (typeof global.AbortController === 'function') controller = new global.AbortController();
      } catch (ignored) { /* timeout fallback still works without AbortController */ }
      assessment.controller = controller;
      assessment.timer = global.setTimeout(function () {
        if (token !== assessment.requestId) return;
        assessment.timer = 0;
        showAssessmentFailure(token);
      }, INFERENCE_TIMEOUT_MS);

      var request;
      try {
        var options = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(features)
        };
        if (controller) options.signal = controller.signal;
        request = global.fetch(INFERENCE_ENDPOINT, options);
      } catch (error) {
        showAssessmentFailure(token);
        return;
      }

      Promise.resolve(request).then(function (response) {
        if (token !== assessment.requestId) return null;
        if (!response || response.ok !== true) throw new Error('inference request failed');
        return response.json();
      }).then(function (data) {
        if (token !== assessment.requestId) return;
        if (!data || typeof data !== 'object') throw new Error('inference response invalid');
        if (data.prediction !== 'normal' && data.prediction !== 'stuck') throw new Error('inference prediction invalid');
        if (typeof data.confidence !== 'number' || !isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1) {
          throw new Error('inference confidence invalid');
        }
        if (typeof data.latency_ms !== 'number' || !isFinite(data.latency_ms) || data.latency_ms < 0) {
          throw new Error('inference latency invalid');
        }
        if (typeof data.model !== 'string' || !data.model.trim()) throw new Error('inference model invalid');

        abortAssessmentRequest();
        assessment.state = 'success';
        assessment.result = {
          prediction: data.prediction,
          confidence: data.confidence,
          latencyMs: data.latency_ms,
          model: data.model.trim()
        };
        var latencyText = assessment.result.latencyMs < 1
          ? assessment.result.latencyMs.toFixed(3)
          : assessment.result.latencyMs.toFixed(2);
        dom.assessmentCard.setAttribute('data-state', 'success');
        dom.finalAssessment.textContent =
          '本局评估：' + assessment.result.prediction +
          '，置信度 ' + (assessment.result.confidence * 100).toFixed(1) + '%' +
          '，推理耗时 ' + latencyText + ' ms' +
          '，模型 ' + assessment.result.model;
      }).catch(function (error) {
        if (token !== assessment.requestId) return;
        showAssessmentFailure(token);
      });
    }

    function renderOpeningPage() {
      var opening = puzzleData.story.opening || {};
      var pages = Array.isArray(opening.pages) ? opening.pages : [];
      if (!pages.length) return;
      if (state.openingPageIndex < 0) state.openingPageIndex = 0;
      if (state.openingPageIndex >= pages.length) state.openingPageIndex = pages.length - 1;
      var page = pages[state.openingPageIndex] || {};
      dom.openingTitle.textContent = opening.title || '星图社的邀请';
      dom.openingPageTitle.textContent = page.title || '';
      dom.openingText.textContent = page.text || '';
      dom.openingProgress.textContent = '第 ' + (state.openingPageIndex + 1) + ' / ' + pages.length + ' 页';
      dom.openingPrev.disabled = state.openingPageIndex === 0;
      dom.openingNext.textContent = state.openingPageIndex === pages.length - 1 ? '开始探索' : '下一页';
    }

    function openOpening() {
      var opening = puzzleData.story.opening || {};
      var pages = Array.isArray(opening.pages) ? opening.pages : [];
      if (!pages.length) {
        state.started = true;
        state.completed = false;
        saveProgress();
        updateHud();
        return false;
      }
      state.openingOpen = true;
      state.openingPageIndex = 0;
      state.rewardCardOpen = false;
      state.gameOverOpen = false;
      dom.opening.hidden = false;
      dom.reward.hidden = true;
      dom.gameOver.hidden = true;
      hidePrompt();
      hideToast();
      renderOpeningPage();
      lockInput();
      focusElement(dom.openingNext);
      return true;
    }

    function finishOpening() {
      if (!state.openingOpen) return false;
      state.openingOpen = false;
      dom.opening.hidden = true;
      state.started = true;
      state.completed = false;
      state.lastSavedSecond = -1;
      saveProgress();
      updateHud();
      unlockInput();
      focusElement(context.canvas);
      refreshPrompt();
      return true;
    }

    function nextOpeningPage() {
      if (!state.openingOpen) return false;
      var pages = puzzleData.story.opening && Array.isArray(puzzleData.story.opening.pages) ? puzzleData.story.opening.pages : [];
      if (!pages.length) return finishOpening();
      if (state.openingPageIndex >= pages.length - 1) return finishOpening();
      state.openingPageIndex += 1;
      renderOpeningPage();
      focusElement(dom.openingNext);
      return true;
    }

    function prevOpeningPage() {
      if (!state.openingOpen || state.openingPageIndex <= 0) return false;
      state.openingPageIndex -= 1;
      renderOpeningPage();
      focusElement(dom.openingNext);
      return true;
    }

    function rememberReward(chestId) {
      var chest = treasures.getState(chestId);
      var puzzle = puzzleByChest[chestId] || null;
      var stage = stageByChest[chestId] || null;
      var progress = treasures.getProgress();
      var fragmentName = (chest && chest.fragmentName) || (stage && stage.fragmentName) || '星图碎片';
      state.lastReward = {
        chestId: chestId,
        puzzleId: puzzle ? puzzle.id : null,
        fragmentId: (chest && chest.fragmentId) || (stage && stage.fragmentId) || '',
        fragmentName: fragmentName,
        opened: progress.opened,
        total: progress.total
      };
      return { chest: chest, puzzle: puzzle, stage: stage, progress: progress, fragmentName: fragmentName };
    }

    function openRewardCard(chestId) {
      if (state.disposed) return false;
      var detail = rememberReward(chestId);
      if (!detail.chest) return false;
      state.openingOpen = false;
      state.gameOverOpen = false;
      state.rewardCardOpen = true;
      state.rewardCardChestId = chestId;
      dom.opening.hidden = true;
      dom.gameOver.hidden = true;
      dom.rewardFragment.textContent = '星图碎片 · ' + detail.fragmentName;
      dom.rewardTitle.textContent = detail.stage && detail.stage.title ? detail.stage.title : '星图碎片 · ' + detail.fragmentName;
      dom.rewardFeedback.textContent = detail.puzzle && detail.puzzle.feedback && detail.puzzle.feedback.correct
        ? detail.puzzle.feedback.correct : '答案正确！';
      dom.rewardText.textContent = detail.stage && detail.stage.text ? detail.stage.text : '星图碎片已收入囊中。';
      dom.rewardProgress.textContent = '已收集 ' + detail.progress.opened + ' / ' + detail.progress.total + ' 角星图';
      dom.reward.hidden = false;
      hidePrompt();
      hideToast();
      lockInput();
      focusElement(dom.rewardContinue);
      return true;
    }

    function closeRewardCard() {
      if (!state.rewardCardOpen) return false;
      state.rewardCardOpen = false;
      state.rewardCardChestId = null;
      dom.reward.hidden = true;
      unlockInput();
      focusElement(context.canvas);
      refreshPrompt();
      return true;
    }

    function openGameOver(triggerChestId, silent) {
      if (state.disposed) return false;
      if (state.modalOpen) closePuzzle();
      state.openingOpen = false;
      state.rewardCardOpen = false;
      state.rewardCardChestId = null;
      state.gameOverOpen = true;
      state.completed = true;
      state.started = true;
      dom.opening.hidden = true;
      dom.reward.hidden = true;
      if (triggerChestId) rememberReward(triggerChestId);

      var progress = treasures.getProgress();
      var ending = puzzleData.story.ending || {};
      var stages = Array.isArray(puzzleData.story.stages) ? puzzleData.story.stages : [];
      var lastStage = stages.length ? stages[stages.length - 1] : null;
      dom.gameOverTitle.textContent = ending.title || '星图重聚';
      dom.gameOverEnding.textContent = ending.text || '';
      dom.gameOverFinalStage.textContent = lastStage ? (lastStage.title + '\n' + lastStage.text) : '';
      var accuracy = computeAccuracyPercent();
      state.lastAccuracy = accuracy;
      dom.finalProgress.textContent = progress.opened + ' / ' + progress.total;
      dom.finalTime.textContent = formatDuration(state.elapsedSeconds);
      dom.finalAccuracy.textContent = accuracy + '%';
      dom.finalFragments.textContent = progress.opened + ' / ' + progress.total;
      var attempts = Math.max(progress.opened, Math.floor(Number(state.attempts) || 0));
      dom.finalAttempts.textContent = '作答 ' + attempts + ' 次 · 正确 ' + progress.opened + ' 次 · 错误 ' + Math.max(0, attempts - progress.opened) + ' 次';
      dom.finalFragmentList.textContent = '';
      for (var si = 0; si < stages.length; si++) {
        var stage = stages[si];
        var chest = treasures.getState(stage.chestId);
        var item = doc.createElement('li');
        item.className = 'campus-final-fragment';
        item.textContent = '✦ ' + (stage.fragmentName || '星图碎片');
        var status = doc.createElement('span');
        status.textContent = chest && chest.opened ? '已收集' : '未收集';
        item.appendChild(status);
        dom.finalFragmentList.appendChild(item);
      }
      dom.gameOver.hidden = false;
      hidePrompt();
      hideToast();
      lockInput();
      focusElement(dom.restartButton);
      if (!silent) playSfx('clear');
      saveProgress();
      startAssessment();
      return true;
    }

    function resetPlayerToSpawn() {
      var config = player && player.config ? player.config :
        (global.CampusPlayer && global.CampusPlayer.PLAYER_CONFIG ? global.CampusPlayer.PLAYER_CONFIG : null);
      var spawnX = config && isFinite(Number(config.spawnX)) ? Number(config.spawnX) : -22;
      var spawnZ = config && isFinite(Number(config.spawnZ)) ? Number(config.spawnZ) : 0;
      if (typeof player.setPosition === 'function') {
        player.setPosition(spawnX, spawnZ);
      } else if (player.position) {
        player.position.x = spawnX;
        player.position.z = spawnZ;
      }
      if (player.root && config && isFinite(Number(config.spawnHeading))) {
        player.root.rotation.y = Number(config.spawnHeading);
      }
    }

    function restartGame() {
      if (state.disposed) return false;
      telemetry.noteRestart();
      clearAssessmentDisplay();
      if (state.modalOpen) closePuzzle();
      state.openingOpen = false;
      state.rewardCardOpen = false;
      state.gameOverOpen = false;
      state.modalOpen = false;
      state.modalChestId = null;
      state.puzzle = null;
      state.rewardCardChestId = null;
      state.solved = false;
      state.hintsShown = 0;
      state.openingPageIndex = 0;
      dom.opening.hidden = true;
      dom.reward.hidden = true;
      dom.gameOver.hidden = true;
      dom.modal.hidden = true;
      unlockInput();
      hidePrompt();
      hideToast();
      setFeedback('', '');
      state.elapsedSeconds = 0;
      state.attempts = 0;
      state.started = false;
      state.completed = false;
      state.lastSavedSecond = -1;
      state.lastAccuracy = 100;
      state.lastReward = null;
      if (npcInteraction && typeof npcInteraction.resetHints === 'function') npcInteraction.resetHints();
      treasures.resetAll();
      clearSavedProgress();
      resetPlayerToSpawn();
      updateHud();
      openOpening();
      return true;
    }

    function onHudResetClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      restartGame();
    }

    function onOpeningNextClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      nextOpeningPage();
    }

    function onOpeningPrevClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      prevOpeningPage();
    }

    function onOpeningSkipClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      finishOpening();
    }

    function onRewardContinueClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      closeRewardCard();
    }

    function onRestartClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      restartGame();
    }

    function onPageHide() {
      saveProgress();
    }

    function onVisibilityChange() {
      if (doc.hidden) saveProgress();
    }

    function onTreasureEvent(event) {
      if (!event || state.disposed) return;
      if (event.type === 'reset') {
        if (!state.restoring) updateHud();
        return;
      }
      if (event.type !== 'opened' || state.restoring) return;
      playSfx('chest');
      var progress = treasures.getProgress();
      state.attempts = Math.max(state.attempts, progress.opened);
      updateHud();
      saveProgress();
      if (state.modalOpen) closePuzzle();
      if (!event.chest) return;
      if (progress.opened >= progress.total) openGameOver(event.chest.id);
      else openRewardCard(event.chest.id);
    }

    function restoreProgress() {
      var saved = readSavedProgress();
      var openedIds = saved ? saved.opened : [];
      state.restoring = true;
      for (var ri = 0; ri < openedIds.length; ri++) {
        var existing = treasures.getState(openedIds[ri]);
        if (existing && !existing.opened) treasures.openChest(openedIds[ri], { restore: true });
      }
      state.restoring = false;
      var progress = treasures.getProgress();
      state.attempts = saved ? Math.max(saved.attempts, progress.opened) : 0;
      telemetry.setWrongAnswers(state.attempts - progress.opened);
      state.elapsedSeconds = saved ? saved.elapsedSeconds : 0;
      state.lastSavedSecond = Math.floor(state.elapsedSeconds);
      state.started = saved ? saved.started : false;
      state.completed = progress.total > 0 && progress.opened >= progress.total;
      state.lastAccuracy = computeAccuracyPercent();
      updateHud();
      if (state.completed) {
        state.started = true;
        var fragments = progress.fragments;
        openGameOver(fragments.length ? fragments[fragments.length - 1].chestId : null, true);
      } else if (state.started) {
        refreshPrompt();
      } else {
        state.attempts = 0;
        state.elapsedSeconds = 0;
        state.lastSavedSecond = -1;
        openOpening();
      }
    }

    function updateHintButtons() {
      var hints = state.puzzle && Array.isArray(state.puzzle.hints) ? state.puzzle.hints : [];
      var buttons = dom.hintButtons.querySelectorAll('button[data-hint-level]');
      for (var i = 0; i < buttons.length; i++) {
        var button = buttons[i];
        var level = Number(button.getAttribute('data-hint-level'));
        if (level < state.hintsShown) {
          button.disabled = true;
          button.textContent = '已显示 · 提示 ' + (level + 1);
          button.setAttribute('aria-pressed', 'true');
        } else if (level === state.hintsShown && level < hints.length) {
          button.disabled = false;
          button.textContent = '显示提示 ' + (level + 1);
          button.setAttribute('aria-pressed', 'false');
        } else {
          button.disabled = true;
          button.textContent = '提示 ' + (level + 1);
          button.setAttribute('aria-pressed', 'false');
        }
      }
    }

    function buildHintButtons() {
      dom.hintButtons.textContent = '';
      var hints = Array.isArray(state.puzzle.hints) ? state.puzzle.hints : [];
      for (var i = 0; i < hints.length; i++) {
        var button = doc.createElement('button');
        button.type = 'button';
        button.className = 'campus-puzzle__hint-button';
        button.setAttribute('data-hint-level', String(i));
        button.setAttribute('aria-pressed', 'false');
        button.textContent = '提示 ' + (i + 1);
        dom.hintButtons.appendChild(button);
      }
      updateHintButtons();
    }

    function revealHint(index) {
      if (!state.modalOpen || state.solved || !state.puzzle) return false;
      var hints = Array.isArray(state.puzzle.hints) ? state.puzzle.hints : [];
      if (index !== state.hintsShown || index < 0 || index >= hints.length) return false;
      var hint = hints[index];
      var item = doc.createElement('li');
      item.className = 'campus-puzzle__hint-item';
      item.setAttribute('data-hint-level', String(index));
      var label = doc.createElement('span');
      label.className = 'campus-puzzle__hint-label';
      label.textContent = '提示 ' + (hint.level || index + 1) + ' · ' + (hint.label || '');
      var text = doc.createElement('p');
      text.className = 'campus-puzzle__hint-text';
      text.textContent = hint.text || '';
      item.appendChild(label);
      item.appendChild(text);
      dom.hintList.appendChild(item);
      state.hintsShown = index + 1;
      updateHintButtons();
      telemetry.recordHintUsed();
      return true;
    }

    function syncOptionSelection() {
      var buttons = dom.options.querySelectorAll('button[data-option-key]');
      var value = normalizePuzzleAnswer(dom.input.value);
      for (var i = 0; i < buttons.length; i++) {
        var button = buttons[i];
        var key = button.getAttribute('data-option-key');
        var text = button.getAttribute('data-option-text') || '';
        var selected = !!value && (normalizePuzzleAnswer(key) === value || normalizePuzzleAnswer(text) === value);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
    }

    function buildOptions() {
      dom.options.textContent = '';
      var options = state.puzzle && Array.isArray(state.puzzle.options) ? state.puzzle.options : [];
      if (!options.length) {
        dom.options.hidden = true;
        return;
      }
      for (var i = 0; i < options.length; i++) {
        var option = options[i] || {};
        var button = doc.createElement('button');
        button.type = 'button';
        button.className = 'campus-puzzle__option';
        button.setAttribute('data-option-key', option.key || '');
        button.setAttribute('data-option-text', option.text || '');
        button.setAttribute('aria-pressed', 'false');
        button.textContent = (option.key ? option.key + '. ' : '') + (option.text || '');
        dom.options.appendChild(button);
      }
      dom.options.hidden = false;
      syncOptionSelection();
    }

    function lockInput() {
      syncAudioDuck();
      if (state.inputLocked) return;
      state.baseGetAxes = input.getAxes;
      input.getAxes = function () { return { x: 0, z: 0 }; };
      state.inputLocked = true;
      if (typeof input.clear === 'function') input.clear();
      if (cameraRig && typeof cameraRig.cancelDrag === 'function') cameraRig.cancelDrag();
      syncAudioDuck();
    }

    function unlockInput() {
      if (state.inputLocked) {
        input.getAxes = state.baseGetAxes;
        state.baseGetAxes = null;
        state.inputLocked = false;
      }
      if (typeof input.clear === 'function') input.clear();
      syncAudioDuck();
    }

    function openPuzzle(chestId) {
      if (state.disposed || isBlockingOverlay()) return false;
      if (npcInteraction && typeof npcInteraction.getState === 'function') {
        var npcState = npcInteraction.getState();
        if (npcState && npcState.open) return false;
      }
      var chest = treasures.getState(chestId);
      var puzzle = puzzleByChest[chestId];
      if (!chest || chest.opened || !puzzle) return false;

      state.modalOpen = true;
      state.modalChestId = chestId;
      state.puzzle = puzzle;
      state.solved = false;
      state.hintsShown = 0;
      hidePrompt();
      hideToast();

      dom.title.textContent = puzzle.title || '星图谜题';
      dom.location.textContent = chest.locationName || puzzle.locationName || '';
      dom.meta.textContent = [puzzle.typeLabel || puzzle.type || '', puzzle.difficultyLabel || '',
        puzzle.estimatedMinutes ? '约 ' + puzzle.estimatedMinutes + ' 分钟' : ''].filter(function (part) { return !!part; }).join(' · ');
      dom.promptTextArea.textContent = puzzle.prompt || '';
      dom.format.textContent = puzzle.answerFormat ? '作答格式：' + puzzle.answerFormat : '';
      dom.input.value = '';
      dom.input.placeholder = puzzle.answerFormat || '输入你的答案';
      dom.input.disabled = false;
      dom.submit.disabled = false;
      dom.form.hidden = false;
      dom.hints.hidden = false;
      dom.hintList.textContent = '';
      dom.options.textContent = '';
      dom.options.hidden = true;
      dom.close.hidden = false;
      setFeedback('', '');
      buildOptions();
      buildHintButtons();
      dom.modal.setAttribute('data-chest-id', chestId);
      dom.modal.setAttribute('data-puzzle-id', puzzle.id);
      dom.modal.removeAttribute('data-solved');
      dom.modal.hidden = false;
      try { dom.card.scrollTop = 0; } catch (ignored) { /* scroll is optional */ }
      lockInput();
      focusElement(dom.input);
      try { dom.input.select(); } catch (ignored) { /* select is optional */ }
      return true;
    }

    function closePuzzle() {
      if (!state.modalOpen) return false;
      state.modalOpen = false;
      state.modalChestId = null;
      state.puzzle = null;
      state.solved = false;
      state.hintsShown = 0;
      dom.modal.hidden = true;
      dom.modal.removeAttribute('data-chest-id');
      dom.modal.removeAttribute('data-puzzle-id');
      dom.modal.removeAttribute('data-solved');
      dom.form.hidden = false;
      dom.hints.hidden = false;
      dom.hintList.textContent = '';
      dom.hintButtons.textContent = '';
      dom.options.textContent = '';
      dom.options.hidden = true;
      dom.close.hidden = false;
      dom.input.disabled = false;
      dom.submit.disabled = false;
      dom.input.value = '';
      setFeedback('', '');
      unlockInput();
      focusElement(context.canvas);
      refreshPrompt();
      return true;
    }

    function submitAnswer() {
      if (!state.modalOpen || state.solved || !state.puzzle) return;
      var puzzle = state.puzzle;
      var normalized = normalizePuzzleAnswer(dom.input.value);
      if (!normalized) {
        setFeedback('info', '先在输入框里写下你的答案。');
        focusElement(dom.input);
        return;
      }
      state.attempts = Math.max(state.attempts, treasures.getProgress().opened);
      state.attempts += 1;
      saveProgress();
      var accepted = Array.isArray(puzzle.acceptedAnswers) ? puzzle.acceptedAnswers : [];
      var correct = false;
      for (var ai = 0; ai < accepted.length; ai++) {
        if (normalizePuzzleAnswer(accepted[ai]) === normalized) {
          correct = true;
          break;
        }
      }
      if (!correct && normalizePuzzleAnswer(puzzle.answer) === normalized) correct = true;
      if (!correct) {
        telemetry.recordWrongAnswer();
        setFeedback('wrong', (puzzle.feedback && puzzle.feedback.wrong) || '答案还不对，再想想。');
        focusElement(dom.input);
        try { dom.input.select(); } catch (ignored) { /* select is optional */ }
        return;
      }

      // The treasure system is the single source of truth: openChest returns true
      // exactly once per chest, so a repeated correct answer cannot award twice.
      // Its subscribed 'opened' event closes this puzzle, updates the HUD/save and
      // opens the reward card (or the Game Over screen for the fifth chest).
      playSfx('correct');
      var firstOpen = treasures.openChest(state.modalChestId);
      if (!firstOpen) {
        state.solved = true;
        closePuzzle();
        return;
      }
    }

    function onPromptClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      if (state.modalOpen || state.promptChestId === null) return;
      openPuzzle(state.promptChestId);
    }

    function onCloseClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      closePuzzle();
    }

    function onHintClick(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      var target = event && event.target;
      while (target && target !== dom.hintButtons &&
             !(target.getAttribute && target.getAttribute('data-hint-level') !== null)) {
        target = target.parentNode;
      }
      if (!target || target === dom.hintButtons || target.disabled) return;
      revealHint(Number(target.getAttribute('data-hint-level')));
    }

    function onOptionClick(event) {
      if (!state.modalOpen || state.solved) return;
      var target = event && event.target;
      while (target && target !== dom.options &&
             !(target.getAttribute && target.getAttribute('data-option-key') !== null)) {
        target = target.parentNode;
      }
      if (!target || target === dom.options) return;
      var key = target.getAttribute('data-option-key');
      if (!key) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      dom.input.value = key;
      syncOptionSelection();
      setFeedback('', '');
      focusElement(dom.input);
      try { dom.input.select(); } catch (ignored) { /* select is optional */ }
    }

    function onInputChanged() {
      if (!state.modalOpen) return;
      syncOptionSelection();
    }

    function onSubmit(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      submitAnswer();
    }

    function getFocusableElements(container) {
      var candidates = container.querySelectorAll('button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])');
      var out = [];
      for (var fi = 0; fi < candidates.length; fi++) {
        var element = candidates[fi];
        if (element.disabled || element.hidden) continue;
        if (typeof element.closest === 'function' && element.closest('[hidden]')) continue;
        out.push(element);
      }
      return out;
    }

    function trapFocus(event, container) {
      var focusable = getFocusableElements(container);
      if (!focusable.length) return;
      var active = doc.activeElement;
      var index = focusable.indexOf(active);
      if (!event.shiftKey) {
        if (index === -1 || index === focusable.length - 1) {
          if (event.cancelable) event.preventDefault();
          focusElement(focusable[0]);
        }
      } else if (index <= 0) {
        if (event.cancelable) event.preventDefault();
        focusElement(focusable[focusable.length - 1]);
      }
    }

    function onKeyDown(event) {
      if (state.disposed) return;
      if (event.isComposing || event.keyCode === 229) return;
      var isTab = event.key === 'Tab' || event.code === 'Tab';
      if (state.gameOverOpen) {
        if (isTab) {
          if (!event.ctrlKey && !event.metaKey && !event.altKey) trapFocus(event, dom.gameOver);
          return;
        }
        if (event.repeat) return;
        if ((event.code === 'KeyR' || event.key === 'r' || event.key === 'R') &&
            !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target)) {
          if (event.cancelable) event.preventDefault();
          restartGame();
        }
        return;
      }
      if (state.openingOpen) {
        if (isTab) {
          if (!event.ctrlKey && !event.metaKey && !event.altKey) trapFocus(event, dom.opening);
          return;
        }
        if (event.repeat) return;
        if (event.code === 'Escape' || event.key === 'Escape') {
          if (event.cancelable) event.preventDefault();
          finishOpening();
          return;
        }
        if (event.code === 'ArrowRight' || event.key === 'ArrowRight') {
          if (event.cancelable) event.preventDefault();
          nextOpeningPage();
          return;
        }
        if (event.code === 'ArrowLeft' || event.key === 'ArrowLeft') {
          if (event.cancelable) event.preventDefault();
          prevOpeningPage();
        }
        return;
      }
      if (state.rewardCardOpen) {
        if (isTab) {
          if (!event.ctrlKey && !event.metaKey && !event.altKey) trapFocus(event, dom.reward);
          return;
        }
        if (event.repeat) return;
        if (event.code === 'Escape' || event.key === 'Escape') {
          if (event.cancelable) event.preventDefault();
          closeRewardCard();
          return;
        }
        if ((event.code === 'Enter' || event.key === 'Enter') && event.target !== dom.rewardContinue) {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.cancelable) event.preventDefault();
          closeRewardCard();
        }
        return;
      }
      if (!state.modalOpen) {
        if (event.code === 'KeyE' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey &&
            state.promptChestId !== null && !isEditableTarget(event.target)) {
          if (event.cancelable) event.preventDefault();
          openPuzzle(state.promptChestId);
        }
        return;
      }
      if (event.repeat) return;
      if (event.key === 'Tab' || event.code === 'Tab') {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        trapFocus(event, dom.modal);
        return;
      }
      if (event.code === 'Escape' || event.key === 'Escape') {
        if (event.cancelable) event.preventDefault();
        closePuzzle();
        return;
      }
      if (!state.solved && event.target === dom.input && (event.code === 'Enter' || event.key === 'Enter')) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.cancelable) event.preventDefault();
        submitAnswer();
      }
    }

    global.addEventListener('keydown', onKeyDown);
    dom.prompt.addEventListener('click', onPromptClick);
    dom.form.addEventListener('submit', onSubmit);
    dom.hintButtons.addEventListener('click', onHintClick);
    dom.options.addEventListener('click', onOptionClick);
    dom.input.addEventListener('input', onInputChanged);
    dom.hudReset.addEventListener('click', onHudResetClick);
    dom.openingNext.addEventListener('click', onOpeningNextClick);
    dom.openingPrev.addEventListener('click', onOpeningPrevClick);
    dom.openingSkip.addEventListener('click', onOpeningSkipClick);
    dom.rewardContinue.addEventListener('click', onRewardContinueClick);
    dom.restartButton.addEventListener('click', onRestartClick);
    dom.gameOverReset.addEventListener('click', onRestartClick);
    dom.muteButton.addEventListener('click', onMuteClick);
    dom.volumeDown.addEventListener('click', onVolumeDownClick);
    dom.volumeUp.addEventListener('click', onVolumeUpClick);
    global.addEventListener('pagehide', onPageHide);
    doc.addEventListener('visibilitychange', onVisibilityChange);
    var cbi;
    for (cbi = 0; cbi < dom.closeButtons.length; cbi++) dom.closeButtons[cbi].addEventListener('click', onCloseClick);

    initAudio();
    var unsubscribeTreasure = null;
    if (typeof treasures.subscribe === 'function') unsubscribeTreasure = treasures.subscribe(onTreasureEvent);
    restoreProgress();

    function getState() {
      var hints = state.puzzle && Array.isArray(state.puzzle.hints) ? state.puzzle.hints : [];
      var progress = treasures.getProgress();
      var openingPages = puzzleData.story.opening && Array.isArray(puzzleData.story.opening.pages) ? puzzleData.story.opening.pages : [];
      return {
        promptVisible: state.promptChestId !== null && !dom.prompt.hidden,
        promptChestId: state.promptChestId,
        promptText: state.promptChestId !== null ? dom.promptText.textContent : null,
        modalOpen: state.modalOpen,
        modalChestId: state.modalChestId,
        puzzleId: state.puzzle ? state.puzzle.id : null,
        puzzleTitle: state.puzzle ? state.puzzle.title : null,
        solved: state.solved,
        hintsShown: state.hintsShown,
        hintCount: hints.length,
        hintButtonCount: dom.hintButtons.querySelectorAll('button').length,
        inputValue: dom.input.value,
        feedbackKind: state.feedbackKind,
        feedbackText: dom.feedback.hidden ? null : dom.feedback.textContent,
        inputLocked: state.inputLocked,
        openedCount: progress.opened,
        totalChests: progress.total,
        lastReward: state.lastReward,
        toastVisible: !dom.toast.hidden,
        openingOpen: state.openingOpen,
        openingPageIndex: state.openingPageIndex,
        openingPageCount: openingPages.length,
        openingTitle: dom.openingTitle.textContent,
        openingPageTitle: dom.openingPageTitle.textContent,
        openingText: dom.openingText.textContent,
        openingProgressText: dom.openingProgress.textContent,
        rewardCardOpen: state.rewardCardOpen,
        rewardCardChestId: state.rewardCardChestId,
        rewardTitle: dom.rewardTitle.textContent,
        rewardText: dom.rewardText.textContent,
        gameOverOpen: state.gameOverOpen,
        completed: state.completed,
        started: state.started,
        elapsedSeconds: Math.round(state.elapsedSeconds * 1000) / 1000,
        elapsedText: formatDuration(state.elapsedSeconds),
        attempts: Math.max(Math.floor(state.attempts) || 0, progress.opened),
        accuracy: computeAccuracyPercent(),
        hudProgressText: dom.hudProgress.textContent,
        hudObjective: dom.hudObjective.textContent,
        hudVisible: !dom.hud.hidden,
        finalProgress: dom.finalProgress.textContent,
        finalTime: dom.finalTime.textContent,
        finalAccuracy: dom.finalAccuracy.textContent,
        finalFragments: dom.finalFragments.textContent,
        features: buildFeatureVector(),
        assessment: {
          state: assessment.state,
          prediction: assessment.result ? assessment.result.prediction : null,
          confidence: assessment.result ? assessment.result.confidence : null,
          latencyMs: assessment.result ? assessment.result.latencyMs : null,
          model: assessment.result ? assessment.result.model : null,
          text: dom.assessmentCard.hidden ? null : dom.finalAssessment.textContent
        },
        confettiPieceCount: dom.confetti ? dom.confetti.children.length : 0,
        saveKey: SAVE_STORAGE_KEY,
        audioVolume: state.audioVolume,
        audioMuted: state.audioMuted,
        audioDucked: state.audioDucked,
        audioUnlocked: state.audioUnlocked,
        audioPlaying: dom.audio ? !dom.audio.paused : false,
        audioReadyState: dom.audio ? dom.audio.readyState : 0,
        audioSrc: dom.audio ? dom.audio.src : '',
        audioContextCreated: !!state.audioContext,
        audioGestureBound: state.audioGestureBound,
        audioError: state.audioError,
        audioPrefsKey: AUDIO_STORAGE_KEY,
        sfxCounts: {
          correct: state.audioSfxCounts.correct || 0,
          chest: state.audioSfxCounts.chest || 0,
          clear: state.audioSfxCounts.clear || 0
        }
      };
    }

    function dispose() {
      if (state.disposed) return;
      if (state.started && !state.restoring) saveProgress();
      removeAudioUnlockListeners();
      if (dom.audio) {
        try { dom.audio.pause(); } catch (error) { /* dispose is best-effort */ }
      }
      if (state.audioContext && typeof state.audioContext.close === 'function') {
        try {
          var closingAudio = state.audioContext.close();
          if (closingAudio && typeof closingAudio.catch === 'function') closingAudio.catch(function () {});
        } catch (error) { /* ignore unavailable audio context */ }
      }
      state.audioContext = null;
      clearAssessmentDisplay();
      state.disposed = true;
      if (state.inputLocked) {
        input.getAxes = state.baseGetAxes;
        state.baseGetAxes = null;
        state.inputLocked = false;
      }
      if (state.toastTimer) {
        global.clearTimeout(state.toastTimer);
        state.toastTimer = 0;
      }
      if (typeof input.clear === 'function') input.clear();
      global.removeEventListener('keydown', onKeyDown);
      global.removeEventListener('pagehide', onPageHide);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      dom.prompt.removeEventListener('click', onPromptClick);
      dom.form.removeEventListener('submit', onSubmit);
      dom.hintButtons.removeEventListener('click', onHintClick);
      dom.options.removeEventListener('click', onOptionClick);
      dom.input.removeEventListener('input', onInputChanged);
      dom.hudReset.removeEventListener('click', onHudResetClick);
      dom.openingNext.removeEventListener('click', onOpeningNextClick);
      dom.openingPrev.removeEventListener('click', onOpeningPrevClick);
      dom.openingSkip.removeEventListener('click', onOpeningSkipClick);
      dom.rewardContinue.removeEventListener('click', onRewardContinueClick);
      dom.restartButton.removeEventListener('click', onRestartClick);
      dom.gameOverReset.removeEventListener('click', onRestartClick);
      dom.muteButton.removeEventListener('click', onMuteClick);
      dom.volumeDown.removeEventListener('click', onVolumeDownClick);
      dom.volumeUp.removeEventListener('click', onVolumeUpClick);
      for (var di = 0; di < dom.closeButtons.length; di++) dom.closeButtons[di].removeEventListener('click', onCloseClick);
      if (typeof unsubscribeTreasure === 'function') unsubscribeTreasure();
      state.openingOpen = false;
      state.rewardCardOpen = false;
      state.gameOverOpen = false;
      state.modalOpen = false;
      state.modalChestId = null;
      state.puzzle = null;
      state.promptChestId = null;
      state.lastReward = null;
      dom.prompt.hidden = true;
      dom.modal.hidden = true;
      dom.toast.hidden = true;
      dom.hud.hidden = true;
      dom.opening.hidden = true;
      dom.reward.hidden = true;
      dom.gameOver.hidden = true;
      if (dom.prompt.parentNode) dom.prompt.parentNode.removeChild(dom.prompt);
      if (dom.modal.parentNode) dom.modal.parentNode.removeChild(dom.modal);
      if (dom.toast.parentNode) dom.toast.parentNode.removeChild(dom.toast);
      if (dom.hud.parentNode) dom.hud.parentNode.removeChild(dom.hud);
      if (dom.opening.parentNode) dom.opening.parentNode.removeChild(dom.opening);
      if (dom.reward.parentNode) dom.reward.parentNode.removeChild(dom.reward);
      if (dom.gameOver.parentNode) dom.gameOver.parentNode.removeChild(dom.gameOver);
      if (dom.audioControls.parentNode) dom.audioControls.parentNode.removeChild(dom.audioControls);
      if (dom.audio.parentNode) dom.audio.parentNode.removeChild(dom.audio);
      if (dom.style.parentNode) dom.style.parentNode.removeChild(dom.style);
      if (context.telemetry === telemetry) context.telemetry = null;
    }

    return {
      getState: getState,
      getFeatures: buildFeatureVector,
      isModalOpen: function () { return state.modalOpen; },
      isBlockingOverlay: isBlockingOverlay,
      refreshPrompt: refreshPrompt,
      openPuzzle: openPuzzle,
      closePuzzle: closePuzzle,
      restart: restartGame,
      update: function (deltaSeconds) {
        if (state.disposed) return;
        telemetry.updateMovement(player, state.started && !state.completed);
        if (state.started && !state.completed) {
          var dt = Number(deltaSeconds);
          if (!isFinite(dt) || dt < 0) dt = 0;
          state.elapsedSeconds += dt;
          var whole = Math.floor(state.elapsedSeconds);
          if (whole !== state.lastSavedSecond) saveProgress();
        }
        syncAudioDuck();
        refreshPrompt();
      },
      dispose: dispose
    };
  }

  function createTreasureInteractionModule() {
    var system = null;
    return {
      init: function (context) {
        if (system) return;
        system = createTreasureInteractionSystem(context);
        context.treasureInteraction = system;
      },
      update: function (deltaSeconds, elapsedSeconds) {
        if (system) system.update(deltaSeconds, elapsedSeconds);
      },
      dispose: function (context) {
        if (!system) return;
        var disposing = system;
        system = null;
        if (context.treasureInteraction === disposing) context.treasureInteraction = null;
        disposing.dispose();
      }
    };
  }

  global.CampusNpcUI = Object.freeze({
    createModule: createModule,
    createTreasureInteractionModule: createTreasureInteractionModule,
    normalizePuzzleAnswer: normalizePuzzleAnswer,
    UI_CONFIG: UI_CONFIG
  });
  global.CampusTreasureUI = global.CampusNpcUI;

  // index.html is outside the M2-3 file set, so data/campus.js appends this file
  // as a same-origin classic script. Mount through the existing public API once
  // both the player and npc modules are up (and keep the single rAF loop).
  var autoMountTimer = 0;
  function stopAutoMountTimer() {
    if (autoMountTimer) {
      global.clearInterval(autoMountTimer);
      autoMountTimer = 0;
    }
  }
  function autoMountWhenReady() {
    var app = global.CampusGame;
    if (!app || typeof app.registerModule !== 'function' || typeof app.getModuleNames !== 'function' ||
        typeof app.isRunning !== 'function' || !app.isRunning()) return false;
    if (typeof app.isDisposed === 'function' && app.isDisposed()) return false;
    var names = app.getModuleNames();
    if (names.indexOf('npcInteraction') !== -1) {
      stopAutoMountTimer();
      return true;
    }
    if (names.indexOf('player') === -1 || names.indexOf('npc') === -1) return false;
    if (!app.context || !app.context.npcs) return false;
    try {
      app.registerModule('npcInteraction', createModule());
      stopAutoMountTimer();
      console.info('[CampusNpcUI] M2-3 已启动：靠近 NPC 按 E 或点击提示交谈，对话提示分两级。');
      return true;
    } catch (error) {
      stopAutoMountTimer();
      console.error('[CampusNpcUI] NPC 交互模块挂载失败：' + (error && error.message ? error.message : error), error);
      return true;
    }
  }

  if (typeof document !== 'undefined' && typeof global.setInterval === 'function') {
    autoMountTimer = global.setInterval(function () {
      var appState = document.documentElement ? document.documentElement.getAttribute('data-app-state') : '';
      if (appState === 'error' || appState === 'disposed') {
        stopAutoMountTimer();
        return;
      }
      autoMountWhenReady();
    }, 40);
    autoMountWhenReady();
  }

  /* ------------------------------------- M3-1 script loading + auto-mount */

  var UI_SCRIPT_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) ||
    (typeof document !== 'undefined' ? new URL('src/ui.js', document.baseURI).href : '');
  var TREASURE_SCRIPT_URL = UI_SCRIPT_URL ? new URL('treasure.js', UI_SCRIPT_URL).href : '';
  var PUZZLE_DATA_URL = UI_SCRIPT_URL ? new URL('../data/puzzles.js', UI_SCRIPT_URL).href : '';

  function loadTreasureDependencies() {
    if (typeof document === 'undefined' || !TREASURE_SCRIPT_URL) return;
    var doc = document;

    function loadTreasureScript() {
      if (global.CampusTreasure || doc.querySelector('script[data-campus-treasure-loader]')) return;
      var treasureScript = doc.createElement('script');
      treasureScript.src = TREASURE_SCRIPT_URL;
      treasureScript.async = false;
      treasureScript.setAttribute('data-campus-treasure-loader', 'm3-1');
      treasureScript.onerror = function () {
        console.error('[CampusTreasureUI] 无法加载 src/treasure.js。');
      };
      (doc.head || doc.documentElement).appendChild(treasureScript);
    }

    if (global.PUZZLE_DATA) {
      loadTreasureScript();
      return;
    }
    if (doc.querySelector('script[data-campus-puzzle-data-loader]')) return;
    var dataScript = doc.createElement('script');
    dataScript.src = PUZZLE_DATA_URL;
    dataScript.async = false;
    dataScript.setAttribute('data-campus-puzzle-data-loader', 'm3-1');
    dataScript.onload = loadTreasureScript;
    dataScript.onerror = function () {
      console.error('[CampusTreasureUI] 无法加载 data/puzzles.js。');
    };
    (doc.head || doc.documentElement).appendChild(dataScript);
  }

  var treasureUiAutoMountTimer = 0;
  function stopTreasureUiAutoMountTimer() {
    if (treasureUiAutoMountTimer) {
      global.clearInterval(treasureUiAutoMountTimer);
      treasureUiAutoMountTimer = 0;
    }
  }
  function autoMountTreasureUiWhenReady() {
    var app = global.CampusGame;
    if (!app || typeof app.registerModule !== 'function' || typeof app.getModuleNames !== 'function' ||
        typeof app.isRunning !== 'function' || !app.isRunning()) return false;
    if (typeof app.isDisposed === 'function' && app.isDisposed()) return false;
    var names = app.getModuleNames();
    if (names.indexOf('treasureInteraction') !== -1) {
      stopTreasureUiAutoMountTimer();
      return true;
    }
    if (names.indexOf('npcInteraction') === -1 || names.indexOf('treasure') === -1) return false;
    if (!app.context || !app.context.treasures || !app.context.npcInteraction) return false;
    if (!global.PUZZLE_DATA || !Array.isArray(global.PUZZLE_DATA.puzzles) || !global.PUZZLE_DATA.story) return false;
    try {
      app.registerModule('treasureInteraction', createTreasureInteractionModule());
      stopTreasureUiAutoMountTimer();
      console.info('[CampusTreasureUI] M3-1 宝箱交互界面已启动：靠近宝箱按 E 调查并打开对应谜题。');
      return true;
    } catch (error) {
      stopTreasureUiAutoMountTimer();
      console.error('[CampusTreasureUI] 宝箱交互界面挂载失败：' + (error && error.message ? error.message : error), error);
      return true;
    }
  }

  if (typeof document !== 'undefined' && typeof global.setInterval === 'function') {
    loadTreasureDependencies();
    treasureUiAutoMountTimer = global.setInterval(function () {
      var appState = document.documentElement ? document.documentElement.getAttribute('data-app-state') : '';
      if (appState === 'error' || appState === 'disposed') {
        stopTreasureUiAutoMountTimer();
        return;
      }
      autoMountTreasureUiWhenReady();
    }, 40);
    autoMountTreasureUiWhenReady();
  }
})(typeof window !== 'undefined' ? window : globalThis);
