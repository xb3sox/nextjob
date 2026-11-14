import { useRef, useState } from "react";
import { FlatList, Keyboard, View } from "react-native";
import Markdown from "react-native-marked";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-mobile/button";
import { Icons } from "@workspace/ui-mobile/icons";
import { Spin } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";
import { Textarea } from "@workspace/ui-mobile/textarea";

import { api } from "~/lib/api";
import {
  KeyboardAvoidingView,
  ScrollView,
  TabSafeAreaView,
} from "~/modules/common/styled";

interface MobileCopilotMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  proposedClaimId?: string;
  confirmed?: boolean;
}

const CAREER_EXAMPLES = [
  {
    icon: Icons.Brain,
    label: "Audit my verified claims for Staff roles",
  },
  {
    icon: Icons.GraduationCap,
    label: "Promoted to Senior Staff Engineer this quarter",
  },
  {
    icon: Icons.Atom,
    label: "Added Next.js 16 and TypeScript production experience",
  },
] as const;

export default function AI() {
  const { t } = useTranslation("marketing");
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MobileCopilotMessage[]>([]);
  const msgCounterRef = useRef(0);

  const createMessageId = (prefix: string): string => {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  };

  const handleSendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isLoading) return;

    const userMessage: MobileCopilotMessage = {
      id: createMessageId("user"),
      role: "user",
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      const response = await api.nextjob.career.conversational.$post({
        json: { message: trimmed },
      });

      if (response.ok) {
        const data = await response.json();
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("assistant"),
            role: "assistant",
            text: data.assistantReply,
            proposedClaimId: data.proposedClaim?.id,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("error"),
            role: "assistant",
            text: `The NextJob API returned status ${response.status}. Your message was not processed.`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("error"),
          role: "assistant",
          text: "Couldn't reach the NextJob API. Check your connection and try again.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmClaim = async (messageId: string, claimId: string) => {
    setConfirmingId(messageId);
    try {
      const response = await api.nextjob.career.claims.verify.$post({
        json: { claimId, action: "confirm" },
      });
      if (response.ok) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === messageId ? { ...msg, confirmed: true } : msg,
          ),
        );
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("confirm-error"),
            role: "assistant",
            text: `Confirming this claim failed (status ${response.status}). It was not saved — please try again.`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("confirm-error"),
          role: "assistant",
          text: "Couldn't reach the NextJob API to confirm this claim. It was not saved — please try again.",
        },
      ]);
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <TabSafeAreaView edges={{ top: true, bottom: true }}>
      <KeyboardAvoidingView
        behavior="padding"
        automaticOffset
        className="relative flex-1 px-6"
      >
        <ScrollView
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="flex pt-4 grow items-start justify-start gap-4 pb-8"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {messages.map((message) => (
            <View
              key={message.id}
              className={cn("max-w-full", {
                "bg-muted max-w-4/5 self-end rounded-lg px-5 py-2.5":
                  message.role === "user",
              })}
            >
              {message.role === "assistant" ? (
                <View className="gap-2">
                  <Markdown
                    value={message.text.trim()}
                    flatListProps={{
                      scrollEnabled: false,
                      style: { flexGrow: 0 },
                    }}
                  />
                  {message.proposedClaimId && !message.confirmed ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="self-start"
                      disabled={confirmingId === message.id}
                      onPress={() => {
                        if (message.proposedClaimId) {
                          void handleConfirmClaim(
                            message.id,
                            message.proposedClaimId,
                          );
                        }
                      }}
                    >
                      <Text>
                        {confirmingId === message.id
                          ? "Confirming..."
                          : "Confirm in Profile"}
                      </Text>
                    </Button>
                  ) : null}
                </View>
              ) : (
                <Text>{message.text}</Text>
              )}
            </View>
          ))}
          {isLoading && (
            <View className="me-auto py-2.5">
              <Spin>
                <Icons.Loader className="text-muted-foreground" size={18} />
              </Spin>
            </View>
          )}
        </ScrollView>

        {!messages.length && (
          <FlatList
            data={CAREER_EXAMPLES}
            keyExtractor={(item) => item.label}
            contentContainerClassName="gap-2 mt-auto mb-3"
            bounces={false}
            renderItem={({ item }) => (
              <Button
                onPress={() => {
                  Keyboard.dismiss();
                  void handleSendMessage(item.label);
                }}
                variant="outline"
                className="h-auto grow flex-row justify-start gap-3 py-3 text-start"
              >
                <item.icon
                  className="text-muted-foreground shrink-0"
                  width={20}
                  height={20}
                />
                <Text className="text-muted-foreground">{item.label}</Text>
              </Button>
            )}
          />
        )}

        <View className="bg-background relative pb-4">
          <Textarea
            placeholder={t("ai.placeholder")}
            value={input}
            onSubmitEditing={(e) => {
              e.preventDefault();
              Keyboard.dismiss();
              void handleSendMessage(input);
            }}
            onChange={(e) => setInput(e.nativeEvent.text)}
            className="min-h-24"
          />

          <Button
            size="icon"
            className="absolute end-2 bottom-6 rounded-xl"
            disabled={isLoading || !input.trim()}
            onPress={() => {
              Keyboard.dismiss();
              void handleSendMessage(input);
            }}
            accessibilityLabel={t("ai.cta")}
          >
            <Icons.ArrowUp className="text-primary-foreground" />
          </Button>
        </View>
      </KeyboardAvoidingView>
    </TabSafeAreaView>
  );
}
