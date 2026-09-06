import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Ionicons } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CouplePost,
  fetchPosts,
  getPostImageUri,
  getPostViewerImageUri,
  normalizePosts,
} from '@/apis/posts';
import { fetchUserIfExists } from '@/apis/user';
import { MemoryPhotoViewer } from '@/components/MemoryPhotoViewer';
import { TabScreenMotion } from '@/components/motion/LoveMotion';
import { MainTabSwipe } from '@/components/navigation/MainTabSwipe';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';
import supabase from '@/utils/supabase';

function formatCreatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getAvatarUri(uri: string) {
  const normalizedUri = uri.trim();
  return normalizedUri.includes('res.cloudinary.com') && normalizedUri.includes('/image/upload/')
    ? normalizedUri.replace('/image/upload/', '/image/upload/c_fill,w_96,h_96,q_auto:eco,f_auto/')
    : normalizedUri;
}

interface MemoryAuthor {
  name: string;
  photoUrl?: string;
}

async function fetchMemoryAuthors(memberIds: string[]) {
  const results = await Promise.allSettled(
    memberIds.map((memberId) => fetchUserIfExists(memberId)),
  );
  return results.reduce<Record<string, MemoryAuthor>>((authors, result) => {
    if (result.status === 'fulfilled' && result.value) {
      authors[result.value.user_id] = {
        name: result.value.username?.trim() || 'Seu amor',
        photoUrl: result.value.photo_url?.trim() || undefined,
      };
    }
    return authors;
  }, {});
}

const MemoryPost = memo(function MemoryPost({
  post,
  author,
  onPhotoPress,
}: {
  post: CouplePost;
  author: { name: string; photoUrl?: string };
  onPhotoPress: (uri: string) => void;
}) {
  const { accent } = useLoveTheme();
  const [imageAspectRatio, setImageAspectRatio] = useState(1.2);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const authorInitial = author.name.trim().charAt(0).toUpperCase() || '♥';

  useEffect(() => {
    setAvatarFailed(false);
  }, [author.photoUrl]);

  return (
    <View style={styles.postCard}>
      <View style={styles.postHeader}>
        <View style={[styles.avatar, { backgroundColor: accent.primarySoft }]}>
          {author.photoUrl && !avatarFailed ? (
            <Image
              onError={() => setAvatarFailed(true)}
              resizeMode="cover"
              source={{ uri: getAvatarUri(author.photoUrl) }}
              style={styles.avatarImage}
            />
          ) : (
            <Text style={[styles.avatarText, { color: accent.primary }]}>{authorInitial}</Text>
          )}
        </View>
        <View style={styles.authorCopy}>
          <Text numberOfLines={1} style={styles.authorName}>
            {author.name}
          </Text>
          <Text style={styles.privateLabel}>Compartilhado com seu amor</Text>
        </View>
        <Text style={styles.date}>{formatCreatedAt(post.created_at)}</Text>
      </View>

      <Text style={styles.caption}>{post.caption}</Text>

      <Pressable
        accessibilityLabel="Ampliar foto da memória"
        accessibilityRole="button"
        onPress={() => onPhotoPress(getPostViewerImageUri(post.media_url))}
      >
        <Image
          fadeDuration={150}
          onLoad={(event) => {
            const { width, height } = event.nativeEvent.source;
            if (!width || !height) return;
            const nextRatio = Math.min(Math.max(width / height, 0.86), 1.55);
            setImageAspectRatio((current) =>
              Math.abs(current - nextRatio) > 0.01 ? nextRatio : current,
            );
          }}
          resizeMode="cover"
          source={{ uri: getPostImageUri(post.media_url) }}
          style={[styles.postImage, { aspectRatio: imageAspectRatio }]}
        />
      </Pressable>
    </View>
  );
});

export default function MemoriesScreen() {
  const { accent } = useLoveTheme();
  const { userId } = useAuth();
  const isFocused = useIsFocused();
  const router = useRouter();
  const { room, roomId, status: roomStatus } = useSharedRoom();
  const [posts, setPosts] = useState<CouplePost[]>([]);
  const [authors, setAuthors] = useState<Record<string, MemoryAuthor>>({});
  const [selectedPhotoUri, setSelectedPhotoUri] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshInFlightRef = useRef(false);
  const roomUser1 = room?.user_1;
  const roomUser2 = room?.user_2;

  useEffect(() => {
    let isActive = true;
    if (!userId) return;

    if (roomStatus === 'loading') {
      setIsLoading(true);
      return;
    }
    if (roomStatus === 'unavailable') {
      setError('Conecte-se com seu amor antes de adicionar memórias.');
      setIsLoading(false);
      return;
    }
    if (roomStatus === 'error' || !roomId) {
      setError('Não foi possível carregar o espaço compartilhado.');
      setIsLoading(false);
      return;
    }

    const initialize = async () => {
      setIsLoading(true);
      try {
        const memberIds = [roomUser1, roomUser2].filter((memberId): memberId is string =>
          Boolean(memberId),
        );
        const [loadedPosts, loadedAuthors] = await Promise.all([
          fetchPosts(roomId, userId, 100),
          fetchMemoryAuthors(memberIds),
        ]);
        if (!isActive) return;

        setPosts(normalizePosts(loadedPosts));
        setError(null);
        setAuthors(loadedAuthors);
      } catch {
        if (isActive) {
          setError('Não foi possível carregar as memórias.');
        }
      } finally {
        if (isActive) setIsLoading(false);
      }
    };

    void initialize();
    return () => {
      isActive = false;
    };
  }, [roomId, roomStatus, roomUser1, roomUser2, userId]);

  const refresh = useCallback(async (showIndicator = true) => {
    if (!room || !roomId || !userId || refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    if (showIndicator) setIsRefreshing(true);
    try {
      const memberIds = [room.user_1, room.user_2].filter((memberId): memberId is string =>
        Boolean(memberId),
      );
      const [nextPosts, loadedAuthors] = await Promise.all([
        fetchPosts(roomId, userId, 100),
        fetchMemoryAuthors(memberIds),
      ]);
      setPosts(normalizePosts(nextPosts));
      setAuthors(loadedAuthors);
      setError(null);
    } catch {
      setError('Não foi possível atualizar as memórias.');
    } finally {
      refreshInFlightRef.current = false;
      if (showIndicator) setIsRefreshing(false);
    }
  }, [room, roomId, userId]);

  useEffect(() => {
    if (!roomId || !userId || !isFocused) return;
    let isActive = true;

    const refreshFromRealtime = async () => {
      try {
        const nextPosts = await fetchPosts(roomId, userId, 100);
        if (isActive) {
          setPosts(normalizePosts(nextPosts));
          setError(null);
        }
      } catch {
        if (isActive) setError('Não foi possível atualizar as memórias.');
      }
    };

    const channel = supabase
      .channel(`love-jt-posts-${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'couple_posts',
          filter: `room_id=eq.${roomId}`,
        },
        () => void refreshFromRealtime(),
      )
      .subscribe();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [isFocused, roomId, userId]);

  useEffect(() => {
    if (isFocused && roomId && userId && !isLoading) void refresh(false);
    // Initial loading already fetches once; this effect only catches up after tab returns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused]);

  const openComposer = useCallback(
    () => router.push('/(tabs)/library/create-post' as Href),
    [router],
  );

  const renderPost = useCallback(
    ({ item }: { item: CouplePost }) => (
      <MemoryPost
        author={authors[item.author_user_id] ?? { name: 'Seu amor' }}
        onPhotoPress={setSelectedPhotoUri}
        post={item}
      />
    ),
    [authors],
  );

  return (
    <TabScreenMotion>
      <MainTabSwipe tab="library">
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <FlatList
        contentContainerStyle={[styles.content, posts.length === 0 && styles.emptyContent]}
        data={posts}
        initialNumToRender={4}
        keyExtractor={(post) => post.id}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>SÓ PARA VOCÊS DOIS</Text>
                <Text style={styles.title}>Memórias</Text>
              </View>
              <Pressable
                accessibilityLabel="Adicionar uma memória"
                accessibilityRole="button"
                disabled={roomStatus !== 'ready'}
                onPress={openComposer}
                style={({ pressed }) => [
                  styles.addButton,
                  {
                    backgroundColor: accent.primarySoft,
                    borderColor: accent.primaryBorder,
                  },
                  pressed && styles.pressed,
                  roomStatus !== 'ready' && styles.disabled,
                ]}
              >
                <Ionicons name="add" size={23} color={accent.primary} />
              </Pressable>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </>
        }
        ListEmptyComponent={
          isLoading || roomStatus === 'loading' ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={accent.primary} />
              <Text style={styles.stateText}>Carregando suas memórias…</Text>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={[styles.emptyIcon, { backgroundColor: accent.primarySoft }]}>
                <Ionicons name="images-outline" size={26} color={accent.primary} />
              </View>
              <Text style={styles.emptyTitle}>Sua história começa aqui</Text>
              <Text style={styles.emptyDescription}>
                Adicione uma foto e uma legenda só para vocês dois.
              </Text>
              <Pressable
                disabled={roomStatus !== 'ready'}
                onPress={openComposer}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: accent.primary },
                  pressed && styles.pressed,
                  roomStatus !== 'ready' && styles.disabled,
                ]}
              >
                <Ionicons name="add" size={17} color="#FFFFFF" />
                <Text style={styles.primaryButtonText}>Nova memória</Text>
              </Pressable>
            </View>
          )
        }
        maxToRenderPerBatch={5}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} />
        }
        renderItem={renderPost}
        showsVerticalScrollIndicator={false}
        windowSize={5}
        />
        <MemoryPhotoViewer
          onClose={() => setSelectedPhotoUri(null)}
          uri={selectedPhotoUri}
          visible={selectedPhotoUri !== null}
        />
        </SafeAreaView>
      </MainTabSwipe>
    </TabScreenMotion>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#F7F3F1', flex: 1 },
  content: {
    alignSelf: 'center',
    maxWidth: 680,
    paddingBottom: 132,
    paddingHorizontal: 14,
    paddingTop: 16,
    width: '100%',
  },
  emptyContent: { flexGrow: 1 },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 4,
  },
  eyebrow: { color: '#A06A78', fontFamily: 'Poppins-SemiBold', fontSize: 9, letterSpacing: 1.6 },
  title: { color: '#302427', fontFamily: 'Poppins-Bold', fontSize: 28, marginTop: 1 },
  addButton: {
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    height: 42,
    justifyContent: 'center',
    shadowColor: '#7A3148',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    width: 42,
  },
  pressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
  error: {
    backgroundColor: '#FCE8EB',
    borderRadius: 12,
    color: '#8A344A',
    fontFamily: 'Poppins-Medium',
    fontSize: 11,
    marginBottom: 12,
    padding: 11,
  },
  centerState: { alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 330 },
  stateText: { color: '#806F73', fontFamily: 'Poppins-Regular', fontSize: 11, marginTop: 10 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 22,
    marginTop: 18,
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  emptyIcon: {
    alignItems: 'center',
    borderRadius: 22,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  emptyTitle: { color: '#3C2E32', fontFamily: 'Poppins-SemiBold', fontSize: 17, marginTop: 15 },
  emptyDescription: {
    color: '#837377',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    lineHeight: 18,
    marginTop: 5,
    textAlign: 'center',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 6,
    marginTop: 19,
    paddingHorizontal: 17,
    paddingVertical: 10,
  },
  primaryButtonText: { color: '#FFFFFF', fontFamily: 'Poppins-SemiBold', fontSize: 11 },
  postCard: {
    backgroundColor: '#FFFDFC',
    borderRadius: 18,
    marginBottom: 14,
    padding: 10,
    shadowColor: '#47252F',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  postHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#F3DDE3',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    marginRight: 9,
    width: 32,
    overflow: 'hidden',
  },
  avatarImage: { height: '100%', width: '100%' },
  avatarText: { color: '#7A3148', fontFamily: 'Poppins-SemiBold', fontSize: 12 },
  authorCopy: { flex: 1, paddingRight: 8 },
  authorName: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 12 },
  privateLabel: { color: '#A18C92', fontFamily: 'Poppins-Regular', fontSize: 8, marginTop: -1 },
  date: {
    color: '#9A878C',
    fontFamily: 'Poppins-Regular',
    fontSize: 8,
    maxWidth: 92,
    textAlign: 'right',
  },
  caption: {
    color: '#46363B',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 2,
    paddingVertical: 9,
  },
  postImage: { backgroundColor: '#EFE7E6', borderRadius: 13, width: '100%' },
});
