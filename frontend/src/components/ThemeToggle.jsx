import React, { useState, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { Sun, Moon, Monitor, ChevronDown, Check } from "lucide-react";

const THEME_OPTIONS = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

export default function ThemeToggle({
  className = "",
  onThemeSelect,
  onToggleOpen,
}) {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark" || saved === "system") {
        return saved;
      }
      return "dark";
    } catch {
      return "dark";
    }
  });

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const activeTransitionRef = useRef(null);
  const transitionIdRef = useRef(0);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Listen to OS system theme changes ONLY when theme === 'system'
  useEffect(() => {
    if (theme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const handleMediaChange = (e) => {
      const isSystemDark = e.matches;
      const currentIsDark = document.documentElement.classList.contains("dark");
      if (isSystemDark === currentIsDark) return;

      const toggle = () => {
        if (isSystemDark) {
          document.documentElement.classList.add("dark");
        } else {
          document.documentElement.classList.remove("dark");
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
          meta.setAttribute("content", isSystemDark ? "#242429" : "#f4ecde");
        }
        window.dispatchEvent(
          new CustomEvent("efp-theme-change", { detail: { isDark: isSystemDark } }),
        );
      };

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      if (!document.startViewTransition || prefersReducedMotion) {
        toggle();
        return;
      }

      activeTransitionRef.current?.skipTransition?.();
      const transitionToken = ++transitionIdRef.current;
      document.documentElement.classList.add("is-theme-transitioning");
      const transition = document.startViewTransition(toggle);
      activeTransitionRef.current = transition;
      transition.finished.finally(() => {
        if (transitionIdRef.current === transitionToken) {
          activeTransitionRef.current = null;
          document.documentElement.classList.remove("is-theme-transitioning");
          window.dispatchEvent(new CustomEvent("efp-theme-transition-end"));
        }
      });
    };

    mediaQuery.addEventListener("change", handleMediaChange);
    return () => mediaQuery.removeEventListener("change", handleMediaChange);
  }, [theme]);

  const selectTheme = (newTheme) => {
    const currentIsDark = document.documentElement.classList.contains("dark");
    let nextIsDark;
    if (newTheme === "dark") {
      nextIsDark = true;
    } else if (newTheme === "light") {
      nextIsDark = false;
    } else {
      nextIsDark =
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
    }

    try {
      localStorage.setItem("theme", newTheme);
    } catch {
      // ignore localStorage write errors
    }

    const applyThemeChange = (isViewTransition = false) => {
      if (isViewTransition) {
        document.documentElement.classList.add("is-theme-transitioning");
      }
      if (nextIsDark) {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute("content", nextIsDark ? "#242429" : "#f4ecde");
      }
      flushSync(() => {
        onThemeSelect?.(newTheme);
        setTheme(newTheme);
        setIsOpen(false);
      });
      window.dispatchEvent(
        new CustomEvent("efp-theme-change", {
          detail: { isDark: nextIsDark, transitioning: isViewTransition },
        }),
      );
    };

    if (nextIsDark === currentIsDark) {
      applyThemeChange(false);
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (!document.startViewTransition || prefersReducedMotion) {
      applyThemeChange(false);
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    const x = Math.round(
      rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
    );
    const y = Math.round(
      rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
    );

    const maxW = Math.max(
      window.innerWidth,
      document.documentElement.clientWidth || 0,
    );
    const maxH = Math.max(
      window.innerHeight,
      document.documentElement.clientHeight || 0,
    );
    const endRadius = Math.ceil(
      Math.hypot(Math.max(x, maxW - x), Math.max(y, maxH - y)),
    );

    activeTransitionRef.current?.skipTransition?.();
    const transitionToken = ++transitionIdRef.current;

    const transition = document.startViewTransition(() =>
      applyThemeChange(true),
    );
    activeTransitionRef.current = transition;

    transition.finished.finally(() => {
      if (transitionIdRef.current === transitionToken) {
        activeTransitionRef.current = null;
        document.documentElement.classList.remove("is-theme-transitioning");
        window.dispatchEvent(new CustomEvent("efp-theme-transition-end"));
      }
    });

    transition.ready
      .then(() => {
        if (transitionIdRef.current !== transitionToken) return;
        const isMobile =
          window.matchMedia?.("(max-width: 767px)")?.matches ??
          window.innerWidth < 768;

        const clipPath = [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${endRadius}px at ${x}px ${y}px)`,
        ];

        document.documentElement.animate(
          {
            clipPath,
          },
          isMobile
            ? {
                duration: 450,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "both",
                pseudoElement: "::view-transition-new(root)",
              }
            : {
                duration: 850,
                easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                pseudoElement: "::view-transition-new(root)",
              },
        );
      })
      .catch(() => {});
  };

  // Determine active icon on the trigger button
  const ActiveIcon =
    theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      {/* Trigger Button with Active Theme Icon + Dropdown Icon */}
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => {
            const next = !prev;
            if (next && onToggleOpen) {
              onToggleOpen();
            }
            return next;
          });
        }}
        className={`px-2.5 py-1.5 rounded-lg bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] hover:text-black dark:hover:text-[#faf5ec] hover:bg-[#efe6d5] dark:hover:bg-black cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-3d-secondary dark:border-black ${className}`}
        title={`Theme: ${theme.charAt(0).toUpperCase() + theme.slice(1)} (Click to change)`}
        aria-label={`Theme: ${theme.charAt(0).toUpperCase() + theme.slice(1)} (Click to change)`}
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <ActiveIcon className="w-4 h-4 shrink-0 text-[#1c1917] dark:text-[#faf5ec]" />
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#78716c] dark:text-[#d5cbba] shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute right-0 mt-2 w-36 rounded-xl bg-[#faf5ec] dark:bg-[#e8dfd0] card-3d-sm dark:border-black z-[60] p-1 font-mono text-xs animate-in fade-in zoom-in-95 duration-100"
        >
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => selectTheme(opt.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer active:scale-[0.98] ${
                  isSelected
                    ? "bg-[#1c1917] dark:bg-zinc-950 text-[#faf5ec] dark:text-[#faf5ec] border border-transparent font-semibold"
                    : "text-[#5c5549] dark:text-[#292524] hover:text-[#1c1917] dark:hover:text-black hover:bg-[#e8dfd0] dark:hover:bg-[#dad0be]"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected
                      ? "text-[#faf5ec] dark:text-[#faf5ec]"
                      : "text-[#78716c] dark:text-[#5c5549]"
                  }`}
                />
                <span className="capitalize">{opt.label}</span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 ml-auto text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
