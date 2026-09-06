import { useEffect, useState } from 'react';
import * as Font from 'expo-font';

const useFont = () => {
  const [fontsLoaded, setFontsLoaded] = useState(false);

  useEffect(() => {
    let isActive = true;

    async function loadFonts() {
      try {
        await Font.loadAsync({
          'Poppins-Regular': require('../assets/fonts/Poppins-Regular.ttf'),
          'Poppins-Bold': require('../assets/fonts/Poppins-Bold.ttf'),
          'Poppins-Medium': require('../assets/fonts/Poppins-Medium.ttf'),
          'Poppins-Light': require('../assets/fonts/Poppins-Light.ttf'),
          PixelifySans: require('../assets/fonts/PixelifySans.ttf'),
          'Poppins-SemiBold': require('../assets/fonts/Poppins-SemiBold.ttf'),
          PressStart2P: require('../assets/fonts/PressStart2P-Regular.ttf'),
        });
      } catch (error) {
        console.error('Unable to load Love JT fonts:', error);
      } finally {
        if (isActive) setFontsLoaded(true);
      }
    }

    void loadFonts();
    return () => {
      isActive = false;
    };
  }, []);

  return fontsLoaded;
};

export default useFont;
