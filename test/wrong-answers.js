const UNUSED = 99;
const withEntry = (trace, index, entry) => trace.with(index, entry);

const otherName = (trace, index, position) => {
  const names = trace.map((entry) => entry[2][position]);
  if (names.filter((name) => name === names[index]).length > 1) return UNUSED;
  return names.find((name) => name && name !== names[index]);
};

export const WRONG_ANSWERS = {
  Linking: {
    'view ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      const other = view && otherName(trace, index, 0);
      return other && withEntry(trace, index, [step, tab, [other, visitor]]);
    },
    'visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      const other = visitor && otherName(trace, index, 1);
      return other && withEntry(trace, index, [step, tab, [view, other]]);
    },
    'missing visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      return visitor && withEntry(trace, index, [step, tab, [view, 0]]);
    },
    'unexpected visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      return visitor === 0 && withEntry(trace, index, [step, tab, [view, UNUSED]]);
    },
  },
  Navigation: {
    'view count': (trace, index) => withEntry(trace, index, trace[index].with(2, trace[index][2] + 1)),
    address: (trace, index) => withEntry(trace, index, trace[index].with(3, trace[index][3] === '/a' ? '/b' : '/a')),
    referrer: (trace, index) => withEntry(trace, index, trace[index].with(5, trace[index][5] === '/a' ? 'outside' : '/a')),
    'timer count': (trace, index) => withEntry(trace, index, trace[index].with(4, trace[index][4] + 1)),
  },
  Startup: {
    'extra event': (trace, index) => withEntry(trace, index, trace[index].with(2, [...trace[index][2], 'goal'])),
    'missing event': (trace, index) =>
      trace[index][2].length > 0 && withEntry(trace, index, trace[index].with(2, trace[index][2].slice(1))),
    'event kind': (trace, index) =>
      trace[index][2].length > 0 && withEntry(trace, index, trace[index].with(2, trace[index][2].with(-1, 'other'))),
  },
};

export const spoilAll = (traces, spoil) =>
  traces.flatMap((trace) => trace.map((_, index) => spoil(trace, index))).filter(Boolean);
