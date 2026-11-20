import { runE2eDatabase } from "./global-setup";

/** Leaves no fixture listing behind. */
export default async () => {
  runE2eDatabase("remove");
};
