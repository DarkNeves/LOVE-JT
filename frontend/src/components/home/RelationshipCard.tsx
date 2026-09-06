import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface RelationshipCardProps {
  relationshipStartDate?: string;
}

interface DateOnly {
  year: number;
  month: number;
  day: number;
}

function daysInMonth(year: number, month: number) {
  if (month === 2) {
    const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return isLeapYear ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function parseDateOnly(value?: string): DateOnly | null {
  const match = value?.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (!match) return null;

  const parsed = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  if (
    parsed.year < 1000 ||
    parsed.month < 1 ||
    parsed.month > 12 ||
    parsed.day < 1 ||
    parsed.day > daysInMonth(parsed.year, parsed.month)
  ) {
    return null;
  }

  return parsed;
}

function compareDates(left: DateOnly, right: DateOnly) {
  return left.year - right.year || left.month - right.month || left.day - right.day;
}

function addMonthsClamped(value: DateOnly, monthsToAdd: number): DateOnly {
  const monthIndex = value.year * 12 + value.month - 1 + monthsToAdd;
  const year = Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12 + 1;
  return { year, month, day: Math.min(value.day, daysInMonth(year, month)) };
}

function epochDay(value: DateOnly) {
  return Math.floor(Date.UTC(value.year, value.month - 1, value.day) / 86_400_000);
}

function calendarDifference(start: DateOnly, end: DateOnly) {
  let months = (end.year - start.year) * 12 + end.month - start.month;
  let anchor = addMonthsClamped(start, months);

  if (compareDates(anchor, end) > 0) {
    months -= 1;
    anchor = addMonthsClamped(start, months);
  }

  return { months, days: epochDay(end) - epochDay(anchor) };
}

function formatDuration(months: number, days: number) {
  const parts: string[] = [];
  if (months > 0) {
    parts.push(`${months.toLocaleString('pt-BR')} ${months === 1 ? 'mês' : 'meses'}`);
  }
  if (days > 0 || months === 0) {
    parts.push(`${days.toLocaleString('pt-BR')} ${days === 1 ? 'dia' : 'dias'}`);
  }
  return parts.join(' e ');
}

function getRelationshipDetails(value?: string) {
  const startDate = parseDateOnly(value);
  if (!startDate) return null;

  const now = new Date();
  const today: DateOnly = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
  const isFuture = compareDates(startDate, today) > 0;
  const start = isFuture ? today : startDate;
  const end = isFuture ? startDate : today;
  const { months, days } = calendarDifference(start, end);
  const formattedDate = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(startDate.year, startDate.month - 1, startDate.day)));

  return { duration: formatDuration(months, days), formattedDate, isFuture };
}

export function RelationshipCard({ relationshipStartDate }: RelationshipCardProps) {
  const { accent } = useLoveTheme();
  const relationship = getRelationshipDetails(relationshipStartDate);

  return (
    <View style={styles.shadow}>
      <View style={styles.card}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={72}
            pointerEvents="none"
            style={styles.cardBlur}
            tint="systemUltraThinMaterialLight"
          />
        ) : (
          <View pointerEvents="none" style={[styles.cardBlur, styles.androidCardSurface]} />
        )}
        <View pointerEvents="none" style={styles.glassTint} />
        <View pointerEvents="none" style={styles.roseGlow} />
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>NOSSA HISTÓRIA</Text>
            <Text style={styles.title}>Nosso tempo</Text>
          </View>
          <View style={[styles.heartBadge, { backgroundColor: accent.primarySoft }]}>
            <Ionicons name="heart" size={18} color={accent.primary} />
          </View>
        </View>

        {relationship ? (
          <View style={styles.content}>
            <Text style={styles.togetherLabel}>
              {relationship.isFuture ? 'Nossa história começa em' : 'Juntos há'}
            </Text>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              numberOfLines={1}
              style={[styles.duration, { color: accent.primary }]}
            >
              {relationship.duration}
            </Text>
            <View style={[styles.datePill, { backgroundColor: accent.primarySoft }]}>
              <Ionicons name="calendar-outline" size={14} color={accent.primary} />
              <Text style={styles.date}>
                {relationship.isFuture ? 'Começa em' : 'Desde'} {relationship.formattedDate}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.emptyContent}>
            <Text style={styles.emptyTitle}>Nossa história começa aqui</Text>
            <Text style={styles.emptyDescription}>
              Quando a data do relacionamento for salva, o tempo de vocês aparecerá aqui.
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    backgroundColor: 'rgba(255, 251, 250, 0.2)',
    borderRadius: 30,
    shadowColor: '#5A2635',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
  },
  card: {
    backgroundColor: 'rgba(255, 250, 249, 0.16)',
    borderColor: 'rgba(145, 82, 101, 0.22)',
    borderRadius: 30,
    borderWidth: 0.75,
    minHeight: 252,
    overflow: 'hidden',
    padding: 24,
  },
  cardBlur: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 30,
  },
  androidCardSurface: {
    backgroundColor: 'rgba(255, 247, 248, 0.86)',
  },
  roseGlow: {
    backgroundColor: 'rgba(217, 138, 158, 0.16)',
    borderRadius: 110,
    height: 220,
    position: 'absolute',
    right: -75,
    top: -95,
    width: 220,
  },
  glassTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 247, 248, 0.2)',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  eyebrow: {
    color: '#A06A78',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 10,
    letterSpacing: 1.7,
  },
  title: {
    color: '#37282C',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 19,
    marginTop: 2,
  },
  heartBadge: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  content: {
    paddingTop: 22,
  },
  togetherLabel: {
    color: '#7E6D71',
    fontFamily: 'Poppins-Regular',
    fontSize: 14,
  },
  duration: {
    color: '#682A40',
    fontFamily: 'Poppins-Bold',
    fontSize: 32,
    letterSpacing: -1.1,
    lineHeight: 45,
    marginBottom: 14,
    marginTop: 2,
  },
  datePill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  date: {
    color: '#74525C',
    fontFamily: 'Poppins-Medium',
    fontSize: 11,
  },
  emptyContent: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingTop: 28,
  },
  emptyTitle: {
    color: '#512A37',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 22,
    marginBottom: 6,
  },
  emptyDescription: {
    color: '#806E73',
    fontFamily: 'Poppins-Regular',
    fontSize: 13,
    lineHeight: 20,
    maxWidth: 300,
  },
});
