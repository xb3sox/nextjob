import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-mobile/card";
import { Input } from "@workspace/ui-mobile/input";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";

import { CONTACT_KEYS, validateContact } from "./contact-form";

import type {
  CandidateContact,
  ContactErrorKind,
  ContactKey,
} from "./contact-form";

const PREFIX = "nextjob.career.contact";
const CONTACT_QUERY_KEY = ["nextjob", "career", "contact"];

const KEYBOARD: Record<ContactKey, "phone-pad" | "url"> = {
  phone: "phone-pad",
  linkedinUrl: "url",
  githubUrl: "url",
  portfolioUrl: "url",
};

/**
 * Phone and profile links the extension fills into application forms, as
 * on the web card (#365). Validated with the API's own schema before it is
 * sent; nothing is filled until the candidate enters it.
 */
export function ContactDetailsCard() {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CandidateContact | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<ContactKey, ContactErrorKind>>
  >({});

  const {
    data: saved,
    isPending,
    refetch,
  } = useQuery({
    queryKey: CONTACT_QUERY_KEY,
    queryFn: async (): Promise<CandidateContact> => {
      const res = await api.nextjob.career.$get();
      if (!res.ok) throw new Error("Failed to load contact details");
      const json = await res.json();
      return json.profile.contact;
    },
  });

  const save = useMutation({
    mutationFn: async (contact: CandidateContact) => {
      const res = await api.nextjob.career.contact.$put({ json: contact });
      if (!res.ok) throw new Error("save failed");
    },
    onSuccess: async (_result, contact) => {
      // Show what was stored straight away; the refetch then confirms it,
      // and a failed refetch cannot bring the old values back.
      queryClient.setQueryData<CandidateContact>(CONTACT_QUERY_KEY, contact);
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: CONTACT_QUERY_KEY });
      await queryClient.invalidateQueries({
        queryKey: ["nextjob", "career", "workspace"],
      });
    },
  });

  if (isPending) {
    return (
      <View className="items-center py-6">
        <Spinner />
      </View>
    );
  }

  // Block the card only when there is nothing to show. A failed refresh
  // after a save keeps the saved values on screen.
  if (!saved) {
    return (
      <Card>
        <CardContent className="items-start gap-3 pt-6">
          <Text className="text-muted-foreground">
            {t(`${PREFIX}.networkError`)}
          </Text>
          <Button variant="outline" size="sm" onPress={() => void refetch()}>
            <Text>{t("nextjob.dashboard.retry")}</Text>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const form = draft ?? saved;

  const handleSave = () => {
    const result = validateContact(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    save.mutate(result.contact);
  };

  return (
    <Card testID="contact-details">
      <CardHeader>
        <CardTitle>{t(`${PREFIX}.title`)}</CardTitle>
        <CardDescription>{t(`${PREFIX}.description`)}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {CONTACT_KEYS.map((key) => {
          const error = errors[key];
          const label = t(`${PREFIX}.labels.${key}`);
          return (
            <View key={key} className="gap-2">
              <Text
                nativeID={`contact-${key}-label`}
                className="text-sm font-medium"
              >
                {label}
              </Text>
              <Input
                testID={`contact-${key}`}
                aria-labelledby={`contact-${key}-label`}
                aria-invalid={Boolean(error)}
                // Phone numbers and links read left to right in every locale.
                style={{ writingDirection: "ltr", textAlign: "left" }}
                keyboardType={KEYBOARD[key]}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType={key === "phone" ? "telephoneNumber" : "URL"}
                placeholder={t(`${PREFIX}.placeholders.${key}`)}
                value={form[key]}
                editable={!save.isPending}
                onChangeText={(value) => setDraft({ ...form, [key]: value })}
              />
              {error ? (
                <Text role="alert" className="text-destructive text-xs">
                  {error === "phone"
                    ? t(`${PREFIX}.phoneError`)
                    : t(`${PREFIX}.urlError`)}
                </Text>
              ) : null}
            </View>
          );
        })}

        <Text className="text-muted-foreground text-xs">
          {t(`${PREFIX}.privacyHint`)}
        </Text>

        {save.isError ? (
          <Text role="alert" className="text-destructive text-xs">
            {t(`${PREFIX}.saveFailed`)}
          </Text>
        ) : null}
        {save.isSuccess && draft === null ? (
          <Text role="status" className="text-muted-foreground text-xs">
            {t(`${PREFIX}.saved`)}
          </Text>
        ) : null}

        <Button disabled={save.isPending} onPress={handleSave}>
          {save.isPending ? <Spinner className="size-4" /> : null}
          <Text>{t(`${PREFIX}.save`)}</Text>
        </Button>
      </CardContent>
    </Card>
  );
}
