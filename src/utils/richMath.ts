// Lightweight, zero-dependency Markdown + LaTeX math AST parser
// shared by the dark AIDrawer React renderer and the white A4 print exporter.

export type MathNode =
  | { type: 'text'; value: string }
  | { type: 'var'; value: string }
  | { type: 'op'; value: string }
  | { type: 'symbol'; value: string }
  | { type: 'roman'; value: string }
  | { type: 'delim'; value: string }
  | { type: 'space'; size: 'thin' | 'med' | 'quad' }
  | { type: 'frac'; num: MathNode[]; den: MathNode[] }
  | { type: 'sqrt'; index?: MathNode[]; body: MathNode[] }
  | { type: 'script'; base: MathNode[]; sup?: MathNode[]; sub?: MathNode[] }
  | { type: 'accent'; kind: 'vec' | 'bar' | 'hat' | 'dot' | 'overline'; body: MathNode[] }
  | { type: 'bold'; children: MathNode[] }
  | { type: 'group'; children: MathNode[] };

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'inline_math'; latex: string; nodes: MathNode[] }
  | { type: 'br' };

export interface ListItem {
  children: InlineNode[];
  subItems: InlineNode[][];
}

export type BlockNode =
  | { type: 'heading'; level: 1 | 2 | 3; children: InlineNode[]; isQuestionHeading: boolean }
  | { type: 'display_math'; latex: string; nodes: MathNode[] }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'hr' }
  | { type: 'paragraph'; children: InlineNode[] };

// ---------------------------------------------------------------------------
// LaTeX symbol / operator tables
// ---------------------------------------------------------------------------

const GREEK_AND_SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  varpi: 'ϖ',
  rho: 'ρ',
  varrho: 'ϱ',
  sigma: 'σ',
  varsigma: 'ς',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  varphi: 'ϕ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  hbar: 'ℏ',
  ell: 'ℓ',
  degree: '°',
  circ: '°',
  angstrom: 'Å',
  AA: 'Å',
  prime: '′',
  emptyset: '∅',
  varnothing: '∅',
  forall: '∀',
  exists: '∃',
  therefore: '∴',
  because: '∵',
  ldots: '…',
  cdots: '⋯',
  vdots: '⋮',
  dots: '…',
  bullet: '•',
  percent: '%',
  angle: '∠',
  triangle: '△',
  perp: '⊥',
  parallel: '∥',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  cup: '∪',
  cap: '∩',
  Re: 'Re',
  Im: 'Im',
};

const OPERATORS: Record<string, string> = {
  times: '×',
  div: '÷',
  cdot: '·',
  pm: '±',
  mp: '∓',
  approx: '≈',
  simeq: '≃',
  cong: '≅',
  equiv: '≡',
  neq: '≠',
  ne: '≠',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ll: '≪',
  gg: '≫',
  propto: '∝',
  sim: '∼',
  implies: '⇒',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  iff: '⇔',
  Leftrightarrow: '⇔',
  to: '→',
  rightarrow: '→',
  longrightarrow: '⟶',
  leftarrow: '←',
  longleftarrow: '⟵',
  leftrightarrow: '↔',
  rightleftharpoons: '⇌',
  uparrow: '↑',
  downarrow: '↓',
  mapsto: '↦',
  sum: '∑',
  prod: '∏',
  int: '∫',
  oint: '∮',
};

const ROMAN_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'lg',
  'exp',
  'lim',
  'max',
  'min',
  'sup',
  'inf',
  'det',
  'dim',
  'arg',
  'deg',
  'mod',
  'const',
  'erf',
]);

const TEXT_COMMANDS = new Set(['text', 'textrm', 'mathrm', 'operatorname', 'unit', 'ce']);
const BOLD_COMMANDS = new Set(['mathbf', 'textbf', 'boldsymbol', 'bm']);
const FRAC_COMMANDS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac']);
const ACCENT_COMMANDS: Record<string, 'vec' | 'bar' | 'hat' | 'dot' | 'overline'> = {
  vec: 'vec',
  bar: 'bar',
  hat: 'hat',
  dot: 'dot',
  overline: 'overline',
};

// ---------------------------------------------------------------------------
// LaTeX parser
// ---------------------------------------------------------------------------

class MathParser {
  private input: string;
  private pos = 0;

  constructor(input: string) {
    this.input = input;
  }

  private peek(): string {
    return this.input[this.pos] ?? '';
  }

  private eof(): boolean {
    return this.pos >= this.input.length;
  }

  private skipSpaces(): void {
    while (!this.eof() && /\s/.test(this.input[this.pos])) {
      this.pos += 1;
    }
  }

  private readCommand(): string {
    // Assumes current char is '\'
    this.pos += 1;
    if (this.eof()) return '';
    const ch = this.input[this.pos];
    if (/[a-zA-Z]/.test(ch)) {
      const start = this.pos;
      while (!this.eof() && /[a-zA-Z]/.test(this.input[this.pos])) {
        this.pos += 1;
      }
      return this.input.slice(start, this.pos);
    }
    this.pos += 1;
    return ch;
  }

  private readBalancedGroup(openChar = '{', closeChar = '}'): string {
    this.skipSpaces();
    if (this.peek() !== openChar) return '';
    this.pos += 1; // skip open
    let depth = 1;
    const start = this.pos;
    while (!this.eof() && depth > 0) {
      const c = this.input[this.pos];
      if (c === '\\') {
        this.pos += 2;
        continue;
      }
      if (c === openChar) depth += 1;
      else if (c === closeChar) depth -= 1;
      this.pos += 1;
    }
    if (depth === 0) {
      return this.input.slice(start, this.pos - 1);
    }
    return this.input.slice(start);
  }

  private readArgument(): MathNode[] {
    this.skipSpaces();
    if (this.eof()) return [];
    const ch = this.peek();
    if (ch === '{') {
      const raw = this.readBalancedGroup('{', '}');
      return new MathParser(raw).parseAll();
    }
    const single = this.parseAtom();
    return single ? [single] : [];
  }

  private parseCommandNode(): MathNode | null {
    const cmd = this.readCommand();
    if (!cmd) return null;

    // Sizing / delimiter wrappers
    if (cmd === 'left' || cmd === 'right' || cmd === 'big' || cmd === 'Big' || cmd === 'bigg' || cmd === 'Bigg') {
      this.skipSpaces();
      if (this.peek() === '.') {
        this.pos += 1;
        return null;
      }
      if (this.peek() === '\\') {
        const nextCmd = this.readCommand();
        if (nextCmd === '{' || nextCmd === '}') return { type: 'delim', value: nextCmd };
        if (nextCmd === '|') return { type: 'delim', value: '‖' };
        if (nextCmd === 'langle') return { type: 'delim', value: '⟨' };
        if (nextCmd === 'rangle') return { type: 'delim', value: '⟩' };
        if (nextCmd === 'lfloor') return { type: 'delim', value: '⌊' };
        if (nextCmd === 'rfloor') return { type: 'delim', value: '⌋' };
        if (nextCmd === 'lceil') return { type: 'delim', value: '⌈' };
        if (nextCmd === 'rceil') return { type: 'delim', value: '⌉' };
        return { type: 'delim', value: nextCmd };
      }
      const d = this.input[this.pos] ?? '';
      if (d) {
        this.pos += 1;
        return { type: 'delim', value: d };
      }
      return null;
    }

    // Escaped punctuation / spacing
    if (cmd === '{' || cmd === '}') return { type: 'delim', value: cmd };
    if (cmd === '|') return { type: 'delim', value: '‖' };
    if (cmd === '%' || cmd === '$' || cmd === '&' || cmd === '#' || cmd === '_') {
      return { type: 'text', value: cmd };
    }
    if (cmd === ',' || cmd === '!') return { type: 'space', size: 'thin' };
    if (cmd === ';' || cmd === ':' || cmd === ' ') return { type: 'space', size: 'med' };
    if (cmd === 'quad' || cmd === 'qquad') return { type: 'space', size: 'quad' };
    if (cmd === '\\') return { type: 'space', size: 'quad' };
    if (cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'limits' || cmd === 'nolimits') {
      return null;
    }

    // Fractions
    if (FRAC_COMMANDS.has(cmd)) {
      const num = this.readArgument();
      const den = this.readArgument();
      return { type: 'frac', num, den };
    }

    // Square / nth root
    if (cmd === 'sqrt') {
      this.skipSpaces();
      let index: MathNode[] | undefined;
      if (this.peek() === '[') {
        const idxRaw = this.readBalancedGroup('[', ']');
        if (idxRaw.trim()) {
          index = new MathParser(idxRaw).parseAll();
        }
      }
      const body = this.readArgument();
      return { type: 'sqrt', index, body };
    }

    // Text / roman / chemical commands
    if (TEXT_COMMANDS.has(cmd)) {
      this.skipSpaces();
      if (this.peek() === '{') {
        const raw = this.readBalancedGroup('{', '}');
        return { type: 'roman', value: raw.replace(/\\%/g, '%').replace(/\\_/g, '_') };
      }
      return null;
    }

    // Bold commands
    if (BOLD_COMMANDS.has(cmd)) {
      const children = this.readArgument();
      return { type: 'bold', children };
    }

    // Accents
    if (cmd in ACCENT_COMMANDS) {
      const body = this.readArgument();
      return { type: 'accent', kind: ACCENT_COMMANDS[cmd], body };
    }

    // Italic / mathcal passthrough
    if (cmd === 'mathit' || cmd === 'mathcal' || cmd === 'mathbb') {
      const children = this.readArgument();
      return { type: 'group', children };
    }

    // Built-in roman functions
    if (ROMAN_FUNCTIONS.has(cmd)) {
      return { type: 'roman', value: cmd };
    }

    // Operators
    if (cmd in OPERATORS) {
      return { type: 'op', value: OPERATORS[cmd] };
    }

    // Greek & symbols
    if (cmd in GREEK_AND_SYMBOLS) {
      return { type: 'symbol', value: GREEK_AND_SYMBOLS[cmd] };
    }

    // Delimiter names
    if (cmd === 'langle') return { type: 'delim', value: '⟨' };
    if (cmd === 'rangle') return { type: 'delim', value: '⟩' };
    if (cmd === 'lfloor') return { type: 'delim', value: '⌊' };
    if (cmd === 'rfloor') return { type: 'delim', value: '⌋' };
    if (cmd === 'lceil') return { type: 'delim', value: '⌈' };
    if (cmd === 'rceil') return { type: 'delim', value: '⌉' };

    // Fallback: keep readable command name
    return { type: 'roman', value: cmd };
  }

  private parseAtom(): MathNode | null {
    this.skipSpaces();
    if (this.eof()) return null;
    const ch = this.peek();

    if (ch === '\\') {
      return this.parseCommandNode();
    }

    if (ch === '{') {
      const raw = this.readBalancedGroup('{', '}');
      return { type: 'group', children: new MathParser(raw).parseAll() };
    }

    if (ch === '}') {
      this.pos += 1;
      return null;
    }

    // Numbers (keep consecutive digits/decimals together)
    if (/[0-9]/.test(ch)) {
      const start = this.pos;
      while (!this.eof() && /[0-9.]/.test(this.input[this.pos])) {
        this.pos += 1;
      }
      return { type: 'text', value: this.input.slice(start, this.pos) };
    }

    // Single Latin variable letter
    if (/[a-zA-Z]/.test(ch)) {
      this.pos += 1;
      return { type: 'var', value: ch };
    }

    // Arithmetic / comparison operators
    if (ch === '=') return (this.pos += 1, { type: 'op', value: '=' });
    if (ch === '+') return (this.pos += 1, { type: 'op', value: '+' });
    if (ch === '-') return (this.pos += 1, { type: 'op', value: '−' });
    if (ch === '<' || ch === '>') return (this.pos += 1, { type: 'op', value: ch });
    if (ch === '×' || ch === '÷' || ch === '±' || ch === '≈' || ch === '≠' || ch === '≤' || ch === '≥' || ch === '⇒' || ch === '→' || ch === '⇌' || ch === '∝') {
      this.pos += 1;
      return { type: 'op', value: ch };
    }

    // Delimiters
    if ('()[]|'.includes(ch)) {
      this.pos += 1;
      return { type: 'delim', value: ch };
    }

    // Everything else (Unicode Sinhala/Greek/punctuation like comma, slash, colon, degree, etc.)
    this.pos += 1;
    return { type: 'text', value: ch };
  }

  public parseAll(): MathNode[] {
    const nodes: MathNode[] = [];
    while (!this.eof()) {
      this.skipSpaces();
      if (this.eof()) break;

      const ch = this.peek();
      if (ch === '^' || ch === '_') {
        const isSup = ch === '^';
        this.pos += 1;
        const scriptArg = this.readArgument();
        const prev = nodes.pop();
        if (prev && prev.type === 'script') {
          if (isSup) prev.sup = prev.sup ? [...prev.sup, ...scriptArg] : scriptArg;
          else prev.sub = prev.sub ? [...prev.sub, ...scriptArg] : scriptArg;
          nodes.push(prev);
        } else {
          nodes.push({
            type: 'script',
            base: prev ? [prev] : [],
            ...(isSup ? { sup: scriptArg } : { sub: scriptArg }),
          });
        }
        continue;
      }

      const atom = this.parseAtom();
      if (!atom) continue;

      // Consume any immediately following ^ or _ scripts onto this atom
      let sup: MathNode[] | undefined;
      let sub: MathNode[] | undefined;
      while (!this.eof()) {
        const saved = this.pos;
        this.skipSpaces();
        const nextCh = this.peek();
        if (nextCh === '^') {
          this.pos += 1;
          const arg = this.readArgument();
          sup = sup ? [...sup, ...arg] : arg;
        } else if (nextCh === '_') {
          this.pos += 1;
          const arg = this.readArgument();
          sub = sub ? [...sub, ...arg] : arg;
        } else {
          this.pos = saved;
          break;
        }
      }

      if (sup || sub) {
        nodes.push({ type: 'script', base: [atom], sup, sub });
      } else {
        nodes.push(atom);
      }
    }
    return nodes;
  }
}

export function parseLatex(latex: string): MathNode[] {
  return new MathParser(latex.trim()).parseAll();
}

// ---------------------------------------------------------------------------
// Inline Markdown + inline math parser
// ---------------------------------------------------------------------------

function pushText(out: InlineNode[], value: string): void {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    out.push({ type: 'text', value });
  }
}

export function parseInline(text: string): InlineNode[] {
  const out: InlineNode[] = [];
  let i = 0;

  while (i < text.length) {
    // Escaped dollar or markdown chars
    if (text[i] === '\\') {
      // Inline math \( ... \)
      if (text[i + 1] === '(') {
        const end = text.indexOf('\\)', i + 2);
        if (end !== -1) {
          const latex = text.slice(i + 2, end).trim();
          out.push({ type: 'inline_math', latex, nodes: parseLatex(latex) });
          i = end + 2;
          continue;
        }
      }
      if (text[i + 1] === '$') {
        pushText(out, '$');
        i += 2;
        continue;
      }
    }

    // Inline math $ ... $ (ignore $$ which is handled at block level)
    if (text[i] === '$' && text[i + 1] !== '$') {
      let end = i + 1;
      let found = false;
      while (end < text.length) {
        if (text[end] === '\\') {
          end += 2;
          continue;
        }
        if (text[end] === '$') {
          found = true;
          break;
        }
        end += 1;
      }
      if (found && end > i + 1) {
        const latex = text.slice(i + 1, end).trim();
        if (latex.length > 0) {
          out.push({ type: 'inline_math', latex, nodes: parseLatex(latex) });
          i = end + 1;
          continue;
        }
      }
    }

    // Inline code `...`
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1 && end > i + 1) {
        out.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Bold **...**
    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2);
      if (end !== -1 && end > i + 2) {
        out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // Bold __...__
    if (text.startsWith('__', i)) {
      const end = text.indexOf('__', i + 2);
      if (end !== -1 && end > i + 2) {
        out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // Italic *...* (only when not followed immediately by whitespace)
    if (text[i] === '*' && text[i + 1] !== '*' && text[i + 1] && !/\s/.test(text[i + 1])) {
      let end = i + 1;
      while (end < text.length) {
        if (text[end] === '$' ) {
          // Skip math inside italic search
          const mEnd = text.indexOf('$', end + 1);
          if (mEnd !== -1) {
            end = mEnd + 1;
            continue;
          }
        }
        if (text[end] === '*' && !/\s/.test(text[end - 1])) {
          break;
        }
        end += 1;
      }
      if (end < text.length && text[end] === '*' && end > i + 1) {
        out.push({ type: 'em', children: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }

    pushText(out, text[i]);
    i += 1;
  }

  return out;
}

// ---------------------------------------------------------------------------
// Block Markdown + display math parser
// ---------------------------------------------------------------------------

const QUESTION_HEADING_RE = /^(?:Q\.?\s*\d+[a-zA-Z()]*|Question\s+\d+[a-zA-Z()]*|\d+[\).])\s*[:.]?$/i;
const QUESTION_PREFIX_RE = /^(?:Q\.?\s*\d+|Question\s+\d+)/i;
const UNORDERED_ITEM_RE = /^(\s*)(?:[-*•])\s+(.*)$/;
const ORDERED_ITEM_RE = /^(\s*)(\d+)\.\s+(.*)$/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const HR_RE = /^[-*_]{3,}\s*$/;

function isStandaloneBoldQuestionHeading(line: string): string | null {
  const trimmed = line.trim();
  const match = /^\*\*([^*]+)\*\*\s*$/.exec(trimmed);
  if (!match) return null;
  const inner = match[1].trim();
  if (QUESTION_HEADING_RE.test(inner)) {
    return inner.replace(/[:.]\s*$/, '');
  }
  return null;
}

function isDisplayMathSingleLine(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
    return trimmed.slice(2, -2).trim();
  }
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length > 4) {
    return trimmed.slice(2, -2).trim();
  }
  return null;
}

export function parseRichMarkdown(raw: string): BlockNode[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Single-line display math $$...$$ or \[...\]
    const singleMath = isDisplayMathSingleLine(trimmed);
    if (singleMath !== null) {
      blocks.push({
        type: 'display_math',
        latex: singleMath,
        nodes: parseLatex(singleMath),
      });
      i += 1;
      continue;
    }

    // Multi-line display math $$ ... $$ or \[ ... \]
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const isDollar = trimmed.startsWith('$$');
      const openLen = 2;
      const closeToken = isDollar ? '$$' : '\\]';
      const collected: string[] = [trimmed.slice(openLen)];
      i += 1;
      let closed = false;
      while (i < lines.length) {
        const curr = lines[i];
        const closeIdx = curr.indexOf(closeToken);
        if (closeIdx !== -1) {
          collected.push(curr.slice(0, closeIdx));
          closed = true;
          i += 1;
          break;
        }
        collected.push(curr);
        i += 1;
      }
      const latex = collected.join('\n').trim();
      if (closed || latex) {
        blocks.push({
          type: 'display_math',
          latex,
          nodes: parseLatex(latex),
        });
        continue;
      }
    }

    // Markdown ATX Heading (#, ##, ###)
    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      const content = headingMatch[2].trim();
      const plain = content.replace(/\*\*/g, '').trim();
      blocks.push({
        type: 'heading',
        level,
        children: parseInline(content),
        isQuestionHeading: QUESTION_PREFIX_RE.test(plain),
      });
      i += 1;
      continue;
    }

    // Standalone bold question label like **Q46.**
    const boldQuestion = isStandaloneBoldQuestionHeading(trimmed);
    if (boldQuestion) {
      blocks.push({
        type: 'heading',
        level: 3,
        children: [{ type: 'text', value: boldQuestion }],
        isQuestionHeading: true,
      });
      i += 1;
      continue;
    }

    // Bullet / ordered lists
    const uMatch = UNORDERED_ITEM_RE.exec(line);
    const oMatch = ORDERED_ITEM_RE.exec(line);
    if (uMatch || oMatch) {
      const ordered = Boolean(!uMatch && oMatch);
      const baseIndent = (uMatch ? uMatch[1] : oMatch![1]).length;
      const items: ListItem[] = [];

      while (i < lines.length) {
        const currLine = lines[i];
        const currTrimmed = currLine.trim();
        if (!currTrimmed) {
          // Peek ahead: keep list alive only if next non-empty line is another list item at same/deeper indent
          break;
        }

        const currU = UNORDERED_ITEM_RE.exec(currLine);
        const currO = ORDERED_ITEM_RE.exec(currLine);

        if (currU && currU[1].length > baseIndent && items.length > 0) {
          items[items.length - 1].subItems.push(parseInline(currU[2].trim()));
          i += 1;
          continue;
        }
        if (currO && currO[1].length > baseIndent && items.length > 0) {
          items[items.length - 1].subItems.push(parseInline(currO[3].trim()));
          i += 1;
          continue;
        }

        if (!ordered && currU && currU[1].length <= baseIndent) {
          items.push({ children: parseInline(currU[2].trim()), subItems: [] });
          i += 1;
          continue;
        }
        if (ordered && currO && currO[1].length <= baseIndent) {
          items.push({ children: parseInline(currO[3].trim()), subItems: [] });
          i += 1;
          continue;
        }

        // Stop on block boundaries (headings, display math, hr)
        if (
          HEADING_RE.test(currTrimmed) ||
          HR_RE.test(currTrimmed) ||
          isStandaloneBoldQuestionHeading(currTrimmed) ||
          currTrimmed.startsWith('$$') ||
          currTrimmed.startsWith('\\[')
        ) {
          break;
        }

        // Continuation line inside current list item (e.g. "A soap bubble has two free surfaces.")
        if (items.length > 0) {
          const last = items[items.length - 1];
          last.children.push({ type: 'br' });
          last.children.push(...parseInline(currTrimmed));
          i += 1;
          continue;
        }
        break;
      }

      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (gather consecutive plain lines until blank line or block boundary)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      const nextTrimmed = next.trim();
      if (
        !nextTrimmed ||
        HEADING_RE.test(nextTrimmed) ||
        HR_RE.test(nextTrimmed) ||
        UNORDERED_ITEM_RE.test(next) ||
        ORDERED_ITEM_RE.test(next) ||
        isStandaloneBoldQuestionHeading(nextTrimmed) ||
        nextTrimmed.startsWith('$$') ||
        nextTrimmed.startsWith('\\[')
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i += 1;
    }

    const children: InlineNode[] = [];
    paraLines.forEach((pLine, idx) => {
      if (idx > 0) children.push({ type: 'br' });
      children.push(...parseInline(pLine));
    });
    blocks.push({ type: 'paragraph', children });
  }

  return blocks;
}
