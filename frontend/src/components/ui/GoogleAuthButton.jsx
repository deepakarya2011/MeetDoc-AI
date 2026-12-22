import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export function GoogleAuthButton({ onSuccess, disabled = false }) {
  const buttonRef = useRef(null);
  const { googleLogin } = useAuth();
  const { toast } = useToast();

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !buttonRef.current) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          try {
            const user = await googleLogin(response.credential);
            toast({ title: `Welcome, ${user.name}`, variant: 'success' });
            onSuccess?.(user);
          } catch (err) {
            toast({
              title: 'Google sign-in failed',
              description: err.message,
              variant: 'error',
            });
          }
        },
      });
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: buttonRef.current.offsetWidth || 340,
        text: 'continue_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
  }, [googleLogin, onSuccess, toast]);

  if (GOOGLE_CLIENT_ID) {
    return <div ref={buttonRef} className="w-full flex justify-center min-h-[42px]" />;
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() =>
        toast({
          title: 'Google OAuth not configured',
          description: 'Set VITE_GOOGLE_CLIENT_ID in frontend/.env and GOOGLE_CLIENT_ID in backend/.env to enable Google Sign-In.',
          variant: 'info',
        })
      }
      className="btn-secondary w-full justify-center py-2.5"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
        />
      </svg>
      Continue with Google
    </button>
  );
}
