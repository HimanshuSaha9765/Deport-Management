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
  Bell,
  type LucideIcon,
  Download,
  Trophy,
  AlertTriangle,
  History,
  TrendingUp,
} from "lucide-react";

export type Role = "admin" | "manager";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Roles allowed to see this item. */
  roles: Role[];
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
      },
      {
        label: "Notifications",
        href: "/notifications",
        icon: Bell,
        roles: ["admin", "manager"],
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
      },
      {
        label: "Customers",
        href: "/customers",
        icon: Users,
        roles: ["admin", "manager"],
      },
      {
        label: "Suppliers",
        href: "/suppliers",
        icon: Truck,
        roles: ["admin", "manager"],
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
      },
      {
        label: "Outgoing",
        href: "/outgoing",
        icon: ArrowUpFromLine,
        roles: ["admin", "manager"],
      },
      {
        label: "Payments",
        href: "/payments",
        icon: Wallet,
        roles: ["admin", "manager"],
      },
      {
        label: "Returns",
        href: "/returns",
        icon: RotateCcw,
        roles: ["admin", "manager"],
      },
      {
        label: "Damage & Loss",
        href: "/damage",
        icon: AlertTriangle,
        roles: ["admin", "manager"],
      },
      {
        label: "Supplier Payments",
        href: "/supplier-payments",
        icon: Truck,
        roles: ["admin", "manager"],
      },
      {
        label: "Expenses",
        href: "/expenses",
        icon: Receipt,
        roles: ["admin", "manager"],
      },
      {
        label: "Cash Book",
        href: "/cash",
        icon: Wallet,
        roles: ["admin", "manager"],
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
      },
      {
        label: "Product Record",
        href: "/product-record",
        icon: BarChart3,
        roles: ["admin", "manager"],
      },
      {
        label: "Analytics",
        href: "/analytics",
        icon: BarChart3,
        roles: ["admin"],
      },
      {
        label: "True Profit",
        href: "/profit",
        icon: TrendingUp,
        roles: ["admin"],
      },
      {
        label: "Offer Winner",
        href: "/offer-winner",
        icon: Trophy,
        roles: ["admin"],
      },
      {
        label: "Export Year",
        href: "/export",
        icon: Download,
        roles: ["admin"],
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
      },
      { label: "Audit Logs", href: "/audit", icon: History, roles: ["admin"] },
    ],
  },
];

export function navForRole(role: Role): NavSection[] {
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.roles.includes(role)),
  })).filter((s) => s.items.length > 0);
}
