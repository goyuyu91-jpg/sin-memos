import { ArrowRightIcon, PinIcon, SearchIcon } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useSinPreferences } from "@/hooks/useSinPreferences";
import { ROUTES } from "@/router/routes";
import {
  builtinSinSearchViews,
  describeSinSearchView,
  parseSinSearchViews,
  resolveSinPinnedSearchView,
  SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY,
  SIN_SEARCH_VIEWS_PREFERENCE_KEY,
} from "@/sinSearchViews";

const SinPinnedSearch = () => {
  const preferences = useSinPreferences();
  const savedViews = useMemo(
    () => parseSinSearchViews(preferences.data?.preferences.find((item) => item.key === SIN_SEARCH_VIEWS_PREFERENCE_KEY)?.value),
    [preferences.data],
  );
  const builtinViews = useMemo(() => builtinSinSearchViews(), []);
  const views = useMemo(() => [...builtinViews, ...savedViews], [builtinViews, savedViews]);
  const pinnedId = preferences.data?.preferences.find((item) => item.key === SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY)?.value;
  const view = resolveSinPinnedSearchView(views, pinnedId);
  const isPinned = views.some((item) => item.id === pinnedId?.trim());

  return (
    <section className="sin-pinned-search" aria-label="首页快捷查找">
      <div className="sin-pinned-search-heading">
        <span>
          <PinIcon size={13} /> 快捷查找
        </span>
        <span>{isPinned ? "已固定" : "默认视图"}</span>
      </div>
      <Link
        to={`${ROUTES.SIN_SEARCH}?view=${encodeURIComponent(view.id)}`}
        className="sin-pinned-search-link"
        aria-label={`打开快捷视图 ${view.name}`}
      >
        <span className="sin-pinned-search-icon" aria-hidden="true">
          <SearchIcon size={17} />
        </span>
        <span className="sin-pinned-search-copy">
          <strong>{view.name}</strong>
          <small>{describeSinSearchView(view)}</small>
        </span>
        <ArrowRightIcon size={17} />
      </Link>
    </section>
  );
};

export default SinPinnedSearch;
