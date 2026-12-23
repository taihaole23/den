// The + menu's items and its open/closed state. Shared by Home on a phone and the desktop
// board's panel (src/components/board/BoardPanel.tsx), so both menus do the same things.
//
// Put `plusRef` on a View around the + button: opening measures where it is on screen right now
// (it moves when you scroll), and the menu pops out just below it.

import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Calendar, ShoppingBag, UserPlus } from 'lucide-react-native';

import { useShoppingList } from '../../state/ShoppingList';
import { statusColors } from '../../theme';
import type { Anchor, PlusMenuItem } from './PlusMenu';

export function usePlusMenu() {
  const router = useRouter();
  const { requestInputFocus } = useShoppingList();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const plusRef = useRef<ComponentRef<typeof View>>(null);

  const openMenu = () => {
    plusRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };
  const closeMenu = () => setOpen(false);

  const items: PlusMenuItem[] = [
    {
      key: 'plan',
      title: 'New plan',
      subtitle: 'Dinner, movie night, anything',
      icon: Calendar,
      tint: { bg: statusColors.hang.tagBg, fg: statusColors.hang.tagText },
      onPress: () => {
        closeMenu();
        router.push('/plan/new');
      },
    },
    {
      key: 'list',
      title: 'Add to the list',
      subtitle: "We're out of something",
      icon: ShoppingBag,
      tint: { bg: statusColors.home.tagBg, fg: statusColors.home.tagText },
      onPress: () => {
        closeMenu();
        requestInputFocus(); // the List tab opens with the keyboard up
        router.navigate('/list');
      },
    },
    {
      key: 'invite',
      title: 'Invite a roommate',
      subtitle: 'Share the code or QR',
      icon: UserPlus,
      tint: { bg: statusColors.sleeping.tagBg, fg: statusColors.sleeping.tagText },
      onPress: () => {
        closeMenu();
        router.push('/invite');
      },
    },
  ];

  return { open, anchor, plusRef, openMenu, closeMenu, toggle: open ? closeMenu : openMenu, items };
}
