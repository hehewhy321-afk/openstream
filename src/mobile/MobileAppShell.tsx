import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Delete, Fingerprint, Lock } from 'lucide-react';
import * as api from '../api/tauri';
import { OnboardingGuideModal } from '../components/OnboardingGuideModal';
import { ProfileSwitcherModal } from '../components/ProfileSwitcherModal';
import { GenreBrowseModal } from '../components/GenreBrowseModal';
import { ShortOnTimeModal } from '../components/ShortOnTimeModal';
import { StreamExtractorModal } from '../components/StreamExtractorModal';
import { SurpriseMeModal } from '../components/SurpriseMeModal';
import { AiringCalendarModal } from '../components/AiringCalendarModal';
import { ServerModePlayer } from '../components/ServerModePlayer';
import { UpdateModal } from '../components/UpdateModal';
import { VideoPlayer } from '../components/VideoPlayer';
import { WatchStatsModal } from '../components/WatchStatsModal';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types/cloudstream';
import { MiniPlayerStrip, MobileBottomNav } from './MobileBottomNav';
import { MobileDetailsPage } from './MobileDetailsPage';
import { MobileDownloadsPage } from './MobileDownloadsPage';
import { MobileExtensionsPage } from './MobileExtensionsPage';
import { MobileGuidePage } from './MobileGuidePage';
import { MobileHomePage } from './MobileHomePage';
import { MobileLibraryPage } from './MobileLibraryPage';
import { MobileSearchPage } from './MobileSearchPage';
import { MobileSettingsPage } from './MobileSettingsPage';
import { MobileWatchTogetherPage } from './MobileWatchTogetherPage';

type MobileBackScope = NavTab | 'details';

interface MobileWindow extends Window {
  __csAndroidBack?: () => boolean;
  __csMobileSubBackMap?: Partial<Record<MobileBackScope, () => boolean>>;
}

export function MobileAppShell({
  toastOverlay,
}: {
  toastOverlay: React.ReactNode;
}) {
  const {
    activeTab,
    setActiveTab,
    selectedMedia,
    canGoBack,
    goBack,
    resumeTarget,
    closeResumeModal,
    activePlayback,
    playbackMinimized,
    minimizePlayback,
    startPlayback,
    closePlayback,
    activeServerPlayback,
    startServerPlayback,
    closeServerPlayback,
    surpriseMeOpen,
    setSurpriseMeOpen,
    shortOnTimeOpen,
    setShortOnTimeOpen,
    statsOpen,
    setStatsOpen,
    upcomingOpen,
    setUpcomingOpen,
    genreBrowse,
    setGenreBrowse,
    profileModalOpen,
    setProfileModalOpen,
    notify,
    settings,
    settingsLoaded,
    profiles,
    activeProfile,
    switchProfile,
  } = useApp();

  // Keep visited tabs mounted (hidden via visibility/absolute instead of display:none)
  // so Android WebView preserves exact scrollTop, search results, filters, and sub-views.
  const [mountedTabs, setMountedTabs] = useState<Set<NavTab>>(
    () => new Set<NavTab>(['home']),
  );
  const lastHomeBackRef = useRef<number>(0);

  // App Lock state (Biometric and/or 4-digit PIN)
  const lockRequired =
    settingsLoaded &&
    Boolean(settings.biometricLockEnabled || (settings.appLockPin && settings.appLockPin.length > 0));
  const [appUnlocked, setAppUnlocked] = useState(false);
  const [lockInitialized, setLockInitialized] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<string | null>(null);
  const [bioUnavailable, setBioUnavailable] = useState(false);
  const bioAttemptedRef = useRef(false);

  // Startup profile picker state
  const [profilePickerDismissed, setProfilePickerDismissed] = useState(false);

  useEffect(() => {
    if (!settingsLoaded || lockInitialized) return;
    setLockInitialized(true);
    if (!lockRequired) {
      setAppUnlocked(true);
    }
  }, [lockInitialized, lockRequired, settingsLoaded]);

  const triggerBiometricUnlock = useCallback(async () => {
    if (bioBusy) return;
    setBioBusy(true);
    setBioMessage(null);
    try {
      const status = await api.getBiometricStatus();
      if (!status.available) {
        setBioUnavailable(true);
        setBioMessage(status.reason || 'Biometric authentication is unavailable on this device.');
        return;
      }
      setBioUnavailable(false);
      const res = await api.authenticateBiometric(
        'Unlock OpenStream',
        'Verify your identity to access your library',
      );
      if (res.authenticated) {
        setAppUnlocked(true);
        setPinEntry('');
        setBioMessage(null);
      } else if (res.error) {
        setBioMessage(res.error);
      }
    } catch {
      setBioMessage('Could not start biometric prompt.');
    } finally {
      setBioBusy(false);
    }
  }, [bioBusy]);

  useEffect(() => {
    if (
      settingsLoaded &&
      lockInitialized &&
      lockRequired &&
      !appUnlocked &&
      settings.biometricLockEnabled &&
      !bioAttemptedRef.current
    ) {
      bioAttemptedRef.current = true;
      void triggerBiometricUnlock();
    }
  }, [
    appUnlocked,
    lockInitialized,
    lockRequired,
    settings.biometricLockEnabled,
    settingsLoaded,
    triggerBiometricUnlock,
  ]);

  const handlePinDigit = (digit: string) => {
    const targetPin = settings.appLockPin || '';
    if (!targetPin) return;
    setPinError(false);
    const next = (pinEntry + digit).slice(0, Math.max(4, targetPin.length));
    setPinEntry(next);
    if (next.length >= targetPin.length) {
      if (next === targetPin) {
        setAppUnlocked(true);
        setPinEntry('');
        setPinError(false);
      } else {
        setPinError(true);
        window.setTimeout(() => {
          setPinEntry('');
          setPinError(false);
        }, 420);
      }
    }
  };

  const handlePinBackspace = () => {
    setPinError(false);
    setPinEntry((prev) => prev.slice(0, -1));
  };

  const showAppLock = lockInitialized && lockRequired && !appUnlocked;
  const showStartupProfilePicker =
    lockInitialized &&
    appUnlocked &&
    !profilePickerDismissed &&
    !settings.skipStartupProfileSelect &&
    profiles.length > 1;

  useEffect(() => {
    setMountedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  // Route Android hardware/gesture Back step-by-step with double-back exit on Home root.
  useEffect(() => {
    const win = window as unknown as MobileWindow;
    win.__csAndroidBack = () => {
      if (showAppLock) {
        return true;
      }
      if (showStartupProfilePicker) {
        setProfilePickerDismissed(true);
        return true;
      }
      if (activeServerPlayback) {
        const srvBack = (window as unknown as { __csServerPlayerBack?: () => boolean }).__csServerPlayerBack;
        if (srvBack?.()) return true;
        closeServerPlayback();
        return true;
      }
      if (activePlayback && !playbackMinimized) {
        minimizePlayback();
        return true;
      }
      if (profileModalOpen) {
        setProfileModalOpen(false);
        return true;
      }
      if (genreBrowse) {
        setGenreBrowse(null);
        return true;
      }
      if (statsOpen) {
        setStatsOpen(false);
        return true;
      }
      if (upcomingOpen) {
        setUpcomingOpen(false);
        return true;
      }
      if (shortOnTimeOpen) {
        setShortOnTimeOpen(false);
        return true;
      }
      if (surpriseMeOpen) {
        setSurpriseMeOpen(false);
        return true;
      }
      if (resumeTarget) {
        closeResumeModal();
        return true;
      }
      if (selectedMedia) {
        if (win.__csMobileSubBackMap?.details?.()) {
          return true;
        }
        goBack();
        return true;
      }
      if (win.__csMobileSubBackMap?.[activeTab]?.()) {
        return true;
      }
      if (activeTab !== 'home') {
        if (canGoBack) {
          goBack();
        } else {
          setActiveTab('home');
        }
        return true;
      }
      const now = Date.now();
      if (now - lastHomeBackRef.current < 2200) {
        return false;
      }
      lastHomeBackRef.current = now;
      notify('Press back again to exit', 'info');
      return true;
    };
    return () => {
      delete win.__csAndroidBack;
    };
  }, [
    activePlayback,
    playbackMinimized,
    minimizePlayback,
    genreBrowse,
    setGenreBrowse,
    profileModalOpen,
    setProfileModalOpen,
    statsOpen,
    setStatsOpen,
    upcomingOpen,
    setUpcomingOpen,
    shortOnTimeOpen,
    setShortOnTimeOpen,
    surpriseMeOpen,
    setSurpriseMeOpen,
    activeTab,
    canGoBack,
    closePlayback,
    closeResumeModal,
    goBack,
    notify,
    resumeTarget,
    selectedMedia,
    setActiveTab,
    showAppLock,
    showStartupProfilePicker,
  ]);

  const tabClass = (tab: NavTab) => {
    if (activeTab === tab) {
      return 'relative h-full w-full [contain:layout_style_paint] cs-tab-liquid-in';
    }
    return 'pointer-events-none invisible absolute inset-0 -z-10 h-full w-full overflow-hidden [contain:layout_style_paint]';
  };

  const handleSubTabBack = () => {
    if (canGoBack) goBack();
    else setActiveTab('settings');
  };

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden text-[var(--text-primary)] ${
        activePlayback && !playbackMinimized ? 'bg-transparent' : 'bg-[var(--bg-stage)]'
      }`}
    >
      <main
        className={
          activePlayback && !playbackMinimized ? 'hidden' : 'relative min-h-0 flex-1 overflow-hidden'
        }
      >
        {mountedTabs.has('home') && (
          <div className={tabClass('home')}>
            <MobileHomePage isActive={activeTab === 'home' && !selectedMedia && !activePlayback} />
          </div>
        )}
        {mountedTabs.has('search') && (
          <div className={tabClass('search')}>
            <MobileSearchPage />
          </div>
        )}
        {mountedTabs.has('library') && (
          <div className={tabClass('library')}>
            <MobileLibraryPage />
          </div>
        )}
        {mountedTabs.has('downloads') && (
          <div className={tabClass('downloads')}>
            <MobileDownloadsPage />
          </div>
        )}
        {mountedTabs.has('settings') && (
          <div className={tabClass('settings')}>
            <MobileSettingsPage />
          </div>
        )}
        {mountedTabs.has('extensions') && (
          <div className={tabClass('extensions')}>
            <MobileExtensionsPage />
          </div>
        )}
        {mountedTabs.has('watch_together') && (
          <div className={tabClass('watch_together')}>
            <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
              <div
                style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
                className="flex shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3 pb-3"
              >
                <button
                  type="button"
                  onClick={handleSubTabBack}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <h1 className="text-base font-bold">Watch Together</h1>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                <MobileWatchTogetherPage />
              </div>
            </div>
          </div>
        )}
        {mountedTabs.has('guide') && (
          <div className={tabClass('guide')}>
            <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
              <div
                style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
                className="flex shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3 pb-3"
              >
                <button
                  type="button"
                  onClick={handleSubTabBack}
                  aria-label="Back"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <h1 className="text-base font-bold">Guide &amp; Help</h1>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                <MobileGuidePage />
              </div>
            </div>
          </div>
        )}

        {/* Overlay Details so the underlying tab keeps its exact scroll position */}
        {selectedMedia && (
          <div className="cs-page-push-in absolute inset-0 z-30 bg-[var(--bg-stage)]">
            <MobileDetailsPage
              key={`${selectedMedia.apiName}::${selectedMedia.url}`}
              apiName={selectedMedia.apiName}
              url={selectedMedia.url}
              preview={selectedMedia.preview}
            />
          </div>
        )}
      </main>

      {!selectedMedia && (!activePlayback || playbackMinimized) && <MobileBottomNav />}
      {selectedMedia && activePlayback && playbackMinimized && (
        <div
          style={{ bottom: 'calc(var(--cs-inset-bottom, 18px) + 12px)' }}
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3.5"
        >
          <MiniPlayerStrip palette={null} />
        </div>
      )}

      {resumeTarget && (
        <StreamExtractorModal
          apiName={resumeTarget.apiName}
          mediaUrl={resumeTarget.mediaUrl}
          title={resumeTarget.title}
          posterUrl={resumeTarget.posterUrl}
          episodeData={resumeTarget.episodeData}
          episodeName={resumeTarget.episodeName}
          season={resumeTarget.season}
          episode={resumeTarget.episode}
          episodes={resumeTarget.episodes}
          currentEpisodeIndex={resumeTarget.currentEpisodeIndex}
          startSecs={resumeTarget.startSecs}
          autoPlayIfBuiltin={resumeTarget.autoPlayIfBuiltin ?? true}
          mode={resumeTarget.mode ?? 'play'}
          tvType={resumeTarget.tvType}
          externalIds={resumeTarget.externalIds}
          onClose={closeResumeModal}
        />
      )}

      {activeServerPlayback && (
        <ServerModePlayer
          session={activeServerPlayback}
          onClose={closeServerPlayback}
          onSessionChange={startServerPlayback}
        />
      )}

      {activePlayback && (
        <VideoPlayer
          session={activePlayback}
          onClose={closePlayback}
          onSessionChange={startPlayback}
          mobileUi
          minimized={playbackMinimized}
          onMinimize={minimizePlayback}
        />
      )}

      <ProfileSwitcherModal />
      <SurpriseMeModal />
      <ShortOnTimeModal />
      <WatchStatsModal />
      <AiringCalendarModal />
      <GenreBrowseModal />
      <OnboardingGuideModal />
      <UpdateModal />

      {/* Startup "Who's Watching?" Profile Picker */}
      {showStartupProfilePicker && (
        <div
          style={{
            paddingTop: 'calc(var(--cs-inset-top, 38px) + 28px)',
            paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 28px)',
          }}
          className="cs-page-push-in fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[var(--bg-stage)]/95 px-6 backdrop-blur-2xl"
        >
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Who&apos;s Watching?
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Choose a profile to load your library and history
            </p>
          </div>
          <div className="grid w-full max-w-[340px] grid-cols-2 gap-4">
            {profiles.map((profile) => {
              const isCurrent = profile.id === activeProfile?.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={async () => {
                    if (!isCurrent) {
                      await switchProfile(profile.id);
                    }
                    setProfilePickerDismissed(true);
                  }}
                  className={`liquid-glass-card flex flex-col items-center gap-3 rounded-3xl p-5 transition-transform active:scale-95 ${
                    isCurrent ? 'ring-2 ring-[var(--accent-brand)]' : ''
                  }`}
                >
                  <div
                    style={{ backgroundColor: profile.avatarColor || 'var(--accent-brand)' }}
                    className="flex h-16 w-16 items-center justify-center rounded-full text-2xl font-bold text-black shadow-lg"
                  >
                    {(profile.name || '?').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="text-center">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {profile.name}
                    </div>
                    {profile.isKids && (
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-brand)]">
                        Kids
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setProfilePickerDismissed(true)}
            className="mt-8 rounded-full px-5 py-2 text-xs font-semibold text-[var(--text-secondary)] active:bg-white/10"
          >
            Continue as {activeProfile?.name || 'Default'}
          </button>
        </div>
      )}

      {/* App Lock Overlay (Biometric / 4-digit PIN) */}
      {showAppLock && (
        <div
          style={{
            paddingTop: 'calc(var(--cs-inset-top, 38px) + 28px)',
            paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 28px)',
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--bg-stage)] px-6"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--accent-brand-soft)] text-[var(--accent-brand)] shadow-lg">
            <Lock className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-xl font-bold tracking-tight text-[var(--text-primary)]">
            OpenStream is Locked
          </h1>
          <p className="mt-1.5 max-w-[280px] text-center text-xs text-[var(--text-secondary)]">
            {settings.appLockPin
              ? 'Enter your PIN to continue'
              : 'Verify with biometrics to continue'}
          </p>

          {settings.appLockPin && settings.appLockPin.length > 0 && (
            <>
              <div
                className={`mt-6 flex items-center gap-3.5 transition-transform ${
                  pinError ? 'animate-pulse' : ''
                }`}
              >
                {Array.from({ length: Math.max(4, settings.appLockPin.length) }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-3.5 w-3.5 rounded-full border transition-all duration-150 ${
                      pinError
                        ? 'scale-110 border-red-400 bg-red-400'
                        : i < pinEntry.length
                          ? 'scale-110 border-[var(--accent-brand)] bg-[var(--accent-brand)]'
                          : 'border-[var(--text-muted)] bg-transparent'
                    }`}
                  />
                ))}
              </div>
              {pinError && (
                <p className="mt-2.5 text-xs font-medium text-red-400">Incorrect PIN</p>
              )}

              <div className="mt-7 grid w-full max-w-[264px] grid-cols-3 gap-3.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handlePinDigit(digit)}
                    className="liquid-glass-card flex h-16 items-center justify-center rounded-full text-2xl font-medium text-[var(--text-primary)] transition-transform active:scale-92"
                  >
                    {digit}
                  </button>
                ))}
                {settings.biometricLockEnabled ? (
                  <button
                    type="button"
                    aria-label="Unlock with biometrics"
                    onClick={() => void triggerBiometricUnlock()}
                    disabled={bioBusy}
                    className="liquid-glass-card flex h-16 items-center justify-center rounded-full text-[var(--accent-brand)] transition-transform active:scale-92 disabled:opacity-50"
                  >
                    <Fingerprint className="h-6 w-6" />
                  </button>
                ) : (
                  <div />
                )}
                <button
                  type="button"
                  onClick={() => handlePinDigit('0')}
                  className="liquid-glass-card flex h-16 items-center justify-center rounded-full text-2xl font-medium text-[var(--text-primary)] transition-transform active:scale-92"
                >
                  0
                </button>
                <button
                  type="button"
                  aria-label="Backspace"
                  onClick={handlePinBackspace}
                  className="liquid-glass-card flex h-16 items-center justify-center rounded-full text-[var(--text-secondary)] transition-transform active:scale-92"
                >
                  <Delete className="h-5 w-5" />
                </button>
              </div>
            </>
          )}

          {settings.biometricLockEnabled && !settings.appLockPin && (
            <div className="mt-8 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => void triggerBiometricUnlock()}
                disabled={bioBusy}
                className="flex items-center gap-2.5 rounded-full bg-[var(--accent-brand)] px-6 py-3 text-sm font-bold text-black shadow-lg transition-transform active:scale-95 disabled:opacity-60"
              >
                <Fingerprint className="h-5 w-5" />
                {bioBusy ? 'Waiting...' : 'Unlock with Biometrics'}
              </button>
              {bioUnavailable && (
                <button
                  type="button"
                  onClick={() => setAppUnlocked(true)}
                  className="rounded-full px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] active:bg-white/10"
                >
                  Continue (Biometrics unavailable)
                </button>
              )}
            </div>
          )}

          {bioMessage && (
            <p className="mt-4 max-w-[260px] text-center text-xs text-[var(--text-muted)]">
              {bioMessage}
            </p>
          )}
        </div>
      )}

      {toastOverlay}
    </div>
  );
}
