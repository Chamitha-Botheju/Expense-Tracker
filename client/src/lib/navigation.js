import {
  ArrowLeftRight,
  Layers,
  LayoutDashboard,
  PiggyBank,
  Tags,
} from 'lucide-react';

export const NAV_ITEMS = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
  },
  {
    to: '/transactions',
    label: 'Transactions',
    icon: ArrowLeftRight,
  },
  {
    to: '/spaces',
    label: 'Financial Spaces',
    icon: Layers,
  },
  {
    to: '/categories',
    label: 'Categories',
    icon: Tags,
  },
  {
    to: '/budgets',
    label: 'Budgets',
    icon: PiggyBank,
  },
];
