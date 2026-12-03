import { useRouter } from 'expo-router';

import { PlaceholderScreen } from '../components/PlaceholderScreen';

export default function InviteScreen() {
  const router = useRouter();

  // Go back to wherever we came from. If there's nothing to go back to
  // (e.g. the page was refreshed in a browser), go Home instead.
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <PlaceholderScreen
      title="bring them in."
      note="Suite code, QR and a share link go here. The more the merrier (within fire code)."
      onClose={close}
    />
  );
}
