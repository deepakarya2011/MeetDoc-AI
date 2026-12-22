import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Video,
  MessageSquareText,
  Sparkles,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { BrandLogo } from '../ui/BrandLogo';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/meetings', label: 'Meetings', icon: Video },
  { to: '/history', label: 'History', icon: MessageSquareText },
  { to: '/assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    toast({ title: 'Signed out', description: 'You have been securely logged out.', variant: 'info' });
    navigate('/login');
  };

  return (
    <div className="min-h-screen w-full bg-[#0B0E15] flex">
      {/* Main Full-Viewport Application Layout */}
      <div className="w-full min-h-screen flex bg-[#0B0E15] relative">
        {/* Desktop Slim Left Navigation Rail (top to bottom) */}
        <aside className="hidden lg:flex w-[74px] h-screen sticky top-0 shrink-0 flex-col items-center justify-between py-6 border-r border-white/[0.06] bg-[#10141D] z-20">
          <div className="flex flex-col items-center gap-8">
            <NavLink to="/dashboard" title="MeetDoc AI" className="hover:scale-105 transition-transform">
              <BrandLogo compact />
            </NavLink>

            <button
              onClick={() => navigate('/dashboard?action=new-meeting')}
              title="New Meeting"
              className="h-10 w-10 rounded-xl bg-[#3EC875] hover:bg-[#4AD883] text-[#0B1710] flex items-center justify-center shadow-[0_6px_18px_rgba(62,200,117,0.3)] transition-all"
            >
              <Plus className="h-5 w-5" strokeWidth={2.4} />
            </button>

            <nav className="flex flex-col items-center gap-2.5">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  className={({ isActive }) =>
                    cn(
                      'relative h-10 w-10 rounded-xl flex items-center justify-center transition-all duration-150',
                      isActive
                        ? 'bg-[#3EC875]/15 text-[#4ADE80]'
                        : 'text-[#8B93A1] hover:text-white hover:bg-white/[0.06]'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon className="h-[18px] w-[18px]" />
                      {isActive && (
                        <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex flex-col items-center gap-3">
            <div className="relative" title={user?.name || 'Profile'}>
              <Avatar src={user?.avatarUrl} name={user?.name} size="sm" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#4ADE80] ring-2 ring-[#141820]" />
            </div>
            <button
              onClick={handleLogout}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-[#8B93A1] hover:text-rose-300 hover:bg-rose-500/12 transition-colors"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-[#191E26] border-r border-white/[0.08] flex flex-col">
              <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06]">
                <BrandLogo />
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="px-4 pt-4">
                <button
                  onClick={() => {
                    setSidebarOpen(false);
                    navigate('/dashboard?action=new-meeting');
                  }}
                  className="btn-primary w-full justify-center"
                >
                  <Plus className="h-4 w-4" />
                  New Meeting
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-[#3EC875]/15 text-[#4ADE80]'
                          : 'text-[#8B93A1] hover:text-white hover:bg-white/[0.05]'
                      )
                    }
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                ))}
              </nav>
              <div className="p-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={user?.avatarUrl} name={user?.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{user?.name}</p>
                    <p className="text-[11px] text-[#8B93A1] truncate">{user?.email}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-xl text-[#8B93A1] hover:text-rose-300 hover:bg-rose-500/12"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Scrollable Content Area */}
        <div className="flex-1 flex flex-col min-w-0 relative z-10">
          <header className="lg:hidden h-14 px-4 flex items-center justify-between border-b border-white/[0.06] bg-[#141820]/70 backdrop-blur-xl sticky top-0 z-30">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-lg text-slate-300 hover:bg-white/[0.06]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <BrandLogo compact />
            <Avatar src={user?.avatarUrl} name={user?.name} size="sm" />
          </header>

          <main className="flex-1 w-full px-4 py-6 sm:px-7 lg:px-9 lg:py-8 min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
