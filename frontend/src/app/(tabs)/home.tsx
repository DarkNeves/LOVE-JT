import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { AgendaPreview } from '@/components/home/AgendaPreview';
import { HomeHeader } from '@/components/home/HomeHeader';
import { PhotosPreview } from '@/components/home/PhotosPreview';
import { RelationshipCard } from '@/components/home/RelationshipCard';
import { SharedNoteCard } from '@/components/home/SharedNoteCard';
import { MainTabSwipe } from '@/components/navigation/MainTabSwipe';
import { useHomeData } from '@/hooks/useHomeData';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

export default function Home() {
  const { accent } = useLoveTheme();
  const router = useRouter();
  const {
    user,
    partner,
    roomId,
    relationshipStartDate,
    recentPosts,
    upcomingEvents,
    sharedNote,
    photosStatus,
    eventsStatus,
    noteStatus,
    isLoading,
    isRefreshing,
    refresh,
  } = useHomeData();

  const openProfile = () => router.push('/(tabs)/profile' as Href);
  const openMemories = () => router.push('/(tabs)/library/page');
  const createMemory = () => router.push('/(tabs)/library/create-post' as Href);
  const openAgenda = () => router.push('/(tabs)/calendar');
  const createAgendaItem = () =>
    router.push({ pathname: '/(tabs)/calendar', params: { create: '1' } });
  const editSharedNote = () => router.push('/(tabs)/note' as Href);
  const noteAuthor =
    sharedNote?.author_user_id === user?.user_id
      ? user?.username
      : sharedNote?.author_user_id === partner?.user_id
      ? partner?.username
      : undefined;

  return (
    <MainTabSwipe tab="home">
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View pointerEvents="none" style={styles.backgroundOrbLarge} />
        <View pointerEvents="none" style={styles.backgroundOrbSmall} />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} />
          }
          showsVerticalScrollIndicator={false}
          style={styles.scrollView}
        >
          <View style={styles.contentWidth}>
          <HomeHeader user={user} partner={partner} onProfilePress={openProfile} />

          {isLoading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator color={accent.primary} />
              <Text style={styles.loadingText}>Preparando seu espaço…</Text>
            </View>
          ) : (
            <View>
              <RelationshipCard relationshipStartDate={relationshipStartDate ?? undefined} />

              {!roomId ? (
                <View style={styles.pairingCard}>
                  <View style={[styles.pairingIcon, { backgroundColor: accent.primarySoft }]}>
                    <Ionicons name="link-outline" size={20} color={accent.primary} />
                  </View>
                  <View style={styles.pairingCopy}>
                    <Text style={styles.pairingTitle}>Conecte seu espaço compartilhado</Text>
                    <Text style={styles.pairingDescription}>
                      Entre em um espaço para compartilhar o Love JT com seu amor.
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => router.push('/(onboard)/join-room')}
                    style={({ pressed }) => [
                      styles.pairingButton,
                      { backgroundColor: accent.primary },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.sections}>
                <PhotosPreview
                  posts={recentPosts}
                  isLoading={photosStatus === 'loading'}
                  hasError={photosStatus === 'error'}
                  onOpenPress={openMemories}
                  onAddPress={createMemory}
                  onPhotoPress={openMemories}
                />
                <AgendaPreview
                  events={upcomingEvents}
                  isLoading={eventsStatus === 'loading'}
                  hasError={eventsStatus === 'error'}
                  onOpenPress={openAgenda}
                  onAddPress={createAgendaItem}
                />
                <SharedNoteCard
                  note={sharedNote}
                  authorName={noteAuthor}
                  isLoading={noteStatus === 'loading'}
                  hasError={noteStatus === 'error'}
                  onEditPress={editSharedNote}
                />
              </View>
            </View>
          )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </MainTabSwipe>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F7F3F1',
    flex: 1,
  },
  backgroundOrbLarge: {
    backgroundColor: 'rgba(222, 164, 178, 0.14)',
    borderRadius: 180,
    height: 360,
    position: 'absolute',
    right: -150,
    top: -110,
    width: 360,
  },
  backgroundOrbSmall: {
    backgroundColor: 'rgba(242, 218, 223, 0.26)',
    borderRadius: 95,
    height: 190,
    left: -115,
    position: 'absolute',
    top: 430,
    width: 190,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 136,
    paddingHorizontal: 20,
  },
  contentWidth: {
    alignSelf: 'center',
    maxWidth: 680,
    width: '100%',
  },
  loadingCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderColor: 'rgba(145, 82, 101, 0.22)',
    borderRadius: 28,
    borderWidth: 0.75,
    justifyContent: 'center',
    minHeight: 280,
  },
  loadingText: {
    color: '#806E73',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    marginTop: 12,
  },
  pairingCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderColor: 'rgba(145, 82, 101, 0.22)',
    borderRadius: 21,
    borderWidth: 0.75,
    flexDirection: 'row',
    marginTop: 18,
    padding: 14,
  },
  pairingIcon: {
    alignItems: 'center',
    borderRadius: 16,
    height: 42,
    justifyContent: 'center',
    marginRight: 12,
    width: 42,
  },
  pairingCopy: {
    flex: 1,
    paddingRight: 8,
  },
  pairingTitle: {
    color: '#3C2E32',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 13,
  },
  pairingDescription: {
    color: '#847478',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 2,
  },
  pairingButton: {
    alignItems: 'center',
    borderRadius: 17,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.96 }],
  },
  sections: {
    gap: 16,
    marginTop: 22,
  },
});
