import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../ui/BrandLogo';

export function ProtectedRoute({
  children,
  allowIncompleteProfile = false,
  allowGuest = false,
}) {
  const { user, loading, isAuthenticated, isGuest } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian-950 bg-subtle-grid flex flex-col items-center justify-center gap-4">
        <BrandLogo />
        <div className="h-1 w-32 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-electric-500 to-violetx-500" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Block guests from registered-user-only pages (dashboard, history, AI assistant, settings)
  if (isGuest && !allowGuest) {
    return <Navigate to="/guest" state={{ blockedFrom: location.pathname }} replace />;
  }

  if (
    !isGuest &&
    !allowIncompleteProfile &&
    user &&
    !user.profileCompleted &&
    location.pathname !== '/setup-profile'
  ) {
    return <Navigate to="/setup-profile" replace />;
  }

  return children;
}
