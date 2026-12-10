/**
 * Top-level KI-Coach (`/coach`) — der Chat.
 *
 * Die frühere Plan-Ansicht (`/coach?plans=1`) ist stillgelegt: Wochenplan steht
 * unter `/plan`, der Planstand als Karte über dem Chat. Alte Deep-Links landen
 * auf dem Chat statt auf einer zweiten, anders aussehenden Seite.
 */

import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CoachChatPage from '@/src/components/coach/CoachChatPage';

export default function CoachHubPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const zeigePlaene = params.get('plans') === '1';

  useEffect(() => {
    if (zeigePlaene) navigate('/plan', { replace: true });
  }, [zeigePlaene, navigate]);

  if (zeigePlaene) return null;
  return <CoachChatPage />;
}
