/*
 * src/ui.js — M2-3 NPC interaction prompt + two-tier chest-location dialogue UI,
 * plus M3-1 treasure prompt and the M3-2 puzzle overlay / answer validation.
 *
 * Classic same-origin script (no imports, fetch, external assets or libraries).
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
 * M3-1 / M3-2 additions (only src/ui.js + src/treasure.js are in scope):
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
 *     A correct answer calls context.treasures.openChest(id) exactly once, closes
 *     the modal immediately and shows a transient fragment/progress toast.
 *   - NPC prompt and treasure prompt are mutually exclusive: while an
 *     unopened chest is in range (or the puzzle modal is open), the NPC
 *     prompt yields so E never opens two things at once.
 *
 * Runtime handle exposed on context.treasureInteraction:
 *   { getState(), isModalOpen(), refreshPrompt(), update(), dispose() }
 */
(function (global) {
  'use strict';

  var UI_CONFIG = Object.freeze({
    defaultInteractionRadius: 3.2,
    defaultSwitchMargin: 0.35
  });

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
    '  padding: 24px;',
    '  background: radial-gradient(circle at 50% 45%, rgba(7, 27, 32, 0.45), rgba(2, 9, 14, 0.74));',
    '  -webkit-backdrop-filter: blur(5px);',
    '  backdrop-filter: blur(5px);',
    '}',
    '.campus-npc-dialog[hidden] { display: none !important; }',
    '.campus-npc-dialog__card {',
    '  position: relative;',
    '  width: min(580px, 100%);',
    '  max-height: calc(100vh - 48px);',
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
    '  .campus-npc-dialog { padding: 12px; }',
    '  .campus-npc-dialog__card {',
    '    max-height: calc(100vh - 24px);',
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
    '  padding: 24px;',
    '  background: radial-gradient(circle at 50% 42%, rgba(8, 30, 35, 0.52), rgba(2, 9, 14, 0.83));',
    '  -webkit-backdrop-filter: blur(6px);',
    '  backdrop-filter: blur(6px);',
    '}',
    '.campus-puzzle[hidden] { display: none !important; }',
    '.campus-puzzle [hidden] { display: none !important; }',
    '.campus-puzzle__card {',
    '  position: relative;',
    '  width: min(660px, 100%);',
    '  max-height: calc(100vh - 48px);',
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
    '  .campus-puzzle { padding: 10px; }',
    '  .campus-puzzle__card {',
    '    max-height: calc(100vh - 20px);',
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
      if (interaction.isModalOpen()) return true;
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

  function buildTreasureDom(doc) {
    var mount = doc.getElementById('app') || doc.body;
    if (!mount) throw new Error('宝箱交互界面缺少可挂载的 #app 节点。');

    var style = doc.createElement('style');
    style.id = 'campus-treasure-ui-style';
    style.textContent = TREASURE_STYLE;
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
    if (!dom.promptText || !dom.card || !dom.title || !dom.location || !dom.meta || !dom.promptTextArea ||
        !dom.form || !dom.input || !dom.submit || !dom.format || !dom.options || !dom.feedback || !dom.hints ||
        !dom.hintButtons || !dom.hintList || !dom.close || !dom.toast || !dom.toastTitle || !dom.toastText ||
        dom.closeButtons.length === 0) {
      if (prompt.parentNode) prompt.parentNode.removeChild(prompt);
      if (modal.parentNode) modal.parentNode.removeChild(modal);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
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
      lastReward: null
    };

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
      if (state.modalOpen) {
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
      if (typeof input.clear === 'function') input.clear();
    }

    function openPuzzle(chestId) {
      if (state.disposed || state.modalOpen) return false;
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

    function fulfillChest(puzzle, chestId) {
      var progress = treasures.getProgress();
      var chest = treasures.getState(chestId);
      var stage = stageById[puzzle.storyStageId] || stageByChest[chestId] || null;
      var fragmentName = (chest && chest.fragmentName) || (stage && stage.fragmentName) || '星图碎片';
      var fragmentId = (chest && chest.fragmentId) || (stage && stage.fragmentId) || '';
      state.solved = true;
      state.lastReward = {
        chestId: chestId,
        puzzleId: puzzle.id,
        fragmentId: fragmentId,
        fragmentName: fragmentName,
        opened: progress.opened,
        total: progress.total
      };
      var lines = [];
      if (puzzle.feedback && puzzle.feedback.correct) lines.push(puzzle.feedback.correct);
      lines.push('已收集 ' + progress.opened + ' / ' + progress.total + ' 角星图');
      // M3-2: success feedback is shown as a status toast outside the modal, and
      // the puzzle overlay closes immediately. The toast is informational only
      // (no persistent HUD / story card / Game Over here — those belong to M3-3).
      closePuzzle();
      showToast('星图碎片 · ' + fragmentName, lines.join('\n'));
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
        setFeedback('wrong', (puzzle.feedback && puzzle.feedback.wrong) || '答案还不对，再想想。');
        focusElement(dom.input);
        try { dom.input.select(); } catch (ignored) { /* select is optional */ }
        return;
      }

      // The treasure system is the single source of truth: openChest returns true
      // exactly once per chest, so a repeated correct answer cannot award twice.
      var firstOpen = treasures.openChest(state.modalChestId);
      if (!firstOpen) {
        closePuzzle();
        showToast('宝箱已开启', '这只宝箱的星图碎片已经领取过了，不会重复获得。');
        return;
      }
      fulfillChest(puzzle, state.modalChestId);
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

    function getFocusableElements() {
      var candidates = dom.modal.querySelectorAll('button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])');
      var out = [];
      for (var fi = 0; fi < candidates.length; fi++) {
        var element = candidates[fi];
        if (element.disabled || element.hidden) continue;
        if (typeof element.closest === 'function' && element.closest('[hidden]')) continue;
        out.push(element);
      }
      return out;
    }

    function keepFocusInModal(event) {
      var focusable = getFocusableElements();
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
        keepFocusInModal(event);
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
    var cbi;
    for (cbi = 0; cbi < dom.closeButtons.length; cbi++) dom.closeButtons[cbi].addEventListener('click', onCloseClick);

    refreshPrompt();

    function getState() {
      var hints = state.puzzle && Array.isArray(state.puzzle.hints) ? state.puzzle.hints : [];
      var progress = treasures.getProgress();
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
        toastVisible: !dom.toast.hidden
      };
    }

    function dispose() {
      if (state.disposed) return;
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
      dom.prompt.removeEventListener('click', onPromptClick);
      dom.form.removeEventListener('submit', onSubmit);
      dom.hintButtons.removeEventListener('click', onHintClick);
      dom.options.removeEventListener('click', onOptionClick);
      dom.input.removeEventListener('input', onInputChanged);
      for (var di = 0; di < dom.closeButtons.length; di++) dom.closeButtons[di].removeEventListener('click', onCloseClick);
      state.modalOpen = false;
      state.modalChestId = null;
      state.puzzle = null;
      state.promptChestId = null;
      state.lastReward = null;
      dom.prompt.hidden = true;
      dom.modal.hidden = true;
      dom.toast.hidden = true;
      if (dom.prompt.parentNode) dom.prompt.parentNode.removeChild(dom.prompt);
      if (dom.modal.parentNode) dom.modal.parentNode.removeChild(dom.modal);
      if (dom.toast.parentNode) dom.toast.parentNode.removeChild(dom.toast);
      if (dom.style.parentNode) dom.style.parentNode.removeChild(dom.style);
    }

    return {
      getState: getState,
      isModalOpen: function () { return state.modalOpen; },
      refreshPrompt: refreshPrompt,
      openPuzzle: openPuzzle,
      closePuzzle: closePuzzle,
      update: function () { refreshPrompt(); },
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
      update: function () {
        if (system) system.update();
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
