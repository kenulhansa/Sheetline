import { Fragment, type ReactNode, useMemo } from 'react';
import {
  type BlockNode,
  type InlineNode,
  type MathNode,
  parseRichMarkdown,
} from '../utils/richMath';

function renderMathNodes(nodes: MathNode[], keyPrefix: string, isScript = false): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.value}</Fragment>;

      case 'var':
        return (
          <span key={key} className="font-serif italic pr-[0.04em]">
            {node.value}
          </span>
        );

      case 'roman':
        return (
          <span key={key} className="font-sans not-italic">
            {node.value}
          </span>
        );

      case 'symbol':
        return (
          <span key={key} className="font-serif not-italic">
            {node.value}
          </span>
        );

      case 'op': {
        const tight = isScript && (node.value === '−' || node.value === '+' || node.value === '±');
        return (
          <span
            key={key}
            className={tight ? 'not-italic' : 'not-italic mx-[0.22em]'}
          >
            {node.value}
          </span>
        );
      }

      case 'delim':
        return (
          <span key={key} className="not-italic">
            {node.value}
          </span>
        );

      case 'space':
        return (
          <span
            key={key}
            className={
              node.size === 'quad'
                ? 'inline-block w-4'
                : node.size === 'med'
                  ? 'inline-block w-1.5'
                  : 'inline-block w-0.5'
            }
          />
        );

      case 'frac':
        return (
          <span
            key={key}
            className={`inline-flex flex-col items-center align-middle leading-none mx-[0.14em] my-[0.08em] ${
              isScript ? 'text-[0.82em]' : 'text-[0.88em]'
            }`}
          >
            <span className="block w-full border-b border-current px-[0.22em] pb-[0.12em] text-center whitespace-nowrap">
              {renderMathNodes(node.num, `${key}-n`, true)}
            </span>
            <span className="block w-full px-[0.22em] pt-[0.12em] text-center whitespace-nowrap">
              {renderMathNodes(node.den, `${key}-d`, true)}
            </span>
          </span>
        );

      case 'sqrt':
        return (
          <span
            key={key}
            className="inline-flex items-stretch align-middle mx-[0.06em]"
          >
            {node.index && (
              <sup className="text-[0.65em] leading-none pr-[0.05em] -mr-[0.15em] self-start pt-[0.1em]">
                {renderMathNodes(node.index, `${key}-i`, true)}
              </sup>
            )}
            <span
              className="leading-none pr-[0.05em] text-[1.05em] select-none self-stretch flex items-center"
              aria-hidden="true"
            >
              √
            </span>
            <span className="border-t border-current pl-[0.14em] pr-[0.14em] pt-[0.08em] leading-[1.15]">
              {renderMathNodes(node.body, `${key}-b`, isScript)}
            </span>
          </span>
        );

      case 'script':
        return (
          <span key={key} className="inline-flex items-baseline">
            {renderMathNodes(node.base, `${key}-base`, isScript)}
            {node.sub && node.sup ? (
              <span className="inline-flex flex-col leading-none ml-[0.04em] -my-[0.2em] align-middle text-[0.72em]">
                <span className="leading-[1.05]">
                  {renderMathNodes(node.sup, `${key}-sup`, true)}
                </span>
                <span className="leading-[1.05]">
                  {renderMathNodes(node.sub, `${key}-sub`, true)}
                </span>
              </span>
            ) : node.sup ? (
              <sup className="text-[0.72em] leading-none ml-[0.03em] -top-[0.42em] relative">
                {renderMathNodes(node.sup, `${key}-sup`, true)}
              </sup>
            ) : node.sub ? (
              <sub className="text-[0.72em] leading-none ml-[0.03em] -bottom-[0.22em] relative">
                {renderMathNodes(node.sub, `${key}-sub`, true)}
              </sub>
            ) : null}
          </span>
        );

      case 'accent':
        if (node.kind === 'overline' || node.kind === 'bar') {
          return (
            <span key={key} className="border-t border-current pt-[0.04em]">
              {renderMathNodes(node.body, `${key}-acc`, isScript)}
            </span>
          );
        }
        return (
          <span key={key} className="inline-flex flex-col items-center leading-none align-baseline">
            <span className="text-[0.65em] leading-[0.55] select-none" aria-hidden="true">
              {node.kind === 'vec' ? '→' : node.kind === 'hat' ? '^' : '˙'}
            </span>
            <span className="leading-[1.15]">
              {renderMathNodes(node.body, `${key}-acc`, isScript)}
            </span>
          </span>
        );

      case 'bold':
        return (
          <strong key={key} className="font-semibold">
            {renderMathNodes(node.children, `${key}-bd`, isScript)}
          </strong>
        );

      case 'group':
        return (
          <Fragment key={key}>
            {renderMathNodes(node.children, `${key}-gr`, isScript)}
          </Fragment>
        );
    }
  });
}

function renderInlineNodes(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.value}</Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInlineNodes(node.children, `${key}-s`)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic text-[#E4E4E7]">
            {renderInlineNodes(node.children, `${key}-e`)}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[11.5px] text-white/95"
          >
            {node.value}
          </code>
        );
      case 'inline_math':
        return (
          <span
            key={key}
            className="text-white font-serif text-[13px] leading-[1.6] px-[0.04em]"
            data-math={node.latex}
          >
            {renderMathNodes(node.nodes, `${key}-m`)}
          </span>
        );
      case 'br':
        return <br key={key} />;
    }
  });
}

function renderBlock(block: BlockNode, idx: number, hasPreviousContent: boolean): ReactNode {
  const key = `b-${idx}`;
  switch (block.type) {
    case 'hr':
      return <hr key={key} className="my-3.5 border-t border-white/[0.08]" />;

    case 'heading': {
      const showDivider = block.isQuestionHeading && hasPreviousContent;
      const headingClass =
        block.level === 1
          ? 'text-[14.5px] font-semibold tracking-[-0.015em] text-white'
          : block.level === 2
            ? 'text-[13.5px] font-semibold tracking-[-0.01em] text-white'
            : 'text-[13px] font-semibold tracking-[-0.01em] text-white';

      return (
        <div
          key={key}
          className={
            showDivider
              ? 'mt-4 pt-3.5 border-t border-white/[0.08]'
              : hasPreviousContent
                ? 'mt-3.5'
                : ''
          }
        >
          <h3 className={`${headingClass} flex items-center gap-2 leading-snug`}>
            {block.isQuestionHeading ? (
              <span className="inline-flex items-center rounded border border-white/[0.14] bg-white/[0.06] px-1.5 py-0.5 text-[11.5px] font-semibold tracking-[-0.01em] text-white">
                {renderInlineNodes(block.children, `${key}-h`)}
              </span>
            ) : (
              renderInlineNodes(block.children, `${key}-h`)
            )}
          </h3>
        </div>
      );
    }

    case 'display_math':
      return (
        <div
          key={key}
          className="my-2.5 overflow-x-auto rounded-md border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-center text-white font-serif text-[14px] leading-[1.6]"
          data-math-display={block.latex}
        >
          <div className="inline-flex items-center justify-center flex-wrap gap-y-1">
            {renderMathNodes(block.nodes, `${key}-dm`)}
          </div>
        </div>
      );

    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag
          key={key}
          className={`space-y-2 text-[12.5px] leading-[1.68] text-[#D4D4D8] ${
            block.ordered ? 'list-decimal pl-4' : 'pl-3.5 list-disc marker:text-[#52525B]'
          }`}
        >
          {block.items.map((item, itemIdx) => (
            <li key={`${key}-li-${itemIdx}`} className="pl-0.5">
              <div>{renderInlineNodes(item.children, `${key}-li-${itemIdx}`)}</div>
              {item.subItems.length > 0 && (
                <ul className="mt-1.5 space-y-1.5 list-disc pl-3.5 marker:text-[#52525B]">
                  {item.subItems.map((sub, subIdx) => (
                    <li key={`${key}-li-${itemIdx}-s-${subIdx}`}>
                      {renderInlineNodes(sub, `${key}-li-${itemIdx}-s-${subIdx}`)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ListTag>
      );
    }

    case 'paragraph':
      return (
        <p key={key} className="text-[12.5px] leading-[1.68] text-[#D4D4D8]">
          {renderInlineNodes(block.children, `${key}-p`)}
        </p>
      );
  }
}

interface RichMathMarkdownProps {
  content: string;
}

export function RichMathMarkdown({ content }: RichMathMarkdownProps) {
  const blocks = useMemo(() => parseRichMarkdown(content), [content]);

  return (
    <div className="space-y-2.5 break-words select-text [font-family:'Inter','Noto_Sans_Sinhala',system-ui,sans-serif]">
      {blocks.map((block, idx) => renderBlock(block, idx, idx > 0))}
    </div>
  );
}
