import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { OnboardingGuideModal } from '../components/OnboardingGuideModal';
import { ProfileSwitcherModal } from '../components/ProfileSwitcherModal';
import { StreamExtractorModal } from '../components/StreamExtractorModal';
import { SurpriseMeModal } from '../components/SurpriseMeModal';
import { UpdateModal } from '../components/UpdateModal';
import { VideoPlayer } from '../components/VideoPlayer';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types/cloudstream';
import { MobileBottomNav } from './MobileBottomNav';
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
    startPlayback,
    closePlayback,
    notify,
  } = useApp();

  // Keep visited tabs mounted (hidden via visibility/absolute instead of display:none)
  // so Android WebView preserves exact scrollTop, search results, filters, and sub-views.
  const [mountedTabs, setMountedTabs] = useState<Set<NavTab>>(
    () => new Set<NavTab>(['home']),
  );
  const lastHomeBackRef = useRef<number>(0);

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
      if (activePlayback) {
        closePlayback();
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
    activeTab,
    canGoBack,
    closePlayback,
    closeResumeModal,
    goBack,
    notify,
    resumeTarget,
    selectedMedia,
    setActiveTab,
  ]);

  const tabClass = (tab: NavTab) =>
    activeTab === tab
      ? 'relative h-full w-full'
      : 'pointer-events-none invisible absolute inset-0 -z-10 h-full w-full overflow-hidden';

  const handleSubTabBack = () => {
    if (canGoBack) goBack();
    else setActiveTab('settings');
  };

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden text-[var(--text-primary)] ${
        activePlayback ? 'bg-transparent' : 'bg-[var(--bg-stage)]'
      }`}
    >
      <main
        className={
          activePlayback ? 'hidden' : 'relative min-h-0 flex-1 overflow-hidden'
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
            <MobileExtensionsPage onBack={handleSubTabBack} />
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
          <div className="absolute inset-0 z-30 bg-[var(--bg-stage)]">
            <MobileDetailsPage
              key={`${selectedMedia.apiName}::${selectedMedia.url}`}
              apiName={selectedMedia.apiName}
              url={selectedMedia.url}
            />
          </div>
        )}
      </main>

      {!selectedMedia && !activePlayback && <MobileBottomNav />}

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

      {activePlayback && (
        <VideoPlayer
          session={activePlayback}
          onClose={closePlayback}
          onSessionChange={startPlayback}
          mobileUi
        />
      )}

      <ProfileSwitcherModal />
      <SurpriseMeModal />
      <OnboardingGuideModal />
      <UpdateModal />
      {toastOverlay}
    </div>
  );
}
