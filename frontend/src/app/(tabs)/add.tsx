import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { EventComposerModal } from '@/components/agenda/EventComposerModal';
import { TabScreenMotion } from '@/components/motion/LoveMotion';
import { MainTabSwipe } from '@/components/navigation/MainTabSwipe';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

interface ActionCardProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
  onPress: () => void;
}

function ActionCard({ icon, title, description, onPress }: ActionCardProps) {
  const { accent } = useLoveTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.78}
      accessibilityLabel={title}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.actionCard}
    >
      <View style={[styles.actionIcon, { backgroundColor: accent.primarySoft }]}>
        <Ionicons name={icon} size={23} color={accent.primary} />
      </View>
      <View style={styles.actionCopy}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionDescription}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#AD8993" />
    </TouchableOpacity>
  );
}

export default function Add() {
  const { accent } = useLoveTheme();
  const router = useRouter();
  const { status: roomStatus } = useSharedRoom();
  const [isPlannerVisible, setIsPlannerVisible] = useState(false);

  return (
    <TabScreenMotion variant="sheet">
      <MainTabSwipe tab="add">
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.contentWidth}>
          <Text style={styles.eyebrow}>CRIAR JUNTOS</Text>
          <Text style={styles.title}>Crie algo especial</Text>
          <Text style={styles.subtitle}>
            Escolha o que vocês querem criar juntos. Este espaço reúne os momentos compartilhados
            de vocês.
          </Text>

          {roomStatus === 'loading' ? (
            <View style={styles.roomState}>
              <ActivityIndicator color={accent.primary} />
              <Text style={styles.roomStateText}>Carregando o espaço de vocês…</Text>
            </View>
          ) : roomStatus === 'ready' ? (
            <View style={styles.actions}>
              <ActionCard
                icon="images-outline"
                title="Criar uma memória"
                description="Compartilhe uma foto e uma legenda só entre vocês."
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/library/create-post',
                    params: { from: 'add' },
                  })
                }
              />
              <ActionCard
                icon="calendar-outline"
                title="Planejar um momento juntos"
                description="Adicione uma data e um horário à agenda de vocês."
                onPress={() => setIsPlannerVisible(true)}
              />
              <ActionCard
                icon="heart-outline"
                title="Atualizar nosso recado"
                description="Deixe uma mensagem carinhosa para vocês dois."
                onPress={() => router.push('/(tabs)/note')}
              />
            </View>
          ) : (
            <View style={styles.roomState}>
              <Ionicons name="heart-dislike-outline" size={24} color="#8A344A" />
              <Text style={styles.roomError}>
                {roomStatus === 'unavailable'
                  ? 'Espaço compartilhado indisponível.'
                  : 'Não foi possível carregar o espaço compartilhado.'}
              </Text>
            </View>
          )}
          </View>
        </ScrollView>
          <EventComposerModal
            onClose={() => setIsPlannerVisible(false)}
            visible={isPlannerVisible}
          />
        </SafeAreaView>
      </MainTabSwipe>
    </TabScreenMotion>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#F7F3F1',
    flex: 1,
  },
  content: {
    paddingBottom: 130,
    paddingHorizontal: 20,
    paddingTop: 34,
  },
  contentWidth: {
    alignSelf: 'center',
    maxWidth: 680,
    width: '100%',
  },
  eyebrow: {
    color: '#A06A78',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 10,
    letterSpacing: 1.7,
  },
  title: {
    color: '#302427',
    fontFamily: 'Poppins-Bold',
    fontSize: 29,
    letterSpacing: -0.7,
    lineHeight: 36,
    marginTop: 7,
    maxWidth: 320,
  },
  subtitle: {
    color: '#806F73',
    fontFamily: 'Poppins-Regular',
    fontSize: 13,
    lineHeight: 21,
    marginTop: 9,
    maxWidth: 360,
  },
  actions: {
    gap: 12,
    marginTop: 28,
  },
  roomState: {
    alignItems: 'center',
    marginTop: 54,
    paddingHorizontal: 24,
  },
  roomStateText: {
    color: '#806F73',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    marginTop: 12,
  },
  roomError: {
    color: '#8A344A',
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginTop: 12,
    textAlign: 'center',
  },
  actionCard: {
    alignItems: 'center',
    backgroundColor: '#FFFDFC',
    borderRadius: 22,
    flexDirection: 'row',
    minHeight: 96,
    padding: 16,
    shadowColor: '#47252F',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
  },
  actionIcon: {
    alignItems: 'center',
    borderRadius: 19,
    height: 50,
    justifyContent: 'center',
    marginRight: 14,
    width: 50,
  },
  actionCopy: {
    flex: 1,
    paddingRight: 10,
  },
  actionTitle: {
    color: '#382D30',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 15,
  },
  actionDescription: {
    color: '#817477',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 3,
  },
});
