// One icon and one short label per status. Icons are from the Lucide set.

import { BookOpen, DoorOpen, Hand, House, Moon, Users } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import type { StatusKey } from '../theme';

export const statusIcons: Record<StatusKey, LucideIcon> = {
  home: House,
  sleeping: Moon,
  studying: BookOpen,
  guests: Users,
  out: DoorOpen,
  hang: Hand,
};

// Short labels for status pills.
export const statusLabels: Record<StatusKey, string> = {
  home: 'Home',
  sleeping: 'Sleeping',
  studying: 'Studying',
  guests: 'Guests',
  out: 'Out',
  hang: 'Down to hang',
};
