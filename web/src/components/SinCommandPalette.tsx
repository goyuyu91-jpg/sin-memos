import { create } from "@bufbuild/protobuf";
import { ArrowLeftIcon, ArrowRightIcon, CommandIcon, ListTodoIcon, PenLineIcon, SearchIcon, WalletIcon } from "lucide-react";
import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { useLocation, useNavigate } from "react-router-dom";
import SinDailyTemplateSelect from "@/components/SinDailyTemplateSelect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { parseAmount, useAccountingCategories, useCreateAccountingEntry } from "@/hooks/useAccounting";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useCreateMemo } from "@/hooks/useMemoQueries";
import { useCreateScheduleTodo } from "@/hooks/useSchedule";
import { useSinQuickNoteDraft } from "@/hooks/useSinQuickNoteDraft";
import { ROUTES } from "@/router/routes";
import { filterSinCommands, SIN_COMMAND_PALETTE_EVENT, type SinCommandDefinition, type SinPaletteView } from "@/sinCommandPalette";
import { MemoSchema, Visibility } from "@/types/proto/api/memo_service_pb";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const isTypingTarget = (target: EventTarget | null) => {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable;
};
const commandIcon = (command: SinCommandDefinition) => {
  if (command.capture === "memo") return <PenLineIcon size={17} />;
  if (command.capture === "todo") return <ListTodoIcon size={17} />;
  if (command.capture === "expense") return <WalletIcon size={17} />;
  if (command.id === "search-all") return <SearchIcon size={17} />;
  return <ArrowRightIcon size={17} />;
};

interface CaptureFormProps {
  onSaved: () => void;
}

const MemoCaptureForm = ({ onSaved }: CaptureFormProps) => {
  const user = useCurrentUser();
  const draft = useSinQuickNoteDraft(user?.name ?? "");
  const content = draft.content;
  const createMemo = useCreateMemo();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || createMemo.isPending) return;
    try {
      await createMemo.mutateAsync({ memo: create(MemoSchema, { content: trimmed, visibility: Visibility.PRIVATE }) });
      draft.clearDraft();
      toast.success("已保存到私人记录");
      onSaved();
    } catch {
      toast.error("记录保存失败，请稍后重试。");
    }
  };
  return (
    <form className="sin-capture-form" onSubmit={submit}>
      <div className="sin-quick-note-toolbar">
        <SinDailyTemplateSelect content={content} onInsert={draft.updateContent} />
        {draft.restored && <span className="sin-draft-note">已恢复未保存草稿</span>}
      </div>
      <label className="sin-capture-field">
        <span>此刻想记下什么？</span>
        <Textarea
          value={content}
          onChange={(event) => draft.updateContent(event.target.value)}
          placeholder="想法、小事、灵感……支持 Markdown"
          rows={6}
          autoFocus
          aria-label="快速记录内容"
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </label>
      <div className="sin-capture-actions">
        <span>{content.trim() ? draft.syncLabel : "Ctrl / ⌘ + Enter 保存"}</span>
        <Button type="submit" disabled={!content.trim() || createMemo.isPending}>
          {createMemo.isPending ? "保存中…" : "保存记录"}
        </Button>
      </div>
    </form>
  );
};

const TodoCaptureForm = ({ onSaved }: CaptureFormProps) => {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(localDate(new Date()));
  const [startTime, setStartTime] = useState("");
  const [priority, setPriority] = useState(0);
  const createTodo = useCreateScheduleTodo();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !day || createTodo.isPending) return;
    try {
      await createTodo.mutateAsync({ title: trimmed, notes: "", day, startTime: startTime || undefined, priority });
      toast.success("待办已创建");
      onSaved();
    } catch {
      toast.error("待办保存失败，请稍后重试。");
    }
  };
  return (
    <form className="sin-capture-form" onSubmit={submit}>
      <label className="sin-capture-field">
        <span>要做什么？</span>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：整理本周照片" autoFocus required />
      </label>
      <div className="sin-capture-row">
        <label className="sin-capture-field">
          <span>日期</span>
          <Input type="date" value={day} onChange={(event) => setDay(event.target.value)} required />
        </label>
        <label className="sin-capture-field">
          <span>时间（可选）</span>
          <Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
        </label>
      </div>
      <label className="sin-capture-field">
        <span>优先级</span>
        <select value={priority} onChange={(event) => setPriority(Number(event.target.value))}>
          <option value={0}>普通</option>
          <option value={1}>重要</option>
          <option value={2}>紧急</option>
        </select>
      </label>
      <div className="sin-capture-actions">
        <span>保存后，今日与本周同步更新</span>
        <Button type="submit" disabled={!title.trim() || !day || createTodo.isPending}>
          {createTodo.isPending ? "保存中…" : "创建待办"}
        </Button>
      </div>
    </form>
  );
};

const ExpenseCaptureForm = ({ onSaved }: CaptureFormProps) => {
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(localDate(new Date()));
  const [categoryId, setCategoryId] = useState("");
  const [account, setAccount] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const categories = useAccountingCategories();
  const createEntry = useCreateAccountingEntry();
  const expenseCategories = (categories.data?.categories ?? []).filter((category) => category.direction === "out");
  const effectiveCategoryId = expenseCategories.some((category) => category.id === categoryId)
    ? categoryId
    : (expenseCategories[0]?.id ?? "");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amountCents = parseAmount(amount);
    if (amountCents === null) {
      setFormError("金额需为最多两位小数的正数，例如 32.50");
      return;
    }
    if (!effectiveCategoryId) {
      setFormError("请先在记账页创建一个支出分类");
      return;
    }
    setFormError("");
    try {
      await createEntry.mutateAsync({
        date: day,
        amountCents,
        categoryId: effectiveCategoryId,
        accountTitle: account.trim(),
        notes: notes.trim(),
      });
      toast.success("支出已保存");
      onSaved();
    } catch {
      toast.error("支出保存失败，请稍后重试。");
    }
  };
  return (
    <form className="sin-capture-form" onSubmit={submit}>
      <div className="sin-capture-row">
        <label className="sin-capture-field">
          <span>金额（元）</span>
          <Input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            autoFocus
            required
            aria-label="支出金额"
          />
        </label>
        <label className="sin-capture-field">
          <span>日期</span>
          <Input type="date" value={day} onChange={(event) => setDay(event.target.value)} required />
        </label>
      </div>
      <label className="sin-capture-field">
        <span>支出分类</span>
        <select value={effectiveCategoryId} onChange={(event) => setCategoryId(event.target.value)} disabled={categories.isPending}>
          {expenseCategories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.title}
            </option>
          ))}
        </select>
        {!categories.isPending && expenseCategories.length === 0 && <small>还没有支出分类，请先到记账页创建。</small>}
      </label>
      <div className="sin-capture-row">
        <label className="sin-capture-field">
          <span>账户（可选）</span>
          <Input value={account} onChange={(event) => setAccount(event.target.value)} placeholder="现金、银行卡……" />
        </label>
        <label className="sin-capture-field">
          <span>备注（可选）</span>
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="这笔支出是什么？" />
        </label>
      </div>
      {formError && <p className="sin-capture-error">{formError}</p>}
      <div className="sin-capture-actions">
        <span>使用现有分类与账目数据</span>
        <Button type="submit" disabled={!amount || !day || !effectiveCategoryId || createEntry.isPending}>
          {createEntry.isPending ? "保存中…" : "保存支出"}
        </Button>
      </div>
    </form>
  );
};

const VIEW_TITLES: Record<Exclude<SinPaletteView, "commands">, string> = {
  memo: "快速记一笔",
  todo: "新建待办",
  expense: "记一笔支出",
};
const COMMAND_GROUPS: SinCommandDefinition["group"][] = ["快速记录", "快捷操作", "前往页面"];

const SinCommandPalette = () => {
  const currentUser = useCurrentUser();
  const signedIn = !!currentUser;
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SinPaletteView>("commands");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const filteredCommands = useMemo(() => filterSinCommands(query), [query]);

  const closePalette = () => {
    setOpen(false);
    setView("commands");
    setQuery("");
    setActiveIndex(0);
  };
  const openPalette = (nextView: SinPaletteView = "commands") => {
    setView(nextView);
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  };

  useEffect(() => {
    if (!signedIn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        if (open) closePalette();
        else openPalette();
        return;
      }
      if (open || event.ctrlKey || event.metaKey || event.altKey || event.repeat || isTypingTarget(event.target)) return;
      if (event.key.toLowerCase() === "q") {
        event.preventDefault();
        openPalette("memo");
      }
    };
    const onOpen = (event: Event) => {
      const requestedView = (event as CustomEvent<{ view?: SinPaletteView }>).detail?.view;
      openPalette(requestedView ?? "commands");
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(SIN_COMMAND_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(SIN_COMMAND_PALETTE_EVENT, onOpen);
    };
  }, [open, signedIn]);

  useEffect(() => {
    closePalette();
  }, [location.pathname]);

  useEffect(() => {
    document.querySelector(`[data-sin-command-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const searchAll = (keyword: string) => {
    const suffix = keyword.trim() ? `?q=${encodeURIComponent(keyword.trim())}` : "";
    navigate(`${ROUTES.SIN_SEARCH}${suffix}`);
    closePalette();
  };
  const runCommand = (command: SinCommandDefinition) => {
    if (command.capture) {
      setView(command.capture);
      return;
    }
    if (command.id === "search-all") searchAll(query);
    else if (command.to) {
      navigate(command.to);
      closePalette();
    }
  };
  const onCommandKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!filteredCommands.length) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((current) => (current + delta + filteredCommands.length) % filteredCommands.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const command = filteredCommands[activeIndex];
      if (command) runCommand(command);
      else if (query.trim()) searchAll(query);
    }
  };

  if (!currentUser) return null;
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? setOpen(true) : closePalette())}>
      <DialogContent
        size="lg"
        backdrop="subtle"
        className="sin-command-dialog top-[9vh]! translate-y-0! overflow-hidden p-0! sm:top-[14vh]! [&>div:first-child]:gap-0!"
        showCloseButton={false}
      >
        {view === "commands" ? (
          <>
            <div className="sin-command-heading">
              <DialogTitle>
                <CommandIcon size={17} /> Sin 命令面板
              </DialogTitle>
              <kbd>Esc</kbd>
            </div>
            <DialogDescription className="sr-only">搜索并执行快速记录、全局搜索或页面跳转命令</DialogDescription>
            <div className="sin-command-search">
              <SearchIcon size={18} />
              <Input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={onCommandKeyDown}
                placeholder="输入命令或页面名称……"
                aria-label="搜索命令"
                autoFocus
              />
            </div>
            <div className="sin-command-list">
              {COMMAND_GROUPS.map((group) => {
                const commands = filteredCommands.filter((command) => command.group === group);
                if (!commands.length) return null;
                return (
                  <section key={group} className="sin-command-group">
                    <h3>{group}</h3>
                    {commands.map((command) => {
                      const index = filteredCommands.indexOf(command);
                      return (
                        <button
                          type="button"
                          key={command.id}
                          data-sin-command-index={index}
                          className={index === activeIndex ? "is-active" : ""}
                          onMouseMove={() => {
                            if (activeIndex !== index) setActiveIndex(index);
                          }}
                          onClick={() => runCommand(command)}
                        >
                          <span className="sin-command-icon">{commandIcon(command)}</span>
                          <span>
                            <strong>{command.label}</strong>
                            <small>{command.description}</small>
                          </span>
                          <ArrowRightIcon className="sin-command-arrow" size={14} />
                        </button>
                      );
                    })}
                  </section>
                );
              })}
              {filteredCommands.length === 0 && (
                <button type="button" className="sin-command-search-all" onClick={() => searchAll(query)}>
                  <SearchIcon size={17} />
                  <span>
                    在所有数据中搜索“{query.trim()}”<small>记录、待办、账目、训练和习惯</small>
                  </span>
                </button>
              )}
            </div>
            <footer className="sin-command-footer">
              <span>↑↓ 选择 · Enter 执行</span>
              <span>Q 快速记录 · Ctrl / ⌘ + P 开关</span>
            </footer>
          </>
        ) : (
          <>
            <div className="sin-command-heading">
              <Button variant="quiet" size="icon-compact" onClick={() => setView("commands")} aria-label="返回命令列表">
                <ArrowLeftIcon size={16} />
              </Button>
              <DialogTitle>{VIEW_TITLES[view]}</DialogTitle>
              <kbd>Esc</kbd>
            </div>
            <DialogDescription className="sr-only">填写内容并保存，数据会同步到对应模块</DialogDescription>
            {view === "memo" && <MemoCaptureForm onSaved={closePalette} />}
            {view === "todo" && <TodoCaptureForm onSaved={closePalette} />}
            {view === "expense" && <ExpenseCaptureForm onSaved={closePalette} />}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default SinCommandPalette;
