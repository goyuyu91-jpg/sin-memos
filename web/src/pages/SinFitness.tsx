import { Code, ConnectError } from "@connectrpc/connect";
import { ArrowRightIcon, CheckIcon, DumbbellIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { useFitnessCatalog, useFitnessCatalogActions } from "@/hooks/useFitnessCatalog";
import { ROUTES } from "@/router/routes";
import type { FitnessGroup } from "@/types/proto/api/fitness_service_pb";

const catalogError = (error: unknown) => {
  if (error instanceof ConnectError) {
    if (error.code === Code.AlreadyExists) return "这个名称已存在，请换一个。";
    if (error.code === Code.NotFound) return "没有找到这个分组或动作，请刷新后重试。";
    if (error.code === Code.InvalidArgument) return "请输入 1 至 80 个字的名称。";
  }
  return "保存失败，请稍后重试。";
};

const GroupCard = ({ group, index }: { group: FitnessGroup; index: number }) => {
  const { updateGroup, createExercise, updateExercise } = useFitnessCatalogActions();
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState(group.title);
  const [exerciseTitle, setExerciseTitle] = useState("");
  const [editingExerciseId, setEditingExerciseId] = useState<string>();
  const [editedExerciseTitle, setEditedExerciseTitle] = useState("");
  const [error, setError] = useState("");

  const saveGroup = async (event: FormEvent) => {
    event.preventDefault();
    const title = groupTitle.trim();
    if (!title) return setError("请填写分组名称。");
    try {
      await updateGroup.mutateAsync({ id: group.id, title });
      setEditingGroup(false);
      setError("");
    } catch (cause) {
      setError(catalogError(cause));
    }
  };
  const addExercise = async (event: FormEvent) => {
    event.preventDefault();
    const title = exerciseTitle.trim();
    if (!title) return setError("请填写动作名称。");
    try {
      await createExercise.mutateAsync({ groupId: group.id, title });
      setExerciseTitle("");
      setError("");
    } catch (cause) {
      setError(catalogError(cause));
    }
  };
  const saveExercise = async (event: FormEvent) => {
    event.preventDefault();
    const title = editedExerciseTitle.trim();
    if (!title || !editingExerciseId) return setError("请填写动作名称。");
    try {
      await updateExercise.mutateAsync({ id: editingExerciseId, title });
      setEditingExerciseId(undefined);
      setError("");
    } catch (cause) {
      setError(catalogError(cause));
    }
  };

  return (
    <section className="sin-fitness-card" aria-label={`${group.title}动作分组`}>
      <div className="sin-fitness-card-head">
        <span className="sin-fitness-index">{String(index + 1).padStart(2, "0")} / MUSCLE FILE</span>
        <span className="sin-fitness-count">{group.exercises.length} 个动作</span>
      </div>
      {editingGroup ? (
        <form className="sin-fitness-edit-row" onSubmit={saveGroup}>
          <input
            aria-label="分组名称"
            value={groupTitle}
            maxLength={80}
            onChange={(event) => setGroupTitle(event.target.value)}
            autoFocus
          />
          <button type="submit" aria-label="保存分组名称" disabled={updateGroup.isPending}>
            <CheckIcon size={17} />
          </button>
          <button
            type="button"
            aria-label="取消修改分组"
            onClick={() => {
              setEditingGroup(false);
              setGroupTitle(group.title);
              setError("");
            }}
          >
            <XIcon size={17} />
          </button>
        </form>
      ) : (
        <div className="sin-fitness-group-title">
          <h2>
            {group.title}
            <span>.</span>
          </h2>
          <button
            type="button"
            aria-label={`修改${group.title}分组名称`}
            onClick={() => {
              setEditingGroup(true);
              setGroupTitle(group.title);
            }}
          >
            <PencilIcon size={16} />
          </button>
        </div>
      )}
      <div className="sin-fitness-exercises">
        {group.exercises.length === 0 && <p className="sin-fitness-empty">还没有动作。在下方添加第一个。</p>}
        {group.exercises.map((exercise, exerciseIndex) => (
          <div className="sin-fitness-exercise" key={exercise.id}>
            <span className="sin-fitness-exercise-no">{String(exerciseIndex + 1).padStart(2, "0")}</span>
            {editingExerciseId === exercise.id ? (
              <form className="sin-fitness-edit-row" onSubmit={saveExercise}>
                <input
                  aria-label="动作名称"
                  value={editedExerciseTitle}
                  maxLength={80}
                  onChange={(event) => setEditedExerciseTitle(event.target.value)}
                  autoFocus
                />
                <button type="submit" aria-label="保存动作名称" disabled={updateExercise.isPending}>
                  <CheckIcon size={16} />
                </button>
                <button
                  type="button"
                  aria-label="取消修改动作"
                  onClick={() => {
                    setEditingExerciseId(undefined);
                    setError("");
                  }}
                >
                  <XIcon size={16} />
                </button>
              </form>
            ) : (
              <>
                <strong>{exercise.title}</strong>
                <button
                  type="button"
                  aria-label={`修改${exercise.title}动作名称`}
                  onClick={() => {
                    setEditingExerciseId(exercise.id);
                    setEditedExerciseTitle(exercise.title);
                  }}
                >
                  <PencilIcon size={15} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <form className="sin-fitness-add-row" onSubmit={addExercise}>
        <PlusIcon size={17} aria-hidden="true" />
        <input
          aria-label={`添加${group.title}动作`}
          placeholder="添加动作，如：杠铃卧推"
          value={exerciseTitle}
          maxLength={80}
          onChange={(event) => setExerciseTitle(event.target.value)}
        />
        <button type="submit" disabled={createExercise.isPending}>
          添加
        </button>
      </form>
      {error && (
        <p className="sin-fitness-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

const SinFitness = () => {
  const { data, isPending, isError, refetch } = useFitnessCatalog();
  const { createGroup } = useFitnessCatalogActions();
  const [newGroupTitle, setNewGroupTitle] = useState("");
  const [error, setError] = useState("");
  const addGroup = async (event: FormEvent) => {
    event.preventDefault();
    const title = newGroupTitle.trim();
    if (!title) return setError("请填写分组名称。");
    try {
      await createGroup.mutateAsync(title);
      setNewGroupTitle("");
      setError("");
    } catch (cause) {
      setError(catalogError(cause));
    }
  };
  return (
    <div className="sin-page">
      <div className="sin-sheet">
        <header className="sin-masthead">
          <div className="sin-masthead-top">
            <span>PERSONAL FIELD NOTES</span>
            <span>VOL. 01 / SIN</span>
          </div>
          <div className="sin-masthead-main">
            <span className="sin-wordmark">
              Sin<span className="sin-wordmark-dot">.</span>
            </span>
            <span className="sin-masthead-note">
              每一次举起
              <br />
              都算数。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS} aria-current="page">
              04 / 健身
            </Link>
          </nav>
        </header>
        <main className="sin-fitness-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE MOVEMENT ARCHIVE <span className="sin-kicker-line" /> F01 / 动作清单
          </div>
          <div className="sin-fitness-intro">
            <div>
              <span className="sin-label">MAKE YOUR OWN MOVEMENT LIBRARY</span>
              <h1>
                动作，
                <br />
                <em>由你定义。</em>
              </h1>
              <p>把常练的动作收进清单。记录训练时，从这里选择动作并逐组填写重量。</p>
              <Link className="sin-fitness-diary-link" to={ROUTES.SIN_FITNESS_DAY}>
                去记录今天训练 <ArrowRightIcon size={17} />
              </Link>
            </div>
            <div className="sin-fitness-sticker" aria-hidden="true">
              <DumbbellIcon size={45} strokeWidth={1.5} />
              <span>
                MOVE / LIFT
                <br />
                REPEAT / GROW
              </span>
            </div>
          </div>
          <div className="sin-fitness-toolbar">
            <span>YOUR MOVEMENT FILES</span>
            <span>
              {data?.groups.length ?? 0} 个分组 <ArrowRightIcon size={16} />
            </span>
          </div>
          {isPending && <p className="sin-fitness-status">正在整理你的动作清单…</p>}
          {isError && (
            <div className="sin-fitness-status" role="alert">
              加载失败。
              <button type="button" onClick={() => refetch()}>
                重新加载
              </button>
            </div>
          )}
          {data && (
            <div className="sin-fitness-grid">
              {data.groups.map((group, index) => (
                <GroupCard key={group.id} group={group} index={index} />
              ))}
            </div>
          )}
          <form className="sin-fitness-new-group" onSubmit={addGroup}>
            <span className="sin-fitness-new-symbol" aria-hidden="true">
              +
            </span>
            <div>
              <strong>还想练别的部位？</strong>
              <small>CREATE YOUR OWN CATEGORY</small>
            </div>
            <input
              aria-label="新分组名称"
              placeholder="例如：核心 / 有氧"
              value={newGroupTitle}
              maxLength={80}
              onChange={(event) => setNewGroupTitle(event.target.value)}
            />
            <button type="submit" disabled={createGroup.isPending || isPending}>
              新增分组 <ArrowRightIcon size={16} />
            </button>
          </form>
          {error && (
            <p className="sin-fitness-error" role="alert">
              {error}
            </p>
          )}
          <p className="sin-fitness-footnote">SIN / PRIVATE COLLECTION · 清单只属于当前登录账号</p>
        </main>
      </div>
    </div>
  );
};

export default SinFitness;
