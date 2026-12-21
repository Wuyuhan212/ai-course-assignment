/*
 * src/ui.js — M2-3 NPC interaction prompt + two-tier chest-location dialogue UI.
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

  global.CampusNpcUI = Object.freeze({
    createModule: createModule,
    UI_CONFIG: UI_CONFIG
  });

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
})(typeof window !== 'undefined' ? window : globalThis);
