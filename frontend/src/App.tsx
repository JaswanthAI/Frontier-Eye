import React from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SurveillanceProvider, useSurveillance } from './context/SurveillanceContext';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { GlobalSearchModal } from './components/layout/GlobalSearchModal';
import { BorderCrossingPopup } from './components/common/BorderCrossingPopup';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { BrowserCameraBridge } from './components/common/BrowserCameraBridge';

// Pages — eagerly imported so all chunks are in the initial bundle.
// Avoids "Loading page..." freeze caused by deferred chunk fetches failing
// mid-session when the Vite HMR WebSocket drops.
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveSurveillancePage } from './pages/LiveSurveillancePage';
import { CameraManagementPage } from './pages/CameraManagementPage';
import { BorderMonitoringPage } from './pages/BorderMonitoringPage';
import { AIDetectionPage } from './pages/AIDetectionPage';
import { VideoEnhancementPage } from './pages/VideoEnhancementPage';
import { PersonMatchingPage } from './pages/PersonMatchingPage';
import { AlertsPage } from './pages/AlertsPage';
import { IncidentInvestigationPage } from './pages/IncidentInvestigationPage';
import { EventHistoryPage } from './pages/EventHistoryPage';
import { InfrastructureHealthPage } from './pages/InfrastructureHealthPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { VehiclesPage } from './pages/VehiclesPage';

const AppContent: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { currentPage, cameras, loadError } = useSurveillance();

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const renderActiveView = () => {
    switch (currentPage) {
      case 'dashboard':              return <DashboardPage />;
      case 'surveillance':           return <LiveSurveillancePage />;
      case 'cameras':                return <CameraManagementPage />;
      case 'border-map':             return <BorderMonitoringPage />;
      case 'ai-detection':           return <AIDetectionPage />;
      case 'video-enhancement':      return <VideoEnhancementPage />;
      case 'person-matching':        return <PersonMatchingPage />;
      case 'alerts':                 return <AlertsPage />;
      case 'incident-investigation': return <IncidentInvestigationPage />;
      case 'event-history':          return <EventHistoryPage />;
      case 'infrastructure':         return <InfrastructureHealthPage />;
      case 'analytics':              return <AnalyticsPage />;
      case 'reports':                return <ReportsPage />;
      case 'settings':               return <SettingsPage />;
      case 'vehicles':               return <VehiclesPage />;
      default:                       return <DashboardPage />;
    }
  };

  // Only show the error banner when we have NO cached data yet.
  // If cameras already loaded once, transient poll failures are silent —
  // the stale data is still useful and the backend will recover on its own.
  const showBanner = loadError !== null && cameras.length === 0;

  return (
    <div
      className="min-h-screen flex flex-col text-[var(--text)] selection:bg-cyan-500/20 selection:text-cyan-100"
      style={{ background: 'var(--bg)' }}
    >
      <Header />
      <BrowserCameraBridge />
      <GlobalSearchModal />
      <BorderCrossingPopup />
      <div className="flex-1 flex overflow-hidden">
        <Sidebar />
        <main
          className="flex-1 overflow-y-auto p-4 md:p-5 relative"
          style={{ background: 'var(--bg)' }}
        >
          {showBanner && (
            <div role="alert" className="mb-3 px-3 py-2 rounded-md text-sm text-amber-400 bg-amber-400/10 border border-amber-400/20">
              ⚠ {loadError}
            </div>
          )}
          <ErrorBoundary>
            {renderActiveView()}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SurveillanceProvider>
          <AppContent />
        </SurveillanceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
