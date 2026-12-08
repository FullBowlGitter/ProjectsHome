(() => {
  function splitLines(text) {
    return String(text == null ? '' : text).split(/\r\n|\n|\r/);
  }

  function scanFences(text) {
    const lines = Array.isArray(text) ? text : splitLines(text);
    const fences = [];
    let active = null;

    lines.forEach((line, index) => {
      if (!active) {
        const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (!opening) return;
        active = {
          start: index,
          end: lines.length - 1,
          marker: opening[1][0],
          length: opening[1].length,
          info: opening[2].trim(),
          closed: false
        };
        return;
      }

      const closing = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
      if (closing && closing[1][0] === active.marker && closing[1].length >= active.length) {
        active.end = index;
        active.closed = true;
        fences.push(active);
        active = null;
      }
    });

    if (active) fences.push(active);
    return fences;
  }

  function parseHeading(line) {
    const match = String(line == null ? '' : line).match(/^( {0,3})(#{1,6})(?:([ \t]+)(.*)|$)/);
    if (!match) return null;
    let content = match[4] || '';
    content = content.replace(/[ \t]+#+[ \t]*$/, '').replace(/[ \t]+$/, '');
    return {
      level: match[2].length,
      text: content,
      indent: match[1].length,
      closed: /[ \t]+#+[ \t]*$/.test(match[4] || ''),
      marker: match[2]
    };
  }

  function findHeadings(text) {
    const lines = Array.isArray(text) ? text : splitLines(text);
    const fencedLines = new Set();
    scanFences(lines).forEach(fence => {
      for (let i = fence.start; i <= fence.end; i += 1) fencedLines.add(i);
    });
    const headings = [];
    lines.forEach((line, index) => {
      if (fencedLines.has(index)) return;
      const heading = parseHeading(line);
      if (heading) headings.push({ ...heading, line: index + 1, lineIndex: index });
    });
    return headings;
  }

  function getHeadingBlock(text, headingOrLine) {
    const lines = Array.isArray(text) ? text : splitLines(text);
    const headings = findHeadings(lines);
    const index = typeof headingOrLine === 'number'
      ? (headingOrLine > 0 ? headingOrLine - 1 : headingOrLine)
      : headingOrLine && Number.isInteger(headingOrLine.lineIndex)
        ? headingOrLine.lineIndex
        : headingOrLine && Number.isInteger(headingOrLine.line)
          ? headingOrLine.line - 1
          : -1;
    const heading = headings.find(item => item.lineIndex === index);
    if (!heading) return null;
    const next = headings.find(item => item.lineIndex > index && item.level <= heading.level);
    const end = next ? next.lineIndex - 1 : lines.length - 1;
    return {
      start: index,
      end,
      startLine: index + 1,
      endLine: end + 1,
      lines: lines.slice(index, end + 1),
      text: lines.slice(index, end + 1).join('\n')
    };
  }

  function resolveFenceLang(info) {
    const value = String(info == null ? '' : info).trim();
    return value ? value.split(/\s+/)[0].toLowerCase() : '';
  }

  window.MdUtils = { splitLines, scanFences, parseHeading, findHeadings, getHeadingBlock, resolveFenceLang };
})();
