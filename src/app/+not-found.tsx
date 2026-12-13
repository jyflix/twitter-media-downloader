import { Redirect } from 'expo-router';

/** Unknown links (an old app version's, a typo) open the Save screen instead of a dead end. */
export default function NotFound() {
  return <Redirect href="/" />;
}
