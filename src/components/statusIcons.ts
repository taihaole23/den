// One icon per status, from the Lucide icon set.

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
