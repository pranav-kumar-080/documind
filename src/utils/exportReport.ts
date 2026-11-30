import type { AssistantMessageData, ChatSession } from '../types/documind';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildAnswerMarkdown(
  question: string | undefined,
  message: AssistantMessageData,
): string {
  const lines: string[] = [];
  lines.push('# DocuMind Answer Report');
  lines.push('');
  if (question) {
    lines.push(`## Question`);
    lines.push(question);
    lines.push('');
  }
  lines.push('## Answer');
  lines.push(message.content);
  lines.push('');

  if (message.confidence || message.retrievalStrategy) {
    lines.push(
      `Metadata: Confidence=${message.confidence ?? 'medium'} | Strategy=${message.retrievalStrategy ?? 'hybrid'}`,
    );
    lines.push('');
  }

  if (message.sources && message.sources.length > 0) {
    lines.push('## Cited Sources');
    for (const src of message.sources) {
      lines.push(`- **${src.documentName}** — Page ${src.pageNumber}`);
      if (src.excerpt) {
        lines.push(`  > ${src.excerpt.replace(/\n/g, ' ')}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function buildSessionMarkdown(session: ChatSession): string {
  const lines: string[] = [];
  lines.push(`# ${session.title}`);
  lines.push(`Exported: ${new Date().toISOString()}`);
  lines.push('');

  for (const msg of session.messages) {
    lines.push(msg.role === 'user' ? '### User' : '### DocuMind');
    lines.push(msg.content);
    if (msg.sources && msg.sources.length > 0) {
      lines.push('');
      lines.push('**Sources:**');
      for (const s of msg.sources) {
        lines.push(`- ${s.documentName} (Page ${s.pageNumber})`);
      }
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function triggerMarkdownDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
