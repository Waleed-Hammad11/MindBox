import React from 'react';
import { View, Text, Platform, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { renderLatexToPlainText } from '../domain/markdown/math';
import { detectTextDirection } from '../editor/direction';

interface FormattedCommentProps {
  comment: string;
}

type Segment =
  | { type: 'code'; lang: string; content: string }
  | { type: 'mathBlock'; content: string }
  | { type: 'text'; content: string };

function splitBlocks(src: string): Segment[] {
  const segments: Segment[] = [];
  const blockRe =
    /```([^\s`\n]*)\r?\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$|\\\\?\[([\s\S]+?)\\\\?\]|(\\begin\{(?:align\*?|aligned|equation\*?|gather\*?|gathered|cases|matrix|pmatrix|bmatrix|vmatrix)\}[\s\S]+?\\end\{(?:align\*?|aligned|equation\*?|gather\*?|gathered|cases|matrix|pmatrix|bmatrix|vmatrix)\})/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(src)) !== null) {
    if (match.index > last) {
      segments.push({ type: 'text', content: src.slice(last, match.index) });
    }
    if (match[2] !== undefined) {
      segments.push({
        type: 'code',
        lang: match[1] || 'code',
        content: match[2].replace(/\r?\n$/, ''),
      });
    } else {
      const expr = (match[3] ?? match[4] ?? match[5] ?? '').trim();
      segments.push({ type: 'mathBlock', content: expr });
    }
    last = blockRe.lastIndex;
  }

  if (last < src.length) {
    segments.push({ type: 'text', content: src.slice(last) });
  }
  return segments;
}

function InlineFormattedText({ text }: { text: string }) {
  const theme = useTheme();
  const tokenRe =
    /(\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|==[^=\n]+==|`[^`\n]+`|\\\\?\([^\n]+?\\\\?\)|\$(?!\s)[^\n$]+?(?<!\s)\$)/g;

  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const tok = match[0];

    if (tok.startsWith('**')) {
      parts.push(
        <Text key={key++} style={styles.bold}>
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('*')) {
      parts.push(
        <Text key={key++} style={styles.italic}>
          {tok.slice(1, -1)}
        </Text>,
      );
    } else if (tok.startsWith('~~')) {
      parts.push(
        <Text key={key++} style={styles.strike}>
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('==')) {
      parts.push(
        <Text
          key={key++}
          style={{ backgroundColor: theme.highlight.yellow, color: theme.text }}
        >
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('`')) {
      parts.push(
        <Text
          key={key++}
          style={[
            styles.inlineCode,
            { backgroundColor: theme.panel3, color: theme.h4 },
          ]}
        >
          {` ${tok.slice(1, -1)} `}
        </Text>,
      );
    } else {
      const expr = tok.startsWith('\\\\(')
        ? tok.slice(3, -3)
        : tok.startsWith('\\(')
          ? tok.slice(2, -2)
          : tok.slice(1, -1);
      parts.push(
        <Text
          key={key++}
          style={[
            styles.inlineMath,
            { backgroundColor: theme.panel3, color: theme.h2 },
          ]}
        >
          {` ${renderLatexToPlainText(expr.trim())} `}
        </Text>,
      );
    }

    last = tokenRe.lastIndex;
  }

  if (last < text.length) {
    parts.push(text.slice(last));
  }

  return <>{parts}</>;
}

export function FormattedComment({ comment }: FormattedCommentProps) {
  const theme = useTheme();
  const blocks = splitBlocks(comment.trim());

  return (
    <View style={styles.container}>
      {blocks.map((seg, idx) => {
        if (seg.type === 'code') {
          return (
            <View
              key={idx}
              style={[
                styles.codeBox,
                { backgroundColor: theme.inputBg, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.codeLang, { color: theme.muted }]}>
                {seg.lang}
              </Text>
              <Text style={[styles.codeText, { color: theme.h3 }]}>
                {seg.content}
              </Text>
            </View>
          );
        }

        if (seg.type === 'mathBlock') {
          return (
            <View
              key={idx}
              style={[
                styles.mathBox,
                { backgroundColor: theme.panel3, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.mathBlockText, { color: theme.h2 }]}>
                {renderLatexToPlainText(seg.content)}
              </Text>
            </View>
          );
        }

        const lines = seg.content.split('\n').filter((l) => l.length > 0);
        return (
          <View key={idx} style={styles.linesGroup}>
            {lines.map((line, li) => {
              const dir = detectTextDirection(line);
              const heading = line.match(/^(#{1,3})\s+(.+)$/);
              const quote = line.match(/^>\s+(.+)$/);
              const bullet = line.match(/^\s*[-*]\s+(.+)$/);
              const numbered = line.match(/^\s*(\d+\.)\s+(.+)$/);

              const lineText = heading
                ? heading[2]
                : quote
                  ? quote[1]
                  : bullet
                    ? `• ${bullet[1]}`
                    : numbered
                      ? `${numbered[1]} ${numbered[2]}`
                      : line;

              return (
                <Text
                  key={li}
                  style={[
                    styles.lineText,
                    {
                      color: heading ? theme.h2 : quote ? theme.muted : theme.text,
                      fontWeight: heading ? '700' : '400',
                      fontSize: heading ? 14.5 : 13.5,
                      textAlign: dir === 'rtl' ? 'right' : 'left',
                      writingDirection: dir,
                    },
                    quote && [
                      styles.quoteLine,
                      {
                        borderStartColor: theme.accent,
                        direction: dir,
                      },
                    ],
                  ]}
                >
                  <InlineFormattedText text={lineText} />
                </Text>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    gap: 6,
  },
  linesGroup: {
    gap: 3,
  },
  lineText: {
    lineHeight: 20,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  inlineCode: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12.5,
    borderRadius: 4,
  },
  inlineMath: {
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    fontWeight: '600',
    fontSize: 13.5,
    borderRadius: 4,
  },
  quoteLine: {
    borderStartWidth: 2,
    paddingStart: 8,
    fontStyle: 'italic',
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
  },
  codeLang: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  codeText: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12.5,
    lineHeight: 18,
  },
  mathBox: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  mathBlockText: {
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    fontSize: 14.5,
    fontWeight: '600',
  },
});
