import React, { useRef } from 'react';
import {
  Animated,
  GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLoveTheme } from '@/theme/LoveThemeProvider';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface TabButtonProps extends BottomTabBarButtonProps {
  emphasized?: boolean;
}

function TabButton({
  accessibilityLabel,
  accessibilityState,
  children,
  emphasized = false,
  onLongPress,
  onPress,
  style,
  testID,
}: TabButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      damping: 18,
      mass: 0.45,
      stiffness: 280,
      toValue,
      useNativeDriver: true,
    }).start();
  };

  const handlePressIn = () => animateTo(0.92);
  const handlePressOut = () => animateTo(1);

  return (
    <AnimatedPressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      onLongPress={onLongPress}
      onPress={onPress as ((event: GestureResponderEvent) => void) | undefined}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, { transform: [{ scale }] }]}
      testID={testID}
    >
      {children}
    </AnimatedPressable>
  );
}

interface TabIconProps {
  color: string;
  focused: boolean;
  name: React.ComponentProps<typeof Ionicons>['name'];
  emphasized?: boolean;
}

function TabIcon({ color, focused, name, emphasized = false }: TabIconProps) {
  const { accent } = useLoveTheme();
  if (emphasized) {
    return (
      <View
        style={[
          styles.addIcon,
          { backgroundColor: focused ? accent.primaryPressed : accent.primary, shadowColor: accent.primary },
        ]}
      >
        <Ionicons name={name} size={25} color="#FFFFFF" />
      </View>
    );
  }

  return (
    <View style={[styles.iconContainer, focused && { backgroundColor: accent.primarySoft }]}>
      <Ionicons name={name} size={21} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const { accent } = useLoveTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const bottomOffset = Math.max(insets.bottom, 12);
  const horizontalInset = Math.max(
    25,
    insets.left + 16,
    insets.right + 16,
    (windowWidth - 520) / 2,
  );

  return (
    <Tabs
      screenOptions={{
        animation: 'none',
        headerShown: false,
        sceneStyle: styles.scene,
        tabBarActiveTintColor: accent.selected,
        tabBarInactiveTintColor: '#9B8D91',
        tabBarLabelStyle: styles.label,
        tabBarShowLabel: true,
        tabBarItemStyle: styles.item,
        tabBarStyle: [
          styles.tabBar,
          { bottom: bottomOffset, end: horizontalInset, start: horizontalInset },
        ],
        tabBarBackground: () => (
          <View pointerEvents="none" style={styles.glassShadow}>
            <View style={styles.glassClip}>
              {Platform.OS === 'android' ? (
                <View style={[styles.navbarBlur, styles.androidGlassSurface]} />
              ) : (
                <BlurView intensity={70} style={styles.navbarBlur} tint="light" />
              )}
              <View style={styles.glassTint} />
            </View>
          </View>
        ),
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Início',
          tabBarButton: (props) => <TabButton {...props} />,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon color={color} focused={focused} name={focused ? 'home' : 'home-outline'} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          popToTopOnBlur: true,
          title: 'Memórias',
          tabBarButton: (props) => <TabButton {...props} />,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon color={color} focused={focused} name={focused ? 'images' : 'images-outline'} />
          ),
        }}
      />
      <Tabs.Screen
        name="add"
        options={{
          title: 'Adicionar',
          tabBarButton: (props) => <TabButton {...props} emphasized />,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon color={color} focused={focused} name="add" emphasized />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Agenda',
          tabBarButton: (props) => <TabButton {...props} />,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              color={color}
              focused={focused}
              name={focused ? 'calendar' : 'calendar-outline'}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
          tabBarButton: (props) => <TabButton {...props} />,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon color={color} focused={focused} name={focused ? 'person' : 'person-outline'} />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="note"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  scene: {
    backgroundColor: '#F7F3F1',
  },
  tabBar: {
    backgroundColor: 'transparent',
    borderRadius: 28,
    borderTopWidth: 0,
    height: 72,
    paddingBottom: 7,
    paddingHorizontal: 5,
    paddingTop: 7,
    position: 'absolute',
  },
  glassShadow: {
    backgroundColor: 'transparent',
    borderRadius: 28,
    elevation: 12,
    flex: 1,
    shadowColor: '#42252D',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 22,
  },
  item: {
    borderRadius: 20,
  },
  glassClip: {
    backgroundColor: 'transparent',
    borderRadius: 28,
    flex: 1,
    overflow: 'hidden',
  },
  navbarBlur: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    overflow: 'hidden',
  },
  androidGlassSurface: {
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  glassTint: {
    backgroundColor: 'rgba(255, 244, 247, 0.08)',
    flex: 1,
  },
  label: {
    fontFamily: 'Poppins-Medium',
    fontSize: 9,
    marginTop: 1,
  },
  iconContainer: {
    alignItems: 'center',
    borderRadius: 14,
    height: 29,
    justifyContent: 'center',
    width: 38,
  },
  addIcon: {
    alignItems: 'center',
    borderColor: '#FFF9F7',
    borderRadius: 24,
    borderWidth: 3,
    height: 48,
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    transform: [{ translateY: -10 }],
    width: 48,
  },
});
