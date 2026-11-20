/**
 * Push registrations for one device token, kept in order.
 *
 * Each token has a queue: its requests run one at a time, and each sends
 * the newest report when it starts. An older zone or language therefore
 * never lands on the server after a newer one, and a report counts as
 * synced only once the server acknowledged it.
 */
export interface DeviceReport {
  timeZone: string;
  locale: string | undefined;
}

/** Sends one report; resolves true when the server acknowledged it. */
export type SendReport = (
  token: string,
  report: DeviceReport,
) => Promise<boolean>;

const reportKey = (report: DeviceReport) =>
  `${report.timeZone}|${report.locale ?? ""}`;

export const createRegistrationQueue = (send: SendReport) => {
  const wanted = new Map<string, DeviceReport>();
  const acknowledged = new Map<string, string>();
  const queues = new Map<string, Promise<void>>();

  const registerLatest = async (token: string): Promise<void> => {
    const report = wanted.get(token);
    if (!report || acknowledged.get(token) === reportKey(report)) {
      return;
    }
    if (await send(token, report)) {
      acknowledged.set(token, reportKey(report));
    }
  };

  return {
    /** Wants `report` on the server for `token`; returns when it ran. */
    schedule: (token: string, report: DeviceReport): Promise<void> => {
      wanted.set(token, report);
      const next = (queues.get(token) ?? Promise.resolve()).then(() =>
        registerLatest(token),
      );
      queues.set(token, next);
      return next;
    },
  };
};
