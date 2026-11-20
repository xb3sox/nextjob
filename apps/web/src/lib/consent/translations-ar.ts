import { translations as en } from "@c15t/translations/en";

/**
 * Arabic for the cookie consent banner and dialog. c15t ships no Arabic, so
 * every section the site shows is written out here; typing it as the English
 * set makes a missing or new key a type error. Only the IAB TCF strings,
 * unused here, stay English.
 */
export const translations: typeof en = {
  // IAB TCF strings: unused (no TCF mode), kept in English.
  iab: en.iab,
  common: {
    acceptAll: "قبول الكل",
    acknowledge: "حسنًا",
    close: "إغلاق",
    customize: "تخصيص",
    dismiss: "تجاهل",
    rejectAll: "رفض الكل",
    save: "حفظ الإعدادات",
    securedBy: "محمي بواسطة",
  },
  consentGate: {
    actionButton: "تفعيل الموافقة على {category}",
    error: "تعذر تحميل هذا المحتوى.",
    loading: "جارٍ تحميل المحتوى…",
    policyBlocked: "هذا المحتوى غير متاح وفق سياسة الموافقة في منطقتك.",
    title: "وافق على {category} لعرض هذا المحتوى.",
  },
  consentManagerDialog: {
    description:
      "خصّص إعدادات الخصوصية هنا. يمكنك اختيار أنواع ملفات تعريف الارتباط وتقنيات التتبع التي تسمح بها.",
    title: "إعدادات الخصوصية",
    vendors: {
      disabledByCategory: "فعّل هذه الفئة لاختيار المزوّدين.",
      privacyPolicy: "سياسة الخصوصية",
      switchLabel: "السماح لـ {vendor}",
      title: "المزوّدون ({count})",
    },
  },
  consentTypes: {
    experience: {
      description:
        "تساعدنا ملفات تعريف الارتباط هذه على تقديم تجربة أفضل واختبار الميزات الجديدة.",
      title: "التجربة",
    },
    functionality: {
      description: "تتيح ملفات تعريف الارتباط هذه وظائف إضافية وتخصيصًا للموقع.",
      title: "الوظائف",
    },
    marketing: {
      description:
        "تُستخدم ملفات تعريف الارتباط هذه لعرض إعلانات ملائمة وقياس فعاليتها.",
      title: "التسويق",
    },
    measurement: {
      description:
        "تساعدنا ملفات تعريف الارتباط هذه على فهم كيفية استخدام الزوار للموقع وتحسين أدائه.",
      title: "التحليلات",
    },
    necessary: {
      description:
        "ملفات تعريف الارتباط هذه ضرورية لعمل الموقع بشكل صحيح ولا يمكن تعطيلها.",
      title: "الضرورية فقط",
    },
  },
  cookieBanner: {
    description:
      "يستخدم هذا الموقع ملفات تعريف الارتباط لتحسين تجربة التصفح وتحليل حركة الزيارات وعرض محتوى مخصص.",
    noticeDescription:
      "نستخدم ملفات تعريف الارتباط وتقنيات مشابهة لتشغيل هذا الموقع وقياس الزيارات وتخصيص المحتوى والإعلانات. يمكنك إلغاء الاشتراك أو إدارة تفضيلاتك في أي وقت.",
    noticeTitle: "إشعار الخصوصية",
    title: "نحترم خصوصيتك",
  },
  legalLinks: {
    cookiePolicy: "سياسة ملفات تعريف الارتباط",
    privacyPolicy: "سياسة الخصوصية",
    termsOfService: "شروط الخدمة",
  },
  rights: {
    optOut: "لا تبع بياناتي أو تشاركها",
    preferences: "إدارة التفضيلات",
  },
};
