"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ExternalLink, ArrowRight, Volume2, VolumeX } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { sanitizeRelativeRedirect } from "@/utils/validation";

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  body?: string;
  link?: string;
  is_read: boolean;
  created_at: string;
}

const SOUND_PREF_KEY = "notif_sound_enabled";

/** Plays a short 440 Hz tone using the Web Audio API — no external asset needed. */
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
    osc.onended = () => ctx.close();
  } catch {
    // Audio not supported — silently ignore
  }
}

export default function NotificationBell() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    const stored = localStorage.getItem(SOUND_PREF_KEY);
    return stored === null ? true : stored !== "false";
  });
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isFirstLoad = useRef(true);

  // No separate useEffect needed — initial value is read in useState initializer above

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(SOUND_PREF_KEY, String(next));
      return next;
    });
  };

  const loadNotifications = async () => {
    try {
      const res = await fetch("/api/notifications");
      const data = await res.json();
      if (res.ok && data.notifications) {
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch (e) {
      console.warn("Notifications fetch error:", e);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();
    let channel: any = null;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!isMounted || !user) return;
      setUserId(user.id);
      loadNotifications().then(() => { isFirstLoad.current = false; });

      // Subscribe to Supabase Realtime for this user's notifications with unique channel ID
      channel = supabase
        .channel(`user-notif-${user.id}-${Math.random().toString(36).substring(2, 8)}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            if (!isMounted) return;
            const raw = payload.new as any;
            const newNotif: NotificationItem = {
              id: raw.id,
              user_id: raw.user_id,
              title: raw.title,
              message: raw.body || raw.message,
              link: raw.link,
              is_read: Boolean(raw.is_read),
              created_at: raw.created_at,
            };
            setNotifications((prev) => [newNotif, ...prev.filter((n) => n.id !== raw.id)]);
            if (!newNotif.is_read) {
              setUnreadCount((c) => c + 1);
              // Only play sound for new notifications received after initial load
              if (!isFirstLoad.current) {
                setSoundEnabled((enabled) => {
                  if (enabled) playNotificationSound();
                  return enabled;
                });
              }
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            if (!isMounted) return;
            const raw = payload.new as any;
            setNotifications((prev) =>
              prev.map((n) =>
                n.id === raw.id
                  ? { ...n, is_read: Boolean(raw.is_read), message: raw.body || n.message }
                  : n
              )
            );
            loadNotifications();
          }
        )
        .subscribe();
    });

    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id: string, link?: string) => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      if (link) {
        const safeLink = sanitizeRelativeRedirect(link, "");
        setIsOpen(false);
        if (safeLink) {
          router.push(safeLink);
        }
      }
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {}
  };

  if (!userId) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        data-testid="notification-bell"
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-full text-stone-700 hover:text-[#1E3B2E] hover:bg-stone-200/50 transition-colors cursor-pointer"
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span
            data-testid="unread-badge"
            className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-red-600 text-white text-[10px] font-extrabold rounded-full flex items-center justify-center animate-pulse"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-[90] sm:hidden bg-black/20 backdrop-blur-xs"
            onClick={() => setIsOpen(false)}
          />
          <div
            data-testid="notification-dropdown"
            className="fixed left-3 right-3 top-16 sm:top-auto sm:inset-x-auto sm:absolute sm:right-0 sm:mt-2 w-auto sm:w-96 bg-white rounded-3xl border border-stone-200 shadow-2xl z-[100] overflow-hidden animate-in fade-in zoom-in-95"
          >
          <div className="p-4 border-b border-stone-100 flex items-center justify-between bg-[#FAF7F2]">
            <div className="flex items-center gap-2">
              <span className="font-serif text-sm font-bold text-stone-900">Notifications</span>
              {unreadCount > 0 && (
                <span className="bg-red-100 text-red-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Sound toggle */}
              <button
                onClick={toggleSound}
                title={soundEnabled ? "Mute notification sounds" : "Enable notification sounds"}
                className="p-1.5 rounded-full hover:bg-stone-200 transition-colors text-stone-500 hover:text-stone-900 cursor-pointer"
                aria-label={soundEnabled ? "Mute notification sounds" : "Enable notification sounds"}
              >
                {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} className="text-stone-400" />}
              </button>

              {unreadCount > 0 && (
                <button
                  data-testid="mark-all-read"
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-bold text-[#8C4B31] hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-stone-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-stone-500 text-xs">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  data-testid="notification-item"
                  onClick={() => handleMarkAsRead(n.id, n.link)}
                  className={`p-3.5 text-xs transition-colors cursor-pointer flex items-start gap-3 ${
                    !n.is_read ? "bg-amber-50/50 hover:bg-amber-100/50" : "hover:bg-stone-50"
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${!n.is_read ? "bg-[#8C4B31]" : "bg-transparent"}`} />
                  <div className="flex-1 space-y-0.5">
                    <p className={`font-semibold ${!n.is_read ? "text-stone-900 font-bold" : "text-stone-700"}`}>
                      {n.title}
                    </p>
                    <p className="text-stone-600 text-[11px] leading-relaxed">{n.message}</p>
                    <p className="text-[10px] text-stone-400 font-mono">
                      {new Date(n.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                  {n.link && <ExternalLink size={12} className="text-stone-400 mt-1 shrink-0" />}
                </div>
              ))
            )}
          </div>

          <div className="p-3 bg-stone-50 border-t border-stone-100 text-center">
            <Link
              href="/dashboard/notifications"
              onClick={() => setIsOpen(false)}
              className="text-xs font-bold text-[#1E3B2E] hover:text-[#8C4B31] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>View all notifications</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
        </>
      )}
    </div>
  );
}
