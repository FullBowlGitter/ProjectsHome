(() => {
  const DEFAULTS = Object.freeze({
    MD001: true,
    MD002: true,
    MD003: 'atx',
    MD004: 'dash',
    MD005: true,
    MD006: true,
    MD007: 2,
    MD009: true,
    MD010: true,
    MD011: true,
    MD012: true,
    MD013: false,
    MD018: true,
    MD019: true,
    MD020: true,
    MD021: true,
    MD022: true,
    MD023: true,
    MD024: true,
    MD025: true,
    MD026: '.,;:!',
    MD027: true,
    MD028: true,
    MD029: 'ordered'
  });

  const FIX_ORDER = [
    'MD010', 'MD009', 'MD023', 'MD018', 'MD019', 'MD020', 'MD021', 'MD026',
    'MD003', 'MD022', 'MD004', 'MD007', 'MD029', 'MD027', 'MD028', 'MD011', 'MD012'
  ];
  const REPORT_ORDER = ['MD001', 'MD002', 'MD005', 'MD006', 'MD013', 'MD024', 'MD025'];
  const ENUMS = {
    MD003: ['atx', 'atx_closed', 'setext', 'consistent'],
    MD004: ['dash', 'asterisk', 'plus', 'consistent'],
    MD029: ['one', 'ordered', 'one_or_ordered']
  };
  const BOOL_RULES = Object.keys(DEFAULTS).filter(rule => typeof DEFAULTS[rule] === 'boolean');

  function normaliseRules(raw) {
    const rules = { ...DEFAULTS };
    const errors = [];
    if (raw == null) return { rules, errors };
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      return { rules, errors: ['Rules must be an object.'] };
    }

    Object.keys(raw).forEach(rule => {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, rule)) {
        errors.push({ rule, message: `Unknown rule: ${rule}` });
        return;
      }
      const value = raw[rule];
      let valid = false;
      if (BOOL_RULES.includes(rule)) valid = typeof value === 'boolean';
      else if (ENUMS[rule]) valid = typeof value === 'string' && ENUMS[rule].includes(value);
      else if (rule === 'MD007') valid = Number.isInteger(value) && value >= 1 && value <= 8;
      else if (rule === 'MD026') valid = typeof value === 'string';
      if (valid) rules[rule] = value;
      else errors.push({ rule, message: `Invalid value for ${rule}.` });
    });
    return { rules, errors };
  }

  function getLines(text) {
    return window.MdUtils.splitLines(String(text == null ? '' : text).replace(/\r\n?/g, '\n'));
  }

  function fenceMask(lines) {
    const mask = new Array(lines.length).fill(false);
    window.MdUtils.scanFences(lines).forEach(fence => {
      for (let i = fence.start; i <= fence.end; i += 1) mask[i] = true;
    });
    return mask;
  }

  function updateLines(lines, rule, transform, counts) {
    const protectedLines = fenceMask(lines);
    let count = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (protectedLines[i]) continue;
      const next = transform(lines[i], i, lines);
      if (typeof next === 'string' && next !== lines[i]) {
        lines[i] = next;
        count += 1;
      }
    }
    if (count) counts[rule] = (counts[rule] || 0) + count;
  }

  function headingInfo(line) {
    return window.MdUtils.parseHeading(line);
  }

  function setextInfo(lines, index) {
    if (index + 1 >= lines.length) return null;
    if (fenceMask(lines)[index] || fenceMask(lines)[index + 1]) return null;
    const title = lines[index].trim();
    const underline = lines[index + 1].match(/^ {0,3}(=+|-+)[ \t]*$/);
    if (!title || !underline) return null;
    return { title, level: underline[1][0] === '=' ? 1 : 2, underline: index + 1 };
  }

  function allHeadingStyles(lines) {
    const mask = fenceMask(lines);
    const styles = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (mask[i]) continue;
      if (headingInfo(lines[i])) styles.push('atx');
      else if (setextInfo(lines, i)) styles.push('setext');
    }
    return styles;
  }

  function applyHeadingStyle(lines, style, counts) {
    let target = style;
    if (target === 'consistent') target = allHeadingStyles(lines)[0] || 'atx';
    let count = 0;

    if (target === 'atx' || target === 'atx_closed') {
      for (let i = 0; i + 1 < lines.length; i += 1) {
        const mask = fenceMask(lines);
        if (mask[i] || mask[i + 1]) continue;
        const setext = setextInfo(lines, i);
        if (!setext) continue;
        const marker = '#'.repeat(setext.level);
        lines[i] = `${marker} ${setext.title}${target === 'atx_closed' ? ` ${marker}` : ''}`;
        lines.splice(i + 1, 1);
        count += 1;
      }
      if (target === 'atx_closed') {
        updateLines(lines, 'MD003', line => {
          const heading = headingInfo(line);
          if (!heading) return line;
          const base = line.replace(/[ \t]+#+[ \t]*$/, '').replace(/[ \t]+$/, '');
          const marker = '#'.repeat(heading.level);
          return `${base} ${marker}`;
        }, counts);
      }
    } else if (target === 'setext') {
      for (let i = 0; i < lines.length; i += 1) {
        const mask = fenceMask(lines);
        if (mask[i]) continue;
        const heading = headingInfo(lines[i]);
        if (!heading || heading.level > 2 || heading.text === '') continue;
        lines[i] = heading.text;
        const underline = heading.level === 1 ? '=' : '-';
        lines.splice(i + 1, 0, underline.repeat(Math.max(3, heading.text.length)));
        count += 1;
      }
    }
    if (count) counts.MD003 = (counts.MD003 || 0) + count;
  }

  function listLine(line) {
    return line.match(/^( *)([-*+]|\d+[.)])([ \t]+)(.*)$/);
  }

  function applyListIndent(lines, width, counts) {
    const mask = fenceMask(lines);
    const stack = [];
    let count = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (mask[i]) continue;
      const match = listLine(lines[i]);
      if (!match) {
        if (!lines[i].trim()) stack.length = 0;
        continue;
      }
      const indent = match[1].length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      let depth = stack.length;
      if (!depth && indent > 0) depth = Math.max(1, Math.round(indent / width));
      const targetIndent = depth * width;
      if (/^[-*+]$/.test(match[2]) && indent !== targetIndent) {
        lines[i] = `${' '.repeat(targetIndent)}${match[2]}${match[3]}${match[4]}`;
        count += 1;
      }
      stack.push({ indent, depth });
    }
    if (count) counts.MD007 = (counts.MD007 || 0) + count;
  }

  function applyOrderedNumbers(lines, style, counts) {
    const mask = fenceMask(lines);
    const counters = new Map();
    let count = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (mask[i]) continue;
      const match = lines[i].match(/^( *)(\d+)([.)])([ \t]+)(.*)$/);
      if (!match) {
        if (!lines[i].trim()) counters.clear();
        continue;
      }
      const indent = match[1].length;
      const sequence = (counters.get(indent) || 0) + 1;
      counters.set(indent, sequence);
      const number = style === 'one' ? 1 : sequence;
      if (Number(match[2]) !== number) {
        lines[i] = `${match[1]}${number}${match[3]}${match[4]}${match[5]}`;
        count += 1;
      }
    }
    if (count) counts.MD029 = (counts.MD029 || 0) + count;
  }

  function applyBlankLineRules(lines, counts) {
    let mask = fenceMask(lines);
    let count = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (mask[i]) continue;
      const heading = headingInfo(lines[i]);
      if (!heading) continue;
      if (i > 0 && !mask[i - 1] && lines[i - 1].trim()) {
        lines.splice(i, 0, '');
        count += 1;
        i += 1;
        mask = fenceMask(lines);
      }
      if (i + 1 < lines.length && !mask[i + 1] && lines[i + 1].trim()) {
        lines.splice(i + 1, 0, '');
        count += 1;
        mask = fenceMask(lines);
      }
    }
    if (count) counts.MD022 = (counts.MD022 || 0) + count;
  }

  function applyBlankCollapse(lines, counts) {
    let mask = fenceMask(lines);
    let count = 0;
    for (let i = 1; i < lines.length;) {
      if (!mask[i] && !mask[i - 1] && lines[i] === '' && lines[i - 1] === '') {
        lines.splice(i, 1);
        mask.splice(i, 1);
        count += 1;
      } else {
        i += 1;
      }
    }
    if (count) counts.MD012 = (counts.MD012 || 0) + count;
  }

  function applyQuoteBlank(lines, counts) {
    const mask = fenceMask(lines);
    let count = 0;
    for (let i = 1; i + 1 < lines.length; i += 1) {
      if (mask[i] || lines[i].trim() || mask[i - 1] || mask[i + 1]) continue;
      if (/^ {0,3}>/.test(lines[i - 1]) && /^ {0,3}>/.test(lines[i + 1])) {
        lines[i] = `${lines[i - 1].match(/^ */)[0]}>`;
        count += 1;
      }
    }
    if (count) counts.MD028 = (counts.MD028 || 0) + count;
  }

  function applyRuleFixes(lines, rules, counts) {
    if (rules.MD010) updateLines(lines, 'MD010', line => line.replace(/\t/g, '  '), counts);
    if (rules.MD009) updateLines(lines, 'MD009', line => line.replace(/[ \t]+$/, ''), counts);
    if (rules.MD023) updateLines(lines, 'MD023', line => line.replace(/^ {1,3}(?=#)/, ''), counts);
    if (rules.MD018) updateLines(lines, 'MD018', line => line.replace(/^( {0,3}#{2,6})(?=\S)/, '$1 '), counts);
    if (rules.MD019) updateLines(lines, 'MD019', line => line.replace(/^( {0,3}#{1,6})[ \t]{2,}(?=\S)/, '$1 '), counts);
    if (rules.MD020) updateLines(lines, 'MD020', line => {
      const heading = headingInfo(line);
      if (!heading || !heading.text) return line;
      const match = line.match(/^( {0,3}#{1,6})[ \t]*(.*?)(#{1,6})[ \t]*$/);
      if (!match || !match[2]) return line;
      return `${match[1]} ${match[2].replace(/[ \t]+$/, '')} ${match[3]}`;
    }, counts);
    if (rules.MD021) updateLines(lines, 'MD021', line => {
      const match = line.match(/^( {0,3}#{1,6})[ \t]+(.*?)[ \t]+(#{1,6})[ \t]*$/);
      if (!match) return line;
      return `${match[1]} ${match[2].trim()} ${match[3]}`;
    }, counts);
    if (rules.MD026) updateLines(lines, 'MD026', line => {
      const heading = headingInfo(line);
      if (!heading || !heading.text || !rules.MD026) return line;
      const chars = rules.MD026.replace(/[-\\\]^$.*+?()[{|]/g, '\\$&');
      const regex = new RegExp(`[${chars}]+([ \\t]*(?:#+[ \\t]*)?)$`);
      return line.replace(regex, '$1');
    }, counts);

    if (rules.MD003) applyHeadingStyle(lines, rules.MD003, counts);
    if (rules.MD022) applyBlankLineRules(lines, counts);
    if (rules.MD004) {
      const mask = fenceMask(lines);
      let marker = { dash: '-', asterisk: '*', plus: '+' }[rules.MD004];
      if (rules.MD004 === 'consistent') {
        const first = lines.find((line, index) => !mask[index] && listLine(line) && /^[-*+]$/.test(listLine(line)[2]));
        marker = first ? listLine(first)[2] : '-';
      }
      updateLines(lines, 'MD004', line => line.replace(/^(\s*)[-*+](?=[ \t]+)/, `$1${marker}`), counts);
    }
    if (rules.MD007) applyListIndent(lines, rules.MD007, counts);
    if (rules.MD029) applyOrderedNumbers(lines, rules.MD029, counts);
    if (rules.MD027) updateLines(lines, 'MD027', line => line.replace(/>[ \t]{2,}(?=\S)/g, '> '), counts);
    if (rules.MD028) applyQuoteBlank(lines, counts);
    if (rules.MD011) updateLines(lines, 'MD011', line => line.replace(/\(([^()\n]+)\)\[([^\]\n]+)\]/g, '[$1]($2)'), counts);
    if (rules.MD012) applyBlankCollapse(lines, counts);
  }

  function report(lines, rules) {
    const issues = [];
    const mask = fenceMask(lines);
    const headings = [];
    const listIndents = new Map();
    const listStack = [];
    let previousHeading = null;
    let firstHeading = null;
    const headingCounts = new Map();
    let h1Count = 0;

    const add = (rule, line, message) => issues.push({ rule, line: line + 1, message });
    for (let i = 0; i < lines.length; i += 1) {
      if (mask[i]) continue;
      const heading = headingInfo(lines[i]);
      if (heading) {
        const item = { ...heading, line: i };
        headings.push(item);
        if (!firstHeading) {
          firstHeading = item;
          if (rules.MD002 && heading.level !== 1) add('MD002', i, 'First heading should be a level-1 heading.');
        }
        if (rules.MD001 && previousHeading && heading.level > previousHeading.level + 1) {
          add('MD001', i, `Heading level jumps from ${previousHeading.level} to ${heading.level}.`);
        }
        previousHeading = heading;
        const key = heading.text.trim().toLowerCase();
        const previous = headingCounts.get(key);
        if (rules.MD024 && key && previous != null) add('MD024', i, 'Heading text is repeated.');
        if (key) headingCounts.set(key, i);
        if (heading.level === 1) {
          h1Count += 1;
          if (rules.MD025 && h1Count > 1) add('MD025', i, 'Document has more than one level-1 heading.');
        }
      }
      if (rules.MD013 && lines[i].length > 80) add('MD013', i, `Line is ${lines[i].length} characters long (maximum 80).`);
      const list = listLine(lines[i]);
      if (list) {
        const indent = list[1].length;
        while (listStack.length && listStack[listStack.length - 1].indent >= indent) listStack.pop();
        const parentIndent = listStack.length ? listStack[listStack.length - 1].indent : -1;
        if (rules.MD006 && indent > 0 && parentIndent < 0) add('MD006', i, 'Top-level list item is indented.');
        if (rules.MD005) {
          const kind = /^[-*+]$/.test(list[2]) ? 'unordered' : 'ordered';
          const key = `${kind}:${parentIndent}`;
          const prior = listIndents.get(key);
          if (prior != null && indent !== prior) {
            add('MD005', i, 'List item indentation is inconsistent.');
          }
          listIndents.set(key, indent);
        }
        listStack.push({ indent });
      } else if (!lines[i].trim()) {
        listStack.length = 0;
      }
    }
    return issues;
  }

  function lint(text, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const normalized = normaliseRules(opts.rules);
    const rules = normalized.rules;
    const lines = getLines(text);
    const counts = {};
    applyRuleFixes(lines, rules, counts);

    let output = lines.join('\n');
    if (opts.finalNewline !== false) {
      const trimmed = output.replace(/\n+$/, '');
      if (trimmed !== output || output.length === 0) counts.finalNewline = 1;
      output = `${trimmed}\n`;
    }
    const finalLines = getLines(output);
    const remaining = report(finalLines, rules);
    const fixed = FIX_ORDER.concat('finalNewline')
      .filter(rule => counts[rule])
      .map(rule => ({ rule, count: counts[rule] }));
    return { text: output, fixed, remaining };
  }

  window.MdLinter = { DEFAULTS: { ...DEFAULTS }, normaliseRules, lint };
})();
