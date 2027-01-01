import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Video,
  Camera,
  MapPin,
  Sparkles,
  Wand2,
  UserCheck,
  Car,
  BellRing,
  FileSearch,
  History,
  Activity,
  BarChart3,
  FileSpreadsheet,
  Settings,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  LogOut,
  Radio,
} from 'lucide-react';
import { useSurveillance, NavigationPage } from '../../context/SurveillanceContext';
import { useAuth } from '../../context/AuthContext';
import { camerasApi } from '../../api/camerasApi';
import { vehiclesApi } from '../../api/vehiclesApi';

interface NavItem {
  id: NavigationPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeVariant?: 'primary' | 'danger' | 'warning' | 'neutral';
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

export const Sidebar: React.FC = () => {
  const {
    currentPage,
    setCurrentPage,
    cameras,
    alerts,
    activeThreatCount,
    infrastructureIssuesCount,
  } = useSurveillance();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [cameraCount, setCameraCount] = useState<number>(cameras.length);
  const [suspectCount, setSuspectCount] = useState<number>(0);

  // Fetch real-time camera counts from backend API
  useEffect(() => {
    let cancelled = false;
    const fetchCounts = async () => {
      try {
        const [camData, suspList] = await Promise.all([
          camerasApi.getCount().catch(() => null),
          vehiclesApi.getSuspects({ status: 'ACTIVE' }).catch(() => null),
        ]);
        if (cancelled) return;
        if (camData?.total !== undefined) {
          setCameraCount(camData.total);
        } else if (cameras.length > 0) {
          setCameraCount(cameras.length);
        }
        if (suspList) {
          setSuspectCount(suspList.length);
        }
      } catch {
        if (!cancelled && cameras.length > 0) {
          setCameraCount(cameras.length);
        }
      }
    };

    fetchCounts();
    const interval = setInterval(fetchCounts, 15000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [cameras.length]);

  // Synchronize with context camera list if larger
  useEffect(() => {
    if (cameras.length > 0 && cameras.length !== cameraCount) {
      setCameraCount(cameras.length);
    }
  }, [cameras.length]);

  const activeAlertCount = alerts.filter((a) => a.status === 'ACTIVE').length;

  const sections: NavSection[] = [
    {
      title: 'Monitoring',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: LayoutDashboard,
        },
        {
          id: 'surveillance',
          label: 'Live Surveillance',
          icon: Video,
        },
        {
          id: 'cameras',
          label: 'Camera Management',
          icon: Camera,
          badge: cameraCount > 0 ? cameraCount : undefined,
          badgeVariant: 'primary',
        },
        {
          id: 'border-map',
          label: 'Border Sectors',
          icon: MapPin,
        },
      ],
    },
    {
      title: 'Intelligence & AI',
      items: [
        {
          id: 'ai-detection',
          label: 'AI Detection',
          icon: Sparkles,
        },
        {
          id: 'video-enhancement',
          label: 'Video Enhancement',
          icon: Wand2,
        },
        {
          id: 'person-matching',
          label: 'Person Matching',
          icon: UserCheck,
        },
        {
          id: 'vehicles',
          label: 'Vehicles & ANPR',
          icon: Car,
          badge: suspectCount > 0 ? `${suspectCount} flagged` : undefined,
          badgeVariant: suspectCount > 0 ? 'warning' : 'neutral',
        },
      ],
    },
    {
      title: 'Incidents & Alerts',
      items: [
        {
          id: 'alerts',
          label: 'Threat Alerts',
          icon: BellRing,
          badge: activeAlertCount > 0 ? activeAlertCount : undefined,
          badgeVariant: activeThreatCount > 0 ? 'danger' : 'warning',
        },
        {
          id: 'incident-investigation',
          label: 'Investigation',
          icon: FileSearch,
        },
        {
          id: 'event-history',
          label: 'Event History',
          icon: History,
        },
      ],
    },
    {
      title: 'System & Admin',
      items: [
        {
          id: 'infrastructure',
          label: 'Infrastructure Health',
          icon: Activity,
          badge: infrastructureIssuesCount > 0 ? infrastructureIssuesCount : undefined,
          badgeVariant: 'warning',
        },
        {
          id: 'analytics',
          label: 'Analytics',
          icon: BarChart3,
        },
        {
          id: 'reports',
          label: 'Reports',
          icon: FileSpreadsheet,
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
        },
      ],
    },
  ];

  const getBadgeClasses = (variant?: 'primary' | 'danger' | 'warning' | 'neutral') => {
    switch (variant) {
      case 'primary':
        return 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20';
      case 'danger':
        return 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
      case 'warning':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      default:
        return 'bg-slate-800 text-slate-400 border border-slate-700/50';
    }
  };

  return (
    <aside
      className={`relative flex flex-col justify-between transition-all duration-200 z-20 select-none border-r border-[var(--glass-border)] bg-[var(--surface)] text-[var(--text)] ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      {/* Top Header */}
      <div className="flex flex-col">
        <div className="h-14 px-3 flex items-center justify-between border-b border-[var(--glass-border)]">
          {!collapsed ? (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-lg overflow-hidden border border-cyan-500/20 flex items-center justify-center shrink-0 shadow-[0_0_10px_rgba(6,182,212,0.15)] bg-slate-900/60">
                <img src="/logo.png" alt="Frontier Eye" className="w-full h-full object-cover" />
              </div>
              <div className="overflow-hidden">
                <div className="text-xs font-semibold tracking-tight text-slate-200 truncate">
                  Command Console
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  Operational Control
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto">
              <div className="w-8 h-8 rounded-lg overflow-hidden border border-cyan-500/20 flex items-center justify-center shadow-[0_0_10px_rgba(6,182,212,0.15)] bg-slate-900/60">
                <img src="/logo.png" alt="Frontier Eye" className="w-full h-full object-cover" />
              </div>
            </div>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Scrollable Navigation Menu */}
        <nav className="p-2 space-y-4 overflow-y-auto max-h-[calc(100vh-170px)] scrollbar-thin">
          {sections.map((section, sIdx) => (
            <div key={sIdx} className="space-y-1">
              {!collapsed && section.title && (
                <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  {section.title}
                </div>
              )}
              {collapsed && section.title && (
                <div className="my-1 border-t border-[var(--glass-border)] opacity-40" />
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      id={`nav-${item.id}`}
                      data-nav={item.id}
                      onClick={() => setCurrentPage(item.id)}
                      title={collapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-all group ${
                        isActive
                          ? 'bg-cyan-500/10 text-cyan-300 font-semibold border border-cyan-500/25 shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          isActive
                            ? 'text-cyan-400'
                            : 'text-slate-500 group-hover:text-slate-300'
                        }`}
                      />
                      {!collapsed && (
                        <div className="flex items-center justify-between w-full truncate">
                          <span className="truncate">{item.label}</span>
                          {item.badge !== undefined && (
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 font-medium ${getBadgeClasses(
                                item.badgeVariant
                              )}`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Status & Operator Card */}
      <div className="p-2.5 border-t border-[var(--glass-border)] space-y-2 bg-[var(--surface)]/90">
        {/* System Status Pill */}
        {!collapsed ? (
          <div className="px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-medium text-[11px]">System Online</span>
            </div>
            <ShieldCheck className="w-3.5 h-3.5 opacity-80" />
          </div>
        ) : (
          <div
            className="flex justify-center py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20"
            title="System Online"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>
        )}

        {/* User Profile & Logout */}
        {!collapsed ? (
          <div className="p-2 rounded-lg flex items-center justify-between border border-[var(--glass-border)] bg-slate-900/40">
            <div className="overflow-hidden">
              <div className="text-xs font-semibold text-slate-200 truncate">
                {user?.callsign || 'Commander Vance'}
              </div>
              <div className="text-[10px] text-cyan-400/90 truncate">
                {user?.role || 'SOC Administrator'}
              </div>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={logout}
            title="Sign Out"
            className="w-full flex justify-center p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </aside>
  );
};
