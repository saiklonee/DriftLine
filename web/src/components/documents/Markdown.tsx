import ReactMarkdown, { type Components } from 'react-markdown';

// The title of the document is the h1 of the page, so headings inside it start one lower.
const components: Components = {
  h1: ({ children }) => <h2 className="heading mt-8 mb-2 text-xl first:mt-0">{children}</h2>,
  h2: ({ children }) => <h3 className="heading mt-7 mb-2 text-lg first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-6 mb-1.5 font-semibold first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-3 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-3 list-disc space-y-1.5 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-3 list-decimal space-y-1.5 pl-5">{children}</ol>,
  hr: () => <hr className="my-7 border-line" />,
  blockquote: ({ children }) => (
    <blockquote className="my-4 rounded-xl bg-hover px-4 py-3">{children}</blockquote>
  ),
  code: ({ children }) => (
    <code className="rounded-md bg-hover px-1 py-0.5 text-[0.93em]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-4 overflow-x-auto rounded-xl bg-hover p-4 [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium underline decoration-line underline-offset-3 hover:decoration-current"
    >
      {children}
    </a>
  ),
};

/** The text of a document. HTML in it is shown as text and never runs. Pictures are left
    out, because loading one would tell its server who is reading. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="max-w-prose text-[15px] leading-relaxed wrap-anywhere">
      <ReactMarkdown components={components} disallowedElements={['img']}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
