"use client";

import { SegmentError } from "~/modules/common/layout/dashboard/segment-states";

export default function Error(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <SegmentError {...props} />;
}
