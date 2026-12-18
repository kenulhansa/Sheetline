import type { PaperDocument } from '../types/sheet';

/**
 * Formats the current digital sheet into clean plain text suitable for pasting into docs or editors.
 */
export function formatSheetText(doc: PaperDocument): string {
  const lines: string[] = [];

  if (doc.paper_title) {
    lines.push(doc.paper_title);
    lines.push('');
  }

  if (doc.instructions.length > 0) {
    doc.instructions.forEach((inst) => {
      lines.push(inst);
    });
    lines.push('');
  }

  doc.blocks.forEach((block) => {
    if (block.type === 'heading') {
      if (block.text) {
        lines.push(block.text);
        lines.push('');
      }
      return;
    }

    if (block.type === 'instruction') {
      if (block.text) {
        lines.push(block.text);
        lines.push('');
      }
      return;
    }

    if (block.type === 'diagram_placeholder') {
      lines.push('[Diagram / Figure Placeholder — Insert or Crop Original]');
      if (block.diagram_note) {
        lines.push(`Caption: ${block.diagram_note}`);
      }
      lines.push('');
      return;
    }

    if (block.type === 'table') {
      if (block.header && block.header.length > 0) {
        lines.push(block.header.join(' | '));
      }
      if (block.rows && block.rows.length > 0) {
        block.rows.forEach((row) => {
          lines.push(row.join(' | '));
        });
      }
      lines.push('');
      return;
    }

    const prefix = block.question_number ? `${block.question_number} ` : '';
    if (prefix || block.text) {
      lines.push(`${prefix}${block.text}`.trim());
    }

    if (block.header && block.header.length > 0) {
      lines.push(`  ${block.header.join(' | ')}`);
    }
    if (block.rows && block.rows.length > 0) {
      block.rows.forEach((row) => {
        lines.push(`  ${row.join(' | ')}`);
      });
    }

    block.sub_questions.forEach((sq) => {
      const sqLine = [sq.label, sq.text].filter(Boolean).join(' ');
      if (sqLine) {
        lines.push(`  ${sqLine}`);
      }
    });

    block.options.forEach((opt) => {
      if (opt) {
        lines.push(`  ${opt}`);
      }
    });

    lines.push('');
  });

  return lines.join('\n').trim();
}
