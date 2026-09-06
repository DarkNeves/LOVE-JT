import React, { useEffect, useRef } from 'react';
import {
  GestureResponderEvent,
  Image,
  ImageLoadEventData,
  LayoutChangeEvent,
  Modal,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

interface MemoryPhotoViewerProps {
  onClose: () => void;
  uri: string | null;
  visible: boolean;
}

const MAX_SCALE = 4;
const RESET_SPRING = { damping: 24, mass: 0.62, stiffness: 240 };

function clampValue(value: number, minimum: number, maximum: number) {
  'worklet';
  return Math.min(Math.max(value, minimum), maximum);
}

export function MemoryPhotoViewer({ onClose, uri, visible }: MemoryPhotoViewerProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translationX = useSharedValue(0);
  const translationY = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const stageWidth = useSharedValue(0);
  const stageHeight = useSharedValue(0);
  const contentWidth = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const geometry = useRef({ imageHeight: 0, imageWidth: 0, stageHeight: 0, stageWidth: 0 });

  const resetTransform = () => {
    scale.value = 1;
    savedScale.value = 1;
    translationX.value = 0;
    translationY.value = 0;
    panStartX.value = 0;
    panStartY.value = 0;
  };

  const handleClose = () => {
    resetTransform();
    onClose();
  };

  const syncContainedImageSize = () => {
    const next = geometry.current;
    if (!next.stageWidth || !next.stageHeight || !next.imageWidth || !next.imageHeight) return;

    const imageRatio = next.imageWidth / next.imageHeight;
    const stageRatio = next.stageWidth / next.stageHeight;
    if (imageRatio > stageRatio) {
      contentWidth.value = next.stageWidth;
      contentHeight.value = next.stageWidth / imageRatio;
    } else {
      contentHeight.value = next.stageHeight;
      contentWidth.value = next.stageHeight * imageRatio;
    }
  };

  useEffect(() => {
    geometry.current.imageHeight = 0;
    geometry.current.imageWidth = 0;
    contentHeight.value = 0;
    contentWidth.value = 0;
    resetTransform();
  }, [uri, visible]);

  const constrainTranslations = (nextScale: number) => {
    'worklet';
    const maxX = Math.max(0, (contentWidth.value * nextScale - stageWidth.value) / 2);
    const maxY = Math.max(0, (contentHeight.value * nextScale - stageHeight.value) / 2);
    translationX.value = clampValue(translationX.value, -maxX, maxX);
    translationY.value = clampValue(translationY.value, -maxY, maxY);
  };

  const pinchGesture = Gesture.Pinch()
    .onStart(() => {
      savedScale.value = scale.value;
    })
    .onUpdate((event) => {
      const nextScale = clampValue(savedScale.value * event.scale, 1, MAX_SCALE);
      scale.value = nextScale;
      constrainTranslations(nextScale);
    })
    .onEnd(() => {
      if (scale.value <= 1.01) {
        scale.value = withSpring(1, RESET_SPRING);
        savedScale.value = 1;
        translationX.value = withSpring(0, RESET_SPRING);
        translationY.value = withSpring(0, RESET_SPRING);
        return;
      }

      savedScale.value = scale.value;
      const maxX = Math.max(0, (contentWidth.value * scale.value - stageWidth.value) / 2);
      const maxY = Math.max(0, (contentHeight.value * scale.value - stageHeight.value) / 2);
      translationX.value = withSpring(
        clampValue(translationX.value, -maxX, maxX),
        RESET_SPRING,
      );
      translationY.value = withSpring(
        clampValue(translationY.value, -maxY, maxY),
        RESET_SPRING,
      );
    });

  const panGesture = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      panStartX.value = translationX.value;
      panStartY.value = translationY.value;
    })
    .onUpdate((event) => {
      if (scale.value <= 1.01) return;
      const maxX = Math.max(0, (contentWidth.value * scale.value - stageWidth.value) / 2);
      const maxY = Math.max(0, (contentHeight.value * scale.value - stageHeight.value) / 2);
      translationX.value = clampValue(panStartX.value + event.translationX, -maxX, maxX);
      translationY.value = clampValue(panStartY.value + event.translationY, -maxY, maxY);
    });

  const composedGesture = Gesture.Simultaneous(pinchGesture, panGesture);
  const photoStyle = useAnimatedStyle(() => ({
    height: contentHeight.value || stageHeight.value,
    transform: [
      { translateX: translationX.value },
      { translateY: translationY.value },
      { scale: scale.value },
    ],
    width: contentWidth.value || stageWidth.value,
  }));

  const handleStageLayout = (event: LayoutChangeEvent) => {
    const { height, width } = event.nativeEvent.layout;
    geometry.current.stageHeight = height;
    geometry.current.stageWidth = width;
    stageHeight.value = height;
    stageWidth.value = width;
    syncContainedImageSize();
  };

  const handleImageLoad = (event: NativeSyntheticEvent<ImageLoadEventData>) => {
    geometry.current.imageHeight = event.nativeEvent.source.height;
    geometry.current.imageWidth = event.nativeEvent.source.width;
    syncContainedImageSize();
  };

  const stopPropagation = (event: GestureResponderEvent) => event.stopPropagation();

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={handleClose}
      statusBarTranslucent
      transparent
      visible={visible && Boolean(uri)}
    >
      <GestureHandlerRootView style={styles.backdrop}>
        {uri ? (
          <>
            <Image blurRadius={1} resizeMode="cover" source={{ uri }} style={styles.backgroundPhoto} />
            <BlurView
              blurReductionFactor={2}
              experimentalBlurMethod="dimezisBlurView"
              intensity={88}
              tint="dark"
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.backgroundVeil} />
          </>
        ) : null}

        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safeArea}>
          <Pressable
            accessibilityLabel="Fechar foto"
            onPress={handleClose}
            style={styles.dismissArea}
          >
            <View style={styles.topBar}>
              <View>
                <Text style={styles.eyebrow}>MEMÓRIA DE VOCÊS</Text>
                <Text style={styles.title}>Foto</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.72}
                accessibilityLabel="Fechar foto ampliada"
                accessibilityRole="button"
                onPress={handleClose}
                style={styles.closeButton}
              >
                <Ionicons color="#FFFFFF" name="close" size={22} />
              </TouchableOpacity>
            </View>

            <View onLayout={handleStageLayout} style={styles.photoStage}>
              <GestureDetector gesture={composedGesture}>
                <Animated.View style={[styles.photoFrame, photoStyle]}>
                  <Pressable onPress={stopPropagation} style={styles.photoSurface}>
                    {uri ? (
                      <Image
                        onLoad={handleImageLoad}
                        resizeMode="contain"
                        source={{ uri }}
                        style={styles.photo}
                      />
                    ) : null}
                  </Pressable>
                </Animated.View>
              </GestureDetector>
            </View>
            <Text style={styles.hint}>Use dois dedos para ampliar · toque fora para fechar</Text>
          </Pressable>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#2A2024', flex: 1 },
  backgroundPhoto: {
    ...StyleSheet.absoluteFillObject,
    transform: [{ scale: 1.12 }],
  },
  backgroundVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(27, 17, 21, 0.34)',
  },
  safeArea: { flex: 1 },
  dismissArea: { flex: 1 },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  eyebrow: {
    color: 'rgba(255,255,255,0.68)',
    fontFamily: 'Poppins-SemiBold',
    fontSize: 8,
    letterSpacing: 1.5,
  },
  title: { color: '#FFFFFF', fontFamily: 'Poppins-SemiBold', fontSize: 18, marginTop: 1 },
  closeButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.24)',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  photoStage: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    overflow: 'hidden',
    marginHorizontal: 10,
    marginVertical: 20,
  },
  photoFrame: { justifyContent: 'center', maxHeight: '100%', maxWidth: '100%' },
  photoSurface: { flex: 1 },
  photo: { height: '100%', width: '100%' },
  hint: {
    color: 'rgba(255,255,255,0.66)',
    fontFamily: 'Poppins-Regular',
    fontSize: 10,
    paddingBottom: 12,
    textAlign: 'center',
  },
});
