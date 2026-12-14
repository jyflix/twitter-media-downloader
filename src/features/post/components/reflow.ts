/**
 * The layout reflow of the PostCard family (docs/DESIGN.md 4.2): `LinearTransition` with `spring.smooth`, for the
 * hero's height and the text expanding. With Reduce Motion the root `ReducedMotionConfig` makes it instant (4.5).
 */
import { LinearTransition } from 'react-native-reanimated';

import { motion } from '@/theme';

export const reflow = LinearTransition.springify()
  .stiffness(motion.spring.smooth.stiffness)
  .damping(motion.spring.smooth.damping)
  .mass(motion.spring.smooth.mass);
