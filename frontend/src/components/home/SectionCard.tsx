import React, { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface SectionCardProps {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  actionLabel?: string;
  actionIcon?: React.ComponentProps<typeof Ionicons>['name'];
  onActionPress?: () => void;
  onTitlePress?: () => void;
  children: ReactNode;
}

export function SectionCard({
  title,
  icon,
  actionLabel,
  actionIcon,
  onActionPress,
  onTitlePress,
  children,
}: SectionCardProps) {
  const { accent } = useLoveTheme();
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {onTitlePress ? (
          <TouchableOpacity
            activeOpacity={0.62}
            accessibilityLabel={`Abrir ${title}`}
            accessibilityRole="button"
            hitSlop={8}
            onPress={onTitlePress}
            style={styles.titleGroup}
          >
            <View style={[styles.iconContainer, { backgroundColor: accent.primarySoft }]}>
              <Ionicons name={icon} size={17} color={accent.primary} />
            </View>
            <Text style={styles.title}>{title}</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.titleGroup}>
            <View style={[styles.iconContainer, { backgroundColor: accent.primarySoft }]}>
              <Ionicons name={icon} size={17} color={accent.primary} />
            </View>
            <Text style={styles.title}>{title}</Text>
          </View>
        )}

        {(actionLabel || actionIcon) && onActionPress ? (
          <TouchableOpacity
            activeOpacity={0.62}
            accessibilityLabel={`${actionLabel ?? 'Abrir'} ${title}`}
            accessibilityRole="button"
            onPress={onActionPress}
            hitSlop={8}
            style={styles.action}
          >
            {actionLabel ? (
              <Text style={[styles.actionText, { color: accent.primary }]}>{actionLabel}</Text>
            ) : null}
            <Ionicons name={actionIcon ?? 'chevron-forward'} size={17} color={accent.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {children}
    </View>
  );
}

interface PreviewSkeletonProps {
  variant: 'photos' | 'rows';
}

export function PreviewSkeleton({ variant }: PreviewSkeletonProps) {
  if (variant === 'photos') {
    return (
      <View accessibilityLabel="Carregando fotos" style={styles.skeletonPhotos}>
        {[0, 1, 2].map((item) => (
          <View key={item} style={styles.skeletonPhoto} />
        ))}
      </View>
    );
  }

  return (
    <View accessibilityLabel="Carregando eventos" style={styles.skeletonRows}>
      {[0, 1].map((item) => (
        <View key={item} style={styles.skeletonRow}>
          <View style={styles.skeletonDot} />
          <View style={styles.skeletonCopy}>
            <View style={styles.skeletonTitle} />
            <View style={styles.skeletonSubtitle} />
          </View>
        </View>
      ))}
    </View>
  );
}

interface EmptyStateProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
}

export function EmptyState({ icon, title, description }: EmptyStateProps) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={22} color="#9D6271" />
      </View>
      <View style={styles.emptyCopy}>
        <Text style={styles.emptyTitle}>{title}</Text>
        <Text style={styles.emptyDescription}>{description}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: 'rgba(145, 82, 101, 0.22)',
    borderRadius: 24,
    borderWidth: 0.75,
    overflow: 'hidden',
    padding: 18,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  titleGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  iconContainer: {
    alignItems: 'center',
    borderRadius: 11,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  title: {
    color: '#2F2427',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 17,
  },
  action: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingVertical: 4,
  },
  actionText: {
    color: '#8C5362',
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderRadius: 18,
    flexDirection: 'row',
    minHeight: 92,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  emptyIcon: {
    alignItems: 'center',
    backgroundColor: '#F5E5E9',
    borderRadius: 17,
    height: 44,
    justifyContent: 'center',
    marginRight: 13,
    width: 44,
  },
  emptyCopy: {
    flex: 1,
  },
  emptyTitle: {
    color: '#382D30',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 14,
    marginBottom: 2,
  },
  emptyDescription: {
    color: '#817477',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    lineHeight: 18,
  },
  skeletonPhotos: {
    flexDirection: 'row',
    gap: 12,
    overflow: 'hidden',
  },
  skeletonPhoto: {
    backgroundColor: '#F3ECEA',
    borderRadius: 16,
    height: 126,
    width: 104,
  },
  skeletonRows: {
    gap: 10,
  },
  skeletonRow: {
    alignItems: 'center',
    backgroundColor: '#FAF7F6',
    borderRadius: 16,
    flexDirection: 'row',
    minHeight: 68,
    padding: 14,
  },
  skeletonDot: {
    backgroundColor: '#EBDADD',
    borderRadius: 5,
    height: 10,
    marginRight: 12,
    width: 10,
  },
  skeletonCopy: {
    flex: 1,
    gap: 7,
  },
  skeletonTitle: {
    backgroundColor: '#EEE4E2',
    borderRadius: 5,
    height: 11,
    width: '58%',
  },
  skeletonSubtitle: {
    backgroundColor: '#F2EAE8',
    borderRadius: 4,
    height: 8,
    width: '38%',
  },
});
