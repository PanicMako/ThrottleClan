import React from 'react';
import { Text as RNText, TextProps, StyleSheet } from 'react-native';

interface CustomTextProps extends TextProps {
  weight?: 'regular' | 'semibold' | 'bold' | 'extrabold';
}

export default function CustomText(props: CustomTextProps) {
  const { style, weight = 'regular', ...rest } = props;
  
  let fontFamily = 'OpenSans_400Regular';
  if (weight === 'semibold') fontFamily = 'OpenSans_600SemiBold';
  if (weight === 'bold') fontFamily = 'OpenSans_700Bold';
  if (weight === 'extrabold') fontFamily = 'OpenSans_800ExtraBold';

  return <RNText style={[{ fontFamily }, style]} {...rest} />;
}
