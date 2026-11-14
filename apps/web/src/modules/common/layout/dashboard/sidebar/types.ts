export interface SidebarCounts {
  readonly suitableJobsCount: number;
  readonly applicationsReadyForApprovalCount: number;
  readonly claimsNeedingVerificationCount: number;
  readonly uncertainSubmissionsCount: number;
  readonly upcomingInterviewsCount: number;
}

export interface Item {
  title: string;
  href: string;
  icon: React.ReactNode;
  exact?: boolean;
  badgeKey?: keyof SidebarCounts;
  menu?: Menu;
}

interface Group {
  label?: string;
  items: Item[];
}

export type Menu = Group[];

export const ROOT_MENU_HREF = "/";
