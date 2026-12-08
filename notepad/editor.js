window.NotepadEditor = (() => {
  function isEscaped(text, index) {
    let backslashes = 0;
    for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
      backslashes += 1;
    }
    return backslashes % 2 === 1;
  }

  function isWordCharacter(character) {
    return Boolean(character && /[\p{L}\p{N}]/u.test(character));
  }

  function findCodeRanges(text) {
    const ranges = [];
    for (let index = 0; index < text.length; index += 1) {
      if (text[index] !== '`' || isEscaped(text, index)) continue;
      let markerEnd = index + 1;
      while (text[markerEnd] === '`') markerEnd += 1;
      const marker = text.slice(index, markerEnd);
      let close = text.indexOf(marker, markerEnd);
      while (close !== -1 && isEscaped(text, close)) {
        close = text.indexOf(marker, close + marker.length);
      }
      if (close !== -1) {
        ranges.push([index, close + marker.length]);
        index = close + marker.length - 1;
      } else {
        index = markerEnd - 1;
      }
    }
    return ranges;
  }

  function findFormattingRanges(text) {
    const codeRanges = findCodeRanges(text);
    const ranges = [];
    const isInRange = (index, candidates) => candidates.some(([start, end]) => index >= start && index < end);
    const addPairs = marker => {
      for (let index = 0; index <= text.length - marker.length;) {
        if (text.slice(index, index + marker.length) !== marker
          || isEscaped(text, index)
          || isInRange(index, codeRanges)
          || isInRange(index, ranges)) {
          index += 1;
          continue;
        }

        const singleMarker = marker.length === 1;
        if ((singleMarker && text[index + 1] === marker)
          || (marker === '_' && isWordCharacter(text[index - 1]) && isWordCharacter(text[index + marker.length]))) {
          index += 1;
          continue;
        }

        const contentStart = index + marker.length;
        if (!text[contentStart] || /\s/.test(text[contentStart])) {
          index += 1;
          continue;
        }

        let close = text.indexOf(marker, contentStart);
        while (close !== -1) {
          const beforeClose = text[close - 1];
          const afterClose = text[close + marker.length];
          const adjacentMarker = singleMarker && (text[close - 1] === marker || text[close + 1] === marker);
          const intrawordUnderscore = marker === '_' && isWordCharacter(beforeClose) && isWordCharacter(afterClose);
          if (!isEscaped(text, close)
            && beforeClose && !/\s/.test(beforeClose)
            && !adjacentMarker
            && !intrawordUnderscore
            && !isInRange(close, codeRanges)
            && !isInRange(close, ranges)) {
            break;
          }
          close = text.indexOf(marker, close + marker.length);
        }

        if (close === -1) {
          index += marker.length;
          continue;
        }

        ranges.push([index, index + marker.length], [close, close + marker.length]);
        index = close + marker.length;
      }
    };

    addPairs('**');
    addPairs('__');
    addPairs('*');
    addPairs('_');
    return ranges.sort((left, right) => left[0] - right[0]);
  }

  function defineMarkdownMode() {
    if (CodeMirror.modes['notepad-markdown']) return;
    CodeMirror.defineMode('notepad-markdown', config => {
      const markdown = CodeMirror.getMode(config, 'markdown');
      const formatting = {
        startState: () => ({ fence: null, ranges: [] }),
        copyState: state => ({ fence: state.fence, ranges: state.ranges.map(range => [...range]) }),
        token(stream, state) {
          if (stream.sol()) {
            const fenceMatch = stream.string.match(/^\s{0,3}(`{3,}|~{3,})/);
            if (state.fence) {
              if (fenceMatch && fenceMatch[1][0] === state.fence[0] && fenceMatch[1].length >= state.fence.length) {
                state.fence = null;
              }
              state.ranges = [];
              stream.skipToEnd();
              return null;
            }
            if (fenceMatch) {
              state.fence = fenceMatch[1];
              state.ranges = [];
              stream.skipToEnd();
              return null;
            }
            state.ranges = findFormattingRanges(stream.string);
          }

          const marker = state.ranges.find(([start]) => start === stream.pos);
          if (marker) {
            stream.pos = marker[1];
            return 'formatting';
          }
          stream.next();
          return null;
        }
      };
      return CodeMirror.overlayMode(markdown, formatting);
    });
  }

  function create(textarea, { lineNumbers = false, onHeadingClick = () => {}, onKeydown = () => false } = {}) {
    defineMarkdownMode();
    let silent = false;
    const listeners = new Map();
    const cm = CodeMirror.fromTextArea(textarea, {
      mode: 'notepad-markdown',
      lineNumbers,
      lineWrapping: true,
      gutters: ['CodeMirror-linenumbers', 'heading-gutter'],
      indentUnit: 2,
      tabSize: 2,
      extraKeys: {
        Enter: () => onKeydown(makeKeyEvent('Enter')) ? true : CodeMirror.Pass,
        Tab: () => onKeydown(makeKeyEvent('Tab')) ? true : CodeMirror.Pass,
        'Shift-Tab': () => onKeydown(makeKeyEvent('Tab', true)) ? true : CodeMirror.Pass
      }
    });
    const wrapper = cm.getWrapperElement();
    wrapper.dataset.placeholder = textarea.getAttribute('placeholder') || 'Write Markdown here...';

    function updatePlaceholder() {
      wrapper.classList.toggle('cm-empty', cm.getValue().length === 0);
    }

    function syncHeadingMarkers(start = 0, end = cm.lineCount() - 1) {
      cm.operation(() => {
        const firstLine = Math.max(0, start - 1);
        const lastLine = Math.min(cm.lineCount() - 1, end + 1);
        for (let line = firstLine; line <= lastLine; line += 1) {
          const text = cm.getLine(line);
          for (let indent = 0; indent <= 12; indent += 1) {
            cm.removeLineClass(line, 'text', `cm-list-indent-${indent}`);
          }
          const listItem = text.match(/^([ \t]*)(?:[-+*]|\d+[.)])[ \t]+/);
          if (listItem) {
            const indent = Math.min(12, listItem[1].replace(/\t/g, '  ').length);
            cm.addLineClass(line, 'text', `cm-list-indent-${indent}`);
          }
          const marker = document.createElement('span');
          if (/^#{1,6}\s/.test(text)) {
            marker.className = 'heading-gutter-marker';
            marker.textContent = '↧';
            marker.title = 'Copy this heading and its section';
            cm.setGutterMarker(line, 'heading-gutter', marker);
          } else {
            cm.setGutterMarker(line, 'heading-gutter', null);
          }

        }
      });
    }

    function makeKeyEvent(key, shiftKey = false) {
      return {
        key,
        shiftKey,
        metaKey: false,
        ctrlKey: false,
        preventDefault() {}
      };
    }

    cm.on('change', (_editor, change) => {
      textarea.value = cm.getValue();
      updatePlaceholder();
      syncHeadingMarkers(change.from.line, change.from.line + change.text.length - 1);
      if (!silent) {
        for (const listener of listeners.get('input') || []) {
          listener({ target: adapter });
        }
      }
    });
    cm.on('gutterClick', (_editor, line, gutter) => {
      if (gutter === 'heading-gutter') onHeadingClick(line, cm.getLine(line));
    });
    updatePlaceholder();
    syncHeadingMarkers();

    const adapter = {
      get value() { return cm.getValue(); },
      set value(value) {
        silent = true;
        cm.setValue(String(value ?? ''));
        textarea.value = cm.getValue();
        updatePlaceholder();
        syncHeadingMarkers();
        silent = false;
      },
      get selectionStart() { return cm.indexFromPos(cm.getCursor('from')); },
      get selectionEnd() { return cm.indexFromPos(cm.getCursor('to')); },
      setSelectionRange(start, end = start) {
        cm.setSelection(cm.posFromIndex(start), cm.posFromIndex(end));
      },
      addEventListener(type, listener) {
        if (type === 'input') {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type).add(listener);
        } else if (type === 'keydown' || type === 'blur') {
          cm.getInputField().addEventListener(type, listener);
        } else if (type === 'scroll') {
          cm.on('scroll', listener);
        }
      },
      dispatchEvent(event) {
        for (const listener of listeners.get(event.type) || []) listener({ target: adapter });
      },
      focus() { cm.focus(); },
      get scrollTop() { return cm.getScrollInfo().top; },
      set scrollTop(value) { cm.scrollTo(null, value); }
    };

    return {
      cm,
      adapter,
      refresh: () => cm.refresh(),
      setLineNumbers: enabled => cm.setOption('lineNumbers', enabled),
      setLivePreview: (enabled, sourceMode) => {
        cm.getWrapperElement().classList.toggle('cm-live-preview', enabled);
        cm.getWrapperElement().classList.toggle('cm-source-mode', enabled && sourceMode);
      }
    };
  }

  return { create };
})();
