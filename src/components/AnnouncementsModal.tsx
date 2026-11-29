import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Megaphone, CheckCircle2, ShieldAlert } from 'lucide-react';

export default function AnnouncementsModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    const hasSeenAnnouncement = localStorage.getItem('hasSeenAnnouncement');
    if (!hasSeenAnnouncement) {
      setIsOpen(true);
    }
  }, []);

  useEffect(() => {
    if (isOpen && countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [isOpen, countdown]);

  const handleAccept = () => {
    if (countdown === 0) {
      localStorage.setItem('hasSeenAnnouncement', 'true');
      setIsOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/85 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-xl bg-[#141418] border border-white/15 rounded-2xl p-6 md:p-8 shadow-2xl overflow-hidden text-gray-200"
          >
            <div className="flex flex-col space-y-5">
              <div className="flex items-center gap-3.5 border-b border-white/10 pb-4">
                <div className="w-12 h-12 bg-sky-500/20 border border-sky-500/30 rounded-xl flex items-center justify-center text-sky-400 shrink-0">
                  <Megaphone className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg md:text-xl font-bold text-white tracking-tight">
                    Announcements & What&apos;s New
                  </h2>
                  <p className="text-xs text-gray-400">
                    Latest updates, new custom players, and bug fixes
                  </p>
                </div>
              </div>

              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1 text-xs md:text-sm text-gray-300">
                <div className="space-y-2">
                  <h3 className="font-bold text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>What Was Added</span>
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-gray-300">
                    <li>
                      <strong className="text-white">6 Custom Player Sources Added:</strong> VidPrime, MoviesAPI, VidRock, VidSrcBuzz, VidEm, and 2Embed now play natively inside the app&apos;s Custom Player with timeline scrubbing, speed control, and picture-in-picture.
                    </li>
                    <li>
                      <strong className="text-white">Automatic Custom Player Prioritization:</strong> The app now always defaults to a Custom Player source when available for instant playback.
                    </li>
                    <li>
                      <strong className="text-white">Live Sources Drawer:</strong> Switch servers in one click and monitor live latencies via the top-right Sources button.
                    </li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>What Was Fixed</span>
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-gray-300">
                    <li>
                      <strong className="text-white">HLS Stream Proxy & CORS:</strong> Fixed manifest rewriting and Origin/Referer headers for <code className="text-sky-300 font-mono">paretocdn.site</code>, <code className="text-sky-300 font-mono">hscow</code>, and <code className="text-sky-300 font-mono">vercetti.org</code>.
                    </li>
                    <li>
                      <strong className="text-white">PNG-Wrapped TS Segments:</strong> Added automatic header stripping for disguised image-wrapped transport stream segments.
                    </li>
                    <li>
                      <strong className="text-white">TV Seasons & Mirrors:</strong> Fixed TV season pagination, auto-fallback across backup streams, and replaced dead domains with active mirrors (<code className="text-sky-300 font-mono">hexa.su</code>, <code className="text-sky-300 font-mono">moviesapi.to</code>, <code className="text-sky-300 font-mono">vidnest.fun</code>, <code className="text-sky-300 font-mono">cinemaos.tech</code>).
                    </li>
                  </ul>
                </div>

                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Classroom Warning From Awdrex</span>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    if your in class rn just put your computer on low volume because each movie has sound just please and if you get caught im not responsiable i recommend you to use a proxy (a website that can let you search anything up) and watch the movies from there some movies may be low quilaty bc it was recorded in the movies thanks for using my website -awdrex
                  </p>
                </div>
              </div>

              <button
                onClick={handleAccept}
                disabled={countdown > 0}
                className={`w-full py-3 px-6 rounded-xl font-bold text-sm md:text-base transition-all duration-300 cursor-pointer ${
                  countdown > 0
                    ? 'bg-white/10 text-white/50 cursor-not-allowed'
                    : 'bg-white text-black hover:bg-gray-200 shadow-xl'
                }`}
              >
                {countdown > 0 ? `Please read (${countdown}s)` : 'ok awdrex'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
