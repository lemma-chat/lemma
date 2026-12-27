import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  messagePlainText,
  selectedQuote,
  type ClientMessage,
  type QuoteRange,
} from "@comamessenger/core";
import { useTheme } from "@/lib/theme";
import { PageSheet } from "@/ui/PageSheet";

// The two taps can be in either order and on different screens of a long message.
export function QuoteSheet({
  message,
  onClose,
  onQuote,
}: {
  message: ClientMessage;
  onClose(): void;
  onQuote(range: QuoteRange): void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [anchor, setAnchor] = useState<number>();
  const [last, setLast] = useState<number>();
  const text = messagePlainText(message.body);
  const words = [...text.matchAll(/\S+/gu)];
  const start = Math.min(anchor ?? -1, last ?? anchor ?? -1);
  const end = Math.max(anchor ?? -1, last ?? anchor ?? -1);
  const firstWord = words[start],
    lastWord = words[end];
  const range =
    firstWord && lastWord
      ? selectedQuote(
          message,
          firstWord.index,
          lastWord.index + lastWord[0].length,
        )
      : undefined;
  return (
    <PageSheet
      visible
      title={t("selectQuote")}
      onClose={onClose}
      trailing={
        <Pressable
          accessibilityRole="button"
          disabled={!range}
          hitSlop={8}
          onPress={() => range && onQuote(range)}
        >
          <Text
            style={{
              color: range ? theme.primary : theme.muted,
              fontWeight: "600",
              fontSize: 16,
            }}
          >
            {t("quotePart")}
          </Text>
        </Pressable>
      }
    >
      <View style={{ padding: 16 }}>
        <Text style={{ color: theme.muted }}>{t("quoteHint")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ color: theme.foreground, fontSize: 18, lineHeight: 32 }}>
          {words.map(([word], i) => (
            <Text
              key={i}
              onPress={() => {
                if (anchor === undefined || last !== undefined) {
                  setAnchor(i);
                  setLast(undefined);
                } else setLast(i);
              }}
              style={
                i >= start && i <= end
                  ? { color: theme.onPrimary, backgroundColor: theme.primary }
                  : undefined
              }
            >
              {word}
              {i === words.length - 1 ? "" : " "}
            </Text>
          ))}
        </Text>
      </ScrollView>
    </PageSheet>
  );
}
