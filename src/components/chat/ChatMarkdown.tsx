import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  parseChatMarkdown,
  type BlockNode,
  type InlineNode,
} from '@/features/chat/chatMarkdown';

function renderInline(nodes: InlineNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === 'text') return <span key={index}>{node.text}</span>;
    if (node.type === 'code') return <code key={index} className="chat-md-inline-code">{node.text}</code>;
    if (node.type === 'strong') return <strong key={index}>{renderInline(node.children)}</strong>;
    return <em key={index}>{renderInline(node.children)}</em>;
  });
}

function renderBlock(block: BlockNode, index: number, caret: boolean): ReactNode {
  if (block.type === 'code') {
    return (
      <pre key={index} className="chat-md-pre">
        <code>{block.text}</code>
        {caret ? <span className="chat-md-caret" aria-hidden="true" /> : null}
      </pre>
    );
  }
  if (block.type === 'ul' || block.type === 'ol') {
    const List = block.type;
    return (
      <List key={index} className="chat-md-list" start={block.type === 'ol' ? block.start : undefined}>
        {block.items.map((item, itemIndex) => (
          <li key={itemIndex}>
            {renderInline(item)}
            {caret && itemIndex === block.items.length - 1 ? <span className="chat-md-caret" aria-hidden="true" /> : null}
          </li>
        ))}
      </List>
    );
  }
  return (
    <p key={index} className="chat-md-p">
      {renderInline(block.children)}
      {caret ? <span className="chat-md-caret" aria-hidden="true" /> : null}
    </p>
  );
}

function useRevealedText(text: string, streaming: boolean, reducedMotion: boolean): string {
  const [shown, setShown] = useState(reducedMotion || !streaming ? text : '');
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    if (reducedMotion || !streaming) {
      setShown(text);
      return;
    }
    if (shownRef.current.length > text.length) {
      setShown(text);
      return;
    }
    let timer = 0;
    const tick = () => {
      const current = shownRef.current;
      if (current.length >= text.length) return;
      const remaining = text.slice(current.length);
      const match = remaining.match(/^(\s*\S+\s*)/);
      const chunk = match ? match[1].slice(0, 12) : remaining.slice(0, 3);
      setShown(current + chunk);
      const pause = /[。！？.!?]$/.test(chunk) ? 140 : /[，、,;:]$/.test(chunk) ? 60 : 18;
      timer = window.setTimeout(tick, pause);
    };
    timer = window.setTimeout(tick, 16);
    return () => window.clearTimeout(timer);
  }, [text, streaming, reducedMotion]);

  return shown;
}

export function ChatMarkdown({
  text,
  streaming = false,
  reducedMotion = false,
  className,
  style,
}: {
  text: string;
  streaming?: boolean;
  reducedMotion?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const shown = useRevealedText(text, streaming, reducedMotion);
  const blocks = parseChatMarkdown(shown);
  const catchingUp = streaming && shown.length < text.length;
  if (!blocks.length && streaming) {
    return (
      <div className={className} style={style} data-slot="chat-markdown">
        <span className="chat-md-caret" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className={className} style={style} data-slot="chat-markdown" data-streaming={streaming ? 'true' : undefined}>
      {blocks.map((block, index) => renderBlock(block, index, Boolean(streaming) && index === blocks.length - 1 && !catchingUp))}
    </div>
  );
}
