import { KeyboardIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/router/routes";

// N26 global keyboard navigation for Sin pages.
// "g" followed by a letter jumps to a module, "/" opens search, "?" toggles this cheat sheet.
const SHORTCUTS: Array<{ keys: string; label: string; to?: string }> = [
  { keys: "q", label: "快速记一笔" },
  { keys: "Ctrl / ⌘ + P", label: "命令面板" },
  { keys: "g → g", label: "记录", to: ROUTES.HOME },
  { keys: "g → t", label: "今日", to: ROUTES.SIN_TODAY },
  { keys: "g → w", label: "本周", to: ROUTES.SIN_WEEK },
  { keys: "g → f", label: "健身饮食", to: ROUTES.SIN_FITNESS_DAY },
  { keys: "g → a", label: "记账", to: ROUTES.SIN_ACCOUNTING },
  { keys: "g → s", label: "资产", to: ROUTES.SIN_ASSETS },
  { keys: "g → h", label: "习惯", to: ROUTES.SIN_HABITS },
  { keys: "g → r", label: "月复盘", to: ROUTES.SIN_REVIEW },
  { keys: "g → b", label: "月展", to: ROUTES.SIN_BOARD },
  { keys: "g → y", label: "年览", to: ROUTES.SIN_YEAR },
  { keys: "/", label: "全局搜索", to: ROUTES.SIN_SEARCH },
];

const LETTER_ROUTES: Record<string, string> = {
  g: ROUTES.HOME,
  t: ROUTES.SIN_TODAY,
  w: ROUTES.SIN_WEEK,
  f: ROUTES.SIN_FITNESS_DAY,
  a: ROUTES.SIN_ACCOUNTING,
  s: ROUTES.SIN_ASSETS,
  h: ROUTES.SIN_HABITS,
  r: ROUTES.SIN_REVIEW,
  b: ROUTES.SIN_BOARD,
  y: ROUTES.SIN_YEAR,
};

const isTypingTarget = (target: EventTarget | null) => {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable;
};

const SinHotkeys = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingRef = useRef(false);
  const timerRef = useRef<number>(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        setHelpOpen(false);
        pendingRef.current = false;
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (event.key === "?") {
        event.preventDefault();
        setHelpOpen((open) => !open);
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        pendingRef.current = false;
        navigate(ROUTES.SIN_SEARCH);
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>(".sin-search-bar input");
          input?.focus();
        }, 350);
        return;
      }
      const key = event.key.toLowerCase();
      if (pendingRef.current) {
        pendingRef.current = false;
        window.clearTimeout(timerRef.current);
        const to = LETTER_ROUTES[key];
        if (to) {
          event.preventDefault();
          navigate(to);
        }
        return;
      }
      if (key === "g") {
        pendingRef.current = true;
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          pendingRef.current = false;
        }, 1200);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timerRef.current);
    };
  }, [navigate]);

  // Close the cheat sheet after navigation so it never covers the destination page.
  useEffect(() => {
    setHelpOpen(false);
  }, [location.pathname]);

  if (!helpOpen) return null;
  return (
    <div className="sin-hotkeys-overlay" role="dialog" aria-label="键盘快捷键" onClick={() => setHelpOpen(false)}>
      <div className="sin-hotkeys-card" onClick={(event) => event.stopPropagation()}>
        <div className="sin-card-heading">
          <span>
            <KeyboardIcon size={15} /> 键盘快捷键
          </span>
          <button type="button" onClick={() => setHelpOpen(false)} aria-label="关闭快捷键说明">
            <XIcon size={16} />
          </button>
        </div>
        <div className="sin-hotkeys-list">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.keys}>
              <kbd>{shortcut.keys}</kbd>
              <span>{shortcut.label}</span>
            </div>
          ))}
          <div>
            <kbd>?</kbd>
            <span>打开 / 关闭本说明</span>
          </div>
          <div>
            <kbd>Esc</kbd>
            <span>关闭说明</span>
          </div>
        </div>
        <p className="sin-hotkeys-tip">输入框内按键不会触发跳转；先按 g 再在 1.2 秒内按字母。</p>
      </div>
    </div>
  );
};

export default SinHotkeys;
