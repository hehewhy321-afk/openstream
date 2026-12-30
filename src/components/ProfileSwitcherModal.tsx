import { useState } from 'react';
import { ArrowLeft, Lock, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import * as api from '../api/tauri';
import {
  encodeProfileFace,
  FaceMakerPicker,
  getMascotTheme,
  MascotAvatar,
  parseProfileFace,
  type MascotColorId,
  type MascotShape,
} from './MascotAvatar';
import { useApp } from '../context/AppContext';
import type { UserProfile } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';

export function ProfileSwitcherModal() {
  const {
    profileModalOpen,
    setProfileModalOpen,
    profiles,
    activeProfile,
    refreshProfiles,
    switchProfile,
    notify,
  } = useApp();

  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState<UserProfile | 'new' | null>(null);
  const [name, setName] = useState('');
  const [shape, setShape] = useState<MascotShape>('heart');
  const [colorId, setColorId] = useState<MascotColorId>('rose');
  const [isKids, setIsKids] = useState(false);
  const [pin, setPin] = useState('');
  const [pinPromptFor, setPinPromptFor] = useState<UserProfile | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  if (!profileModalOpen) return null;

  const activeParsed = parseProfileFace(activeProfile?.avatarEmoji, activeProfile?.id);
  const bgTheme = getMascotTheme(activeParsed.colorId);

  const openEditor = (target: UserProfile | 'new') => {
    setEditing(target);
    if (target === 'new') {
      setName('');
      setShape('bear');
      setColorId('sky');
      setIsKids(false);
      setPin('');
    } else {
      const p = parseProfileFace(target.avatarEmoji, target.id);
      setName(target.name);
      setShape(p.shape);
      setColorId(p.colorId);
      setIsKids(target.isKids);
      setPin(target.pin ?? '');
    }
  };

  const handleSelectProfile = async (profile: UserProfile) => {
    if (managing) {
      openEditor(profile);
      return;
    }
    if (profile.pin && profile.pin.trim() && profile.id !== activeProfile?.id) {
      setPinPromptFor(profile);
      setPinDraft('');
      setPinError(null);
      return;
    }
    await switchProfile(profile.id);
    setProfileModalOpen(false);
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptFor) return;
    if (pinDraft.trim() !== (pinPromptFor.pin ?? '').trim()) {
      setPinError('Incorrect PIN');
      return;
    }
    await switchProfile(pinPromptFor.id);
    setPinPromptFor(null);
    setProfileModalOpen(false);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const theme = getMascotTheme(colorId);
    try {
      const profile: UserProfile =
        editing === 'new' || !editing
          ? {
              id: `prof-${Date.now()}`,
              name: trimmed,
              avatarColor: theme.body,
              avatarEmoji: encodeProfileFace(shape, colorId),
              isKids,
              pin: pin.trim() || null,
              createdAt: Math.floor(Date.now() / 1000),
            }
          : {
              ...editing,
              name: trimmed,
              avatarColor: theme.body,
              avatarEmoji: encodeProfileFace(shape, colorId),
              isKids,
              pin: pin.trim() || null,
            };
      await api.saveProfile(profile);
      await refreshProfiles();
      setEditing(null);
      notify(editing === 'new' ? `Created "${trimmed}"` : `Updated "${trimmed}"`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (profile: UserProfile) => {
    if (profile.id === 'default') return;
    try {
      await api.deleteProfile(profile.id);
      await refreshProfiles();
      if (activeProfile?.id === profile.id) await switchProfile('default');
      setEditing(null);
      notify(`Deleted "${profile.name}"`, 'info');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  // Profile Face Editor View
  if (editing) {
    const edTheme = getMascotTheme(colorId);
    return (
      <div
        style={{
          background: `linear-gradient(180deg, ${edTheme.surfaceContainer} 0%, #0e0f13 42%)`,
          paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)',
          paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
        }}
        className="cs-sheet-up fixed inset-0 z-[85] flex flex-col overflow-y-auto px-5 text-white"
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold opacity-85">
            {editing === 'new' ? 'New profile' : 'Edit profile'}
          </span>
          {editing !== 'new' && editing.id !== 'default' ? (
            <button
              type="button"
              onClick={() => void handleDelete(editing)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/20 text-rose-300"
            >
              <Trash2 className="h-4.5 w-4.5" />
            </button>
          ) : (
            <div className="w-10" />
          )}
        </div>

        <form onSubmit={handleSaveEditor} className="mt-4 flex flex-1 flex-col space-y-5">
          <div className="flex justify-center">
            <MascotAvatar shape={shape} colorId={colorId} size={136} />
          </div>
          <input
            type="text"
            maxLength={24}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Profile name"
            className="h-14 w-full rounded-[24px] border-2 border-white/25 bg-white/8 px-5 text-[18px] font-bold text-white placeholder:text-white/45 focus:border-white focus:outline-none"
          />
          <FaceMakerPicker
            shape={shape}
            colorId={colorId}
            onChange={(n) => {
              setShape(n.shape);
              setColorId(n.colorId);
            }}
          />
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsKids((k) => !k)}
              className={`flex items-center justify-center gap-2 rounded-2xl py-3 text-xs font-bold ${
                isKids ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              {isKids ? 'Kids Profile On' : 'Kids Profile'}
            </button>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Optional PIN"
              className="rounded-2xl bg-white/10 px-4 text-center text-xs font-bold text-white placeholder:text-white/50 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            style={{ backgroundColor: edTheme.pastel, color: edTheme.onPastel }}
            className="font-display mt-auto h-14 w-full rounded-full text-[16px] font-black shadow-xl active:scale-[0.98]"
          >
            Save profile
          </button>
        </form>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: '#0d0e12',
        backgroundImage: `linear-gradient(180deg, ${bgTheme.surfaceContainer}99 0%, #0d0e12 46%, #0d0e12 100%)`,
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 18px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 28px)',
      }}
      className="cs-sheet-up fixed inset-0 z-[85] flex flex-col items-center justify-between px-6 text-white"
    >
      {/* Top Close + Huge Centered Heading */}
      <div className="relative flex w-full flex-col items-center">
        <button
          type="button"
          onClick={() => {
            setManaging(false);
            setProfileModalOpen(false);
          }}
          aria-label="Close"
          className="absolute top-0 right-0 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:scale-92"
        >
          <X className="h-5 w-5" />
        </button>
        <h1 className="font-display mt-10 text-center text-[40px] font-black leading-[1.06] tracking-tight text-white">
          Who&apos;s
          <br />
          watching?
        </h1>
      </div>

      {/* Big Mascot Faces Grid */}
      <div className="flex w-full max-w-[340px] flex-wrap items-center justify-center gap-8 py-6">
        {profiles.map((profile) => {
          const isCurrent = profile.id === activeProfile?.id;
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => void handleSelectProfile(profile)}
              className="group flex flex-col items-center gap-3 transition-transform active:scale-92"
            >
              <div className="relative">
                <MascotAvatar
                  avatarEmoji={profile.avatarEmoji}
                  seed={profile.id}
                  size={profiles.length === 1 ? 156 : 124}
                  className={isCurrent ? 'drop-shadow-[0_12px_28px_rgba(0,0,0,0.6)]' : 'opacity-90'}
                />
                {managing && (
                  <span className="absolute -right-1 -bottom-1 flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow-lg">
                    <Pencil className="h-4 w-4" />
                  </span>
                )}
                {profile.pin && !managing && (
                  <span className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white">
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <div className="text-center">
                <p className="font-display text-[22px] font-black text-white">
                  {profile.name}
                </p>
                {profile.isKids && (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Kids
                  </span>
                )}
              </div>
            </button>
          );
        })}

        {managing && (
          <button
            type="button"
            onClick={() => openEditor('new')}
            className="flex flex-col items-center gap-3 active:scale-92"
          >
            <span className="flex h-[116px] w-[116px] items-center justify-center rounded-full bg-white/10 ring-2 ring-dashed ring-white/30">
              <Plus className="h-10 w-10 text-white/80" />
            </span>
            <p className="text-sm font-bold text-white/80">Add profile</p>
          </button>
        )}
      </div>

      {/* Bottom Manage Profiles Pill */}
      <div className="flex flex-col items-center gap-3">
        {pinPromptFor && (
          <form
            onSubmit={handleVerifyPin}
            className="mb-2 flex items-center gap-2 rounded-full bg-white/12 px-4 py-2"
          >
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value)}
              placeholder={`PIN for ${pinPromptFor.name}`}
              className="w-32 bg-transparent text-xs font-bold text-white placeholder:text-white/50 focus:outline-none"
            />
            <button type="submit" className="rounded-full bg-white px-3 py-1 text-xs font-black text-black">
              Go
            </button>
            {pinError && <span className="text-[11px] text-rose-300">{pinError}</span>}
          </form>
        )}
        <button
          type="button"
          onClick={() => setManaging((m) => !m)}
          className="inline-flex items-center gap-2 rounded-full bg-white/12 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-md active:scale-95"
        >
          <Pencil className="h-4 w-4" />
          <span>{managing ? 'Done' : 'Manage profiles'}</span>
        </button>
      </div>
    </div>
  );
}
