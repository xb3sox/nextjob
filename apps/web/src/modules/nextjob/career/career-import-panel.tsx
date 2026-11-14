"use client";

import { useRef, useState } from "react";

import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@workspace/ui-web/attachment";
import { Button } from "@workspace/ui-web/button";
import { Card, CardContent } from "@workspace/ui-web/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import { Field, FieldGroup, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui-web/input-group";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

type ImportFormat = "text" | "json_resume";
type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface CareerImportPanelProps {
  readonly isImportOpen: boolean;
  readonly onImportOpenChange: (open: boolean) => void;
  readonly onSuccessMessage: (message: string) => void;
  readonly onErrorMessage: (message: string) => void;
  readonly onRefresh: () => Promise<void>;
  readonly locale?: string;
}

const IMPORT_FORMAT_OPTIONS: readonly ImportFormat[] = ["text", "json_resume"];

interface CareerImportCopy {
  readonly formatLabels: Record<ImportFormat, string>;
  readonly quickSuggestions: readonly string[];
  readonly minCharsError: string;
  readonly addUpdateError: string;
  readonly addedNeedsReviewFallback: string;
  readonly emptyContentError: string;
  readonly importFailedError: string;
  readonly importedSummary: (count: number, conflicts: number) => string;
  readonly binaryFileError: string;
  readonly fileReadError: string;
  readonly quickAddAria: string;
  readonly quickAddPlaceholder: string;
  readonly adding: string;
  readonly add: string;
  readonly dialogTitle: string;
  readonly dialogDesc: string;
  readonly sourceFormatLabel: string;
  readonly sourceLabel: string;
  readonly loadFileLabel: string;
  readonly clearFileAria: string;
  readonly kbUnit: string;
  readonly charsUnit: (count: number) => string;
  readonly contentLabel: string;
  readonly contentPlaceholder: string;
  readonly cancel: string;
  readonly importing: string;
  readonly importSubmit: string;
}

const CAREER_IMPORT_COPY: Record<SupportedLocale, CareerImportCopy> = {
  en: {
    formatLabels: {
      text: "Plain Text",
      json_resume: "JSON Resume",
    },
    quickSuggestions: [
      "Built scalable TypeScript APIs serving 500k users",
      "Led migration from legacy monolith to Kubernetes",
      "Certified AWS Solutions Architect",
    ],
    minCharsError: "Enter at least 3 characters.",
    addUpdateError: "Could not add profile update.",
    addedNeedsReviewFallback: "Added under Needs Review below.",
    emptyContentError: "Paste resume content or JSON Resume payload first.",
    importFailedError: "Resume import failed. Check format and try again.",
    importedSummary: (count, conflicts) =>
      `Imported ${count} items for review (${conflicts} conflict${conflicts === 1 ? "" : "s"} detected).`,
    binaryFileError:
      "Binary .pdf and .docx files cannot be read directly in browser text mode. Upload a .txt, .md, .json, or .csv file, or paste your resume text below.",
    fileReadError:
      "Could not read the selected file. Please try another text file or paste your resume below.",
    quickAddAria: "Quickly add a role, skill, or achievement",
    quickAddPlaceholder: "Quickly add a role, skill, or achievement...",
    adding: "Adding...",
    add: "Add",
    dialogTitle: "Import Resume",
    dialogDesc:
      "Paste or upload your resume to review extracted details before saving them to your profile.",
    sourceFormatLabel: "Source Format",
    sourceLabel: "Source Label",
    loadFileLabel: "Load Text/JSON File",
    clearFileAria: "Clear selected file",
    kbUnit: "KB",
    charsUnit: (count) => `${count} chars`,
    contentLabel: "Resume Content",
    contentPlaceholder:
      "Paste experience bullets, skills, education, or JSON Resume...",
    cancel: "Cancel",
    importing: "Importing...",
    importSubmit: "Import Resume",
  },
  ar: {
    formatLabels: {
      text: "نص عادي",
      json_resume: "ملف JSON Resume",
    },
    quickSuggestions: [
      "تطوير واجهات TypeScript قابلة للتوسع لخدمة 500 ألف مستخدم",
      "قيادة الترحيل من النظام التقليدي إلى Kubernetes",
      "شهادة AWS Solutions Architect المعتمدة",
    ],
    minCharsError: "أدخل 3 أحرف على الأقل.",
    addUpdateError: "تعذر إضافة التحديث إلى ملفك.",
    addedNeedsReviewFallback: "تمت الإضافة تحت قائمة بانتظار المراجعة أدناه.",
    emptyContentError: "الصق محتوى السيرة الذاتية أو JSON Resume أولاً.",
    importFailedError: "تعذر استيراد السيرة. تحقق من الصيغة وحاول مجدداً.",
    importedSummary: (count, conflicts) =>
      `تم استيراد ${count} عناصر للمراجعة (تم رصد ${conflicts} تعارض${conflicts === 1 ? "" : "ات"}).`,
    binaryFileError:
      "لا يمكن قراءة ملفات .pdf و .docx الثنائية مباشرة هنا. ارفع ملف .txt أو .md أو .json أو .csv، أو الصق النص أدناه.",
    fileReadError:
      "تعذرت قراءة الملف المحدد. جرّب ملفاً نصياً آخر أو الصق سيرتك أدناه.",
    quickAddAria: "أضف بسرعة دوراً أو مهارة أو إنجازاً",
    quickAddPlaceholder: "أضف بسرعة دوراً أو مهارة أو إنجازاً...",
    adding: "جارٍ الإضافة...",
    add: "إضافة",
    dialogTitle: "استيراد سيرة ذاتية",
    dialogDesc:
      "الصق سيرتك الذاتية أو ارفعها لمراجعة التفاصيل المستخرجة قبل حفظها في ملفك.",
    sourceFormatLabel: "صيغة المصدر",
    sourceLabel: "اسم المصدر",
    loadFileLabel: "تحميل ملف نصي / JSON",
    clearFileAria: "إزالة الملف المحدد",
    kbUnit: "ك.ب",
    charsUnit: (count) => `${count} حرف`,
    contentLabel: "محتوى السيرة الذاتية",
    contentPlaceholder:
      "الصق نقاط الخبرة أو المهارات أو التعليم أو صيغة JSON Resume...",
    cancel: "إلغاء",
    importing: "جارٍ الاستيراد...",
    importSubmit: "استيراد السيرة",
  },
  es: {
    formatLabels: {
      text: "Texto plano",
      json_resume: "JSON Resume",
    },
    quickSuggestions: [
      "Desarrollé APIs escalables en TypeScript para 500 mil usuarios",
      "Lideré la migración del monolito legado a Kubernetes",
      "Certificación AWS Solutions Architect",
    ],
    minCharsError: "Ingresa al menos 3 caracteres.",
    addUpdateError: "No se pudo agregar la actualización al perfil.",
    addedNeedsReviewFallback: "Agregado en Por revisar abajo.",
    emptyContentError:
      "Pega primero el contenido del CV o los datos en JSON Resume.",
    importFailedError:
      "Error al importar el CV. Revisa el formato e inténtalo de nuevo.",
    importedSummary: (count, conflicts) =>
      `Se importaron ${count} elementos para revisión (${conflicts} conflicto${conflicts === 1 ? "" : "s"} detectado${conflicts === 1 ? "" : "s"}).`,
    binaryFileError:
      "Los archivos binarios .pdf y .docx no se pueden leer directamente aquí. Sube un .txt, .md, .json o .csv, o pega el texto abajo.",
    fileReadError:
      "No se pudo leer el archivo seleccionado. Prueba con otro archivo de texto o pega tu CV abajo.",
    quickAddAria: "Agrega rápidamente un puesto, habilidad o logro",
    quickAddPlaceholder: "Agrega rápidamente un puesto, habilidad o logro...",
    adding: "Agregando...",
    add: "Agregar",
    dialogTitle: "Importar CV",
    dialogDesc:
      "Pega o sube tu currículum para revisar los detalles extraídos antes de guardarlos.",
    sourceFormatLabel: "Formato de origen",
    sourceLabel: "Etiqueta de origen",
    loadFileLabel: "Cargar archivo Texto / JSON",
    clearFileAria: "Quitar archivo seleccionado",
    kbUnit: "KB",
    charsUnit: (count) => `${count} caracteres`,
    contentLabel: "Contenido del CV",
    contentPlaceholder:
      "Pega tus logros, habilidades, educación o JSON Resume...",
    cancel: "Cancelar",
    importing: "Importando...",
    importSubmit: "Importar CV",
  },
};

export function CareerImportPanel({
  isImportOpen,
  onImportOpenChange,
  onSuccessMessage,
  onErrorMessage,
  onRefresh,
  locale = "en",
}: CareerImportPanelProps) {
  const copy = CAREER_IMPORT_COPY[resolveLocale(locale)];
  const [prompt, setPrompt] = useState("");
  const [isProposing, setIsProposing] = useState(false);

  const [format, setFormat] = useState<ImportFormat>("text");
  const [fileName, setFileName] = useState("resume-import.txt");
  const [selectedFileSizeKb, setSelectedFileSizeKb] = useState<number | null>(
    null,
  );
  const [content, setContent] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleDialogOpenChange(open: boolean) {
    if (!open) {
      setDialogError(null);
    }
    onImportOpenChange(open);
  }

  async function handleProposeFact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      onErrorMessage(copy.minCharsError);
      return;
    }

    setIsProposing(true);
    try {
      const response = await fetch("/api/nextjob/career/conversational", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      if (!response.ok) {
        throw new Error(copy.addUpdateError);
      }

      const payload = (await response.json()) as { assistantReply?: string };
      await onRefresh();
      setPrompt("");
      onSuccessMessage(payload.assistantReply ?? copy.addedNeedsReviewFallback);
    } catch (error) {
      onErrorMessage(
        error instanceof Error ? error.message : copy.addUpdateError,
      );
    } finally {
      setIsProposing(false);
    }
  }

  async function handleImportSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDialogError(null);
    const trimmed = content.trim();
    if (!trimmed) {
      setDialogError(copy.emptyContentError);
      return;
    }

    setIsImporting(true);
    try {
      const response = await fetch("/api/nextjob/career/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          fileName: fileName.trim() || "resume-import.txt",
          content: trimmed,
        }),
      });

      if (!response.ok) {
        throw new Error(copy.importFailedError);
      }

      const result = (await response.json()) as {
        conflictCount?: number;
        importedClaims?: unknown[];
      };
      const importedCount = Array.isArray(result.importedClaims)
        ? result.importedClaims.length
        : 0;
      const conflicts = result.conflictCount ?? 0;

      await onRefresh();
      onImportOpenChange(false);
      setContent("");
      setSelectedFileSizeKb(null);
      setDialogError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      onSuccessMessage(copy.importedSummary(importedCount, conflicts));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : copy.importFailedError;
      setDialogError(message);
    } finally {
      setIsImporting(false);
    }
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setDialogError(null);
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".pdf") || lowerName.endsWith(".docx")) {
      setDialogError(copy.binaryFileError);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    try {
      const text = await file.text();
      setFileName(file.name);
      setSelectedFileSizeKb(Math.max(1, Math.round(file.size / 1024)));
      if (lowerName.endsWith(".json")) {
        setFormat("json_resume");
      } else {
        setFormat("text");
      }
      setContent(text);
    } catch {
      setDialogError(copy.fileReadError);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleClearAttachment() {
    setFileName("resume-import.txt");
    setSelectedFileSizeKb(null);
    setContent("");
    setDialogError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <form onSubmit={handleProposeFact}>
            <InputGroup>
              <InputGroupInput
                aria-label={copy.quickAddAria}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder={copy.quickAddPlaceholder}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={isProposing}
                >
                  {isProposing && <Spinner data-icon="inline-start" />}
                  <span>{isProposing ? copy.adding : copy.add}</span>
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {copy.quickSuggestions.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => setPrompt(suggestion)}
              >
                <Icons.Plus data-icon="inline-start" />
                <span>{suggestion}</span>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={isImportOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{copy.dialogTitle}</DialogTitle>
            <DialogDescription>{copy.dialogDesc}</DialogDescription>
          </DialogHeader>

          {dialogError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{dialogError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleImportSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel>{copy.sourceFormatLabel}</FieldLabel>
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  multiple={false}
                  value={[format]}
                  onValueChange={(values) => {
                    const matched = IMPORT_FORMAT_OPTIONS.find(
                      (item) => item === values[0],
                    );
                    if (matched) setFormat(matched);
                  }}
                >
                  {IMPORT_FORMAT_OPTIONS.map((key) => (
                    <ToggleGroupItem key={key} value={key}>
                      {copy.formatLabels[key]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="import-file-name">
                    {copy.sourceLabel}
                  </FieldLabel>
                  <Input
                    id="import-file-name"
                    value={fileName}
                    onChange={(event) => setFileName(event.target.value)}
                    placeholder="resume-2026.txt"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="import-file-picker">
                    {copy.loadFileLabel}
                  </FieldLabel>
                  <Input
                    ref={fileInputRef}
                    id="import-file-picker"
                    type="file"
                    accept=".txt,.md,.json,.csv"
                    onChange={handleFileUpload}
                  />
                </Field>
              </div>

              {(selectedFileSizeKb !== null || content.trim().length > 0) && (
                <Attachment size="sm" className="w-full justify-between">
                  <AttachmentMedia>
                    <Icons.FileText className="text-primary" />
                  </AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle>{fileName}</AttachmentTitle>
                    <AttachmentDescription>
                      {copy.formatLabels[format]}
                      {selectedFileSizeKb !== null
                        ? ` · ${selectedFileSizeKb} ${copy.kbUnit}`
                        : ` · ${copy.charsUnit(content.trim().length)}`}
                    </AttachmentDescription>
                  </AttachmentContent>
                  <AttachmentActions>
                    <AttachmentAction
                      type="button"
                      onClick={handleClearAttachment}
                      aria-label={copy.clearFileAria}
                    >
                      <Icons.X />
                    </AttachmentAction>
                  </AttachmentActions>
                </Attachment>
              )}

              <Field>
                <FieldLabel htmlFor="import-content">
                  {copy.contentLabel}
                </FieldLabel>
                <Textarea
                  id="import-content"
                  rows={7}
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  placeholder={copy.contentPlaceholder}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDialogOpenChange(false)}
              >
                {copy.cancel}
              </Button>
              <Button type="submit" disabled={isImporting}>
                {isImporting && <Spinner data-icon="inline-start" />}
                <span>{isImporting ? copy.importing : copy.importSubmit}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
