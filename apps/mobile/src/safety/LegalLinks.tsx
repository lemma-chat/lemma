import { useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/lib/theme";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";
import docs from "./legal.json";

export function LegalLinks() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [open, setOpen] = useState<keyof typeof docs | null>(null);
  const close = () => setOpen(null);
  return (
    <View>
      <Button
        variant="ghost"
        label={t("safetyTerms")}
        onPress={() => setOpen("terms")}
      />
      <Button
        variant="ghost"
        label={t("safetyPolicy")}
        onPress={() => setOpen("privacy")}
      />
      <Modal
        visible={open !== null}
        animationType="slide"
        onRequestClose={close}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.canvas }}>
          <ScrollView
            key={open}
            contentContainerStyle={{ padding: 20, gap: 14 }}
          >
            {open &&
              docs[open].map(({ tag, text }, i) => (
                <Text
                  key={i}
                  selectable
                  accessibilityRole={tag.startsWith("h") ? "header" : undefined}
                  size={tag === "h1" ? 24 : tag === "h2" ? 19 : 16}
                  weight={tag.startsWith("h") ? "bold" : "regular"}
                >
                  {tag === "li" ? "• " : ""}
                  {text}
                </Text>
              ))}
          </ScrollView>
          <Button variant="secondary" label={t("close")} onPress={close} />
        </SafeAreaView>
      </Modal>
    </View>
  );
}
