import {
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Cake,
  CalendarDays,
  CircleCheck,
  Heart,
  HeartPulse,
  MapPinned,
  Repeat2,
  Sparkles,
  type LucideIcon
} from 'lucide-react';

import { getEventCategory } from '../../utils/calendarEvent';

const CATEGORY_ICONS: Readonly<Record<string, LucideIcon>> = {
  'calendar-days': CalendarDays,
  heart: Heart,
  'briefcase-business': BriefcaseBusiness,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  bell: Bell,
  sparkles: Sparkles,
  'repeat-2': Repeat2,
  cake: Cake,
  'map-pinned': MapPinned,
  'circle-check': CircleCheck
};

export const SPECIAL_DATE_CATEGORY_IDS = new Set(['special', 'anniversary', 'birthday']);

export function eventCategoryDetails(categoryId: string) {
  const category = getEventCategory(categoryId);
  return {
    ...category,
    Icon: CATEGORY_ICONS[category.icon] ?? CalendarDays
  };
}

