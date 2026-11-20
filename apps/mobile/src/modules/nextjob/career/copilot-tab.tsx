import { useQueryClient } from "@tanstack/react-query";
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
import { KeyboardAvoidingView, ScrollView } from "~/modules/common/styled";

interface MobileCopilotMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  proposedClaimId?: string;
  confirmed?: boolean;
}

const CAREER_EXAMPLES = [
  { icon: Icons.Brain, labelKey: "nextjob.mobile.copilot.ex1" },
  { icon: Icons.GraduationCap, labelKey: "nextjob.mobile.copilot.ex2" },
  { icon: Icons.Atom, labelKey: "nextjob.mobile.copilot.ex3" },
] as const;

export function CopilotTab() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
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
            // Written here, in the reader's language, from the proposal.
            text: data.proposedClaim?.title
              ? t("nextjob.career.import.proposalCreated", {
                  title: data.proposedClaim.title,
                })
              : t("nextjob.career.import.addedNeedsReviewFallback"),
            proposedClaimId: data.proposedClaim?.id,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("error"),
            role: "assistant",
            text: t("nextjob.mobile.copilot.apiStatus", {
              status: response.status,
            }),
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("error"),
          role: "assistant",
          text: t("nextjob.mobile.copilot.network"),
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
        void queryClient.invalidateQueries({
          queryKey: ["nextjob", "career", "workspace"],
        });
        void queryClient.invalidateQueries({
          queryKey: ["nextjob", "today"],
        });
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("confirm-error"),
            role: "assistant",
            text: t("nextjob.mobile.copilot.confirmFailed", {
              status: response.status,
            }),
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("confirm-error"),
          role: "assistant",
          text: t("nextjob.mobile.copilot.confirmNetwork"),
        },
      ]);
    } finally {
      setConfirmingId(null);
    }
  };

  return (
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
                        ? t("nextjob.mobile.copilot.confirming")
                        : t("nextjob.mobile.copilot.confirm")}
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
          keyExtractor={(item) => item.labelKey}
          contentContainerClassName="gap-2 mt-auto mb-3"
          bounces={false}
          renderItem={({ item }) => (
            <Button
              onPress={() => {
                Keyboard.dismiss();
                void handleSendMessage(t(item.labelKey));
              }}
              variant="outline"
              className="h-auto grow flex-row justify-start gap-3 py-3 text-start"
            >
              <item.icon
                className="text-muted-foreground shrink-0"
                width={20}
                height={20}
              />
              <Text className="text-muted-foreground">{t(item.labelKey)}</Text>
            </Button>
          )}
        />
      )}

      <View className="bg-background relative pb-4">
        <Textarea
          placeholder={t("nextjob.mobile.copilot.placeholder")}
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
          accessibilityLabel={t("nextjob.mobile.copilot.cta")}
        >
          <Icons.ArrowUp className="text-primary-foreground" />
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
