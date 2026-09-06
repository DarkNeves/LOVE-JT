import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { EmptyState, PreviewSkeleton, SectionCard } from './SectionCard';

export interface DatePlanItem {
  id: string;
  title: string;
  dateLabel: string;
  timeLabel?: string;
}

interface DatesPreviewProps {
  plans?: DatePlanItem[];
  isLoading?: boolean;
  hasError?: boolean;
  onOpenPress: () => void;
  onPlanPress?: (plan: DatePlanItem) => void;
}

export function DatesPreview({
  plans = [],
  isLoading = false,
  hasError = false,
  onOpenPress,
  onPlanPress = () => undefined,
}: DatesPreviewProps) {
  return (
    <SectionCard
      title="Our Plans"
      icon="sparkles-outline"
      actionLabel="Plan"
      onActionPress={onOpenPress}
      onTitlePress={onOpenPress}
    >
      {isLoading ? (
        <PreviewSkeleton variant="rows" />
      ) : plans.length > 0 ? (
        <View style={styles.list}>
          {plans.slice(0, 2).map((plan) => (
            <Pressable
              accessibilityLabel={`Open plan ${plan.title}`}
              accessibilityRole="button"
              key={plan.id}
              onPress={() => onPlanPress(plan)}
              style={({ pressed }) => [styles.plan, pressed && styles.planPressed]}
            >
              <View style={styles.icon}>
                <Ionicons name="heart-outline" size={17} color="#8C5362" />
              </View>
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.title}>
                  {plan.title}
                </Text>
                <Text style={styles.date}>
                  {plan.dateLabel}
                  {plan.timeLabel ? ` · ${plan.timeLabel}` : ''}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : hasError ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Plans unavailable"
          description="Shared plans could not be loaded right now."
        />
      ) : (
        <EmptyState
          icon="restaurant-outline"
          title="Nothing planned yet"
          description="Your next date, quiet night, or little adventure can start here."
        />
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10,
  },
  plan: {
    alignItems: 'center',
    backgroundColor: '#FAF7F6',
    borderRadius: 16,
    flexDirection: 'row',
    padding: 14,
  },
  planPressed: {
    opacity: 0.72,
  },
  icon: {
    alignItems: 'center',
    backgroundColor: '#F5E5E9',
    borderRadius: 14,
    height: 34,
    justifyContent: 'center',
    marginRight: 12,
    width: 34,
  },
  copy: {
    flex: 1,
  },
  title: {
    color: '#382D30',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 13,
  },
  date: {
    color: '#817477',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    marginTop: 2,
  },
});
