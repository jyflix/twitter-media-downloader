/**
 * How the post card and the downloads list move to a new layout, as when the text expands or a row leaves. With Reduce
 * Motion the app's `ReducedMotionConfig` makes it instant.
 */
import { LinearTransition } from 'react-native-reanimated';

import { motion } from '@/theme';

export const reflow = LinearTransition.springify()
  .stiffness(motion.spring.smooth.stiffness)
  .damping(motion.spring.smooth.damping)
  .mass(motion.spring.smooth.mass);
