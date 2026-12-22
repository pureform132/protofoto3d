import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Render de markdown del chat: negritas, listas, tablas, código y emojis. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
