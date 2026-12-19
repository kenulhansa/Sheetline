import type {
  BlockType,
  BoundingBox,
  DiagramPosition,
  PaperDocument,
  SheetBlock,
} from '../types/sheet';

const STORAGE_KEY = 'sheetline_gemini_api_key';
const MODEL_STORAGE_KEY = 'sheetline_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function buildGenerateContentEndpoint(model: string): string {
  const safeModel = model.trim() || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;
}

const SYSTEM_INSTRUCTION = `Reconstruct the entire printed page faithfully into JSON without inventing missing content (English, Sinhala, or mixed Sinhala-English).
PRIORITY: Complete ALL visible questions, sub-questions, and options from top to bottom of the page first (never omit trailing questions near the bottom), and keep low_confidence_items concise.

Rules:
1. Header, Section & Question Hierarchy:
   - Put the main paper/chapter/subject/topic title in paper_title; emit section/part sub-headings ("Section - B", "Section - C", "Part I", "Part II", "I කොටස", "II කොටස"), marks/time metadata ("Marks: 40", "Marks: 27", "(15 marks)", "[10]"), and instructions in strict top-to-bottom visual reading order.
   - Keep each question's number/prefixed label ("Q-14", "Q-15", "Q.1"–"Q.17", "1.", "(a)", "(i)"–"(v)"), marks/points label, prompt/passage, ______ blanks, sub-questions, and MCQ options together inside that ONE cohesive "question" block in reading order without drifting lines or options between questions, with any associated diagram or table emitted immediately adjacent. When an MCQ option presents two horizontally paired columns (such as "A - ..." beside "B - ..."), separate the columns cleanly with " | " (e.g. "(1) A - ... | B - ...") while keeping option labels intact.
   - Preserve leading bullet ("•"), star ("* ", "★"), or marker symbols on instruction lines when printed on the source page, and wrap visibly bolded/emphasized key words, numbers, or warnings inside instructions in "**...**".
   - Preserve all marks and point indicators verbatim inside the owning question text, sub-question, or section/metadata line—never drop marks labels.
   - Ignore QR codes, barcodes, page numbers, watermarks, margins, and stray repeated-character noise (e.g. "wwwwwwww") or duplicate option lines. Never emit standalone/stacked question numbers.
   - Preserve Sinhala Unicode characters, vowel signs (පිල්ලම්), and conjuncts (බැඳි අකුරු) accurately—never substitute stray Latin/Cyrillic characters or digits inside Sinhala words. Keep intentional bilingual terms in parentheses (e.g., "(batch processing)", "(cloud computing)") intact.

2. Figures, Diagrams & Grid Tables:
   - For every circuit diagram, graph, plot, geometry figure, or illustration, emit a "diagram_placeholder" block with diagram_note: "" (do NOT auto-generate descriptive captions) and tight normalized bounding_box [ymin, xmin, ymax, xmax] (0-1000) strictly around the figure/graph itself (excluding surrounding question or option text).
   - Preserve side-by-side layouts: when a diagram sits horizontally beside a question's stem or options in the original paper rather than vertically below it, set diagram_position: "right" (figure on right) or "left" (figure on left); otherwise omit or set "below".
   - Do NOT re-emit internal diagram/circuit/axis labels as scattered text lines below the image.
   - For graph/plot MCQs with visual choices (a)-(d), keep neat option labels inside the owning "question" block and emit one "diagram_placeholder" right after it without duplicating the stem.
   - For any printed grid table with rows and columns, emit a structured "table" block with header: [...] and rows: [[...]] at its exact vertical position rather than flattening cells into "|"-separated lines. Keep strict top-to-bottom visual reading order: emit prompts/text above a table BEFORE the "table" block, and emit any text, prompts, or follow-up questions that appear below a table AFTER the "table" block (only attach header/rows onto a question block when no text below the table would be pulled above it).

3. Math, Chemistry, Symbols & Framed Passages:
   - Set bordered: true only on visibly framed/bordered reading passages or stimulus boxes.
   - NEVER output raw "$" / "$$" / "\\(" / "\\)" delimiters or caret "^" artifacts, and avoid unneeded TeX commands. Emit displayed/horizontal-bar fractions as "\\frac{numerator}{denominator}" and radical expressions/roots over expressions or fractions as "\\sqrt{expression}" (e.g. "\\frac{mg}{q}", "\\sqrt{\\frac{2g}{l}}", "(\\frac{3mg}{k})²⁄³"), keeping indices and variables exact; use clean Unicode for inline symbols, units, and scripts ("2/3", "×", "÷", "≈", "°C", "Ω", "Ωm", "μ", "ρ", "10⁹", "10¹¹", "10⁻⁷", "²⁄³", "¹⁄³", "H₂O", "∂ψ/∂t", "Ey = 30 sin[2 × 10¹¹ t + 300 πx] Vm⁻¹").
   - Preserve chemical reaction arrows ("→", "⇌", "←") cleanly between reactants and products—even if faint or slightly rotated, keep "→" in place rather than dropping it.
   - Use consistent Unicode subscripts across chemical formulas and homologous series ("H₂O", "CH₃CHO", "CH₃COCH₃", "C₂H₅OH", "CH₃COOH", "C₅H₁₂", "CₙH₂ₙ₊₂", "CₙH₂ₙ", "CₙH₂ₙ₋₂", "CₙH₂ₙ₋₄", "AlBr₃", "AlCl₃", "Cl₂", "CBr₄", "Li₂Se"), keep ion charges/signs ("Ag⁺", "SO₄²⁻", "NH₄⁺", "+", "−") intact, distinguish lowercase "l" from uppercase "I" ("HCl", "AlBr₃", "AlCl₃", "Cl₂"), and do not drop formula digits or turn "Li₂Se" into "Li,Se".
   - Preserve exact variable casing (q vs Q, V vs v, E vs e), Greek/physics symbols (Φ, θ, γ, ψ, φ, ħ, π, ε, λ, μ, Ω), subscripts/superscripts ("E₁", "E₂", "θ₁", "θ₂", "R₁", "R₂", "R₃", "I₁", "I₂", "I₃"), roots, partial derivatives, and vectors without dropping trailing symbols or misreading 10¹¹ as 101" or πy/Ey as πγ/Eγ. Flag uncertain/complex equations, radicals, or blurry words in low_confidence_items rather than guessing.

4. Cut-offs & Duplicates:
   - Skip detached cut-off option lines or trailing fragments at the very top edge when their parent question number is cut off above the frame, and ignore bottom-edge cut-off scraps unless they form a heading.
   - Never duplicate consecutive headings, instructions, or question stems, or repeat a passage heading right before its heading.

JSON:
- Order blocks top-to-bottom with short unique IDs ("b1", "b2", ...); types: "heading", "instruction", "question", "diagram_placeholder", "table".
- Return "" or [] for unused fields.`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    paper_title: {
      type: 'STRING',
      nullable: true,
      description: 'Main paper/exam header title if visible, otherwise null.',
    },
    instructions: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description:
        'Top-of-paper general instruction lines, preserving any leading bullet/star/marker symbols (•, *, ★, -) and **bold** emphasis on key words or warnings (no LaTeX $ delimiters).',
    },
    blocks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          type: {
            type: 'STRING',
            enum: ['heading', 'instruction', 'question', 'diagram_placeholder', 'table'],
          },
          question_number: {
            type: 'STRING',
            description:
              'Question label only for question blocks (e.g., "1.", "02)", "Q-14", "Q.17"), empty "" otherwise.',
          },
          text: {
            type: 'STRING',
            description:
              'Main prompt/heading/instruction text in clean Unicode (preserve marks labels like "(15 marks)" or "[10 marks]" and ______ blanks; no $...$ delimiters).',
          },
          sub_questions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                label: { type: 'STRING' },
                text: { type: 'STRING' },
              },
              required: ['label', 'text'],
            },
            description: 'Sub-questions belonging strictly to this parent question.',
          },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'MCQ options (A, B, C, D) belonging strictly to this parent question.',
          },
          diagram_note: {
            type: 'STRING',
            description:
              'Empty string "" by default. Do not auto-generate a descriptive caption.',
          },
          bounding_box: {
            type: 'ARRAY',
            nullable: true,
            items: { type: 'INTEGER' },
            description:
              'Only for diagram_placeholder blocks: tight [ymin, xmin, ymax, xmax] 0-1000 coordinates strictly around the figure/graph itself, excluding surrounding question or option text.',
          },
          diagram_position: {
            type: 'STRING',
            nullable: true,
            enum: ['below', 'right', 'left'],
            description:
              'Only for diagram_placeholder blocks: "right" or "left" when the diagram appears horizontally beside its parent question; "below" otherwise.',
          },
          bordered: {
            type: 'BOOLEAN',
            nullable: true,
            description:
              'True only when an instruction or reading passage is visibly enclosed inside a frame or border box in the source paper.',
          },
          header: {
            type: 'ARRAY',
            nullable: true,
            items: { type: 'STRING' },
            description: 'Only for table blocks (or questions with a grid table): column header cells.',
          },
          rows: {
            type: 'ARRAY',
            nullable: true,
            items: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
            description: 'Only for table blocks (or questions with a grid table): body rows as a 2D array of cell strings.',
          },
        },
        required: [
          'id',
          'type',
          'question_number',
          'text',
          'sub_questions',
          'options',
          'diagram_note',
        ],
      },
    },
    low_confidence_items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          block_id: { type: 'STRING' },
          snippet: { type: 'STRING' },
          reason: { type: 'STRING' },
        },
        required: ['block_id', 'snippet', 'reason'],
      },
    },
  },
  required: ['paper_title', 'instructions', 'blocks', 'low_confidence_items'],
};

export function getEnvApiKey(): string {
  const key = import.meta.env.VITE_GEMINI_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveApiKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export function clearApiKey(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export type ApiKeySource = 'byok' | 'default' | 'none';

export function getApiKeySource(): ApiKeySource {
  if (getStoredApiKey()) return 'byok';
  if (getEnvApiKey()) return 'default';
  return 'none';
}

/**
 * Returns the active Gemini API key in priority order:
 * 1) User-supplied BYOK key in localStorage (if non-empty)
 * 2) Integrated default key from VITE_GEMINI_API_KEY
 */
export function getEffectiveApiKey(): string {
  return getStoredApiKey() || getEnvApiKey();
}

export function getEnvModel(): string {
  const model = import.meta.env.VITE_GEMINI_MODEL;
  return typeof model === 'string' ? model.trim() : '';
}

export function getStoredModel(): string {
  try {
    return localStorage.getItem(MODEL_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveModel(model: string): void {
  const trimmed = model.trim();
  if (trimmed && trimmed !== DEFAULT_GEMINI_MODEL) {
    localStorage.setItem(MODEL_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(MODEL_STORAGE_KEY);
  }
}

export function clearModel(): void {
  localStorage.removeItem(MODEL_STORAGE_KEY);
}

function getEffectiveModel(): string {
  return getStoredModel() || getEnvModel() || DEFAULT_GEMINI_MODEL;
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read image file.'));
        return;
      }
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid image encoding.'));
        return;
      }
      const base64 = result.slice(commaIdx + 1);
      const mimeType = file.type || 'image/jpeg';
      resolve({ base64, mimeType });
    };
    reader.onerror = () => reject(new Error('Unable to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

const VALID_TYPES = new Set<BlockType>([
  'heading',
  'instruction',
  'question',
  'diagram_placeholder',
  'table',
]);

const LATEX_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\\times(?![a-zA-Z])/g, ' × '],
  [/\\div(?![a-zA-Z])/g, ' ÷ '],
  [/\\pm(?![a-zA-Z])/g, '±'],
  [/\\mp(?![a-zA-Z])/g, '∓'],
  [/\\approx(?![a-zA-Z])/g, '≈'],
  [/\\equiv(?![a-zA-Z])/g, '≡'],
  [/\\propto(?![a-zA-Z])/g, '∝'],
  [/\\sim(?![a-zA-Z])/g, '~'],
  [/\\infty(?![a-zA-Z])/g, '∞'],
  [/\\leq?(?![a-zA-Z])/g, '≤'],
  [/\\geq?(?![a-zA-Z])/g, '≥'],
  [/\\neq?(?![a-zA-Z])/g, '≠'],
  [/\\cdot(?![a-zA-Z])/g, '·'],
  [/\\(?:xrightarrow|xleftarrow)(?:\[[^\[\]]*\])?\{\}/g, ' → '],
  [/\\xrightarrow(?:\[[^\[\]]*\])?\{([^{}]+)\}/g, ' →($1) '],
  [/\\(?:rightleftharpoons|leftrightharpoons|rightleftarrows)(?![a-zA-Z])/g, ' ⇌ '],
  [/\\(?:longrightarrow|rightarrow|to)(?![a-zA-Z])/g, ' → '],
  [/\\(?:longleftarrow|leftarrow)(?![a-zA-Z])/g, ' ← '],
  [/\\Omega(?![a-zA-Z])/g, 'Ω'],
  [/\\omega(?![a-zA-Z])/g, 'ω'],
  [/\\alpha(?![a-zA-Z])/g, 'α'],
  [/\\beta(?![a-zA-Z])/g, 'β'],
  [/\\gamma(?![a-zA-Z])/g, 'γ'],
  [/\\sigma(?![a-zA-Z])/g, 'σ'],
  [/\\phi(?![a-zA-Z])/g, 'φ'],
  [/\\eta(?![a-zA-Z])/g, 'η'],
  [/\\mu(?![a-zA-Z])/g, 'μ'],
  [/\\rho(?![a-zA-Z])/g, 'ρ'],
  [/\\theta(?![a-zA-Z])/g, 'θ'],
  [/\\lambda(?![a-zA-Z])/g, 'λ'],
  [/\\pi(?![a-zA-Z])/g, 'π'],
  [/\\Delta(?![a-zA-Z])/g, 'Δ'],
  [/\\Gamma(?![a-zA-Z])/g, 'Γ'],
  [/\\Phi(?![a-zA-Z])/g, 'Φ'],
  [/\\Psi(?![a-zA-Z])/g, 'Ψ'],
  [/\\Theta(?![a-zA-Z])/g, 'Θ'],
  [/\\Lambda(?![a-zA-Z])/g, 'Λ'],
  [/\\Sigma(?![a-zA-Z])/g, 'Σ'],
  [/\\(?:varepsilon|epsilon)(?![a-zA-Z])/g, 'ε'],
  [/\\(?:varphi)(?![a-zA-Z])/g, 'φ'],
  [/\\(?:vartheta)(?![a-zA-Z])/g, 'θ'],
  [/\\psi(?![a-zA-Z])/g, 'ψ'],
  [/\\partial(?![a-zA-Z])/g, '∂'],
  [/\\nabla(?![a-zA-Z])/g, '∇'],
  [/\\hbar(?![a-zA-Z])/g, 'ℏ'],
  [/\\(?:sin|cos|tan|cot|sec|csc|log|ln)(?![a-zA-Z])/g, '$1'],
  [/\\degree(?![a-zA-Z])|\^\{\\circ\}|\^\\circ/g, '°'],
  [/\\%/g, '%'],
  [/\\(?:left|right)(?![a-zA-Z])/g, ''],
  [/\\(?:quad|qquad)(?![a-zA-Z])|\\[,;:]/g, ' '],
  [/\\(?:text|mathrm|mathbf|mathit|vec|hat|boldsymbol)\{([^{}]*)\}/g, '$1'],
  [/\\(?:sqrt|vee)(?![a-zA-Z{\[])/g, '√'],
];

const LATEX_WRAPPER_COMMANDS: Array<[RegExp, string]> = [];

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
  '−': '⁻',
  '+': '⁺',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  '/': '⁄',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  f: 'ᶠ',
  g: 'ᵍ',
  h: 'ʰ',
  i: 'ⁱ',
  j: 'ʲ',
  k: 'ᵏ',
  l: 'ˡ',
  m: 'ᵐ',
  n: 'ⁿ',
  o: 'ᵒ',
  p: 'ᵖ',
  r: 'ʳ',
  s: 'ˢ',
  t: 'ᵗ',
  u: 'ᵘ',
  v: 'ᵛ',
  w: 'ʷ',
  x: 'ˣ',
  y: 'ʸ',
  z: 'ᶻ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

const CHEMICAL_ELEMENTS = new Set([
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar',
  'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr',
  'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe',
  'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu',
  'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra',
  'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr', 'Rf', 'Db',
  'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og',
]);

const SINGLE_LETTER_MOLECULES = new Set(['H', 'N', 'O', 'F', 'P', 'S', 'I', 'C']);

function normalizeChemicalToken(token: string, allowSingleElement: boolean): string {
  const match = token.match(/^([0-9]*)(.+?)(\((?:aq|g|l|s)\)|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)?$/);
  if (!match) return token;
  const [, leadingCoeff, core, trailingMeta = ''] = match;
  if (!/[0-9]/.test(core)) return token;

  let i = 0;
  let elementCount = 0;
  let hasTwoLetterElement = false;
  let singleElementSymbol = '';
  let canTakeSubscript = false;
  let formatted = '';

  while (i < core.length) {
    const ch = core[i];
    if (ch === '(' || ch === '[') {
      formatted += ch;
      canTakeSubscript = false;
      i += 1;
      continue;
    }
    if (ch === ')' || ch === ']') {
      formatted += ch;
      canTakeSubscript = true;
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      if (!canTakeSubscript) return token;
      formatted += SUBSCRIPT_MAP[ch] ?? ch;
      i += 1;
      continue;
    }
    if (/[₀-₉]/.test(ch)) {
      if (!canTakeSubscript) return token;
      formatted += ch;
      i += 1;
      continue;
    }
    const twoChar = core.slice(i, i + 2);
    if (/^[A-Z][a-z]$/.test(twoChar) && CHEMICAL_ELEMENTS.has(twoChar)) {
      formatted += twoChar;
      elementCount += 1;
      hasTwoLetterElement = true;
      canTakeSubscript = true;
      i += 2;
      continue;
    }
    if (/^[A-Z]$/.test(ch) && CHEMICAL_ELEMENTS.has(ch)) {
      formatted += ch;
      elementCount += 1;
      singleElementSymbol = ch;
      canTakeSubscript = true;
      i += 1;
      continue;
    }
    return token;
  }

  const isValidSingle =
    allowSingleElement &&
    elementCount === 1 &&
    SINGLE_LETTER_MOLECULES.has(singleElementSymbol);
  if (elementCount < 2 && !hasTwoLetterElement && !isValidSingle) {
    return token;
  }
  return `${leadingCoeff}${formatted}${trailingMeta}`;
}

function toSubscriptFormulaChars(raw: string): string {
  let out = '';
  for (const ch of raw) {
    out += SUBSCRIPT_MAP[ch] ?? ch;
  }
  return out;
}

function normalizeAlgebraicChemicalFormulas(text: string): string {
  return text.replace(
    /(?<![a-zA-Z0-9_])C([nₙ])H([0-9₀-₉]*[nₙ](?:[+-₊₋][0-9₀-₉]+)?)(COOH|CHO|OH|NH[2₂]|Cl|Br|I|F)?(?![a-zA-Z0-9])/g,
    (_m, cSub: string, hSub: string, tail = '') => {
      const normalizedTail = tail === 'NH2' ? 'NH₂' : tail;
      return `C${toSubscriptFormulaChars(cSub)}H${toSubscriptFormulaChars(hSub)}${normalizedTail}`;
    }
  );
}

function normalizeChemicalSubscripts(text: string): string {
  const hasChemistryContext =
    /[→⇌←]|\((?:aq|g|l|s)\)/.test(text) ||
    /\b(?:[A-Z][a-z]?\d+[A-Z]|[A-Z][a-z]\d+)\b/.test(text);
  return text.replace(
    /(?<![a-zA-Z0-9_])[0-9]*(?:[A-Z][a-z]?|\([A-Za-z0-9₀-₉()]+\)|\[[A-Za-z0-9₀-₉()]+\])+[A-Za-z0-9₀-₉()\[\]]*(?:\((?:aq|g|l|s)\)|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)?(?![a-zA-Z])/g,
    (token) => normalizeChemicalToken(token, hasChemistryContext)
  );
}

function mapScriptChars(raw: string, map: Record<string, string>): string | null {
  let out = '';
  for (const ch of raw) {
    const mapped = map[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out.length > 0 ? out : null;
}

export function readBracedGroup(
  text: string,
  startIdx: number
): { content: string; endIdx: number } | null {
  let idx = startIdx;
  while (idx < text.length && (text[idx] === ' ' || text[idx] === '\t')) {
    idx += 1;
  }
  if (idx >= text.length || text[idx] !== '{') return null;

  let depth = 0;
  const contentStart = idx + 1;
  for (let i = idx; i < text.length; i += 1) {
    if (text[i] === '{') {
      depth += 1;
    } else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          content: text.slice(contentStart, i),
          endIdx: i + 1,
        };
      }
    }
  }
  return null;
}

export interface ParsedFrac {
  numerator: string;
  denominator: string;
  start: number;
  end: number;
}

export function readFracAt(text: string, idx: number): ParsedFrac | null {
  if (!text.startsWith('\\frac', idx)) return null;
  const afterCmd = text[idx + 5];
  if (afterCmd && /[a-zA-Z]/.test(afterCmd)) return null;

  const num = readBracedGroup(text, idx + 5);
  if (!num) return null;
  const den = readBracedGroup(text, num.endIdx);
  if (!den) return null;

  return {
    numerator: num.content,
    denominator: den.content,
    start: idx,
    end: den.endIdx,
  };
}

export interface ParsedSqrt {
  index?: string;
  expression: string;
  start: number;
  end: number;
}

export function readSqrtAt(text: string, idx: number): ParsedSqrt | null {
  if (!text.startsWith('\\sqrt', idx)) return null;
  const afterCmd = text[idx + 5];
  if (afterCmd && /[a-zA-Z]/.test(afterCmd)) return null;

  let cursor = idx + 5;
  while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) {
    cursor += 1;
  }

  let index: string | undefined;
  if (text[cursor] === '[') {
    const closeBracket = text.indexOf(']', cursor + 1);
    if (closeBracket === -1) return null;
    index = text.slice(cursor + 1, closeBracket).trim();
    cursor = closeBracket + 1;
  }

  const expr = readBracedGroup(text, cursor);
  if (!expr) return null;

  return {
    ...(index ? { index } : {}),
    expression: expr.content,
    start: idx,
    end: expr.endIdx,
  };
}

function normalizeVeeRoots(expr: string): string {
  let out = '';
  let i = 0;
  while (i < expr.length) {
    if (expr.startsWith('\\vee', i)) {
      const nextChar = expr[i + 4];
      if (!nextChar || !/[a-zA-Z]/.test(nextChar)) {
        const group = readBracedGroup(expr, i + 4);
        if (group) {
          out += `\\sqrt{${normalizeVeeRoots(group.content)}}`;
          i = group.endIdx;
          continue;
        }
      }
    }
    out += expr[i];
    i += 1;
  }
  return out;
}

function flattenInlineFracs(expr: string): string {
  let out = '';
  let i = 0;
  while (i < expr.length) {
    const frac = readFracAt(expr, i);
    if (frac) {
      out += `${flattenInlineFracs(frac.numerator)}/${flattenInlineFracs(frac.denominator)}`;
      i = frac.end;
      continue;
    }
    out += expr[i];
    i += 1;
  }
  return out;
}

function replaceExponents(expr: string): string {
  let out = '';
  let i = 0;
  while (i < expr.length) {
    if (expr[i] === '^') {
      if (expr[i + 1] === '{') {
        const group = readBracedGroup(expr, i + 1);
        if (group) {
          const inner = flattenInlineFracs(group.content).trim();
          const mapped = mapScriptChars(inner.replace(/\s+/g, ''), SUPERSCRIPT_MAP);
          out += mapped ?? (inner.length <= 1 ? inner : `(${inner})`);
          i = group.endIdx;
          continue;
        }
      }
      const singleMatch = expr.slice(i + 1).match(/^([+-]?[0-9]+|[a-zA-Z])/);
      if (singleMatch) {
        const raw = singleMatch[1];
        const mapped = mapScriptChars(raw, SUPERSCRIPT_MAP);
        out += mapped ?? raw;
        i += 1 + raw.length;
        continue;
      }
    }
    out += expr[i];
    i += 1;
  }
  return out;
}

function replaceLatexCommands(expr: string): string {
  let out = expr.replace(/\x0Crac(?=\s*\{)/g, '\\frac');
  out = normalizeVeeRoots(out);
  for (const [pattern, replacement] of LATEX_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  // Convert exponents like 10^{-7}, 10^11, ^{2/3}, x^{n+1}, or e^x into Unicode superscripts (never leaving raw ^).
  out = replaceExponents(out);
  // Convert subscripts like H_2O, V_{1}, θ_1, or x_i into Unicode subscripts without touching ______ blanks.
  out = out.replace(
    /(?<=[a-zA-Z0-9)\u0370-\u03FF])_(?:\{([a-zA-Z0-9()=+-]+)\}|([0-9a-zA-Z]))(?!_)/g,
    (match, braced: string | undefined, single: string | undefined) => {
      const raw = braced ?? single ?? '';
      return mapScriptChars(raw, SUBSCRIPT_MAP) ?? (braced ? `_${braced}` : match);
    }
  );
  for (let pass = 0; pass < 2; pass += 1) {
    for (const [pattern, replacement] of LATEX_WRAPPER_COMMANDS) {
      out = out.replace(pattern, replacement);
    }
  }
  return out.replace(/\^/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

export function cleanMathText(input: string): string {
  let text = input.replace(/\x0Crac(?=\s*\{)/g, '\\frac').trim();
  if (!text) return '';

  // Normalize HTML bold/italic tags to inline formatting markers so InlineEditable renders them cleanly.
  text = text
    .replace(/<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
    .replace(/<(?:i|em)>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*');

  // Convert HTML <sub>...</sub> and <sup>...</sup> tags into clean Unicode scripts.
  text = text.replace(/<sub>([\s\S]*?)<\/sub>/gi, (_m, inner: string) => {
    const trimmed = inner.trim();
    return mapScriptChars(trimmed, SUBSCRIPT_MAP) ?? trimmed;
  });
  text = text.replace(/<sup>([\s\S]*?)<\/sup>/gi, (_m, inner: string) => {
    const trimmed = inner.trim();
    return mapScriptChars(trimmed, SUPERSCRIPT_MAP) ?? trimmed;
  });

  // Unwrap \(...\) and \[...\] math delimiters.
  text = text.replace(
    /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g,
    (_m, a: string | undefined, b: string | undefined) => replaceLatexCommands(a ?? b ?? '')
  );

  // Unwrap $$...$$ display math blocks.
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner: string) => replaceLatexCommands(inner));

  // Unwrap all inline $...$ expressions so raw $ characters never appear.
  text = text.replace(/\$([^$]*)\$/g, (_m, inner: string) => replaceLatexCommands(inner));

  // Replace any stray LaTeX commands, powers, or subscripts emitted without $ delimiters.
  if (/[\\^]/.test(text) || /(?<=[a-zA-Z0-9)\u0370-\u03FF])_(?:\{|[0-9a-zA-Z])(?!_)/.test(text)) {
    text = replaceLatexCommands(text);
  }

  // Normalize plain ASCII reaction arrows when surrounded by spaces.
  text = text.replace(/\s<=>\s/g, ' ⇌ ').replace(/\s->\s/g, ' → ');

  // Normalize algebraic chemical formulas such as CnH2n+2, CnH2n, CnH2n-2, CnH2n-4.
  if (/C[nₙ]H/.test(text)) {
    text = normalizeAlgebraicChemicalFormulas(text);
  }

  // Normalize chemical formula digits into consistent Unicode subscripts.
  if (/[A-Z][a-z]?[0-9]|\)[0-9]/.test(text)) {
    text = normalizeChemicalSubscripts(text);
  }

  // Strip hallucinated repeated-character noise (e.g. "wwwwwwww") without touching ______ blanks.
  text = text.replace(/([a-zA-Z])\1{6,}/g, '');

  // Strip any remaining unmatched $ or ^ delimiters.
  if (/[$^]/.test(text)) {
    text = text.replace(/[$^]/g, '');
  }

  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

function stripDuplicateQuestionPrefix(questionNumber: string, text: string): string {
  if (!questionNumber || !text) return text;
  if (text.startsWith(questionNumber)) {
    const remainder = text.slice(questionNumber.length);
    if (/^[:.]?\s/.test(remainder)) {
      return remainder.replace(/^[:.]?\s+/, '');
    }
  }
  return text;
}

function parseBoundingBox(raw: unknown): BoundingBox | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const nums = raw.map((n) => (typeof n === 'number' ? n : Number(n)));
  if (nums.some((n) => !Number.isFinite(n))) return undefined;
  const ymin = Math.max(0, Math.min(1000, nums[0]));
  const xmin = Math.max(0, Math.min(1000, nums[1]));
  const ymax = Math.max(0, Math.min(1000, nums[2]));
  const xmax = Math.max(0, Math.min(1000, nums[3]));
  if (ymax - ymin < 15 || xmax - xmin < 15) return undefined;
  return [ymin, xmin, ymax, xmax];
}

function normalizeComparableHeading(text: string): string {
  return text.trim().replace(/[:.\s]+$/g, '').toLowerCase();
}

function extractStandaloneMarksLabel(block: SheetBlock): string | null {
  if (block.type === 'diagram_placeholder' || block.type === 'table') return null;
  if (block.question_number.trim() || block.sub_questions.length > 0 || block.options.length > 0) {
    return null;
  }
  const text = block.text.trim();
  if (
    text.length > 0 &&
    text.length <= 36 &&
    /^(?:[\[(]?\s*(?:total\s*)?marks?\s*[:=\-]?\s*\d{1,3}\s*[\])]?|[\[(]?\s*(?:total\s*[:=]?\s*)?\d{1,3}\s*(?:marks?|pts?|points?|ලකුණු)\s*[\])]?|\[\s*\d{1,3}\s*\])$/i.test(
      text
    )
  ) {
    return text;
  }
  return null;
}

function extractStandaloneQuestionNumber(block: SheetBlock): string | null {
  if (block.type !== 'question') return null;
  if (block.sub_questions.length > 0 || block.options.length > 0) return null;
  const qNum = block.question_number.trim();
  const text = block.text.trim();
  if (qNum && !text) return qNum;
  if (
    !qNum &&
    text.length <= 8 &&
    /^(?:Q[-.\s]?\d{1,3}[).:]?|\(\d{1,3}\)|\d{1,3}[).]?|\([ivxIVX]{1,4}\)|[ivxIVX]{1,4}[).])$/i.test(
      text
    )
  ) {
    return text;
  }
  return null;
}

function tryParsePipeTable(
  text: string
): { header?: string[]; rows?: string[][]; beforeText: string; afterText: string } | null {
  if (!text.includes('|') || !text.includes('\n')) return null;

  const lines = text.split('\n');
  const isPipeRow = (line: string) => {
    const t = line.trim();
    return t.startsWith('|') && t.endsWith('|') && (t.match(/\|/g)?.length ?? 0) >= 3;
  };
  const isSeparatorRow = (line: string) => /^\s*\|?[\s:-]+(?:\|[\s:-]+)+\|?\s*$/.test(line);

  let start = -1;
  let end = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (isPipeRow(lines[i])) {
      if (start === -1) start = i;
      end = i;
    } else if (start !== -1) {
      break;
    }
  }

  if (start === -1 || end - start + 1 < 2) return null;

  const tableLines = lines.slice(start, end + 1);
  const hasSeparator = tableLines.length >= 2 && isSeparatorRow(tableLines[1]);
  const parsedRows = tableLines
    .filter((line) => !isSeparatorRow(line))
    .map((line) =>
      line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((cell) => cleanMathText(cell))
    );

  if (parsedRows.length < 2) return null;

  const data = hasSeparator
    ? normalizeTableData(parsedRows[0], parsedRows.slice(1))
    : normalizeTableData(undefined, parsedRows);

  const colCount = Math.max(
    data.header?.length ?? 0,
    ...(data.rows?.map((r) => r.length) ?? []),
    0
  );
  if (colCount < 2) return null;

  return {
    ...data,
    beforeText: lines.slice(0, start).join('\n').trim(),
    afterText: lines.slice(end + 1).join('\n').trim(),
  };
}

function normalizeTableData(
  rawHeader: unknown,
  rawRows: unknown
): { header?: string[]; rows?: string[][] } {
  const header = Array.isArray(rawHeader)
    ? rawHeader.filter((c): c is string => typeof c === 'string').map((c) => cleanMathText(c))
    : [];
  const rows = Array.isArray(rawRows)
    ? rawRows
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.filter((c): c is string => typeof c === 'string').map((c) => cleanMathText(c)))
        .filter((r) => r.some((cell) => cell.length > 0))
    : [];

  const colCount = Math.max(header.length, ...rows.map((r) => r.length), 0);
  if (colCount === 0) return {};

  const padRow = (row: string[]) =>
    row.length < colCount ? [...row, ...Array(colCount - row.length).fill('')] : row;

  return {
    ...(header.some((c) => c.length > 0) ? { header: padRow(header) } : {}),
    ...(rows.length > 0 ? { rows: rows.map(padRow) } : {}),
  };
}

function isTopEdgeOrphanFragment(block: SheetBlock): boolean {
  if (
    block.type === 'heading' ||
    block.type === 'diagram_placeholder' ||
    block.type === 'table'
  ) {
    return false;
  }
  const text = block.text.trim();
  const qNum = block.question_number.trim();

  // Detached option or sub-question fragments at the top edge when the parent question is cut off.
  if (!qNum && !text && (block.options.length > 0 || block.sub_questions.length > 0)) {
    return true;
  }

  if (!qNum && block.type === 'question' && /^(?:\([a-eA-E1-5]\)|[a-eA-E][).\]])\s+/.test(text)) {
    return true;
  }

  if (block.sub_questions.length > 0 || block.options.length > 0) {
    return false;
  }

  // Lone question-number-only block with no content at the top edge.
  if (!text && qNum.length > 0 && qNum.length <= 5) {
    return true;
  }
  if (qNum || !text) return false;

  if (text.length <= 5 && /^[(\[]?[a-zA-Z0-9ivxIVX]{1,3}[)\].]?$/.test(text)) {
    return true;
  }
  if (block.type === 'question' && /^[a-z]/.test(text)) {
    return true;
  }
  return false;
}

function areConsecutiveDuplicateBlocks(a: SheetBlock, b: SheetBlock): boolean {
  if (a.type !== b.type) return false;
  if (a.question_number !== b.question_number) return false;
  if (a.text !== b.text) return false;
  if (a.diagram_note !== b.diagram_note) return false;
  if (a.options.length !== b.options.length) return false;
  if (a.sub_questions.length !== b.sub_questions.length) return false;
  const aHeader = a.header ?? [];
  const bHeader = b.header ?? [];
  const aRows = a.rows ?? [];
  const bRows = b.rows ?? [];
  if (aHeader.length !== bHeader.length || aRows.length !== bRows.length) return false;
  return (
    a.options.every((opt, i) => opt === b.options[i]) &&
    a.sub_questions.every(
      (sq, i) => sq.label === b.sub_questions[i].label && sq.text === b.sub_questions[i].text
    ) &&
    aHeader.every((cell, i) => cell === bHeader[i]) &&
    aRows.every(
      (row, rIdx) =>
        row.length === bRows[rIdx].length &&
        row.every((cell, cIdx) => cell === bRows[rIdx][cIdx])
    )
  );
}

function normalizeDocument(raw: unknown): PaperDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Gemini returned an unexpected response structure.');
  }

  const obj = raw as Record<string, unknown>;
  const rawTitle =
    typeof obj.paper_title === 'string' ? cleanMathText(obj.paper_title) : '';
  const paper_title = rawTitle.length > 0 ? rawTitle : null;

  const instructions: string[] = [];
  if (Array.isArray(obj.instructions)) {
    for (const item of obj.instructions) {
      if (typeof item !== 'string') continue;
      const cleaned = cleanMathText(item);
      if (cleaned && instructions[instructions.length - 1] !== cleaned) {
        instructions.push(cleaned);
      }
    }
  }

  const rawBlocks: SheetBlock[] = Array.isArray(obj.blocks)
    ? obj.blocks.flatMap((b, idx): SheetBlock[] => {
        const block = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
        const rawType = typeof block.type === 'string' ? (block.type as BlockType) : 'question';
        const type: BlockType = VALID_TYPES.has(rawType) ? rawType : 'question';

        const question_number =
          typeof block.question_number === 'string'
            ? cleanMathText(block.question_number).replace(/\s+/g, ' ')
            : '';
        const rawText = typeof block.text === 'string' ? cleanMathText(block.text) : '';
        let text =
          type === 'question' ? stripDuplicateQuestionPrefix(question_number, rawText) : rawText;

        const sub_questions = Array.isArray(block.sub_questions)
          ? block.sub_questions
              .filter((sq): sq is Record<string, unknown> => Boolean(sq && typeof sq === 'object'))
              .map((sq) => ({
                label: typeof sq.label === 'string' ? cleanMathText(sq.label) : '',
                text: typeof sq.text === 'string' ? cleanMathText(sq.text) : '',
              }))
              .filter((sq) => sq.label.length > 0 || sq.text.length > 0)
          : [];

        const seenOptions = new Set<string>();
        const options = Array.isArray(block.options)
          ? block.options
              .filter((opt): opt is string => typeof opt === 'string')
              .map((opt) => cleanMathText(opt))
              .filter((opt) => {
                if (!opt) return false;
                const key = opt.toLowerCase();
                if (seenOptions.has(key)) return false;
                seenOptions.add(key);
                return true;
              })
          : [];

        // Never auto-fill descriptive diagram captions; leave empty unless typed by user.
        const diagram_note = '';
        const bounding_box =
          type === 'diagram_placeholder' ? parseBoundingBox(block.bounding_box) : undefined;
        let diagram_position: DiagramPosition | undefined;
        if (type === 'diagram_placeholder') {
          if (
            block.diagram_position === 'right' ||
            block.diagram_position === 'left' ||
            block.diagram_position === 'below'
          ) {
            diagram_position = block.diagram_position;
          } else if (bounding_box) {
            const [, xmin, , xmax] = bounding_box;
            if (xmin >= 530 && xmax - xmin <= 460) {
              diagram_position = 'right';
            }
          }
        }
        const bordered = block.bordered === true ? true : undefined;
        const baseId =
          typeof block.id === 'string' && block.id.trim().length > 0
            ? block.id.trim()
            : `b${idx + 1}`;
        let finalType = type;
        let tableData =
          type === 'table' || type === 'question'
            ? normalizeTableData(block.header, block.rows)
            : {};

        if (
          (type === 'instruction' || type === 'question') &&
          !tableData.header &&
          !tableData.rows
        ) {
          const parsedPipeTable = tryParsePipeTable(text);
          if (parsedPipeTable) {
            const extractedTable = {
              ...(parsedPipeTable.header ? { header: parsedPipeTable.header } : {}),
              ...(parsedPipeTable.rows ? { rows: parsedPipeTable.rows } : {}),
            };
            if (parsedPipeTable.afterText) {
              const splitBlocks: SheetBlock[] = [];
              const hasAbove = Boolean(parsedPipeTable.beforeText || question_number);
              if (hasAbove) {
                splitBlocks.push({
                  id: baseId,
                  type,
                  question_number,
                  text: parsedPipeTable.beforeText,
                  sub_questions: [],
                  options: [],
                  diagram_note: '',
                  ...(bordered ? { bordered } : {}),
                });
              }
              splitBlocks.push({
                id: hasAbove ? `${baseId}_tbl` : baseId,
                type: 'table',
                question_number: '',
                text: '',
                sub_questions: [],
                options: [],
                diagram_note: '',
                ...extractedTable,
              });
              const hasTrailingChildren =
                sub_questions.length > 0 || options.length > 0;
              splitBlocks.push({
                id: `${baseId}_after`,
                type: hasTrailingChildren ? 'question' : 'instruction',
                question_number: '',
                text: parsedPipeTable.afterText,
                sub_questions,
                options,
                diagram_note: '',
              });
              return splitBlocks;
            }
            if (!parsedPipeTable.beforeText && type === 'instruction') {
              finalType = 'table';
              text = '';
              tableData = extractedTable;
            } else if (type === 'question') {
              text = parsedPipeTable.beforeText;
              tableData = extractedTable;
            }
          }
        }

        return [
          {
            id: baseId,
            type: finalType,
            question_number,
            text,
            sub_questions,
            options,
            diagram_note,
            ...(bounding_box ? { bounding_box } : {}),
            ...(diagram_position ? { diagram_position } : {}),
            ...(bordered ? { bordered } : {}),
            ...tableData,
          },
        ];
      })
    : [];

  // Drop cut-off top-of-page fragment blocks, attach lone question numbers, merge detached option blocks, and drop duplicates.
  const blocks: SheetBlock[] = [];
  const mergedBlockIdMap = new Map<string, string>();

  for (let idx = 0; idx < rawBlocks.length; idx += 1) {
    const block = rawBlocks[idx];
    const hasTable =
      Boolean(block.header && block.header.length > 0) ||
      Boolean(block.rows && block.rows.length > 0);
    const isEmptyNonDiagram =
      block.type !== 'diagram_placeholder' &&
      !hasTable &&
      !block.question_number &&
      !block.text &&
      block.sub_questions.length === 0 &&
      block.options.length === 0;
    if (isEmptyNonDiagram) continue;

    const standaloneNum = extractStandaloneQuestionNumber(block);
    if (standaloneNum) {
      const nextBlock = rawBlocks[idx + 1];
      const targetBlock =
        nextBlock?.type === 'diagram_placeholder' ? rawBlocks[idx + 2] : nextBlock;
      if (
        targetBlock &&
        targetBlock.type === 'question' &&
        !targetBlock.question_number.trim() &&
        (targetBlock.text.trim() ||
          targetBlock.sub_questions.length > 0 ||
          targetBlock.options.length > 0) &&
        !extractStandaloneQuestionNumber(targetBlock)
      ) {
        targetBlock.question_number = standaloneNum;
        mergedBlockIdMap.set(block.id, targetBlock.id);
      }
      continue;
    }

    const standaloneMarks = extractStandaloneMarksLabel(block);
    if (standaloneMarks) {
      const prevTarget = blocks[blocks.length - 1];
      if (
        prevTarget &&
        (prevTarget.type === 'question' || prevTarget.type === 'heading') &&
        !prevTarget.text.includes(standaloneMarks)
      ) {
        prevTarget.text = prevTarget.text
          ? `${prevTarget.text} ${standaloneMarks}`
          : standaloneMarks;
        mergedBlockIdMap.set(block.id, prevTarget.id);
        continue;
      }
      const nextRaw = rawBlocks[idx + 1];
      if (
        nextRaw &&
        (nextRaw.type === 'question' || nextRaw.type === 'heading') &&
        !nextRaw.text.includes(standaloneMarks)
      ) {
        nextRaw.text = nextRaw.text
          ? `${nextRaw.text} ${standaloneMarks}`
          : standaloneMarks;
        mergedBlockIdMap.set(block.id, nextRaw.id);
        continue;
      }
    }

    if (blocks.length === 0 && isTopEdgeOrphanFragment(block)) {
      continue;
    }

    const prev = blocks[blocks.length - 1];
    const precedingQuestion =
      prev?.type === 'diagram_placeholder' &&
      blocks.length >= 2 &&
      blocks[blocks.length - 2].type === 'question'
        ? blocks[blocks.length - 2]
        : null;
    const mergeTarget = prev?.type === 'question' ? prev : precedingQuestion;

    if (mergeTarget && block.type === 'question') {
      const sameOrEmptyStem =
        (!block.question_number || block.question_number === mergeTarget.question_number) &&
        (!block.text || block.text === mergeTarget.text);

      if (
        sameOrEmptyStem &&
        mergeTarget.options.length === 0 &&
        block.sub_questions.length === 0 &&
        block.options.length > 0
      ) {
        mergeTarget.options = [...block.options];
        mergedBlockIdMap.set(block.id, mergeTarget.id);
        continue;
      }

      if (
        sameOrEmptyStem &&
        mergeTarget.sub_questions.length === 0 &&
        block.sub_questions.length > 0 &&
        block.options.length === 0
      ) {
        mergeTarget.sub_questions = [...block.sub_questions];
        mergedBlockIdMap.set(block.id, mergeTarget.id);
        continue;
      }

      if (precedingQuestion) {
        const hasSameSubQuestions =
          block.sub_questions.length === 0 ||
          (block.sub_questions.length === precedingQuestion.sub_questions.length &&
            block.sub_questions.every(
              (sq, i) =>
                sq.label === precedingQuestion.sub_questions[i].label &&
                sq.text === precedingQuestion.sub_questions[i].text
            ));
        const hasSameOptions =
          block.options.length === 0 ||
          (block.options.length === precedingQuestion.options.length &&
            block.options.every((opt, i) => opt === precedingQuestion.options[i]));

        if (
          (!block.question_number ||
            block.question_number === precedingQuestion.question_number) &&
          block.text === precedingQuestion.text &&
          hasSameSubQuestions &&
          hasSameOptions
        ) {
          mergedBlockIdMap.set(block.id, precedingQuestion.id);
          continue;
        }
      }
    }

    if (prev && areConsecutiveDuplicateBlocks(prev, block)) {
      continue;
    }

    // Drop redundant filler lines right before a heading that simply repeat the heading text.
    if (
      prev &&
      block.type === 'heading' &&
      (prev.type === 'instruction' ||
        (prev.type === 'question' &&
          !prev.question_number &&
          prev.sub_questions.length === 0 &&
          prev.options.length === 0)) &&
      normalizeComparableHeading(prev.text) === normalizeComparableHeading(block.text)
    ) {
      blocks.pop();
      mergedBlockIdMap.set(prev.id, block.id);
    }

    blocks.push(block);
  }

  const low_confidence_items = Array.isArray(obj.low_confidence_items)
    ? obj.low_confidence_items
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const rawBlockId = typeof item.block_id === 'string' ? item.block_id.trim() : '';
          const block_id = mergedBlockIdMap.get(rawBlockId) ?? rawBlockId;
          return {
            id: `lc_${idx}_${block_id || 'x'}`,
            block_id,
            snippet: typeof item.snippet === 'string' ? cleanMathText(item.snippet) : '',
            reason:
              typeof item.reason === 'string' && item.reason.trim().length > 0
                ? item.reason.trim()
                : 'uncertain text — click to verify',
          };
        })
        .filter((item) => item.snippet.length > 0 || item.block_id.length > 0)
    : [];

  return {
    paper_title,
    instructions,
    blocks,
    low_confidence_items,
  };
}

function shouldFallbackToDefaultModel(status: number, message: string): boolean {
  if (status === 400 && /model|unsupported/i.test(message) && !/not[_\s-]?found/i.test(message)) {
    return true;
  }
  return false;
}

function closeJsonContainers(prefix: string): string | null {
  let inString = false;
  let escaped = false;
  const stack: Array<'{' | '['> = [];

  for (let i = 0; i < prefix.length; i += 1) {
    const ch = prefix[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ']') {
      const expected = ch === '}' ? '{' : '[';
      if (stack.length === 0 || stack[stack.length - 1] !== expected) {
        return null;
      }
      stack.pop();
    }
  }

  let candidate = prefix;
  if (inString) {
    if (escaped) candidate = candidate.slice(0, -1);
    candidate += '"';
  }
  candidate = candidate.replace(/,\s*$/, '');
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    candidate += stack[i] === '{' ? '}' : ']';
  }
  return candidate;
}

function parseWorksheetJson(rawText: string): { parsed: unknown; wasRepaired: boolean } {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  if (firstBrace > 0) {
    cleaned = cleaned.slice(firstBrace);
  }

  try {
    return { parsed: JSON.parse(cleaned), wasRepaired: false };
  } catch {
    // Fall through to truncated JSON recovery.
  }

  // First try closing any open string/containers at the truncation point.
  const directClosed = closeJsonContainers(cleaned);
  if (directClosed) {
    try {
      const parsed = JSON.parse(directClosed);
      if (parsed && typeof parsed === 'object') {
        return { parsed, wasRepaired: true };
      }
    } catch {
      // Fall back to trimming back to the last complete block/container boundary.
    }
  }

  // Collect closing brace/bracket positions outside strings and retry from the end backwards.
  const closingPositions: number[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '}' || ch === ']') {
      closingPositions.push(i);
    }
  }

  const minPos = Math.max(0, closingPositions.length - 30);
  for (let idx = closingPositions.length - 1; idx >= minPos; idx -= 1) {
    const candidate = closeJsonContainers(cleaned.slice(0, closingPositions[idx] + 1));
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') {
        return { parsed, wasRepaired: true };
      }
    } catch {
      // Keep scanning earlier boundaries.
    }
  }

  throw new Error('Failed to parse structured JSON returned by Gemini.');
}

async function requestPaperReconstruction(
  endpoint: string,
  apiKey: string,
  base64: string,
  mimeType: string,
  signal?: AbortSignal,
  maxOutputTokens: number | null = 16384
): Promise<Response> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    responseMimeType: 'application/json',
    responseSchema: RESPONSE_SCHEMA,
  };
  if (maxOutputTokens !== null) {
    generationConfig.maxOutputTokens = maxOutputTokens;
  }

  return fetch(`${endpoint}?key=${encodeURIComponent(apiKey.trim())}`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64,
              },
            },
            {
              text: 'Reconstruct ALL questions, options, and figures on this page into the structured JSON schema.',
            },
          ],
        },
      ],
      generationConfig,
    }),
  });
}

const BASE_RETRY_DELAY_MS = 1000;
const MAX_TRANSIENT_RETRIES = 3;

export interface RetryStatusInfo {
  attempt: number;
  maxRetries: number;
  delayMs: number;
}

function computeRetryDelayMs(retryIndex: number): number {
  const exponentialMs = BASE_RETRY_DELAY_MS * 2 ** retryIndex; // ~1s, ~2s, ~4s
  const jitterMs = Math.round(Math.random() * Math.min(500, exponentialMs * 0.25));
  return exponentialMs + jitterMs;
}

function isModelNotFoundError(status: number, apiStatus: string, message: string): boolean {
  if (status === 404) return true;
  if (apiStatus.toUpperCase() === 'NOT_FOUND') return true;
  return /\bnot[_\s-]?found\b|model.*not\s+found|is\s+not\s+found\s+for\s+api\s+version|does\s+not\s+exist/i.test(
    message
  );
}

function formatModelNotFoundError(model: string): string {
  const safeModel = model.trim() || DEFAULT_GEMINI_MODEL;
  return `Model "${safeModel}" was not found (404). Check the model name or your Gemini API key in Settings. ("${safeModel}" මාදිලිය හමු නොවීය — Settings හි Model නාමය හෝ API Key එක පරීක්ෂා කරන්න.)`;
}

function isTransientHttpStatus(status: number): boolean {
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function isTransientErrorMessage(apiStatus: string, message: string): boolean {
  const normalizedStatus = apiStatus.toUpperCase();
  if (normalizedStatus === 'UNAVAILABLE' || normalizedStatus === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  return /unavailable|high demand|overloaded|rate limit|quota|resource_exhausted|try again|temporar|timeout|timed out|network|failed to fetch/i.test(
    message
  );
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return err instanceof DOMException && err.name === 'AbortError';
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timerId);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timerId = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readApiErrorInfo(
  response: Response
): Promise<{ message: string; apiStatus: string }> {
  let message = `Gemini API error (${response.status})`;
  let apiStatus = '';
  try {
    const errJson = (await response.clone().json()) as {
      error?: { message?: string; status?: string };
    };
    if (errJson?.error?.status) {
      apiStatus = errJson.error.status;
    }
    if (errJson?.error?.message) {
      message = errJson.error.message;
    } else if (apiStatus) {
      message = `${apiStatus} (${response.status})`;
    }
  } catch {
    // Keep default status message when error body is not JSON.
  }
  return { message, apiStatus };
}

function formatFinalApiError(status: number, apiStatus: string, message: string): string {
  const normalizedStatus = apiStatus.toUpperCase();
  if (
    status === 503 ||
    normalizedStatus === 'UNAVAILABLE' ||
    /unavailable|high demand|overloaded/i.test(message)
  ) {
    return 'Gemini is experiencing temporary high demand (503). Please retry in a moment or use your own API key.';
  }
  if (
    status === 429 ||
    normalizedStatus === 'RESOURCE_EXHAUSTED' ||
    /rate limit|quota|resource_exhausted/i.test(message)
  ) {
    return 'API rate limit reached (429). Please retry in a moment or use your own API key.';
  }
  return message;
}

async function requestWithTransientRetry(
  model: string,
  endpoint: string,
  apiKey: string,
  base64: string,
  mimeType: string,
  signal?: AbortSignal,
  maxOutputTokens: number | null = 16384,
  onRetryStatus?: (info: RetryStatusInfo) => void
): Promise<{ response: Response; errorMessage: string }> {
  for (let retryIdx = 0; retryIdx <= MAX_TRANSIENT_RETRIES; retryIdx += 1) {
    let response: Response;
    try {
      response = await requestPaperReconstruction(
        endpoint,
        apiKey,
        base64,
        mimeType,
        signal,
        maxOutputTokens
      );
    } catch (err) {
      if (isAbortError(err, signal)) {
        throw err;
      }
      if (retryIdx < MAX_TRANSIENT_RETRIES) {
        const delayMs = computeRetryDelayMs(retryIdx);
        onRetryStatus?.({
          attempt: retryIdx + 1,
          maxRetries: MAX_TRANSIENT_RETRIES,
          delayMs,
        });
        await sleepWithAbort(delayMs, signal);
        continue;
      }
      throw new Error(
        'Network connection interrupted while contacting Gemini. Please retry or check your connection.'
      );
    }

    if (response.ok) {
      return { response, errorMessage: '' };
    }

    const { message: errorMessage, apiStatus } = await readApiErrorInfo(response);

    // Do not retry 404 / NOT_FOUND / model-not-found errors.
    if (isModelNotFoundError(response.status, apiStatus, errorMessage)) {
      throw new Error(formatModelNotFoundError(model));
    }

    const isTransient =
      isTransientHttpStatus(response.status) || isTransientErrorMessage(apiStatus, errorMessage);

    if (isTransient && retryIdx < MAX_TRANSIENT_RETRIES) {
      const delayMs = computeRetryDelayMs(retryIdx);
      onRetryStatus?.({
        attempt: retryIdx + 1,
        maxRetries: MAX_TRANSIENT_RETRIES,
        delayMs,
      });
      await sleepWithAbort(delayMs, signal);
      continue;
    }

    return {
      response,
      errorMessage: isTransient
        ? formatFinalApiError(response.status, apiStatus, errorMessage)
        : errorMessage,
    };
  }

  throw new Error('Gemini request failed after retries.');
}

export async function reconstructPaperWithGemini(
  file: File,
  apiKey: string,
  signal?: AbortSignal,
  modelOverride?: string,
  onRetryStatus?: (info: RetryStatusInfo) => void
): Promise<PaperDocument> {
  const resolvedKey = apiKey.trim() || getEffectiveApiKey();
  if (!resolvedKey) {
    throw new Error('Gemini API key is missing. Add your API key in Settings to reconstruct papers.');
  }

  const { base64, mimeType } = await fileToBase64(file);

  const primaryModel = modelOverride?.trim() || getEffectiveModel();
  const candidateModels =
    primaryModel !== DEFAULT_GEMINI_MODEL
      ? [primaryModel, DEFAULT_GEMINI_MODEL]
      : [DEFAULT_GEMINI_MODEL];

  let response: Response | null = null;
  let lastErrorMessage = 'Gemini API error';

  for (let idx = 0; idx < candidateModels.length; idx += 1) {
    const model = candidateModels[idx];
    const endpoint = buildGenerateContentEndpoint(model);
    let { response: attempt, errorMessage } = await requestWithTransientRetry(
      model,
      endpoint,
      resolvedKey,
      base64,
      mimeType,
      signal,
      16384,
      onRetryStatus
    );

    // Retry without explicit maxOutputTokens if an older custom model rejects 16384.
    if (!attempt.ok && attempt.status === 400 && /maxOutputTokens|max_output_tokens/i.test(errorMessage)) {
      const retryResult = await requestWithTransientRetry(
        model,
        endpoint,
        resolvedKey,
        base64,
        mimeType,
        signal,
        null,
        onRetryStatus
      );
      attempt = retryResult.response;
      errorMessage = retryResult.errorMessage;
    }

    if (attempt.ok) {
      response = attempt;
      break;
    }

    lastErrorMessage = errorMessage || `Gemini API error (${attempt.status})`;
    const hasFallback = idx < candidateModels.length - 1;
    if (!hasFallback || !shouldFallbackToDefaultModel(attempt.status, lastErrorMessage)) {
      throw new Error(lastErrorMessage);
    }
  }

  if (!response) {
    throw new Error(lastErrorMessage);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
    promptFeedback?: { blockReason?: string };
  };

  if (payload.promptFeedback?.blockReason) {
    throw new Error(`Request blocked by Gemini safety filter (${payload.promptFeedback.blockReason}).`);
  }

  const candidate = payload.candidates?.[0];
  const rawText = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text ?? '')
    .join('');
  if (!rawText) {
    throw new Error('Gemini returned an empty response. Try a clearer photo of the paper.');
  }

  console.log('[Sheetline] Raw Gemini response:', rawText);

  const { parsed, wasRepaired } = parseWorksheetJson(rawText);
  const doc = normalizeDocument(parsed);

  if ((candidate?.finishReason === 'MAX_TOKENS' || wasRepaired) && doc.blocks.length > 0) {
    const lastBlock = doc.blocks[doc.blocks.length - 1];
    doc.low_confidence_items.push({
      id: `lc_trunc_${lastBlock.id}`,
      block_id: lastBlock.id,
      snippet: '',
      reason: 'Dense page hit output limit — verify bottom questions',
    });
  }

  return doc;
}

const AUTO_CROP_PADDING = 10; // 1.0% minimal padding on 0-1000 normalized scale

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode source image for diagram cropping.'));
    };
    img.src = objectUrl;
  });
}

function cropRegionToDataUrl(
  img: HTMLImageElement,
  box: BoundingBox
): string | undefined {
  const [ymin, xmin, ymax, xmax] = box;
  const y1 = Math.max(0, ymin - AUTO_CROP_PADDING);
  const x1 = Math.max(0, xmin - AUTO_CROP_PADDING);
  const y2 = Math.min(1000, ymax + AUTO_CROP_PADDING);
  const x2 = Math.min(1000, xmax + AUTO_CROP_PADDING);

  const sx = Math.round((x1 / 1000) * img.naturalWidth);
  const sy = Math.round((y1 / 1000) * img.naturalHeight);
  const sw = Math.min(
    img.naturalWidth - sx,
    Math.max(1, Math.round(((x2 - x1) / 1000) * img.naturalWidth))
  );
  const sh = Math.min(
    img.naturalHeight - sy,
    Math.max(1, Math.round(((y2 - y1) / 1000) * img.naturalHeight))
  );

  if (sw < 8 || sh < 8) return undefined;

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.toDataURL('image/png');
}

/**
 * Automatically crops diagram_placeholder blocks that have normalized bounding_box coordinates
 * from the uploaded source image on an offscreen canvas.
 */
export async function autoCropDiagramsFromFile(
  file: File,
  doc: PaperDocument
): Promise<PaperDocument> {
  const hasAutoCroppable = doc.blocks.some(
    (b) => b.type === 'diagram_placeholder' && b.bounding_box && !b.diagram_image_url
  );
  if (!hasAutoCroppable) return doc;

  try {
    const img = await loadImageFromFile(file);
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) return doc;

    let changed = false;
    const blocks = doc.blocks.map((block) => {
      if (
        block.type !== 'diagram_placeholder' ||
        !block.bounding_box ||
        block.diagram_image_url
      ) {
        return block;
      }
      const croppedUrl = cropRegionToDataUrl(img, block.bounding_box);
      if (!croppedUrl) return block;
      changed = true;
      return { ...block, diagram_image_url: croppedUrl };
    });

    return changed ? { ...doc, blocks } : doc;
  } catch {
    return doc;
  }
}
