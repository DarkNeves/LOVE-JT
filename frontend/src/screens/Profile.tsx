import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { deleteRoom, fetchRoom, updateRelationshipStartDate, updateRoom } from '@/apis/room';
import { fetchUser, fetchUserIfExists, updateUserProfileUnified } from '@/apis/user';
import { LoveDateTimePicker } from '@/components/LoveDateTimePicker';
import { PrimaryActionButton } from '@/components/PrimaryActionButton';
import { LOVE_JT_ACCENT_PRESETS } from '@/constants/theme';
import { useSharedRoom } from '@/hooks/useSharedRoom';
import { useLoveTheme } from '@/theme/LoveThemeProvider';
import { FetchRoomResponse } from '@/types/rooms';
import { FetchedUserResponse } from '@/types/users';
import { uploadToCloudinary } from '@/utils/cloudinaryUpload';
import { setResolvedPostAuthRoom } from '@/utils/postAuthRouting';
import supabase from '@/utils/supabase';

const IMAGE_MEDIA_TYPES: ImagePicker.MediaType[] = ['images'];
const DEFAULT_BIRTHDAY_PICKER_DATE = new Date(2000, 0, 1);

function parseDateOnly(value?: string | null): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);

  return parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
    ? parsed
    : null;
}

function serializeDateOnly(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizedDateValue(value?: string | null): string | null {
  const parsed = parseDateOnly(value);
  return parsed ? serializeDateOnly(parsed) : null;
}

function formatDate(value?: string | null, emptyLabel = 'Não informado'): string {
  const parsed = parseDateOnly(value);
  if (!parsed) return emptyLabel;
  return parsed.toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getInitials(name?: string): string {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return initials || '♥';
}

function ProfileAvatar({
  name,
  uri,
  size = 92,
}: {
  name?: string;
  uri?: string | null;
  size?: number;
}) {
  const { accent } = useLoveTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const normalizedUri = uri?.trim();

  useEffect(() => {
    setImageFailed(false);
  }, [normalizedUri]);

  return (
    <View
      style={[
        styles.avatar,
        { borderRadius: size / 2, height: size, width: size },
      ]}
    >
      {normalizedUri && !imageFailed ? (
        <Image
          onError={() => setImageFailed(true)}
          resizeMode="cover"
          source={{ uri: normalizedUri }}
          style={styles.avatarImage}
        />
      ) : (
        <Text
          style={[
            styles.avatarInitials,
            { color: accent.primary },
            size < 60 && styles.smallAvatarInitials,
          ]}
        >
          {getInitials(name)}
        </Text>
      )}
    </View>
  );
}

function ProfileSection({
  actionLabel,
  children,
  icon,
  onActionPress,
  title,
}: {
  actionLabel?: string;
  children: ReactNode;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onActionPress?: () => void;
  title: string;
}) {
  const { accent } = useLoveTheme();
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleGroup}>
          <View style={[styles.sectionIcon, { backgroundColor: accent.primarySoft }]}>
            <Ionicons color={accent.primary} name={icon} size={17} />
          </View>
          <Text style={styles.sectionTitle}>{title}</Text>
        </View>
        {actionLabel && onActionPress ? (
          <TouchableOpacity
            activeOpacity={0.68}
            accessibilityLabel={`${actionLabel} ${title}`}
            accessibilityRole="button"
            onPress={onActionPress}
            style={[styles.editButton, { backgroundColor: accent.primarySoft }]}
          >
            <Text style={[styles.editButtonText, { color: accent.primary }]}>{actionLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
}) {
  const { accent } = useLoveTheme();
  return (
    <View style={styles.infoRow}>
      <View style={[styles.infoIcon, { backgroundColor: accent.primarySoft }]}>
        <Ionicons color={accent.primaryMuted} name={icon} size={17} />
      </View>
      <View style={styles.infoCopy}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

function DateField({
  accessibilityLabel,
  emptyLabel,
  onPress,
  value,
}: {
  accessibilityLabel: string;
  emptyLabel: string;
  onPress: () => void;
  value: Date | null;
}) {
  const { accent } = useLoveTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.72}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.dateField}
    >
      <Ionicons color={accent.primary} name="calendar-outline" size={18} />
      <Text style={[styles.dateFieldText, !value && styles.dateFieldPlaceholder]}>
        {value
          ? value.toLocaleDateString('pt-BR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : emptyLabel}
      </Text>
      <Ionicons color="#A07783" name="chevron-down" size={16} />
    </TouchableOpacity>
  );
}

function SecondaryButton({
  disabled = false,
  icon,
  label,
  onPress,
  style,
}: {
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.72}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.secondaryButton, style, disabled && styles.secondaryButtonDisabled]}
    >
      {icon ? <Ionicons color="#704252" name={icon} size={17} /> : null}
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function Profile() {
  const { accent, presetId, setPreset } = useLoveTheme();
  const router = useRouter();
  const { isLoaded, isSignedIn, userId, signOut } = useAuth();
  const {
    room: resolvedRoom,
    status: roomStatus,
    error: roomResolutionError,
  } = useSharedRoom();
  const [user, setUser] = useState<FetchedUserResponse | null>(null);
  const [room, setRoom] = useState<FetchRoomResponse | null>(resolvedRoom);
  const [partner, setPartner] = useState<FetchedUserResponse | null>(null);
  const [isUserLoading, setIsUserLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [userLoadError, setUserLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [isEditingPersonal, setIsEditingPersonal] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [birthdayDraft, setBirthdayDraft] = useState<Date | null>(null);
  const [showBirthdayPicker, setShowBirthdayPicker] = useState(false);
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);
  const [personalSaveError, setPersonalSaveError] = useState<string | null>(null);

  const [isEditingRelationship, setIsEditingRelationship] = useState(false);
  const [relationshipDateDraft, setRelationshipDateDraft] = useState<Date | null>(null);
  const [showRelationshipPicker, setShowRelationshipPicker] = useState(false);
  const [isSavingRelationship, setIsSavingRelationship] = useState(false);
  const [relationshipSaveError, setRelationshipSaveError] = useState<string | null>(null);

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isLeavingRoom, setIsLeavingRoom] = useState(false);
  const mountedRef = useRef(true);
  const pickerInFlightRef = useRef(false);
  const personalSaveInFlightRef = useRef(false);
  const relationshipSaveInFlightRef = useRef(false);
  const leaveRoomInFlightRef = useRef(false);
  const signOutInFlightRef = useRef(false);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let isActive = true;

    if (!isLoaded) {
      return () => {
        isActive = false;
      };
    }

    if (!isSignedIn || !userId) {
      setIsUserLoading(false);
      setUserLoadError('Entre para ver seu perfil.');
      return () => {
        isActive = false;
      };
    }

    const loadUser = async () => {
      setIsUserLoading(true);
      setUserLoadError(null);
      try {
        const loadedUser = await fetchUser(userId);
        if (!isActive) return;
        setUser(loadedUser);
        setNameDraft(loadedUser.username ?? '');
        setBirthdayDraft(parseDateOnly(loadedUser.birthdate));
        setNewPhotoUri(null);
      } catch {
        if (!isActive) return;
        setUserLoadError('Não foi possível carregar seu perfil.');
      } finally {
        if (isActive) setIsUserLoading(false);
      }
    };

    void loadUser();
    return () => {
      isActive = false;
    };
  }, [isLoaded, isSignedIn, loadAttempt, userId]);

  useEffect(() => {
    if (resolvedRoom) {
      setRoom(resolvedRoom);
    } else if (roomStatus === 'unavailable') {
      setRoom(null);
    }
  }, [resolvedRoom, roomStatus]);

  useEffect(() => {
    if (!isEditingRelationship) {
      setRelationshipDateDraft(parseDateOnly(room?.relationship_start_date));
    }
  }, [isEditingRelationship, room?.relationship_start_date]);

  const partnerId = useMemo(() => {
    if (!room || !userId) return null;
    return (
      [room.user_1, room.user_2].find(
        (memberId): memberId is string => Boolean(memberId && memberId !== userId),
      ) ?? null
    );
  }, [room, userId]);

  useEffect(() => {
    let isActive = true;
    if (!partnerId) {
      setPartner(null);
      return () => {
        isActive = false;
      };
    }

    void fetchUserIfExists(partnerId)
      .then((loadedPartner) => {
        if (isActive) setPartner(loadedPartner);
      })
      .catch(() => {
        if (isActive) setPartner(null);
      });

    return () => {
      isActive = false;
    };
  }, [partnerId]);

  useEffect(() => {
    const roomId = room?.room_id;
    if (!roomId) return;

    const channel = supabase
      .channel(`love-jt-profile-${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'room',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const updatedRoom = payload.new as FetchRoomResponse;
          if (updatedRoom.room_id === roomId) {
            setRoom(updatedRoom);
            if (userId) setResolvedPostAuthRoom(userId, updatedRoom);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [room?.room_id, userId]);

  const isPaired = Boolean(
    room &&
      userId &&
      room.user_1 &&
      room.user_2 &&
      (room.user_1 === userId || room.user_2 === userId),
  );
  const relationshipDateLabel = formatDate(
    room?.relationship_start_date,
    'Ainda não informado',
  );
  const photoPreviewUri = newPhotoUri ?? user?.photo_url ?? null;

  const beginPersonalEdit = useCallback(() => {
    if (!user) return;
    setNameDraft(user.username ?? '');
    setBirthdayDraft(parseDateOnly(user.birthdate));
    setNewPhotoUri(null);
    setPersonalSaveError(null);
    setIsEditingPersonal(true);
  }, [user]);

  const cancelPersonalEdit = useCallback(() => {
    setNameDraft(user?.username ?? '');
    setBirthdayDraft(parseDateOnly(user?.birthdate));
    setNewPhotoUri(null);
    setShowBirthdayPicker(false);
    setPersonalSaveError(null);
    setIsEditingPersonal(false);
  }, [user]);

  const pickProfilePhoto = useCallback(async () => {
    if (!isEditingPersonal || pickerInFlightRef.current || isSavingPersonal) return;
    pickerInFlightRef.current = true;
    if (mountedRef.current) setIsPickingPhoto(true);

    try {
      const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
      const permission = currentPermission.granted
        ? currentPermission
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!mountedRef.current) return;
      if (!permission.granted) {
        Alert.alert(
          'Permissão necessária',
          'Permita o acesso às fotos para alterar sua foto de perfil.',
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        aspect: [1, 1],
        base64: false,
        exif: false,
        mediaTypes: IMAGE_MEDIA_TYPES,
        quality: 0.72,
      });

      if (!mountedRef.current || result.canceled) return;
      const selectedUri = result.assets?.[0]?.uri;
      if (selectedUri) setNewPhotoUri(selectedUri);
    } catch {
      if (mountedRef.current) {
        Alert.alert(
          'Foto indisponível',
          'Tente novamente.',
        );
      }
    } finally {
      pickerInFlightRef.current = false;
      if (mountedRef.current) setIsPickingPhoto(false);
    }
  }, [isEditingPersonal, isSavingPersonal]);

  const savePersonalInformation = useCallback(async () => {
    if (!userId || !user || personalSaveInFlightRef.current) return;

    const nextName = nameDraft.trim();
    if (!nextName) {
      setPersonalSaveError('O nome não pode ficar em branco.');
      return;
    }
    if (!birthdayDraft) {
      setPersonalSaveError('Escolha sua data de nascimento antes de salvar.');
      return;
    }

    const nextBirthday = serializeDateOnly(birthdayDraft);
    const savedBirthday = normalizedDateValue(user.birthdate);
    const changes: { username?: string; birthdate?: string; photo_url?: string } = {};

    if (nextName !== (user.username?.trim() ?? '')) changes.username = nextName;
    if (nextBirthday !== savedBirthday) changes.birthdate = nextBirthday;

    personalSaveInFlightRef.current = true;
    setIsSavingPersonal(true);
    setPersonalSaveError(null);
    try {
      if (newPhotoUri) changes.photo_url = await uploadToCloudinary(newPhotoUri, 'image');

      if (Object.keys(changes).length === 0) {
        setIsEditingPersonal(false);
        return;
      }

      const updatedUser = await updateUserProfileUnified(userId, changes);
      if (!mountedRef.current) return;
      setUser(updatedUser);
      setNameDraft(updatedUser.username ?? nextName);
      setBirthdayDraft(parseDateOnly(updatedUser.birthdate) ?? birthdayDraft);
      setNewPhotoUri(null);
      setIsEditingPersonal(false);
      Alert.alert('Perfil salvo', 'Suas informações foram atualizadas.');
    } catch {
      if (!mountedRef.current) return;
      setPersonalSaveError('Não foi possível salvar suas informações.');
    } finally {
      personalSaveInFlightRef.current = false;
      if (mountedRef.current) setIsSavingPersonal(false);
    }
  }, [birthdayDraft, nameDraft, newPhotoUri, user, userId]);

  const beginRelationshipEdit = useCallback(() => {
    if (!room) return;
    setRelationshipDateDraft(parseDateOnly(room.relationship_start_date));
    setRelationshipSaveError(null);
    setIsEditingRelationship(true);
  }, [room]);

  const cancelRelationshipEdit = useCallback(() => {
    setRelationshipDateDraft(parseDateOnly(room?.relationship_start_date));
    setShowRelationshipPicker(false);
    setRelationshipSaveError(null);
    setIsEditingRelationship(false);
  }, [room?.relationship_start_date]);

  const saveRelationshipDate = useCallback(async () => {
    if (!room || !userId || relationshipSaveInFlightRef.current) return;
    if (!relationshipDateDraft) {
      setRelationshipSaveError('Escolha a data em que o relacionamento começou.');
      return;
    }

    const nextDate = serializeDateOnly(relationshipDateDraft);
    if (nextDate === normalizedDateValue(room.relationship_start_date)) {
      setIsEditingRelationship(false);
      return;
    }

    relationshipSaveInFlightRef.current = true;
    setIsSavingRelationship(true);
    setRelationshipSaveError(null);
    try {
      const updatedRoom = await updateRelationshipStartDate(room.room_id, userId, nextDate);
      if (!mountedRef.current) return;
      setRoom(updatedRoom);
      setResolvedPostAuthRoom(userId, updatedRoom);
      setIsEditingRelationship(false);
      Alert.alert('Relacionamento atualizado', 'A data de início de vocês foi salva.');
    } catch {
      if (!mountedRef.current) return;
      setRelationshipSaveError('Não foi possível salvar a data do relacionamento.');
    } finally {
      relationshipSaveInFlightRef.current = false;
      if (mountedRef.current) setIsSavingRelationship(false);
    }
  }, [relationshipDateDraft, room, userId]);

  const copyPairingCode = useCallback(async () => {
    if (!room?.room_id) return;
    try {
      await Clipboard.setStringAsync(room.room_id);
      Alert.alert('Código de conexão copiado', 'Compartilhe-o em particular com seu amor.');
    } catch {
      Alert.alert(
        'Não foi possível copiar o código de conexão',
        'Tente novamente.',
      );
    }
  }, [room?.room_id]);

  const leaveSharedRoom = useCallback(async () => {
    if (!userId || !room || leaveRoomInFlightRef.current) return;

    leaveRoomInFlightRef.current = true;
    setIsLeavingRoom(true);

    const finishLeaving = () => {
      leaveRoomInFlightRef.current = false;
      if (mountedRef.current) setIsLeavingRoom(false);
    };

    try {
      const latestRoom = await fetchRoom({ user_id: userId });
      const members = [latestRoom.user_1, latestRoom.user_2].filter(Boolean);
      const isLastMember = members.length === 1 && members[0] === userId;
      let mutationStarted = false;

      Alert.alert(
        isLastMember ? 'Sair e excluir o espaço compartilhado?' : 'Sair do espaço compartilhado?',
        isLastMember
          ? 'Você é a única pessoa neste espaço. Ao sair, ele será excluído.'
          : 'Você precisará se conectar novamente para voltar a este espaço.',
        [
          { text: 'Cancelar', style: 'cancel', onPress: finishLeaving },
          {
            text: 'Sair',
            style: 'destructive',
            onPress: () => {
              mutationStarted = true;
              const leaveRequest = isLastMember
                ? deleteRoom({ room_id: latestRoom.room_id })
                : updateRoom(latestRoom.room_id, userId);

              void leaveRequest
                .then(() => {
                  if (!mountedRef.current) return;
                  setRoom(null);
                  setPartner(null);
                  router.replace('/(onboard)/join-room');
                })
                .catch((error) => {
                  if (mountedRef.current) {
                    Alert.alert(
                      'Não foi possível sair do espaço',
                      'Tente novamente.',
                    );
                  }
                })
                .finally(() => {
                  finishLeaving();
                });
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            if (!mutationStarted) finishLeaving();
          },
        },
      );
    } catch {
      finishLeaving();
      Alert.alert(
        'Não foi possível verificar o espaço compartilhado',
        'Tente novamente.',
      );
    }
  }, [room, router, userId]);

  const handleSignOut = useCallback(async () => {
    if (signOutInFlightRef.current) return;
    signOutInFlightRef.current = true;
    setIsSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/signin');
    } catch {
      signOutInFlightRef.current = false;
      if (mountedRef.current) {
        Alert.alert(
          'Não foi possível sair da conta',
          'Tente novamente.',
        );
        setIsSigningOut(false);
      }
    }
  }, [router, signOut]);

  const refreshProfile = useCallback(async () => {
    if (!userId || refreshInFlightRef.current) return;

    refreshInFlightRef.current = true;
    setIsRefreshing(true);
    try {
      const [userResult, roomResult] = await Promise.allSettled([
        fetchUser(userId),
        fetchRoom({ user_id: userId }),
      ]);
      if (!mountedRef.current) return;

      if (userResult.status === 'fulfilled') {
        setUser(userResult.value);
        setUserLoadError(null);
      }

      if (roomResult.status === 'fulfilled') {
        const refreshedRoom = roomResult.value;
        setRoom(refreshedRoom);
        setResolvedPostAuthRoom(userId, refreshedRoom);
        const refreshedPartnerId = [refreshedRoom.user_1, refreshedRoom.user_2].find(
          (memberId): memberId is string => Boolean(memberId && memberId !== userId),
        );
        const refreshedPartner = refreshedPartnerId
          ? await fetchUserIfExists(refreshedPartnerId)
          : null;
        if (mountedRef.current) setPartner(refreshedPartner);
      }
    } catch {
      // Keep the currently displayed profile data if manual refresh fails.
    } finally {
      refreshInFlightRef.current = false;
      if (mountedRef.current) setIsRefreshing(false);
    }
  }, [userId]);

  if (!isLoaded || isUserLoading) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <ActivityIndicator color={accent.primary} size="large" />
        <Text style={styles.stateMessage}>Carregando seu perfil…</Text>
      </SafeAreaView>
    );
  }

  if (userLoadError || !user) {
    return (
      <SafeAreaView style={styles.stateScreen}>
        <View style={styles.stateIcon}>
          <Ionicons color="#8A4054" name="person-circle-outline" size={28} />
        </View>
        <Text style={styles.stateTitle}>Perfil indisponível</Text>
        <Text style={styles.stateMessage}>
          {userLoadError ?? 'Não foi possível carregar seu perfil.'}
        </Text>
        <PrimaryActionButton
          accessibilityLabel="Tentar carregar o perfil novamente"
          icon="refresh"
          label="Tentar novamente"
          onPress={() => setLoadAttempt((current) => current + 1)}
          style={styles.retryButton}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View pointerEvents="none" style={styles.backgroundOrbLarge} />
      <View pointerEvents="none" style={styles.backgroundOrbSmall} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={() => void refreshProfile()} />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.contentWidth}>
            <View style={styles.pageHeader}>
              <Text style={styles.eyebrow}>SEU ESPAÇO</Text>
              <Text style={styles.pageTitle}>Perfil</Text>
              <Text style={styles.pageSubtitle}>
                Seus dados pessoais e as informações do relacionamento de vocês.
              </Text>
            </View>

            <View style={styles.heroCard}>
              <View pointerEvents="none" style={styles.heroGlow} />
              <TouchableOpacity
                activeOpacity={isEditingPersonal ? 0.75 : 1}
                accessibilityLabel={
                  isEditingPersonal ? 'Alterar foto do perfil' : 'Foto de perfil atual'
                }
                accessibilityRole={isEditingPersonal ? 'button' : 'image'}
                disabled={!isEditingPersonal || isPickingPhoto || isSavingPersonal}
                onPress={() => void pickProfilePhoto()}
                style={styles.profilePhotoButton}
              >
                <ProfileAvatar name={user.username} uri={photoPreviewUri} />
                {isEditingPersonal ? (
                  <View style={[styles.photoEditBadge, { backgroundColor: accent.primary }]}>
                    {isPickingPhoto ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Ionicons color="#FFFFFF" name="camera" size={15} />
                    )}
                  </View>
                ) : null}
              </TouchableOpacity>
              <View style={styles.heroCopy}>
                <Text numberOfLines={1} style={styles.heroName}>
                  {user.username || 'Seu perfil'}
                </Text>
                <View style={styles.heroRelationshipRow}>
                  <Ionicons color="#A25D70" name="heart" size={14} />
                  <Text numberOfLines={1} style={styles.heroRelationshipText}>
                    {partner?.username
                      ? `Compartilhando o Love JT com ${partner.username}`
                      : isPaired
                      ? 'O espaço de vocês está conectado'
                      : room
                      ? 'Aguardando seu amor'
                      : 'Seu espaço pessoal no Love JT'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.sections}>
              <ProfileSection
                actionLabel={isEditingPersonal ? undefined : 'Editar'}
                icon="person-outline"
                onActionPress={beginPersonalEdit}
                title="Minhas informações"
              >
                {isEditingPersonal ? (
                  <View style={styles.form}>
                    <View>
                      <Text style={styles.fieldLabel}>Nome</Text>
                      <TextInput
                        autoCapitalize="words"
                        maxLength={80}
                        onChangeText={setNameDraft}
                        placeholder="Seu nome"
                        placeholderTextColor="#AA969C"
                        style={styles.textInput}
                        value={nameDraft}
                      />
                    </View>

                    <View>
                      <Text style={styles.fieldLabel}>Data de nascimento</Text>
                      <DateField
                        accessibilityLabel="Escolher data de nascimento"
                        emptyLabel="Escolha sua data de nascimento"
                        onPress={() => setShowBirthdayPicker(true)}
                        value={birthdayDraft}
                      />
                    </View>

                    <SecondaryButton
                      disabled={isPickingPhoto || isSavingPersonal}
                      icon="camera-outline"
                      label={newPhotoUri ? 'Foto selecionada' : 'Alterar foto do perfil'}
                      onPress={() => void pickProfilePhoto()}
                    />

                    {personalSaveError ? (
                      <Text style={styles.formError}>{personalSaveError}</Text>
                    ) : null}

                    <View style={styles.formActions}>
                      <SecondaryButton
                        disabled={isSavingPersonal}
                        label="Cancelar"
                        onPress={cancelPersonalEdit}
                        style={styles.formAction}
                      />
                      <PrimaryActionButton
                        accessibilityLabel="Salvar informações pessoais"
                        disabled={isPickingPhoto}
                        icon="checkmark"
                        label="Salvar"
                        loading={isSavingPersonal}
                        loadingLabel="Salvando…"
                        onPress={() => void savePersonalInformation()}
                        style={styles.formAction}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.infoList}>
                    <InfoRow
                      icon="person-outline"
                      label="Nome"
                      value={user.username || 'Não informado'}
                    />
                    <InfoRow
                      icon="gift-outline"
                      label="Data de nascimento"
                      value={formatDate(user.birthdate)}
                    />
                    {user.email?.trim() ? (
                      <InfoRow icon="mail-outline" label="E-mail" value={user.email.trim()} />
                    ) : null}
                  </View>
                )}
              </ProfileSection>

              <ProfileSection
                actionLabel={room && !isEditingRelationship ? 'Editar' : undefined}
                icon="heart-outline"
                onActionPress={beginRelationshipEdit}
                title="Nosso relacionamento"
              >
                {roomStatus === 'loading' && !room ? (
                  <View style={styles.inlineState}>
                    <ActivityIndicator color="#8A4054" size="small" />
                    <Text style={styles.inlineStateText}>Carregando o relacionamento de vocês…</Text>
                  </View>
                ) : roomResolutionError && !room ? (
                  <View style={styles.inlineError}>
                    <Ionicons color="#8A4054" name="cloud-offline-outline" size={19} />
                    <Text style={styles.inlineErrorText}>
                      Não foi possível carregar o relacionamento de vocês.
                    </Text>
                  </View>
                ) : !room ? (
                  <View style={styles.inlineState}>
                    <Ionicons color="#9B6574" name="link-outline" size={20} />
                    <Text style={styles.inlineStateText}>
                      Conecte-se com seu amor para compartilhar a data do relacionamento.
                    </Text>
                  </View>
                ) : isEditingRelationship ? (
                  <View style={styles.form}>
                    <Text style={styles.relationshipHelp}>
                      Esta data é compartilhada com seu amor e calcula o tempo juntos na tela
                      inicial.
                    </Text>
                    <DateField
                      accessibilityLabel="Escolher data de início do relacionamento"
                      emptyLabel="Escolha a data em que tudo começou"
                      onPress={() => setShowRelationshipPicker(true)}
                      value={relationshipDateDraft}
                    />
                    {relationshipSaveError ? (
                      <Text style={styles.formError}>{relationshipSaveError}</Text>
                    ) : null}
                    <View style={styles.formActions}>
                      <SecondaryButton
                        disabled={isSavingRelationship}
                        label="Cancelar"
                        onPress={cancelRelationshipEdit}
                        style={styles.formAction}
                      />
                      <PrimaryActionButton
                        accessibilityLabel="Salvar data de início do relacionamento"
                        icon="heart"
                        label="Salvar data"
                        loading={isSavingRelationship}
                        loadingLabel="Salvando…"
                        onPress={() => void saveRelationshipDate()}
                        style={styles.formAction}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.relationshipSummary}>
                    <Text style={styles.relationshipLabel}>Juntos desde</Text>
                    <Text style={[styles.relationshipDate, { color: accent.primary }]}>
                      {relationshipDateLabel}
                    </Text>
                    <Text style={styles.relationshipCaption}>Uma data compartilhada pelos dois.</Text>
                  </View>
                )}
              </ProfileSection>

              <ProfileSection icon="people-outline" title="Informações do casal">
                <View style={styles.coupleStatusRow}>
                  <View style={[styles.statusDot, isPaired && styles.statusDotPaired]} />
                  <View style={styles.coupleStatusCopy}>
                    <Text style={styles.coupleStatusTitle}>
                      {isPaired ? 'Conectados' : room ? 'Aguardando seu amor' : 'Não conectados'}
                    </Text>
                    <Text style={styles.coupleStatusDescription}>
                      {isPaired
                        ? 'O espaço particular de vocês está conectado.'
                        : room
                        ? 'O espaço compartilhado está pronto para seu amor entrar.'
                        : 'Conecte-se com seu amor para liberar os detalhes compartilhados.'}
                    </Text>
                  </View>
                </View>

                {partner ? (
                  <View style={styles.partnerRow}>
                    <ProfileAvatar name={partner.username} size={48} uri={partner.photo_url} />
                    <View style={styles.partnerCopy}>
                      <Text style={styles.infoLabel}>Seu amor</Text>
                      <Text numberOfLines={1} style={styles.partnerName}>
                        {partner.username || 'Seu amor'}
                      </Text>
                    </View>
                    <Ionicons color={accent.primaryMuted} name="heart" size={19} />
                  </View>
                ) : null}

                {room ? (
                  <InfoRow
                    icon="calendar-outline"
                    label="Início do relacionamento"
                    value={relationshipDateLabel}
                  />
                ) : null}

                {room && !isPaired ? (
                  <SecondaryButton
                    icon="copy-outline"
                    label="Copiar código de conexão"
                    onPress={() => void copyPairingCode()}
                    style={styles.fullWidthButton}
                  />
                ) : null}
              </ProfileSection>

              <ProfileSection icon="color-palette-outline" title="Personalização">
                <Text style={styles.personalizationLabel}>Cor principal</Text>
                <Text style={styles.personalizationDescription}>
                  Escolha o destaque que mais combina com você.
                </Text>
                <View style={styles.accentOptions}>
                  {LOVE_JT_ACCENT_PRESETS.map((preset) => {
                    const selected = preset.id === presetId;
                    return (
                      <TouchableOpacity
                        activeOpacity={0.72}
                        accessibilityLabel={`Usar tema ${preset.label}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        key={preset.id}
                        onPress={() => setPreset(preset.id)}
                        style={styles.accentOption}
                      >
                        <View
                          style={[
                            styles.accentSelection,
                            selected && {
                              backgroundColor: preset.colors.primarySoft,
                              borderColor: preset.colors.primary,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.accentSwatch,
                              { backgroundColor: preset.colors.primary },
                            ]}
                          >
                            {selected ? (
                              <Ionicons
                                color={preset.colors.onPrimary}
                                name="checkmark"
                                size={17}
                              />
                            ) : null}
                          </View>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.accentLabel,
                            selected && { color: preset.colors.primary },
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ProfileSection>

              <ProfileSection icon="settings-outline" title="Conta">
                {user.created_at ? (
                  <InfoRow
                    icon="time-outline"
                    label="Membro desde"
                    value={new Date(user.created_at).toLocaleDateString('pt-BR', {
                      month: 'long',
                      year: 'numeric',
                    })}
                  />
                ) : null}

                <TouchableOpacity
                  activeOpacity={0.72}
                  accessibilityLabel="Sair da conta"
                  accessibilityRole="button"
                  disabled={isSigningOut}
                  onPress={() => void handleSignOut()}
                  style={[styles.accountAction, isSigningOut && styles.accountActionDisabled]}
                >
                  {isSigningOut ? (
                    <ActivityIndicator color={accent.primary} size="small" />
                  ) : (
                    <Ionicons color={accent.primary} name="log-out-outline" size={19} />
                  )}
                  <Text style={styles.accountActionText}>
                    {isSigningOut ? 'Saindo…' : 'Sair da conta'}
                  </Text>
                  <Ionicons color="#B2969E" name="chevron-forward" size={17} />
                </TouchableOpacity>

                {room ? (
                  <TouchableOpacity
                    activeOpacity={0.72}
                    accessibilityLabel="Sair do espaço compartilhado"
                    accessibilityRole="button"
                    disabled={isLeavingRoom}
                    onPress={() => void leaveSharedRoom()}
                    style={[styles.accountAction, isLeavingRoom && styles.accountActionDisabled]}
                  >
                    {isLeavingRoom ? (
                      <ActivityIndicator color="#A23F55" size="small" />
                    ) : (
                      <Ionicons color="#A23F55" name="unlink-outline" size={19} />
                    )}
                    <Text style={styles.destructiveActionText}>
                      {isLeavingRoom ? 'Saindo…' : 'Sair do espaço compartilhado'}
                    </Text>
                    <Ionicons color="#CAA0AA" name="chevron-forward" size={17} />
                  </TouchableOpacity>
                ) : null}
              </ProfileSection>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LoveDateTimePicker
        maximumDate={new Date()}
        mode="date"
        onCancel={() => setShowBirthdayPicker(false)}
        onConfirm={(date) => {
          setBirthdayDraft(date);
          setShowBirthdayPicker(false);
        }}
        title="Data de nascimento"
        value={birthdayDraft ?? DEFAULT_BIRTHDAY_PICKER_DATE}
        visible={showBirthdayPicker}
      />
      <LoveDateTimePicker
        maximumDate={new Date()}
        mode="date"
        onCancel={() => setShowRelationshipPicker(false)}
        onConfirm={(date) => {
          setRelationshipDateDraft(date);
          setShowRelationshipPicker(false);
        }}
        title="Início do relacionamento"
        value={relationshipDateDraft ?? new Date()}
        visible={showRelationshipPicker}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { backgroundColor: '#F7F3F1', flex: 1 },
  backgroundOrbLarge: {
    backgroundColor: 'rgba(222, 164, 178, 0.15)',
    borderRadius: 180,
    height: 360,
    position: 'absolute',
    right: -165,
    top: -135,
    width: 360,
  },
  backgroundOrbSmall: {
    backgroundColor: 'rgba(242, 218, 223, 0.28)',
    borderRadius: 100,
    height: 200,
    left: -125,
    position: 'absolute',
    top: 520,
    width: 200,
  },
  scrollContent: { paddingBottom: 138, paddingHorizontal: 18, paddingTop: 12 },
  contentWidth: { alignSelf: 'center', maxWidth: 680, width: '100%' },
  pageHeader: { marginBottom: 18, paddingHorizontal: 4 },
  eyebrow: {
    color: '#A06A78',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 9,
    letterSpacing: 1.7,
  },
  pageTitle: {
    color: '#302427',
    fontFamily: 'Poppins-Bold',
    fontSize: 29,
    letterSpacing: -0.5,
    marginTop: 1,
  },
  pageSubtitle: {
    color: '#8E7B80',
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    marginTop: 2,
  },
  heroCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 28,
    flexDirection: 'row',
    overflow: 'hidden',
    padding: 20,
  },
  heroGlow: {
    backgroundColor: 'rgba(222, 140, 161, 0.16)',
    borderRadius: 90,
    height: 180,
    position: 'absolute',
    right: -55,
    top: -92,
    width: 180,
  },
  profilePhotoButton: { flexShrink: 0 },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#F2DDE3',
    borderColor: '#FFFFFF',
    borderWidth: 3,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { height: '100%', width: '100%' },
  avatarInitials: { color: '#7A3148', fontFamily: 'Poppins-SemiBold', fontSize: 25 },
  smallAvatarInitials: { fontSize: 14 },
  photoEditBadge: {
    alignItems: 'center',
    borderColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 2,
    bottom: 0,
    height: 30,
    justifyContent: 'center',
    position: 'absolute',
    right: -1,
    width: 30,
  },
  heroCopy: { flex: 1, minWidth: 0, paddingLeft: 17 },
  heroName: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 20 },
  heroRelationshipRow: { alignItems: 'center', flexDirection: 'row', marginTop: 5 },
  heroRelationshipText: {
    color: '#8C7279',
    flex: 1,
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    marginLeft: 6,
  },
  sections: { gap: 14, marginTop: 16 },
  sectionCard: { backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 24, padding: 17 },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitleGroup: { alignItems: 'center', flex: 1, flexDirection: 'row' },
  sectionIcon: {
    alignItems: 'center',
    borderRadius: 11,
    height: 34,
    justifyContent: 'center',
    marginRight: 10,
    width: 34,
  },
  sectionTitle: { color: '#382D30', fontFamily: 'Poppins-SemiBold', fontSize: 16 },
  editButton: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  editButtonText: { color: '#7A3148', fontFamily: 'Poppins-SemiBold', fontSize: 10 },
  infoList: { gap: 4 },
  infoRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 2,
    paddingVertical: 7,
  },
  infoIcon: {
    alignItems: 'center',
    borderRadius: 14,
    height: 38,
    justifyContent: 'center',
    marginRight: 11,
    width: 38,
  },
  infoCopy: { flex: 1, minWidth: 0 },
  infoLabel: { color: '#9A858B', fontFamily: 'Poppins-Regular', fontSize: 9 },
  infoValue: { color: '#44363A', fontFamily: 'Poppins-Medium', fontSize: 13, marginTop: 1 },
  form: { gap: 13 },
  fieldLabel: {
    color: '#6B535A',
    fontFamily: 'Poppins-Medium',
    fontSize: 11,
    marginBottom: 6,
    paddingLeft: 3,
  },
  textInput: {
    backgroundColor: '#FAF6F5',
    borderColor: '#EBDDE0',
    borderRadius: 16,
    borderWidth: 1,
    color: '#382D30',
    fontFamily: 'Poppins-Regular',
    fontSize: 13,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dateField: {
    alignItems: 'center',
    backgroundColor: '#FAF6F5',
    borderColor: '#EBDDE0',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 48,
    paddingHorizontal: 14,
  },
  dateFieldText: {
    color: '#44363A',
    flex: 1,
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginHorizontal: 9,
  },
  dateFieldPlaceholder: { color: '#A28E94', fontFamily: 'Poppins-Regular' },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#F6EAED',
    borderColor: '#E9D3D9',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
  },
  secondaryButtonDisabled: { opacity: 0.55 },
  secondaryButtonText: { color: '#704252', fontFamily: 'Poppins-SemiBold', fontSize: 11 },
  formActions: { flexDirection: 'row', gap: 9, marginTop: 2 },
  formAction: { flex: 1 },
  formError: {
    backgroundColor: '#FCE8EB',
    borderRadius: 12,
    color: '#8A344A',
    fontFamily: 'Poppins-Medium',
    fontSize: 10,
    lineHeight: 16,
    padding: 10,
  },
  relationshipHelp: { color: '#826F74', fontFamily: 'Poppins-Regular', fontSize: 11, lineHeight: 18 },
  relationshipSummary: {
    backgroundColor: '#FBF5F5',
    borderRadius: 19,
    paddingHorizontal: 17,
    paddingVertical: 16,
  },
  relationshipLabel: { color: '#9B7C85', fontFamily: 'Poppins-Regular', fontSize: 10 },
  relationshipDate: { color: '#682A40', fontFamily: 'Poppins-SemiBold', fontSize: 19, marginTop: 2 },
  relationshipCaption: { color: '#9A858B', fontFamily: 'Poppins-Regular', fontSize: 10, marginTop: 3 },
  personalizationLabel: { color: '#4D3B40', fontFamily: 'Poppins-SemiBold', fontSize: 13 },
  personalizationDescription: {
    color: '#8D7A80',
    fontFamily: 'Poppins-Regular',
    fontSize: 10,
    marginTop: 2,
  },
  accentOptions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 15,
  },
  accentOption: { alignItems: 'center', flex: 1, minWidth: 0 },
  accentSelection: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 22,
    borderWidth: 2,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  accentSwatch: {
    alignItems: 'center',
    borderColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 2,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  accentLabel: {
    color: '#8F7C82',
    fontFamily: 'Poppins-Medium',
    fontSize: 8,
    marginTop: 4,
  },
  inlineState: {
    alignItems: 'center',
    backgroundColor: '#FBF6F5',
    borderRadius: 17,
    flexDirection: 'row',
    minHeight: 64,
    padding: 14,
  },
  inlineStateText: {
    color: '#806F73',
    flex: 1,
    fontFamily: 'Poppins-Regular',
    fontSize: 11,
    lineHeight: 17,
    marginLeft: 9,
  },
  inlineError: {
    alignItems: 'center',
    backgroundColor: '#FCEBED',
    borderRadius: 17,
    flexDirection: 'row',
    padding: 14,
  },
  inlineErrorText: {
    color: '#8A4054',
    flex: 1,
    fontFamily: 'Poppins-Medium',
    fontSize: 10,
    lineHeight: 16,
    marginLeft: 9,
  },
  coupleStatusRow: { alignItems: 'center', flexDirection: 'row', padding: 3 },
  statusDot: { backgroundColor: '#C8A6AF', borderRadius: 6, height: 12, marginRight: 12, width: 12 },
  statusDotPaired: { backgroundColor: '#8CA886' },
  coupleStatusCopy: { flex: 1 },
  coupleStatusTitle: { color: '#44363A', fontFamily: 'Poppins-SemiBold', fontSize: 13 },
  coupleStatusDescription: {
    color: '#8D7A80',
    fontFamily: 'Poppins-Regular',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 2,
  },
  partnerRow: {
    alignItems: 'center',
    backgroundColor: '#FBF5F6',
    borderRadius: 18,
    flexDirection: 'row',
    marginTop: 13,
    padding: 11,
  },
  partnerCopy: { flex: 1, minWidth: 0, paddingHorizontal: 11 },
  partnerName: { color: '#44363A', fontFamily: 'Poppins-SemiBold', fontSize: 13, marginTop: 1 },
  fullWidthButton: { marginTop: 9, width: '100%' },
  accountAction: {
    alignItems: 'center',
    borderColor: '#EEE1E3',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 8,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  accountActionDisabled: { opacity: 0.58 },
  accountActionText: {
    color: '#5D414B',
    flex: 1,
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginLeft: 10,
  },
  destructiveActionText: {
    color: '#A23F55',
    flex: 1,
    fontFamily: 'Poppins-Medium',
    fontSize: 12,
    marginLeft: 10,
  },
  stateScreen: {
    alignItems: 'center',
    backgroundColor: '#F7F3F1',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  stateIcon: {
    alignItems: 'center',
    backgroundColor: '#F4E2E7',
    borderRadius: 24,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  stateTitle: { color: '#442E35', fontFamily: 'Poppins-SemiBold', fontSize: 18, marginTop: 14 },
  stateMessage: {
    color: '#806F73',
    fontFamily: 'Poppins-Regular',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 8,
    textAlign: 'center',
  },
  retryButton: { marginTop: 18, minWidth: 148 },
});
