import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const GIS_SCRIPT_SELECTOR = 'script[data-google-identity-services]';

let gisScriptPromise = null;
let initializedClientId = null;
let activeHandlerEntry = null;

function dispatchGoogleCredential(response) {
  const credential = response?.credential;
  if (!credential) return;
  activeHandlerEntry?.handler?.(credential);
}

function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(GIS_SCRIPT_SELECTOR);
    const script = existing || document.createElement('script');

    const cleanupListeners = () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };

    const handleLoad = () => {
      cleanupListeners();
      resolve();
    };

    const handleError = (event) => {
      cleanupListeners();
      if (!existing && script.parentNode) {
        script.parentNode.removeChild(script);
      }
      reject(new Error(event?.message || 'Failed to load Google Identity Services script.'));
    };

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });

    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentityServices = 'true';
      document.head.appendChild(script);
    }
  }).catch((error) => {
    gisScriptPromise = null;
    throw error;
  });

  return gisScriptPromise;
}

export function GoogleAuthButton({ onSuccess, disabled = false }) {
  const buttonRef = useRef(null);
  const { googleLogin } = useAuth();
  const { toast } = useToast();

  // Keep latest callbacks in refs to prevent re-running GIS initialization or stale closures
  const onSuccessRef = useRef(onSuccess);
  const googleLoginRef = useRef(googleLogin);
  const toastRef = useRef(toast);

  onSuccessRef.current = onSuccess;
  googleLoginRef.current = googleLogin;
  toastRef.current = toast;

  useEffect(() => {
    const container = buttonRef.current;
    if (!GOOGLE_CLIENT_ID || !container) return;

    let mounted = true;
    const handlerEntry = {
      id: Symbol('gis-handler'),
      handler: async (credential) => {
        if (!mounted) return;
        try {
          const user = await googleLoginRef.current(credential);
          if (!mounted) return;
          toastRef.current({ title: `Welcome, ${user.name}`, variant: 'success' });
          onSuccessRef.current?.(user);
        } catch (err) {
          if (!mounted) return;
          toastRef.current({
            title: 'Google sign-in failed',
            description: err.message,
            variant: 'error',
          });
        }
      },
    };

    activeHandlerEntry = handlerEntry;

    loadGoogleIdentityServices()
      .then(() => {
        if (!mounted || !window.google?.accounts?.id) return;
        if (initializedClientId !== GOOGLE_CLIENT_ID) {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: dispatchGoogleCredential,
          });
          initializedClientId = GOOGLE_CLIENT_ID;
        }
        // Clear container before rendering to avoid duplicate buttons across StrictMode remounts
        container.innerHTML = '';
        window.google.accounts.id.renderButton(container, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          width: container.offsetWidth || 340,
          text: 'continue_with',
        });
      })
      .catch(() => {
        if (mounted) {
          toastRef.current({
            title: 'Google sign-in unavailable',
            description: 'Could not load Google Sign-In script. Please try email or guest login.',
            variant: 'error',
          });
        }
      });

    return () => {
      mounted = false;
      // Only clear active handler if this mounted instance owns it
      if (activeHandlerEntry?.id === handlerEntry.id) {
        activeHandlerEntry = null;
      }
      if (container) {
        container.innerHTML = '';
      }
    };
  }, []);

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
