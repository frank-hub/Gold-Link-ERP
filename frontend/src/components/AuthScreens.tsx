import React, { useState } from 'react';
import { ForgotPasswordView } from './ForgotPasswordView';
import { LoginView } from './LoginView';
import { SetPasswordView } from './SetPasswordView';

const RESET_PATH = '/reset-password';

function readResetLink(): { uid: string; token: string } | null {
  const params = new URLSearchParams(window.location.search);
  const uid = params.get('uid');
  const token = params.get('token');
  const onResetPath = window.location.pathname.replace(/\/+$/, '') === RESET_PATH;
  return onResetPath && uid && token ? { uid, token } : null;
}

/** True while the browser is on an emailed set/reset-password link. */
export function isResetLink(): boolean {
  return readResetLink() !== null;
}

type Screen = 'login' | 'forgot' | 'reset';

/** Everything a signed-out visitor can see: sign in, forgot password, and the emailed set-password link. */
export const AuthScreens: React.FC = () => {
  const [resetLink] = useState(readResetLink);
  const [screen, setScreen] = useState<Screen>(resetLink ? 'reset' : 'login');
  const [notice, setNotice] = useState<string | null>(null);

  if (screen === 'reset' && resetLink) {
    return (
      <SetPasswordView
        uid={resetLink.uid}
        token={resetLink.token}
        onDone={() => {
          window.history.replaceState(null, '', '/'); // drop the one-time token from the address bar
          setNotice('Password updated. Sign in with your new password.');
          setScreen('login');
        }}
      />
    );
  }
  if (screen === 'forgot') {
    return <ForgotPasswordView onBack={() => setScreen('login')} />;
  }
  return <LoginView notice={notice} onForgotPassword={() => setScreen('forgot')} />;
};
