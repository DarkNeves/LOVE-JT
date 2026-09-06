import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { LoveAccentColors } from '@/constants/theme';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

export type LoveDateTimePickerMode = 'date' | 'time' | 'datetime';

interface LoveDateTimePickerProps {
  maximumDate?: Date;
  minimumDate?: Date;
  minuteStep?: number;
  mode: LoveDateTimePickerMode;
  onCancel: () => void;
  onConfirm: (value: Date) => void;
  title: string;
  value: Date;
  visible: boolean;
}

const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

function cloneLocalDate(value: Date) {
  return new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
    value.getHours(),
    value.getMinutes(),
    0,
    0,
  );
}

function localDayValue(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function sameLocalDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

export function LoveDateTimePicker({
  maximumDate,
  minimumDate,
  minuteStep = 5,
  mode,
  onCancel,
  onConfirm,
  title,
  value,
  visible,
}: LoveDateTimePickerProps) {
  const { accent } = useLoveTheme();
  const [draft, setDraft] = useState(() => cloneLocalDate(value));
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(value.getFullYear(), value.getMonth(), 1),
  );
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    const nextValue = cloneLocalDate(value);
    setDraft(nextValue);
    setVisibleMonth(new Date(nextValue.getFullYear(), nextValue.getMonth(), 1));

    // The sheet is fully visible before motion starts; animation only adds polish.
    translateY.setValue(14);
    scale.setValue(0.99);
    Animated.parallel([
      Animated.timing(translateY, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
        toValue: 0,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        damping: 22,
        mass: 0.55,
        stiffness: 230,
        toValue: 1,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, translateY, value, visible]);

  const calendarCells = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const leadingDays = new Date(year, month, 1).getDay();
    const monthDays = daysInMonth(year, month);
    const cells: Array<number | null> = [
      ...Array.from({ length: leadingDays }, () => null),
      ...Array.from({ length: monthDays }, (_, index) => index + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [visibleMonth]);

  const isDateDisabled = (candidate: Date) => {
    const candidateValue = localDayValue(candidate);
    return (
      (minimumDate ? candidateValue < localDayValue(minimumDate) : false) ||
      (maximumDate ? candidateValue > localDayValue(maximumDate) : false)
    );
  };

  const monthHasSelectableDay = (month: Date) => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    return !(
      (maximumDate && localDayValue(first) > localDayValue(maximumDate)) ||
      (minimumDate && localDayValue(last) < localDayValue(minimumDate))
    );
  };

  const changeMonth = (offset: number) => {
    const candidate = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth() + offset,
      1,
    );
    if (monthHasSelectableDay(candidate)) setVisibleMonth(candidate);
  };

  const selectDay = (day: number) => {
    const candidate = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth(),
      day,
      draft.getHours(),
      draft.getMinutes(),
      0,
      0,
    );
    if (!isDateDisabled(candidate)) setDraft(candidate);
  };

  const changeTime = (unit: 'hour' | 'minute', direction: -1 | 1) => {
    setDraft((current) => {
      const next = cloneLocalDate(current);
      if (unit === 'hour') {
        next.setHours((current.getHours() + direction + 24) % 24);
      } else {
        const step = Math.max(1, Math.min(minuteStep, 30));
        const totalMinutes = current.getHours() * 60 + current.getMinutes() + direction * step;
        const wrappedMinutes = (totalMinutes + 24 * 60) % (24 * 60);
        next.setHours(Math.floor(wrappedMinutes / 60), wrappedMinutes % 60, 0, 0);
      }
      return next;
    });
  };

  const showDate = mode === 'date' || mode === 'datetime';
  const showTime = mode === 'time' || mode === 'datetime';
  const previousMonth = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth() - 1,
    1,
  );
  const nextMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);

  return (
    <Modal animationType="fade" onRequestClose={onCancel} transparent visible={visible}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Cancelar seleção" onPress={onCancel} style={StyleSheet.absoluteFill} />
        <Animated.View style={[styles.sheet, { transform: [{ translateY }, { scale }] }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={[styles.eyebrow, { color: accent.primaryMuted }]}>LOVE JT</Text>
              <Text style={styles.title}>{title}</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              accessibilityLabel="Fechar seletor"
              accessibilityRole="button"
              onPress={onCancel}
              style={[styles.closeButton, { backgroundColor: accent.primarySoft }]}
            >
              <Ionicons color={accent.primary} name="close" size={20} />
            </TouchableOpacity>
          </View>

          {showDate ? (
            <View>
              <View style={styles.monthHeader}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityLabel="Mês anterior"
                  disabled={!monthHasSelectableDay(previousMonth)}
                  onPress={() => changeMonth(-1)}
                  style={styles.monthButton}
                >
                  <Ionicons
                    color={monthHasSelectableDay(previousMonth) ? accent.primary : '#CFC2C5'}
                    name="chevron-back"
                    size={20}
                  />
                </TouchableOpacity>
                <Text style={styles.monthTitle}>
                  {MONTHS[visibleMonth.getMonth()]} {visibleMonth.getFullYear()}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityLabel="Próximo mês"
                  disabled={!monthHasSelectableDay(nextMonth)}
                  onPress={() => changeMonth(1)}
                  style={styles.monthButton}
                >
                  <Ionicons
                    color={monthHasSelectableDay(nextMonth) ? accent.primary : '#CFC2C5'}
                    name="chevron-forward"
                    size={20}
                  />
                </TouchableOpacity>
              </View>
              <View style={styles.weekRow}>
                {WEEKDAYS.map((weekday, index) => (
                  <Text key={`${weekday}-${index}`} style={styles.weekday}>
                    {weekday}
                  </Text>
                ))}
              </View>
              <View style={styles.calendarGrid}>
                {calendarCells.map((day, index) => {
                  if (!day) return <View key={`empty-${index}`} style={styles.dayCell} />;
                  const candidate = new Date(
                    visibleMonth.getFullYear(),
                    visibleMonth.getMonth(),
                    day,
                  );
                  const selected = sameLocalDay(candidate, draft);
                  const disabled = isDateDisabled(candidate);
                  return (
                    <View key={day} style={styles.dayCell}>
                      <TouchableOpacity
                        activeOpacity={0.72}
                        accessibilityLabel={candidate.toLocaleDateString('pt-BR')}
                        accessibilityRole="button"
                        accessibilityState={{ disabled, selected }}
                        disabled={disabled}
                        onPress={() => selectDay(day)}
                        style={[
                          styles.dayButton,
                          selected && { backgroundColor: accent.selected },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            disabled && styles.dayTextDisabled,
                            selected && { color: accent.onPrimary },
                          ]}
                        >
                          {day}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {showTime ? (
            <View style={[styles.timeSection, showDate && styles.timeSectionAfterDate]}>
              <Text style={styles.timeLabel}>HORÁRIO · FORMATO 24 HORAS</Text>
              <View style={styles.timeControls}>
                <TimeUnit
                  accent={accent}
                  label="Hora"
                  onDecrease={() => changeTime('hour', -1)}
                  onIncrease={() => changeTime('hour', 1)}
                  value={draft.getHours()}
                />
                <Text style={styles.timeSeparator}>:</Text>
                <TimeUnit
                  accent={accent}
                  label="Minuto"
                  onDecrease={() => changeTime('minute', -1)}
                  onIncrease={() => changeTime('minute', 1)}
                  value={draft.getMinutes()}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.actions}>
            <TouchableOpacity
              activeOpacity={0.72}
              accessibilityRole="button"
              onPress={onCancel}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelText}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.78}
              accessibilityRole="button"
              onPress={() => onConfirm(cloneLocalDate(draft))}
              style={[styles.confirmButton, { backgroundColor: accent.primary }]}
            >
              <Text style={[styles.confirmText, { color: accent.onPrimary }]}>Confirmar</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function TimeUnit({
  accent,
  label,
  onDecrease,
  onIncrease,
  value,
}: {
  accent: LoveAccentColors;
  label: string;
  onDecrease: () => void;
  onIncrease: () => void;
  value: number;
}) {
  return (
    <View style={styles.timeUnit}>
      <TouchableOpacity
        activeOpacity={0.7}
        accessibilityLabel={`Aumentar ${label.toLowerCase()}`}
        onPress={onIncrease}
        style={[styles.timeStepButton, { backgroundColor: accent.primarySoft }]}
      >
        <Ionicons color={accent.primary} name="chevron-up" size={19} />
      </TouchableOpacity>
      <Text style={[styles.timeValue, { color: accent.primary }]}>{String(value).padStart(2, '0')}</Text>
      <Text style={styles.timeUnitLabel}>{label}</Text>
      <TouchableOpacity
        activeOpacity={0.7}
        accessibilityLabel={`Diminuir ${label.toLowerCase()}`}
        onPress={onDecrease}
        style={[styles.timeStepButton, { backgroundColor: accent.primarySoft }]}
      >
        <Ionicons color={accent.primary} name="chevron-down" size={19} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(39, 25, 30, 0.42)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FCF9F8',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    maxHeight: '94%',
    paddingBottom: 28,
    paddingHorizontal: 18,
    paddingTop: 9,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: '#DCCDD1',
    borderRadius: 3,
    height: 5,
    marginBottom: 15,
    width: 42,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 3,
  },
  eyebrow: { fontFamily: 'Poppins-SemiBold', fontSize: 8, letterSpacing: 1.5 },
  title: { color: '#382D30', fontFamily: 'Poppins-Bold', fontSize: 20, marginTop: 1 },
  closeButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  monthHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  monthButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  monthTitle: { color: '#49363C', fontFamily: 'Poppins-SemiBold', fontSize: 15 },
  weekRow: { flexDirection: 'row', marginBottom: 3 },
  weekday: {
    color: '#A28E94',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 10,
    textAlign: 'center',
    width: '14.2857%',
  },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { alignItems: 'center', height: 42, justifyContent: 'center', width: '14.2857%' },
  dayButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  dayText: { color: '#554348', fontFamily: 'Poppins-Medium', fontSize: 12 },
  dayTextDisabled: { color: '#D1C5C8' },
  timeSection: { paddingHorizontal: 8 },
  timeSectionAfterDate: {
    borderTopColor: '#EEE3E5',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 7,
    paddingTop: 14,
  },
  timeLabel: {
    color: '#A28E94',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 9,
    letterSpacing: 1.1,
    textAlign: 'center',
  },
  timeControls: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 9,
  },
  timeUnit: { alignItems: 'center', width: 98 },
  timeStepButton: {
    alignItems: 'center',
    borderRadius: 13,
    height: 34,
    justifyContent: 'center',
    width: 48,
  },
  timeValue: { fontFamily: 'Poppins-Bold', fontSize: 31, lineHeight: 38, marginTop: 2 },
  timeUnitLabel: { color: '#9B898E', fontFamily: 'Poppins-Regular', fontSize: 9, marginBottom: 3 },
  timeSeparator: { color: '#6B555C', fontFamily: 'Poppins-Bold', fontSize: 26, marginHorizontal: 1 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancelButton: {
    alignItems: 'center',
    backgroundColor: '#F2E9EA',
    borderRadius: 17,
    flex: 1,
    justifyContent: 'center',
    minHeight: 50,
  },
  cancelText: { color: '#6E555C', fontFamily: 'Poppins-SemiBold', fontSize: 12 },
  confirmButton: {
    alignItems: 'center',
    borderRadius: 17,
    flex: 1.4,
    justifyContent: 'center',
    minHeight: 50,
  },
  confirmText: { fontFamily: 'Poppins-SemiBold', fontSize: 12 },
});
