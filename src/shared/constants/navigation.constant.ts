import {
  ArrowUpDown,
  BarChart3,
  MessageSquare,
  SlidersHorizontal,
} from 'lucide-react-native';

export const TAB_ITEMS = [
  { name: 'index', label: 'Messages', Icon: MessageSquare },
  { name: 'ledger', label: 'Ledger', Icon: ArrowUpDown },
  { name: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { name: 'settings', label: 'Settings', Icon: SlidersHorizontal },
] as const;
