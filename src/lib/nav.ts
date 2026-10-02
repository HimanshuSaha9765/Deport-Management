import {
  LayoutDashboard,
  Package,
  Users,
  Truck,
  ArrowDownToLine,
  ArrowUpFromLine,
  Wallet,
  RotateCcw,
  Receipt,
  FileText,
  BarChart3,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type Role = "admin" | "manager";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Roles allowed to see this item. */
  roles: Role[];
  /** Phase in which this screen gets built — shown as a badge while pending. */
  phase: number;
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
        roles: ["admin", "manager"],
        phase: 10,
      },
    ],
  },
  {
    title: "Masters",
    items: [
      {
        label: "Products",
        href: "/products",
        icon: Package,
        roles: ["admin", "manager"],
        phase: 3,
      },
      {
        label: "Customers",
        href: "/customers",
        icon: Users,
        roles: ["admin", "manager"],
        phase: 3,
      },
      {
        label: "Suppliers",
        href: "/suppliers",
        icon: Truck,
        roles: ["admin", "manager"],
        phase: 3,
      },
    ],
  },
  {
    title: "Transactions",
    items: [
      {
        label: "Incoming",
        href: "/incoming",
        icon: ArrowDownToLine,
        roles: ["admin", "manager"],
        phase: 4,
      },
      {
        label: "Outgoing",
        href: "/outgoing",
        icon: ArrowUpFromLine,
        roles: ["admin", "manager"],
        phase: 5,
      },
      {
        label: "Payments",
        href: "/payments",
        icon: Wallet,
        roles: ["admin", "manager"],
        phase: 6,
      },
      {
        label: "Returns",
        href: "/returns",
        icon: RotateCcw,
        roles: ["admin", "manager"],
        phase: 7,
      },
      {
        label: "Expenses",
        href: "/expenses",
        icon: Receipt,
        roles: ["admin", "manager"],
        phase: 8,
      },
    ],
  },
  {
    title: "Reports",
    items: [
      {
        label: "Bill List",
        href: "/bills",
        icon: FileText,
        roles: ["admin", "manager"],
        phase: 9,
      },
      {
        label: "Product Record",
        href: "/product-record",
        icon: BarChart3,
        roles: ["admin", "manager"],
        phase: 9,
      },
      {
        label: "Analytics",
        href: "/analytics",
        icon: BarChart3,
        roles: ["admin"],
        phase: 10,
      },
    ],
  },
  {
    title: "Admin",
    items: [
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
        roles: ["admin"],
        phase: 2,
      },
    ],
  },
];

export function navForRole(role: Role): NavSection[] {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.roles.includes(role)),
  })).filter((s) => s.items.length > 0);
}
