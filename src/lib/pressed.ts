// "This one is picked", for buttons that switch on and off (a face, an idea, a day):
//
//   <PressableScale accessibilityRole="button" {...pressed(isPicked)}>
//
// Phones say "selected". Browsers need aria-pressed, which React Native's types don't know. (They
// have to be buttons: react-native-web only lets the space bar press a button, not a checkbox.)

import { IS_WEB } from './webMotion';

export const pressed = (on: boolean, disabled = false): object =>
  IS_WEB ? { 'aria-pressed': on, 'aria-disabled': disabled } : { accessibilityState: { selected: on, disabled } };
