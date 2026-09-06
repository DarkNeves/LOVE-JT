import React, { useMemo, useState } from 'react';
import {
  Image,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { CouplePost, getPostImageUri, normalizePosts } from '@/apis/posts';
import { EmptyState, PreviewSkeleton, SectionCard } from './SectionCard';

const GRID_GAP = 8;
const SINGLE_ROW_HEIGHT = 152;
const DOUBLE_ROW_HEIGHT = 216;

interface PhotosPreviewProps {
  posts?: CouplePost[];
  isLoading?: boolean;
  hasError?: boolean;
  onOpenPress: () => void;
  onAddPress: () => void;
  onPhotoPress?: (post: CouplePost) => void;
}

function PostTile({
  post,
  onPress,
  style,
}: {
  post: CouplePost;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
}) {
  const [hasFailed, setHasFailed] = useState(false);
  const imageUri = getPostImageUri(post.media_url);

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      accessibilityLabel={post.caption ? `Abrir memória: ${post.caption}` : 'Abrir memória'}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.photoFrame, style]}
    >
      {!hasFailed && imageUri ? (
        <Image
          fadeDuration={180}
          onError={() => setHasFailed(true)}
          resizeMode="cover"
          source={{ uri: imageUri }}
          style={styles.photo}
        />
      ) : (
        <View style={styles.photoFallback}>
          <Ionicons name="image-outline" size={24} color="#A97784" />
        </View>
      )}
    </TouchableOpacity>
  );
}

export function PhotosPreview({
  posts = [],
  isLoading = false,
  hasError = false,
  onOpenPress,
  onAddPress,
  onPhotoPress = () => undefined,
}: PhotosPreviewProps) {
  const visiblePosts = useMemo(() => normalizePosts(posts, 4), [posts]);
  const postRows =
    visiblePosts.length <= 2
      ? [visiblePosts]
      : [visiblePosts.slice(0, 2), visiblePosts.slice(2, 4)];
  const gridHeight = postRows.length === 1 ? SINGLE_ROW_HEIGHT : DOUBLE_ROW_HEIGHT;

  return (
    <SectionCard
      title="Memórias recentes"
      icon="images-outline"
      actionIcon="add"
      onActionPress={onAddPress}
      onTitlePress={onOpenPress}
    >
      {isLoading ? (
        <PreviewSkeleton variant="photos" />
      ) : visiblePosts.length > 0 ? (
        <View style={[styles.photoGrid, { height: gridHeight }]}>
          {postRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.photoRow}>
              {row.map((post) => (
                <PostTile
                  key={post.id}
                  post={post}
                  onPress={() => onPhotoPress(post)}
                  style={styles.photoTileFill}
                />
              ))}
            </View>
          ))}
        </View>
      ) : hasError ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Fotos indisponíveis"
          description="Suas memórias estão seguras. Tente abrir esta seção novamente em instantes."
        />
      ) : (
        <EmptyState
          icon="image-outline"
          title="Nenhuma memória ainda"
          description="Comece a guardar os momentos de vocês."
        />
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  photoGrid: {
    gap: GRID_GAP,
    overflow: 'hidden',
    width: '100%',
  },
  photoRow: {
    flex: 1,
    flexDirection: 'row',
    gap: GRID_GAP,
  },
  photoFrame: {
    backgroundColor: '#F5E8EB',
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  photoTileFill: {
    flex: 1,
  },
  photo: {
    ...StyleSheet.absoluteFillObject,
  },
  photoFallback: {
    alignItems: 'center',
    backgroundColor: '#F5E8EB',
    flex: 1,
    justifyContent: 'center',
  },
});
